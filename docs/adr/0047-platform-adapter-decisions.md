---
status: accepted
---

# Platform adapter and browser engine decisions

Decisions forced by Tauri, Android, WebKitGTK, WebView2, and browser engines, recovered from code comments under ADR 0045. Each one names the code it governs.

## Decisions

### Tauri file drops are hit-tested against the container from onDragDropEvent

`useTextFileDrop` in `src/hooks/useTextFileDrop.ts` listens to Tauri's `getCurrentWebview().onDragDropEvent` on desktop and hit-tests the drop position against the container's bounding box, then reads the files by path, because the webview captures OS file drops and they never reach the DOM. Relying on HTML5 drag events alone makes file drops do nothing in the desktop app.

Governs: `src/hooks/useTextFileDrop.ts`

### User Timing marks are gated by a statically replaced build flag

`benchMarksEnabled` in `src/lib/bench-marks.ts` returns `import.meta.env.DEV || import.meta.env.VITE_PLUGIN_BENCH === "1"`, read inline at the call so Rollup replaces both values at build time. In a normal production build the expression folds to `false` and every guarded `performance.*` call is dropped, so shipped builds pay nothing; only dev builds and production builds made with `VITE_PLUGIN_BENCH=1` (the `bench:plugins` and `bench:android-lane` runners) emit marks. Reading the flag through a variable, a config object, or a dynamic key defeats the static replacement and ships the marks in every build.

Governs: `src/lib/bench-marks.ts`

### computeChecksum copies SharedArrayBuffer-backed bytes before hashing

`computeChecksum` in `src/lib/checksum.ts` passes its input through `unshared`, which copies a `Uint8Array` whose buffer is a `SharedArrayBuffer` into an owned `ArrayBuffer`. `crypto.subtle.digest` rejects views over shared memory, so hashing bytes that came from a Worker or WASM heap without the copy throws.

Governs: `src/lib/checksum.ts`

### Word Lookup rewrites Wiktionary links to absolute external URLs but leaves in-page anchors alone

cleanupBody in src/lib/dictionary/wiktionary.ts rewrites every href to an absolute Wiktionary URL opened in a new tab, except hrefs starting with '#', so footnote and reference jumps (#cite_...) keep working inside the Word Lookup dialog. Rewriting those too would send the author out to the browser for every footnote.

Governs: `src/lib/dictionary/wiktionary.ts`

### Word Lookup pins protocol-relative media URLs to Wiktionary's https origin

cleanupBody and resolveSrcset in src/lib/dictionary/wiktionary.ts resolve every src and srcset against the Wiktionary page URL, because Wiktionary serves images and pronunciation audio with protocol-relative URLs (//thumb.wikimedia.org/...). Those would resolve against the app's origin, tauri://localhost on desktop, and never load. Removing the rewrite breaks every image and audio clip in Word Lookup on desktop.

Governs: `src/lib/dictionary/wiktionary.ts`

### A Canvas Label's bend path puts the quadratic control point twice the bend off the chord and applies no rotation

labelBendPath in src/lib/label-layout.ts draws the Label baseline as one quadratic SVG path in the Label box's own coordinates, with no rotation because the node is turned by CSS. A quadratic reaches only half way to its control point, so the control sits at twice the bend for the apex to land bend units above the chord; bendFromPoint inverts this. Placing the control at the bend, or rotating the path, would draw half the bend or double-rotate the text.

Governs: `src/lib/label-layout.ts`

### The CommonMark underscore rules spell out word characters as explicit ranges and refuse a preceding underscore or backslash

In src/lib/lowlight.ts the WORD constant lists ASCII plus Latin-1 and Latin Extended ranges instead of `\p{L}`, because highlight.js drops per-regex flags and a Unicode property escape would not compile as intended. The emphasis openers in UNDERSCORE_RULES also refuse a preceding `_` (CommonMark reads `__` as one delimiter run) and a preceding backslash (which escapes the underscore). Narrowing the ranges makes Spanish words with accents open emphasis intraword; dropping the lookbehinds mis-highlights `__` runs and escaped underscores.

Governs: `src/lib/lowlight.ts`

### The italic underscore opener only matches when a valid closer follows on the same line

In src/lib/lowlight.ts the italic `_` rule in UNDERSCORE_RULES carries a lookahead that requires a closing `_` later on the same line. Without it, an unmatched opener such as `_x_y z` paints the rest of the Markdown block as italic.

Governs: `src/lib/lowlight.ts`

### The Markdown grammar's underscore emphasis variants are swapped for CommonMark-correct ones

src/lib/lowlight.ts wraps highlight.js's Markdown grammar with withCommonMarkUnderscores, because upstream opens emphasis on any `_` and paints everything after `snake_case` as italic. CommonMark never lets an intraword underscore open or close emphasis, so the two underscore variants are replaced by rules keyed on their upstream regex source; the `*` variants stay because CommonMark allows `*` intraword. Removing the wrapper brings back italic bleed in code-like prose.

Governs: `src/lib/lowlight.ts`

### A file-manager copy is recognized by WebKitGTK's single empty text/uri-list

src/lib/pasted-image.ts isCopiedFile detects a file copied in a file manager by the exact shape WebKitGTK gives it: one `text/uri-list` type with empty data. The page cannot read the file itself, so the desktop app reads it through the clipboard adapter instead. Loosening the check claims ordinary link pastes.

Governs: `src/lib/pasted-image.ts`

### A picture copied on WebKitGTK is captured through a hidden contenteditable sink focused during the paste event

src/lib/pasted-image.ts captureNativePaste focuses an offscreen contenteditable while the paste event is still dispatching, because WebKitGTK hands a copied picture to the page only through a native paste into an editable element, as an `<img src="blob:...">`. The default action then fills the sink and the blob is read back. Focusing it after dispatch, or reading clipboardData instead, yields no image on Linux desktop.

Governs: `src/lib/pasted-image.ts`

### captureNativePaste waits for the sink mutation, not a fixed settle delay

In src/lib/pasted-image.ts waitForPastedImage observes the hidden sink with a MutationObserver and resolves when an `<img>` with a `src` appears; the 1000 ms timer is only the fallback for a paste that brings no image. A fixed 50 ms settle (the delay ProseMirror's capturePaste uses) lost images whose native paste landed late and charged every fast paste 50 ms. Settling null on the first non-image mutation instead would reintroduce the loss when a browser inserts content in stages, so the no-image path pays the fallback. Removing the observer brings back both failure modes.

Governs: `src/lib/pasted-image.ts`

### claimPastedImage decides synchronously inside the paste event, and editors with their own native paste capture pass capture false

src/lib/pasted-image.ts claimPastedImage must decide during the paste event whether to call preventDefault, so it returns null synchronously when there is no image and a promise otherwise. Editors whose paste handling already captures native pastes (ProseMirror's capturePaste) pass `capture: false` so two sinks do not race for the same paste. Making the decision async lets the browser's default paste run first.

Governs: `src/lib/pasted-image.ts`

### A copied file is claimed with preventDefault before its bytes are read

In src/lib/pasted-image.ts claimPastedImage calls preventDefault on a file-manager copy before asynchronously reading it through the clipboard adapter, because otherwise WebKit pastes a `file://` link the page cannot load. Moving preventDefault after the read inserts a broken link.

Governs: `src/lib/pasted-image.ts`

### getDeepLinkBootstrap settles with the plugin call, not a fixed timeout race

`StartupRedirect` awaits `getDeepLinkBootstrap()` directly (#1139). The bridge in `src/features/deep-link/bridge.ts` resolves null when `getCurrent` reports no cold link and rejects with the plugin error when a plugin call fails, while still settling its transport state and draining buffered warm batches on that failure, so a failed bootstrap continues startup at the saved path instead of wedging the queue. Racing the call against a fixed 3000 ms timeout lost cold links on slow devices; bringing the race back reintroduces the loss.

Governs: `src/features/deep-link/bridge.ts`, `src/components/StartupRedirect.tsx`

### isIOS treats a Mac platform with more than one touch point as an iPad

src/lib/platform/detect.ts isIOS checks navigator.maxTouchPoints when the platform reports a Mac, because an iPad requesting desktop sites reports `MacIntel`. Dropping the touch check classifies those iPads as macOS.

Governs: `src/lib/platform/detect.ts`

### setWindowFullscreen fills the screen with the native window on desktop and hides the system bars on Android

src/lib/platform/index.ts setWindowFullscreen serves a Frame's full screen request: on desktop it calls the Tauri window's setFullscreen because the sandboxed Frame cannot use the Fullscreen API, and elsewhere it calls setSystemBarsHidden, which hides Android's system bars (#950) and is a no-op on web. Routing Android through the Fullscreen API leaves the bars visible.

Governs: `src/lib/platform/index.ts`

### The resource usage event name in onResourceUsageSummary mirrors SUMMARY_EVENT in Rust

src/lib/platform/index.ts onResourceUsageSummary listens for `resource-usage://changed`, the value of SUMMARY_EVENT in src-tauri/src/resource_usage/mod.rs. The two strings are coupled by hand; renaming one silently stops the tray Resource Usage updates.

Governs: `src/lib/platform/index.ts`

### The page color is sent to the desktop shell so the next launch opens on it, and a failure is only logged

src/lib/platform/index.ts setWindowBackground records the painted color with the `set_window_background` command so the next desktop launch shows the window on that color instead of a white frame (#624). A failure only costs that first frame, so it is logged and swallowed rather than breaking the theme change. Letting it throw would fail theme switches over a cosmetic launch detail.

Governs: `src/lib/platform/index.ts`

### Backup Directory command rejections are wrapped in an Error carrying the bare string

src/lib/platform/index.ts invokeBackupCommand wraps a rejection in an Error because Tauri commands reject with a bare string and callers match on error.message, for example against BACKUP_DIRECTORY_NOT_APPROVED. Removing the wrap makes those message checks fail.

Governs: `src/lib/platform/index.ts`

### Notification deadlines past setTimeout's maximum delay are re-armed in steps

src/lib/platform/notification-deadlines.ts arm steps any deadline further away than MAX_TIMER_DELAY_MS (2^31 - 1 ms, about 24.8 days) by re-arming after that delay, because setTimeout fires at once for a larger delay. Passing the raw remaining time fires far-future System Notifications immediately.

Governs: `src/lib/platform/notification-deadlines.ts`

### Android system bars are hidden through MainActivity's window.MaibukSystemBars bridge

src/lib/platform/system-bars.ts setSystemBarsHidden calls `window.MaibukSystemBars`, which MainActivity exposes, because Android's WebView never hides the status and navigation bars for the Fullscreen API: wry answers onShowCustomView by cancelling it (#950). Desktop and web have no bridge and the call is a no-op.

Governs: `src/lib/platform/system-bars.ts`

### IS_WEB lives in the leaf module src/lib/platform/target.ts

src/lib/platform/target.ts holds IS_WEB, the Vite-replaced build target constant, in a module with no imports so code that must not pull in the platform factories, such as the shortcut runtime, can read it. Moving it into src/lib/platform/index.ts drags the factory imports into those bundles.

Governs: `src/lib/platform/target.ts`

### The Tauri recognizer host tracks whether a start is active and whether the runner already ended on its own

src/lib/platform/tauri/dictation.ts createTauriRecognizerHost keeps `active` (a start completed and no stop consumed it) and `ended` (the runner stopped by itself after a lost mic or engine error, so its `stopped` message already arrived). stop() waits for a `stopped` message only when neither applies; without the flags a stop before start, after a failed start, or after a self-ended runner waits forever.

Governs: `src/lib/platform/tauri/dictation.ts`

### stop() waits for the runner's stopped message after the dictation_stop command resolves

src/lib/platform/tauri/dictation.ts stop() waits for the channel's `stopped` message, because channel messages can arrive after the command resolves and Rust sends `stopped` only after the last final result. Returning when the command resolves drops trailing final transcripts.

Governs: `src/lib/platform/tauri/dictation.ts`

### Notification ids are a 31-bit positive FNV-1a hash of the tag

`notificationId` in `src/lib/platform/tauri/system-notifications.ts` turns a tag into the numeric id the notification plugin requires by FNV-1a hashing it and masking to a positive 31-bit integer, the plugin's id limit, never 0. Two tags with the same id replace each other's notification, so a weaker hash makes collisions common, and a value outside 31 bits is rejected by the plugin.

Governs: `src/lib/platform/tauri/system-notifications.ts`

### A tag whose hash is taken gets the next free id, so no Plugin can reach another's notification

`idFor` in `src/lib/platform/tauri/system-notifications.ts` probes past an id already held by a different tag in `tagsById` instead of reusing the raw hash. Since each Plugin chooses its own tags, reusing a colliding id would let one Plugin replace or cancel another Plugin's System Notification.

Governs: `src/lib/platform/tauri/system-notifications.ts`

### Android scheduled notification tags persist in localStorage so a later run can cancel them

`SCHEDULED_KEY` in `src/lib/platform/tauri/system-notifications.ts` records each Android-scheduled tag and deadline in localStorage, because the OS holds those notifications across restarts while `tagsById` only covers the current run. `cancelAll` reads both, so a Plugin disabled after a restart still has its pending notifications withdrawn (ADR 0042). Keeping the record only in memory leaves those notifications firing for a disabled Plugin.

Governs: `src/lib/platform/tauri/system-notifications.ts`

### Android notification ids map back to tags through a persisted table of the newest 200

The Android tap event names no notification, so `IDS_KEY` and `rememberId` in `src/lib/platform/tauri/system-notifications.ts` keep which tag each id was sent under in localStorage, capped at the newest 200, and `takeAndroidTap` resolves the id MainActivity hands over through it, possibly in a later run. Keeping it in memory only would drop taps on notifications sent before a restart.

Governs: `src/lib/platform/tauri/system-notifications.ts`

### Withdrawing a System Notification tolerates cancel and removeActive failing on desktop

`withdraw` in `src/lib/platform/tauri/system-notifications.ts` calls the notification plugin's `cancel` (pending, scheduled ones, which only Android has) and `removeActive` (shown ones) each inside its own try/catch, because both reject on desktop platforms that do not support them. Letting either rejection propagate would make every `cancel` and `cancelAll` fail on desktop and skip `forgetScheduled`.

Governs: `src/lib/platform/tauri/system-notifications.ts`

### An Android tap is not taken from the bridge until a click handler is subscribed

`takeAndroidTap` in `src/lib/platform/tauri/system-notifications.ts` returns before calling the bridge's `take()` when no handler is registered, because `take()` consumes the tapped id. Taking it earlier, for example at a cold start before the Plugin page subscribes, would drop the tap and the author would not land on the sending Plugin's page.

Governs: `src/lib/platform/tauri/system-notifications.ts`

### Android notification taps are read from MainActivity's bridge on start, on its event, and on return to the app

On Android the notification plugin's tap event names no notification, so `listenForClicks` in `src/lib/platform/tauri/system-notifications.ts` reads the tapped id from MainActivity's `window.MaibukNotificationTaps` bridge at three moments: once in a microtask for a cold-start tap that is already waiting, on the `maibuk:notification-tap` window event for a warm tap, and on `visibilitychange` to visible to cover a missed signal. Dropping any of these loses taps in that case.

Governs: `src/lib/platform/tauri/system-notifications.ts`

### Notification permission reads window.Notification.permission before the plugin's boolean check

`tauriSystemNotifications.permission` in `src/lib/platform/tauri/system-notifications.ts` reads the notification plugin's `window.Notification` shim first, because the plugin's own `isPermissionGranted` returns only a boolean and cannot report `denied`. Using only `isPermissionGranted` would report a refused permission as `default`, and the host would keep asking an author who already said no.

Governs: `src/lib/platform/tauri/system-notifications.ts`

### Update errors are classified by matching tauri-plugin-updater 2.10.1 message strings in a fixed order

`tauri-plugin-updater` rejects with its error's Display string only, so `classifyUpdateError` in `src/lib/platform/tauri/updater.ts` maps failures to an `UpdateFailureReason` through `ERROR_RULES`, regex patterns for messages that version 2.10.1 and the crates it wraps really produce, with the updater test citing each source. First match wins, so the 404/410 rule sits before the generic download-failure rule. Bumping the plugin without rechecking the messages, or reordering the rules, sends authors the wrong localized failure.

Governs: `src/lib/platform/tauri/updater.ts`

### A file manager's copied image is read through the native clipboard adapter, not the page

`ClipboardAdapter.readCopiedImageFile` in `src/lib/platform/types.ts` exists because WebKitGTK hands the page only an empty `text/uri-list` when a file manager copies an image file, so the webview cannot read it from the paste event. The desktop adapter reads the file the OS clipboard names, with a size cap; the web adapter returns null because browsers put a copied file in the paste event itself. Removing it breaks pasting a copied image file on Linux desktop.

Governs: `src/lib/platform/types.ts`

### Android picker results are opaque URIs, so no display name or extension is derived from them

Android document pickers return `content://` (or `file://`) URIs rather than slash-separated filesystem paths, so `displayNameFromPath` and `extensionFromPath` in `src/lib/platform/uri.ts` return the caller's fallback for them instead of splitting the URI tail. `isContentUri` is the guard. Deriving a name or extension from the tail would show the author an opaque document id as a file name and pick the wrong file type.

Governs: `src/lib/platform/uri.ts`

### Cache API downloads are complete only when the completion marker, written last, is present

Downloaded files on the web, including Dictation Models in `src/lib/platform/web/dictation/cache-model-files.ts` and the generic `webDownloadedFiles` in `src/lib/platform/web/downloaded-files.ts`, live in the Cache API as one entry per file plus a completion marker that is written after every file. A reader such as `readModelFiles` treats a set as installed only when the marker is present and every file has its catalog size. Writing the marker earlier, or loading without checking it, lets an interrupted download pass as a complete install.

Governs: `src/lib/platform/web/dictation/cache-model-files.ts`, `src/lib/platform/web/downloaded-files.ts`

### Vite worker and asset imports use relative specifiers

The capture worklet import in `src/lib/platform/web/dictation/host.ts` (`./capture-worklet.ts?worker&url`) and the `new URL("./worker.ts", import.meta.url)` Worker use relative specifiers because Vite only detects and bundles worker and asset references written that way. Rewriting them with the `@/` alias makes Vite skip them, and the built app cannot load the worklet or Worker.

Governs: `src/lib/platform/web/dictation/host.ts`

### The Moonshine Emscripten glue loads from its own ?url asset and is passed as mainScriptUrlOrBlob

Moonshine's own `SttWorkerHost` does not survive a Vite build: its worker is copied raw, its base URL is inlined as a data: URL, and its pthread spawn is rewritten. `createMoonshineEngine` in `src/lib/platform/web/dictation/moonshine-engine.ts` therefore imports the `moonshine.mjs` glue from its own `?url` asset and hands that URL to Emscripten as `mainScriptUrlOrBlob`, so pthread workers load the same file. Dropping `mainScriptUrlOrBlob` or loading the glue another way breaks pthread startup in the built app.

Governs: `src/lib/platform/web/dictation/moonshine-engine.ts`

### The Moonshine JS stream updateInterval matches the catalog transcription_interval of 0.2 s

The Moonshine JS stream gates transcription passes on its own `updateInterval`, separate from the core's `transcription_interval` set in `src/features/dictation/catalog.json`. `createMoonshineEngine` in `src/lib/platform/web/dictation/moonshine-engine.ts` sets `updateInterval: 0.2` to match the catalog's 0.2 s, which is what gets first words on screen in about 0.6 s. Raising either value alone delays partial results.

Governs: `src/lib/platform/web/dictation/moonshine-engine.ts`

### Web adapters read a picker error's name structurally, not through instanceof Error

src/lib/platform/web/file-grants.ts and src/lib/platform/web/file-save.ts classify File System Access picker failures through `errorName`, which reads `name` from any object. A DOMException is not an Error in every browser, so an `instanceof Error` check would miss AbortError, NotAllowedError, and SecurityError, turning a cancelled pick into a thrown failure.

Governs: `src/lib/platform/web/file-grants.ts`, `src/lib/platform/web/file-save.ts`

### The web adapter closes a tagged notification before showing its replacement

`showNow` in src/lib/platform/web/system-notifications.ts closes and forgets the `Notification` held in `showing` for a tag before constructing a new one with that tag. The browser would replace it on screen anyway, but the page would lose its handle to the old one, so `cancel` and `cancelAll` could no longer withdraw it.

Governs: `src/lib/platform/web/system-notifications.ts`

### The Spell Check Worker imports hunspell-asm through its CommonJS entry

src/lib/spellcheck/spellcheck.worker.ts imports loadModule from hunspell-asm/dist/cjs/index.js, declared in src/lib/spellcheck/hunspell-asm.d.ts. The package's ESM entry passes the bundled runtime namespace to getModuleLoader, which calls it, and under Vite that namespace object is not callable. The CommonJS entry keeps the runtime callable and still resolves the browser build; switching back to the bare hunspell-asm import breaks dictionary loading.

Governs: `src/lib/spellcheck/hunspell-asm.d.ts`

### Bundled Hunspell dictionaries are referenced with new URL(..., import.meta.url) so Vite emits them

DICTIONARY_URLS in src/lib/spellcheck/SpellCheckService.ts builds each dictionary URL with new URL(path, import.meta.url). Vite recognizes exactly that form and copies the node_modules dictionary-en and dictionary-es files into the build as assets; computing the path another way leaves them out of the build and the bundled dictionaries fail to load.

Governs: `src/lib/spellcheck/SpellCheckService.ts`

### An idle Spell Check Worker is stopped after SPELLCHECK_IDLE_STOP_MS and restarted on demand

SpellCheckService in src/lib/spellcheck/SpellCheckService.ts terminates its Worker after SPELLCHECK_IDLE_STOP_MS without requests, because a running Worker holds the dictionary in WASM memory (86 MB peak for Spanish). The next check starts a fresh Worker with the same language and replays the words added this session; dropping the timer keeps that memory resident for the whole session.

Governs: `src/lib/spellcheck/SpellCheckService.ts`

### Spell Check requests re-check the language after ensureWorker because a missing dictionary clears it

In SpellCheckService (src/lib/spellcheck/SpellCheckService.ts), ensureWorker sets lang to null when loadDictionary returns null. check and suggest therefore test lang again after awaiting it; removing that apparently duplicate check calls dictionaryScript and request with a null language.

Governs: `src/lib/spellcheck/SpellCheckService.ts`

### Spell Check sends NFC-normalized words to the Worker and returns the caller's original strings

SpellCheckService.check in src/lib/spellcheck/SpellCheckService.ts normalizes words to NFC and deduplicates them before sending, because the Hunspell dictionaries are NFC, then maps results back onto the caller's own strings. Sending raw text flags words with decomposed accents as misspelled, and returning normalized strings breaks the caller's matching against document text.

Governs: `src/lib/spellcheck/SpellCheckService.ts`

### Destroying the Spell Check service resolves every pending request with null

SpellCheckService.destroy in src/lib/spellcheck/SpellCheckService.ts resolves all pending requests with null after terminating the Worker. A terminated Worker never replies, so without this check and suggest calls in flight hang forever.

Governs: `src/lib/spellcheck/SpellCheckService.ts`

### The data-booting marker suppresses body transitions until two frames after React's first render

index.html sets data-booting on the html element, and its CSS rule html[data-booting] body{transition:none!important} stops the startup screen's first paint from animating its background. endBooting in src/lib/startup-screen.ts removes the marker inside two nested requestAnimationFrame calls so the first React frame also paints without a transition. Removing it earlier makes the boot animate a theme fade; never removing it disables theme switch transitions.

Governs: `src/lib/startup-screen.ts`

### The first LoadingScreen resumes the inline startup logo entrance instead of restarting it

captureStartupScreen in src/lib/startup-screen.ts reads the inline #startup-screen logo animation's currentTime when React takes over, and startupEntranceDelay turns it into a negative CSS animation delay for the first LoadingScreen. Without it the logo pops back to the start of its entrance when React replaces the inline screen.

Governs: `src/lib/startup-screen.ts`

### A startup capture expires after CAPTURE_STALE_MS so only the immediate first screen resumes it

CAPTURE_STALE_MS in src/lib/startup-screen.ts bounds how long a captured logo entrance can be resumed. When the app boots into /embed no LoadingScreen follows, and without the bound a much later LoadingScreen would start with a large negative delay and skip its entrance.

Governs: `src/lib/startup-screen.ts`

### captureStartupScreen tolerates engines without the Web Animations API by treating the entrance as finished

captureStartupScreen in src/lib/startup-screen.ts calls getAnimations through optional chaining and falls back to FINISHED_ENTRANCE_MS when no currentTime is reported. jsdom and engines without the Web Animations API return nothing; removing the guard throws at boot in those engines and in tests.

Governs: `src/lib/startup-screen.ts`

### The desktop app re-applies always-on-top every time the window regains focus

installAlwaysOnTopReapply in src/lib/window/alwaysOnTop.ts listens to onFocusChanged and calls setWindowAlwaysOnTop(true) whenever the window gains focus with the alwaysOnTop setting on. The OS window manager drops the keep-above hint across a hide and show cycle (close to tray and restore), and the AppSettingsProvider effect that applies the setting does not re-run because the stored value never changes. Without the re-apply the window silently stops staying on top while the toolbar still shows it enabled.

Governs: `src/lib/window/alwaysOnTop.ts`

### Android Back falls back to the route's parent when the WebView reports no history

registerBackUpNavigator and parentRouteOf in src/lib/window/androidBack.ts let the Back handler navigate to the parent route when canGoBack is false. Chromium marks history entries created without user activation as skippable, so after a startup route restore the WebView reports canGoBack:false on a deep route. Without the parent fallback, Back exits the app from inside a Book or Note.

Governs: `src/lib/window/androidBack.ts`

### Android exits through the exit_app command that finishes the activity, with plugin-process exit as fallback

installAndroidBackHandler in src/lib/window/androidBack.ts invokes the exit_app command (src-tauri/src/android_exit.rs) to finish the Android activity, and only calls exit from @tauri-apps/plugin-process when that fails. std::process::exit can abort during EGL teardown on Android, so calling plugin-process exit directly can crash on Back at the root.

Governs: `src/lib/window/androidBack.ts`

### One window close handler, installed at startup, decides between hide-to-tray and the shutdown routine

installWindowCloseHandler in src/lib/window/closeHandler.ts is the only onCloseRequested listener and is installed at app startup, independent of metrics initialization. It always prevents the default close, hides the window when closeToTray is on, and otherwise runs runShutdown("exit"). Tying it to metrics setup breaks close-to-tray on a fresh launch or with metrics disabled, and a second listener would race the shutdown.

Governs: `src/lib/window/closeHandler.ts`

### The shutdown exit step calls plugin-process exit directly, never destroying the window first

The exit step of defaultSteps in src/lib/window/shutdown.ts calls exit(0) from @tauri-apps/plugin-process, which terminates cleanly even with the tray icon present. Destroying the window first tears down the webview context before exit can run, leaving the process alive.

Governs: `src/lib/window/shutdown.ts`

### runShutdown is the single exit path and runs its steps in a fixed order with mode-dependent Flush failure handling

runShutdown in src/lib/window/shutdown.ts serves window close, Restart now, and Restart to update. It leaves the Tutorial Library first so the Flush lands in the author's Library, Flushes the open Edit Session, waits a bounded time for Backup and Sync, Flushes metrics, then exits, restarts, or installs. On exit a failed Flush is logged so the window can still close; on restart and install it throws so the author keeps the editor that still holds the text. Reordering or unifying the failure policy loses writing.

Governs: `src/lib/window/shutdown.ts`

### Tray labels keep a {value} placeholder for Rust to fill after i18next interpolation

buildTrayLabels in src/lib/window/trayMenu.ts passes VALUE ({ value: "{value}" }) to i18next so {{value}} in the translation becomes a literal {value}, which the Rust tray fills with live numbers. Without it i18next interpolates an empty string and the tray loses its figures.

Governs: `src/lib/window/trayMenu.ts`

### The frontend pushes tray language, Resource Usage, and Backup Directory to Rust in a serialized queue

installTrayMenu in src/lib/window/trayMenu.ts sends the tray config at startup and on every relevant settings or language change, because Rust cannot read the settings store. Sends are chained on one promise so the last state wins, and a failed send is caught so the tray keeps its previous state without surfacing an error. Sending in parallel can leave the tray showing an older language or directory.

Governs: `src/lib/window/trayMenu.ts`

### baseLanguage rejects any tag whose language part is not 2 to 8 ASCII letters

baseLanguage in src/lib/writing-language.ts lowercases the part before the first - or _ and returns null unless it matches ^[a-z]{2,8}$. Writing language tags come from imported EPUBs and sync, so they are untrusted; passing a malformed value through would reach dictionary lookup and Spell Check Worker loading.

Governs: `src/lib/writing-language.ts`

### The editor's Tauri clipboard read skips readImage on Android

In src/components/editor/clipboard.ts, readViaTauri and readClipboardImageDataUrl call the clipboard-manager readImage only when IS_ANDROID is false. The plugin's image APIs are not implemented on Android and calling them only produces errors. Removing the guard adds noise on every paste and never yields an image.

Governs: `src/components/editor/clipboard.ts`

### WebLibraryGate reaches the web database adapter only through dynamic imports

openAuthorLibrary in src/components/library/WebLibraryGate.tsx imports @/lib/db and @/lib/platform/web/database with dynamic import(). The web adapter is the only reader of the old IndexedDB copy, and a static import would pull web-only modules into the desktop and Android bundles.

Governs: `src/components/library/WebLibraryGate.tsx`

### The deep-link bridge tests settle deferred promises by hand

In src/test/unit/features/deep-link/bridge.test.ts, deferred returns a promise the test resolves or rejects by hand. Settling by hand keeps the bridge pending state exact at each assertion instead of racing timers, so a pending-state check cannot pass or flake on a timer tick. Replacing it with timed delays makes the bridge tests timing-sensitive.

Governs: `src/test/unit/features/deep-link/bridge.test.ts`

### The dev window icon stays no larger than 128px for X11

The dev build identity in src/test/unit/dev-build-identity.test.ts pins src-tauri/icons-dev/icon.png as the first PNG for the dev window and keeps it no larger than 128px, small enough for X11 to carry. GDK drops a _NET_WM_ICON larger than the X request size, so a 512px icon leaves the panel drawing no window icon. Enlarging the PNG past 128px breaks the dev window icon on X11 even where other platforms still show it.

Governs: `src-tauri/icons-dev/icon.png`
