package com.massick.maibuk

import android.webkit.JavascriptInterface

/**
 * Turns WebView debugging on and off for this run (ADR 0091). The page calls
 * `window.MaibukWebViewDebugging.setEnabled`; nothing is persisted, so
 * debugging is off again after every restart.
 */
class WebViewDebugging(private val apply: (Boolean) -> Unit) {
  @Volatile private var enabled = false

  @JavascriptInterface
  fun setEnabled(enabled: Boolean) {
    this.enabled = enabled
    apply(enabled)
  }

  @JavascriptInterface
  fun isEnabled(): Boolean = enabled
}
