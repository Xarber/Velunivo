// SPDX-License-Identifier: AGPL-3.0-only
package app.velunivo.appearance

import android.content.Context
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.ViewConfiguration
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.viewevent.EventDispatcher
import expo.modules.kotlin.views.ExpoView
import kotlin.math.abs

class SheetGripScrollView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private val onGripScroll by EventDispatcher()
  private val step = if (android.os.Build.VERSION.SDK_INT >= 26) {
    ViewConfiguration.get(context).scaledVerticalScrollFactor / resources.displayMetrics.density
  } else 48f

  override fun onGenericMotionEvent(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_SCROLL && KeyEvent.metaStateHasNoModifiers(event.metaState)) {
      val vertical = event.getAxisValue(MotionEvent.AXIS_VSCROLL)
      if (abs(vertical) > abs(event.getAxisValue(MotionEvent.AXIS_HSCROLL))) {
        onGripScroll(mapOf("deltaY" to -vertical * step))
        return true
      }
    }
    return super.onGenericMotionEvent(event)
  }
}
