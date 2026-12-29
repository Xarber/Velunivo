// SPDX-License-Identifier: AGPL-3.0-only
package app.velunivo.ridewake

import android.content.Context
import android.location.LocationManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.ReactContext
import com.facebook.react.common.LifecycleState
import com.google.android.gms.common.ConnectionResult
import com.google.android.gms.common.GoogleApiAvailability
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Foreground GPS on devices without the fused provider used by expo-location.
 * There is no service, permission prompt, saved position or wake receiver here.
 * All registration and delivery is serialized on the Android main looper.
 */
class VelunivoSystemLocationModule : Module() {
  private val main = Handler(Looper.getMainLooper())
  private val watches = mutableMapOf<Int, SystemLocationWatch>()

  override fun definition() = ModuleDefinition {
    Name("VelunivoSystemLocation")
    Events("onLocation")

    AsyncFunction("hasPlayServices") {
      val context = appContext.reactContext ?: return@AsyncFunction false
      GoogleApiAvailability.getInstance().isGooglePlayServicesAvailable(context) == ConnectionResult.SUCCESS
    }

    AsyncFunction("watch") { id: Int, interval: Int, distance: Double ->
      val context = appContext.reactContext as? ReactContext ?: return@AsyncFunction false
      val manager = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        ?: return@AsyncFunction false
      val watch = SystemLocationWatch(manager, interval.coerceAtLeast(1000).toLong(), distance.coerceAtLeast(0.0).toFloat()) { point ->
        if (watches.containsKey(id)) {
          sendEvent("onLocation", Bundle().apply {
            putInt("id", id)
            if (point != null) putBundle("point", point)
          })
        }
      }
      watches.put(id, watch)?.pause()
      if (context.lifecycleState != LifecycleState.RESUMED || watch.start(context)) {
        true
      } else {
        watches.remove(id)
        false
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("remove") { id: Int ->
      watches.remove(id)?.pause()
      Unit
    }.runOnQueue(Queues.MAIN)

    OnActivityEntersBackground { onMain { watches.values.forEach { it.pause() } } }
    OnActivityEntersForeground {
      onMain {
        watches.values.forEach { if (!it.start(appContext.reactContext)) it.unavailable() }
      }
    }
    OnDestroy {
      onMain {
        watches.values.forEach { it.pause() }
        watches.clear()
      }
    }
  }

  private fun onMain(block: () -> Unit) {
    if (Looper.myLooper() == Looper.getMainLooper()) block() else main.post { block() }
  }
}
