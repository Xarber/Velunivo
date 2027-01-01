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
  var panelScrollEnabled = true
  private val onGripScroll by EventDispatcher()
  private val step = if (android.os.Build.VERSION.SDK_INT >= 26) {
    ViewConfiguration.get(context).scaledVerticalScrollFactor / resources.displayMetrics.density
  } else 48f

  // Receive wheel input before a child ScrollView can spend it a second
  // time. Ordinary touches, zoom and sideways scrolling stay with children.
  override fun dispatchGenericMotionEvent(event: MotionEvent): Boolean {
    if (panelScrollEnabled && event.actionMasked == MotionEvent.ACTION_SCROLL && KeyEvent.metaStateHasNoModifiers(event.metaState)) {
      val vertical = event.getAxisValue(MotionEvent.AXIS_VSCROLL)
      if (abs(vertical) > abs(event.getAxisValue(MotionEvent.AXIS_HSCROLL))) {
        // A positive wheel axis reduces the ScrollView's offset, so the
        // visible rows, like a finger drag, travel down on screen.
        onGripScroll(mapOf("deltaY" to vertical * step))
        return true
      }
    }
    return super.dispatchGenericMotionEvent(event)
  }
}
