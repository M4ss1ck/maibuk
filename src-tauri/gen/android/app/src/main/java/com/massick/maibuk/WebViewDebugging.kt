package com.massick.maibuk

import android.webkit.JavascriptInterface

/**
 * Turns WebView debugging on and off for this run (ADR 0091). The page calls
 * `window.MaibukWebViewDebugging.setEnabled`; nothing is persisted, so
 * debugging is off again after every process restart. The WebView flag is
 * process-wide, so the state is too: a WebView created again in the same
 * process still reports what the flag really is.
 */
class WebViewDebugging(private val apply: (Boolean) -> Unit) {
  @JavascriptInterface
  fun setEnabled(enabled: Boolean) {
    processEnabled = enabled
    apply(enabled)
  }

  @JavascriptInterface
  fun isEnabled(): Boolean = processEnabled

  companion object {
    @Volatile private var processEnabled = false

    internal fun resetForTest() {
      processEnabled = false
    }
  }
}
