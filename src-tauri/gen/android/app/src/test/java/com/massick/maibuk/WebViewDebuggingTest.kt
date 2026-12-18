package com.massick.maibuk

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WebViewDebuggingTest {
  @Test
  fun startsOff() {
    val calls = mutableListOf<Boolean>()
    val debugging = WebViewDebugging { calls.add(it) }

    assertFalse(debugging.isEnabled())
    assertTrue(calls.isEmpty())
  }

  @Test
  fun turnsOnAndReportsTheLastValue() {
    val calls = mutableListOf<Boolean>()
    val debugging = WebViewDebugging { calls.add(it) }

    debugging.setEnabled(true)
    assertTrue(debugging.isEnabled())
    assertEquals(listOf(true), calls)

    debugging.setEnabled(false)
    assertFalse(debugging.isEnabled())
    assertEquals(listOf(true, false), calls)
  }
}
