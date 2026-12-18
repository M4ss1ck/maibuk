package com.massick.maibuk

import android.app.Activity
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Process
import android.util.Log
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import com.jakewharton.processphoenix.ProcessPhoenix
import androidx.activity.enableEdgeToEdge
import androidx.core.graphics.Insets
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  // Set once a renderer death has been handled, so each death is logged and
  // acted on once even if Chromium reports it again before the restart.
  private var rendererGoneHandled = false

  // The notification plugin's tap event names no notification, and a cold-start
  // tap fires before any page listens, so the tapped id waits here until the
  // page takes it (#870).
  private val notificationTaps = NotificationTaps()

  // Each running Plugin's last activity as the page reports it, for the death record (#926).
  private val pluginActivity = PluginActivity()
  private val systemBars = SystemBars(this)
  // The volume keys a Plugin page claimed while on screen (#952).
  private val volumeKeys = VolumeKeys()
  private var webView: WebView? = null

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    rendererGoneHandled = false
    this.webView = webView
    // Added before wry loads the page, so the page sees it from the start.
    webView.addJavascriptInterface(notificationTaps, "MaibukNotificationTaps")
    webView.addJavascriptInterface(pluginActivity, "MaibukPluginActivity")
    webView.addJavascriptInterface(systemBars, "MaibukSystemBars")
    webView.addJavascriptInterface(volumeKeys, "MaibukVolumeKeys")
    webView.addJavascriptInterface(
      WebViewDebugging(
        apply = { on -> runOnUiThread { WebView.setWebContentsDebuggingEnabled(on) } },
      ),
      "MaibukWebViewDebugging",
    )
    val deathRecords = getSharedPreferences(DEATH_RECORD_PREFS, MODE_PRIVATE)
    webView.addJavascriptInterface(
      DeathRecordBridge(
        read = { deathRecords.getString(DEATH_RECORD_KEY, null) },
        clear = { deathRecords.edit().remove(DEATH_RECORD_KEY).commit() },
      ),
      "MaibukDeathRecord",
    )
    // wry calls setWebView (this callback) before it calls setWebViewClient, so
    // wrapping here would be overwritten. Posting runs after wry's synchronous
    // setup on the main thread.
    webView.post {
      if (webView.webViewClient !is RenderProcessGoneClient) {
        webView.webViewClient =
          RenderProcessGoneClient(webView.webViewClient) { view, detail ->
            handleRendererGone(view, detail)
          }
      }
    }
  }

  // Chromium kills the whole app when a renderer dies unless onRenderProcessGone
  // returns true. Returning true keeps the process alive, but the dead WebView
  // cannot be reused, so we restart the process (#518).
  //
  // recreate() is not an option: the activity teardown crashes wry's native
  // state with "FORTIFY: pthread_mutex_lock called on a destroyed mutex" on the
  // render thread, which kills the process. ProcessPhoenix kills this process
  // and relaunches the launcher activity, which builds a fresh WebView on the
  // app start route. In the background there is nothing to show, so the process
  // exits quietly instead (#924). Either way one death record is written first
  // (#926).
  private fun handleRendererGone(view: WebView, detail: RenderProcessGoneDetail) {
    if (rendererGoneHandled) return
    rendererGoneHandled = true
    Log.e("Maibuk", describeRenderProcessGone(detail.didCrash(), detail.rendererPriorityAtExit()))
    (view.parent as? ViewGroup)?.removeView(view)
    view.destroy()
    val record = DeathRecord(
      at = System.currentTimeMillis(),
      didCrash = detail.didCrash(),
      rendererPriorityAtExit = detail.rendererPriorityAtExit(),
      foreground = rendererGoneAction(lifecycle.currentState) == RendererGoneAction.Rebirth,
      plugins = pluginActivity.snapshot(),
      appVersion = runCatching {
        packageManager.getPackageInfo(packageName, 0).versionName
      }.getOrNull() ?: "",
      androidVersion = "${Build.VERSION.RELEASE} (API ${Build.VERSION.SDK_INT})",
      webViewVersion = runCatching {
        WebView.getCurrentWebViewPackage()?.versionName
      }.getOrNull() ?: "",
    )
    handleRendererDeath(
      record,
      save = {
        getSharedPreferences(DEATH_RECORD_PREFS, MODE_PRIVATE)
          .edit()
          .putString(DEATH_RECORD_KEY, it)
          .commit()
      },
      rebirth = { ProcessPhoenix.triggerRebirth(this) },
      quietExit = {
        finishAndRemoveTask()
        Process.killProcess(Process.myPid())
      },
    )
  }

  override fun dispatchKeyEvent(event: KeyEvent): Boolean {
    val direction =
      volumeKeys.intercept(event.keyCode, event.action, event.repeatCount)
        ?: return super.dispatchKeyEvent(event)
    if (direction.isNotEmpty()) {
      webView?.evaluateJavascript(
        "window.dispatchEvent(new CustomEvent('maibuk:volume-key', { detail: '$direction' }))",
        null,
      )
    }
    return true
  }

  override fun onPause() {
    super.onPause()
    // Off screen, the keys change the volume again until the app is back.
    volumeKeys.setResumed(false)
  }

  override fun onResume() {
    super.onResume()
    volumeKeys.setResumed(true)
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    // Older Android brings the bars back when a dialog or the shade takes focus.
    if (hasFocus) systemBars.reapply()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    if (notificationTaps.record(intent)) {
      webView?.evaluateJavascript(
        "window.dispatchEvent(new Event('maibuk:notification-tap'))",
        null,
      )
    }
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    notificationTaps.record(intent)

    // WebView builds before M136/M139 ignore env(safe-area-inset-*) and IME
    // resize, so inset the native content root ourselves and return a builder
    // with those same inset types zeroed to keep modern WebView from
    // double-handling them.
    val contentRoot = findViewById<View>(android.R.id.content)
    ViewCompat.setOnApplyWindowInsetsListener(contentRoot) { view, windowInsets ->
      // Hidden system bars leave no padding: Android 8 to 10 still report
      // their insets while a Frame fills the screen (#950).
      val bars = if (systemBars.isHidden) 0 else WindowInsetsCompat.Type.systemBars()
      val types =
        bars or
          WindowInsetsCompat.Type.displayCutout() or
          WindowInsetsCompat.Type.ime()
      val insets = windowInsets.getInsets(types)
      view.setPadding(insets.left, insets.top, insets.right, insets.bottom)
      WindowInsetsCompat.Builder(windowInsets)
        .setInsets(types, Insets.NONE)
        .build()
    }
    ViewCompat.requestApplyInsets(contentRoot)
  }
}

/** The id of the last notification the author tapped, for the page to take once. */
class NotificationTaps {
  @Volatile private var tapped = -1

  /** Keeps the tapped id when the intent came from a notification. */
  fun record(intent: Intent?): Boolean {
    // The notification plugin's key for the id on its tap intent.
    val id = intent?.getIntExtra("NotificationId", Int.MIN_VALUE) ?: Int.MIN_VALUE
    if (id == Int.MIN_VALUE) return false
    tapped = id
    return true
  }

  @JavascriptInterface
  fun take(): Int {
    val id = tapped
    tapped = -1
    return id
  }
}

/**
 * Hides or shows the status and navigation bars while a Frame fills the screen
 * (#950). The WebView never does it for the Fullscreen API: wry cancels
 * `onShowCustomView`. A swipe from the edge shows them for a moment.
 */
class SystemBars(private val activity: Activity) {
  @Volatile private var hidden = false

  /** Whether a Frame asked for the bars hidden; the content root pads for them otherwise. */
  val isHidden: Boolean
    get() = hidden

  @JavascriptInterface
  fun setHidden(hidden: Boolean) {
    this.hidden = hidden
    activity.runOnUiThread { apply(hidden) }
  }

  /** Hides the bars again while full screen holds, after focus comes back. */
  fun reapply() {
    if (hidden) apply(true)
  }

  private fun apply(hidden: Boolean) {
    val window = activity.window
    val controller = WindowCompat.getInsetsController(window, window.decorView)
    if (hidden) {
      controller.systemBarsBehavior =
        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      controller.hide(WindowInsetsCompat.Type.systemBars())
    } else {
      controller.show(WindowInsetsCompat.Type.systemBars())
    }
    ViewCompat.requestApplyInsets(activity.findViewById(android.R.id.content))
  }
}
