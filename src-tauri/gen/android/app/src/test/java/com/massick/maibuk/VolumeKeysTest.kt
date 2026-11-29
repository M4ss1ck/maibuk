package com.massick.maibuk

import android.view.KeyEvent
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class VolumeKeysTest {
  private val down = KeyEvent.ACTION_DOWN
  private val up = KeyEvent.ACTION_UP

  @Test
  fun unclaimedKeysChangeTheVolume() {
    val keys = VolumeKeys()
    assertNull(keys.intercept(KeyEvent.KEYCODE_VOLUME_UP, down, 0))
    assertNull(keys.intercept(KeyEvent.KEYCODE_VOLUME_DOWN, down, 0))
  }

  @Test
  fun claimedKeysReachThePageOncePerPress() {
    val keys = VolumeKeys()
    keys.setClaimed(true)
    assertEquals("up", keys.intercept(KeyEvent.KEYCODE_VOLUME_UP, down, 0))
    assertEquals("down", keys.intercept(KeyEvent.KEYCODE_VOLUME_DOWN, down, 0))
    // The release and a held key's repeats are consumed without a second turn.
    assertEquals("", keys.intercept(KeyEvent.KEYCODE_VOLUME_DOWN, up, 0))
    assertEquals("", keys.intercept(KeyEvent.KEYCODE_VOLUME_DOWN, down, 3))
  }

  @Test
  fun otherKeysAreNeverClaimed() {
    val keys = VolumeKeys()
    keys.setClaimed(true)
    assertNull(keys.intercept(KeyEvent.KEYCODE_VOLUME_MUTE, down, 0))
    assertNull(keys.intercept(KeyEvent.KEYCODE_BACK, down, 0))
  }

  @Test
  fun releasingGivesTheKeysBack() {
    val keys = VolumeKeys()
    keys.setClaimed(true)
    keys.setClaimed(false)
    assertNull(keys.intercept(KeyEvent.KEYCODE_VOLUME_UP, down, 0))
  }

  @Test
  fun aPausedAppChangesTheVolumeAndResumingClaimsAgain() {
    val keys = VolumeKeys()
    keys.setClaimed(true)
    keys.setResumed(false)
    assertNull(keys.intercept(KeyEvent.KEYCODE_VOLUME_UP, down, 0))
    keys.setResumed(true)
    assertEquals("up", keys.intercept(KeyEvent.KEYCODE_VOLUME_UP, down, 0))
  }
}
