package com.massick.maibuk

import android.view.KeyEvent
import android.webkit.JavascriptInterface

/**
 * The volume-key claim a Plugin page holds while it is on screen (#952). The
 * page claims through `window.MaibukVolumeKeys.setClaimed`; while claimed,
 * MainActivity hands volume up and down to the page instead of changing the
 * volume. The claim is held only while the activity is resumed, so the keys
 * change the volume whenever the app is not in front, and turn pages again
 * when the author comes back to the same page.
 */
class VolumeKeys {
  @Volatile private var wanted = false
  @Volatile private var resumed = true

  val claimed: Boolean
    get() = wanted && resumed

  @JavascriptInterface
  fun setClaimed(claimed: Boolean) {
    wanted = claimed
  }

  fun setResumed(resumed: Boolean) {
    this.resumed = resumed
  }

  /**
   * What MainActivity does with one key event: null lets Android handle it
   * (the volume changes), otherwise the event is consumed and the String is
   * the direction to send the page, or "" for a consumed event that sends
   * nothing (the key release, and the repeats of a held key).
   */
  fun intercept(keyCode: Int, action: Int, repeatCount: Int): String? {
    if (!claimed) return null
    val direction =
      when (keyCode) {
        KeyEvent.KEYCODE_VOLUME_UP -> "up"
        KeyEvent.KEYCODE_VOLUME_DOWN -> "down"
        else -> return null
      }
    return if (action == KeyEvent.ACTION_DOWN && repeatCount == 0) direction else ""
  }
}
