// SPDX-License-Identifier: AGPL-3.0-only
package app.velunivo.ridewake

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Looper

internal class SystemLocationWatch(
  private val manager: LocationManager,
  private val interval: Long,
  private val distance: Float,
  private val deliver: (Bundle?) -> Unit
) : LocationListener {
  private val providers = mutableSetOf<String>()

  @SuppressLint("MissingPermission")
  fun start(context: Context?): Boolean {
    if (providers.isNotEmpty()) return true
    if (context == null) return false
    val fine = context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
    if (!fine && context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) return false

    // Use Android's own fused provider if there is no dedicated receiver.
    // A coarse grant must never be treated as a precise grant.
    val available = runCatching { manager.getProviders(true) }.getOrNull() ?: return false
    val preferred = if (fine) LocationManager.GPS_PROVIDER else LocationManager.NETWORK_PROVIDER
    val choices = mutableListOf(preferred)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) choices.add(LocationManager.FUSED_PROVIDER)
    if (fine) choices.add(LocationManager.NETWORK_PROVIDER)
    for (provider in choices) {
      if (provider !in available) continue
      try {
        manager.requestLocationUpdates(provider, interval, distance, this, Looper.getMainLooper())
        providers.add(provider)
        return true
      } catch (_: IllegalArgumentException) {
        // A provider can disappear between enumeration and registration.
      } catch (_: SecurityException) {
        return false
      }
    }
    return false
  }

  fun pause() {
    if (providers.isEmpty()) return
    providers.clear()
    runCatching { manager.removeUpdates(this) }
  }

  fun unavailable() {
    deliver(null)
  }

  override fun onLocationChanged(p: Location) {
    if (providers.isEmpty() || !p.hasAccuracy()) return
    if (p.time <= 0 || !p.accuracy.isFinite() || p.accuracy <= 0 ||
      p.latitude !in -90.0..90.0 || p.longitude !in -180.0..180.0) return
    @Suppress("DEPRECATION")
    val mock = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) p.isMock else p.isFromMockProvider
    val point = Bundle().apply {
      putDouble("timestamp", p.time.toDouble())
      putBoolean("mocked", mock)
      putBundle("coords", Bundle().apply {
        putDouble("latitude", p.latitude)
        putDouble("longitude", p.longitude)
        putDouble("accuracy", p.accuracy.toDouble())
        if (p.hasAltitude() && p.altitude.isFinite()) putDouble("altitude", p.altitude)
        if (Build.VERSION.SDK_INT >= 26 && p.hasVerticalAccuracy() && p.verticalAccuracyMeters.isFinite()) {
          putDouble("altitudeAccuracy", p.verticalAccuracyMeters.toDouble())
        }
        if (p.hasSpeed() && p.speed.isFinite() && p.speed >= 0) putDouble("speed", p.speed.toDouble())
        if (p.hasBearing() && p.bearing.isFinite()) putDouble("heading", p.bearing.toDouble())
      })
    }
    deliver(point)
  }

  override fun onProviderDisabled(provider: String) {
    if (provider in providers) unavailable()
  }
  override fun onProviderEnabled(provider: String) = Unit
  @Deprecated("Required by Android versions before API 30")
  override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit
}
