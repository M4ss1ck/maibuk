---
status: accepted
---

# E2E lanes and guards decisions

Decisions in the E2E lanes and guards (the files directly under `e2e/`, `e2e/plugins-bench/`, `e2e/conformance/`, `e2e/reader-bench/`, and `e2e/guards/`), recovered from code comments under ADR 0045. They refine ADR 0045 and sit beside the lane descriptions in `e2e/README.md` (the coverage and guards, conformance, bench, reader, and Android emulator lane sections). Numbered 0080 because 0066 to 0079 are already taken on main by this sweep and its sibling sweeps.

## Decisions

### launchAndroidApp returns the app pid and logcat path so callers can attribute a death to the app or its renderer.

In e2e/conformance/android.ts, launchAndroidApp returns the app pid and logcat file path beside the RunningApp handle. The Android death phases use the pid and logcat to tell whether the low memory killer took the app or its WebView renderer. Removing either field breaks that attribution and turns a renderer death into an unmeasured result.

Governs: `e2e/conformance/android.ts`

### Android launch stop unpipes logcat before terminating the capture

In the stop method returned by launchAndroidApp in e2e/conformance/android.ts, logcat output is unpiped from the log file before the capture process receives SIGTERM. Logcat can flush after SIGTERM, and writing to the ended file raises an unhandled error that crashes the conformance lane. Reversing the order reintroduces that crash when a death phase keeps the lane running past the main phase stop.

Governs: `e2e/conformance/android.ts`

### The Android renderer kill matches the truncated sandbox process name and uses su

In e2e/conformance/android.ts, backgroundAndKillRenderer matches process names containing :sandbox rather than :sandboxed_process because API 26 ps truncates names at 27 characters, as in com.android.webview:sandboxe. It kills with su rather than adb root because adb root restarts adbd, and it assumes Maibuk is the only WebView app running on the lane AVDs so every sandbox process is its renderer. Matching the fuller name finds nothing on API 26 and adb root disrupts the device mid run.

Governs: `e2e/conformance/android.ts`

### The renderer kill waits for the Activity to stop being resumed first

In e2e/conformance/android.ts, backgroundAndKillRenderer sends KEYCODE_HOME and then polls `dumpsys activity activities` every 100 ms until Maibuk's Activity is no longer the resumed one, up to 5000 ms. Tearing the renderer down while the Activity is still resumed races the framework bringing it back, so the death phase could measure a restart instead of the death it meant to create, and a fixed wait is a race in both directions: too short on a slow device, wasted on a fast one. On timeout it throws without killing the renderer, so a device that never left resumed is reported instead of measuring a restart.

Governs: `e2e/conformance/android.ts`

### The conformance collector port stays fixed at the reporter contract value 8787

CONFORMANCE_COLLECTOR_PORT in e2e/conformance/collector.ts mirrors CONFORMANCE_COLLECTOR_BASE_URL in src/features/plugins/conformance/reporter.ts and the collector origin in src/test/support/plugin-conformance/csp.ts, all at 8787. The in-page reporter posts to that fixed origin and Android port forwarding forwards the same port. Changing the collector port alone leaves the reporter posting to a port nobody listens on and the lane measures nothing.

Governs: `e2e/conformance/collector.ts`

### A conformance launch plan lasts until the next collector reset

ConformanceCollector.setPlan in e2e/conformance/collector.ts sets the plan every launch answers with until reset restores the initial collector state, whose plan is all. The main and death phases call reset before setPlan so a previous phase plan cannot leak into the next launch. Preserving the plan across reset makes the next phase run the previous phase checks, such as T8 in the Android main phase.

Governs: `e2e/conformance/collector.ts`

### WebSocket upgrades fold into the conformance reducer so they count as leaks

In startConformanceCollector in e2e/conformance/collector.ts, a WebSocket upgrade is folded through applyCollectorRequest in onUpgrade because an upgrade reaches no request handler. The reducer counts it as a leak and the lane warns, so a sandboxed Plugin cannot open a WebSocket uncounted. Ignoring the upgrade or only destroying the socket drops that leak from the report.

Governs: `e2e/conformance/collector.ts`

### WebKitGTK package probes run newest first

WEBKITGTK_PACKAGES in e2e/conformance/linux.ts lists webkit2gtk-4.1 before webkit2gtk-4.0 and webkitgtkVersion returns the first pkg-config success. The order prefers the newest installed WebKitGTK for the version the stack records and the lane builds against. Reversing the order silently measures the older WebKitGTK on hosts that have both.

Governs: `e2e/conformance/linux.ts`

### buildLinuxApp parameterises env, profile, and config override so the bench reuses the conformance build

In e2e/conformance/linux.ts, buildLinuxApp options let the Plugins bench WebKitGTK lane reuse this exact build instead of copying it. The env option replaces the frontend flags, release picks the profile and binary path, and configOverride supplies the config writer so the bench gets its own identifier. The separate identifier keeps the bench from touching the conformance install or the author install, and copying the build would let flags and config drift between lanes.

Governs: `e2e/conformance/linux.ts`

### launchLinuxApp env overrides give bench launches an isolated HOME and XDG home

In e2e/conformance/linux.ts, the binary and env options of launchLinuxApp let the Plugins bench give each launch its own temporary HOME and XDG dirs. Every bench launch is then a fresh device and the author real Library is never touched, while the conformance lane defaults to the inherited environment. Launching the bench with the inherited environment points it at the author Library.

Governs: `e2e/conformance/linux.ts`

### The foreground death timeout covers the blame window, renderer kill allocation, and ProcessPhoenix rebirth

T8_DEATH_TIMEOUT_MS in e2e/conformance/run-plugins.ts is 180000 because the wait covers the blame window the app waits out first, then the allocation until the system kills the renderer, then the ProcessPhoenix rebirth that posts the launch report. A shorter timeout reports the reborn app missing before it can post. That turns a recovery pass into an unmeasured or failed result.

Governs: `e2e/conformance/run-plugins.ts`

### The foreground death phase retries only when the low memory killer took the app

T8_ATTEMPTS in e2e/conformance/run-plugins.ts allows 3 foreground death attempts because the low memory killer picks between the app and its renderer in the foreground. When it takes the app, nothing restarts the app and the attempt measured no renderer death, so it is retried. A real recovery miss, where the renderer died and the app did not come back, is never retried, and retrying it would hide a recovery failure behind repeated attempts.

Governs: `e2e/conformance/run-plugins.ts`

### Android main phase excludes T8 because the foreground death phase owns it

In measurePlatform in e2e/conformance/run-plugins.ts, Android sets the no-t8 plan for the main phase while Linux keeps the default all plan. T8 kills the renderer in the foreground under the native Worker, so the foreground death phase owns T8 under t8-only and attributes the death. Running T8 in the Android main phase kills the renderer mid run without that attribution.

Governs: `e2e/conformance/run-plugins.ts`

### The recorded engine version is the WebKitGTK or System WebView version, never the app version

In measurePlatform in e2e/conformance/run-plugins.ts, mergeRunEngine records the WebKitGTK version on Linux or the System WebView versionName on Android, never the app version. The name and userAgent come from the first progress or result that carried one, so an Android run that died before result still records the WebView it ran in. Recording the app version makes stack comparisons track the Maibuk release instead of the engine that ran the checks.

Governs: `e2e/conformance/run-plugins.ts`

### The conformance lane warns rather than refuses when Cargo.lock moved past the recorded results

warnOnGate in e2e/conformance/run-plugins.ts prints a warning when Cargo.lock differs from the recorded results and never stops the run. A moved lock still measures a real engine, and a rerun with --record refreshes the file, so refusing would block a measurement over a stale pin. The failing gate is the separate vitest gate over scripts/plugin-conformance-gate.mjs, which is what CI runs.

Governs: `e2e/conformance/run-plugins.ts`

### Death phase checks fold into the report and never mask a main-phase failure

In measurePlatform in e2e/conformance/run-plugins.ts, the Android death phase checks are appended to outcome.checks and outcome.exitCode takes the larger of the main and death exits. A passing death phase therefore cannot hide a failed main phase. The foreground phase runs first because it is the one T8 kills in.

Governs: `e2e/conformance/run-plugins.ts`

### The E2E coverage matrix is a frozen minimum of keyboard workflows

The E2E coverage matrix in e2e/coverage-matrix.ts is the frozen minimum of keyboard workflows the suite proves. Rows may be added and none may be removed or weakened without the maintainer, and e2e/guards/run.ts checks the matrix against GLOSSARY.md, the shortcut registry, App.tsx routes, and the specs before every run. Weakening a row silently drops a keyboard workflow the suite must prove.

Governs: `e2e/coverage-matrix.ts`

### Built-in Plugin Commands require coverage like core Commands

In e2e/guards/coverage.ts, the builtInPluginCommandIds field of GuardInput carries full plugin.<pluginId>.<localId> ids read from the manifests plugins/builtins.json lists. They are Commands like any other, so each needs a matrix row and an @sc tag, or an exclusion. Excluding them from shippedCommandIds would leave shipped Plugin Commands with no required coverage.

Governs: `e2e/guards/coverage.ts`

### Only storage setup helpers may touch browser storage

In e2e/guards/coverage.ts, STORAGE_ALLOWED lists e2e/support/storage.ts, e2e/support/fault.ts, and e2e/support/widget-frame.ts as the only files that may touch IndexedDB or localStorage. widget-frame.ts is allowed because it reads a Canvas Widget storage inside its sandboxed frame, as the shim stand-in under test, never the app own storage. Adding a spec to this list would weaken the guard that keeps storage access in setup helpers.

Governs: `e2e/guards/coverage.ts`

### A malformed Plugin manifest fails the guard instead of being skipped

In e2e/guards/coverage.ts parsePluginCommandIds, full ids are derived as plugin.<pluginId>.<localId> from a manifest source, matching registerPluginCommands in src/lib/shortcut-registry.ts. A manifest with no contributes.commands yields none, and malformed JSON throws so the guard fails rather than skip a Plugin. Returning no ids on bad JSON would silently leave that Plugin Commands uncovered.

Governs: `e2e/guards/coverage.ts`

### Keyless Commands need no matrix row

In e2e/guards/coverage.ts parseKeylessCommandIds, Commands that ship with no key (defaults empty, no fixed or web keys) are excluded from shortcut coverage. They have nothing to press until the author gives them a Shortcut, and the shortcut-editor row binds one and runs it. Requiring rows for them would demand coverage of a key press that cannot happen.

Governs: `e2e/guards/coverage.ts`

### The guard scans two aligned views of each source file

In e2e/guards/coverage.ts sourceViews, the code view has comments removed and string contents blanked for API scans, so a title saying click is not a click, while the text view has only comments removed for tags, which live in titles. Collapsing the two views into one would either miss tags in titles or report banned calls that only appear in strings. The two views stay index aligned for range checks.

Governs: `e2e/guards/coverage.ts`

### Only tags in live test titles declare coverage

In e2e/guards/coverage.ts declaredTags, tags count only in the title of a test or test.fail declaration, or of a test.describe whose body declares at least one test. A tag anywhere else is inert, so a spec cannot claim a row with a string that runs nothing. Counting tags elsewhere would let dead strings satisfy coverage.

Governs: `e2e/guards/coverage.ts`

### Pointer helpers are allowed only in @pointer scope

In e2e/guards/coverage.ts, POINTER_HELPER_IMPORT matches imports from the Cover stage pointer.ts and the Maps Frame frame-stroke.ts support modules. A spec may call what it imports from them only inside a declaration tagged @pointer, or anywhere when every test it declares is one, as the touch helpers work. Allowing those calls elsewhere would break the keyboard only rule for specs.

Governs: `e2e/guards/coverage.ts`

### A declaration test.fail cites its issue before its body

In e2e/guards/coverage.ts failCalls, a declaration test.fail(title, details, body) must cite the issue in its argument text before its body, while an in test test.fail(cond, url) may cite it anywhere. Scanning the whole call would let an issue URL inside the body satisfy the citation rule. The slice at the body keeps the citation in the declaration arguments.

Governs: `e2e/guards/coverage.ts`

### Type only Playwright imports do not bypass spec fixtures

In e2e/guards/coverage.ts BANNED_IN_SPECS, the import pattern excludes import type from @playwright/test. A type only import cannot bypass the fixtures, so it is fine, while a value import must come from support/test so every test gets its prepared device. Banning type imports too would reject harmless type use without closing a bypass.

Governs: `e2e/guards/coverage.ts`

### The banned import scan uses the text view

In e2e/guards/coverage.ts BANNED_IN_SPECS, the @playwright/test import entry sets view text because the module name is a string, which the code view blanks. Scanning the code view would never match the module name. The text view keeps string contents for this pattern.

Governs: `e2e/guards/coverage.ts`

### Touch helpers need a whole file of @touch tests

In e2e/guards/coverage.ts TOUCH_IN_SPECS, touch input is allowed only in @touch tests in the phone project: anywhere in a spec whose every test is one, helpers included, and otherwise only inside a @touch declaration. Importing the touch helpers needs the whole file condition. Scoping imports per test would let a mixed file import touch helpers it may not use everywhere.

Governs: `e2e/guards/coverage.ts`

### Only shipped Built-in Plugin manifests feed the guard

In e2e/guards/inputs.ts collectGuardInputs, Built-in Plugin Commands come from the manifests plugins/builtins.json lists. Fixture Plugins under e2e/ are never shipped, so they stay out. Globbing every manifest under e2e/ would demand matrix rows for Commands that never ship.

Governs: `e2e/guards/inputs.ts`

### Matrix row status defines its spec obligation

In e2e/guards/types.ts, RowStatus planned means no spec yet and fails the run unless --allow-planned is passed, accepted means every listed edge has its own passing test, and not-accepted means an undecided interaction gap whose spec keeps the test as test.fail citing its issue. Treating the three statuses alike would let planned rows pass silently or accepted rows lack their edge tests.

Governs: `e2e/guards/types.ts`

### A row Shortcut needs its @sc tag in a carrier spec

In e2e/guards/types.ts MatrixRow, the shortcuts field lists Shortcut registry ids, and each must be tagged @sc:<id> in a spec carrying this row. A row that lists a Shortcut no carrier spec tags would claim coverage for a Command no spec drives by that Shortcut. The guard checks this link in e2e/guards/coverage.ts checkCoverage.

Governs: `e2e/guards/types.ts`

### The runner owns the E2E web server

In e2e/playwright.config.ts, defineConfig leaves out webServer because the runner owns the web server: an interrupted Playwright run leaves a Playwright-managed server holding its port. The config refuses to run without E2E_BASE_URL from the runner. Switching to Playwright webServer would strand a server on the port after an interrupted run.

Governs: `e2e/playwright.config.ts`

### Dictation audio specs run one at a time in their own project

In e2e/playwright.config.ts, AUDIO_SPECS play audio into the Dictation model through Chromium fake microphone. The recognizer works in real time, and starved of CPU by parallel tests it drops audio and mishears, so these specs run in their own voice project with one worker. Running them in parallel would make transcription flakes look like product failures.

Governs: `e2e/playwright.config.ts`

### Main suite workers are capped by a measured timeout failure

In e2e/playwright.config.ts, workers are capped like the sync lane at half the cores up to four, because at half of 16 cores the heaviest WebKit and Firefox specs overran their timeouts (issue 967). Raising the cap on that host reintroduces those timeout overruns. The cap is a measured limit, not a default.

Governs: `e2e/playwright.config.ts`

### The fake microphone Edge stays out of the chromium project

In e2e/playwright.config.ts, the chromium project inverts @webkit-only and @touch because the fake microphone is a Chromium flag and the WebKit only edge runs in its own project tagged @webkit-only, never in chromium. Running that edge in chromium would not prove the WebKit behavior it exists to cover.

Governs: `e2e/playwright.config.ts`

### A project testIgnore replaces the config testIgnore

In e2e/playwright.config.ts, the chromium project repeats sync/** in its own testIgnore because a project testIgnore replaces the config testIgnore in Playwright. Dropping it would run Sync lane specs in the main suite without their sync server. The repetition is required by Playwright semantics, not carelessness.

Governs: `e2e/playwright.config.ts`

### Clipboard rows stay chromium only

In e2e/playwright.config.ts, the webkit project inverts @chromium-only because WebKit cannot grant clipboard permissions and clipboard rows are chromium only. Running clipboard rows in WebKit would fail on a browser permission limit, not on app behavior.

Governs: `e2e/playwright.config.ts`

### WebKit tests get a persistent context for OPFS

In e2e/playwright.config.ts, the webkit project sets persistentContext true because WebKit has OPFS only in a persistent context and the web Library lives on OPFS, with support/test.ts giving every test one. Dropping the persistent context would leave WebKit tests with no Library storage. The flag is a platform constraint, not a preference.

Governs: `e2e/playwright.config.ts`

### The mac-platform project fakes a Mac platform in Chromium

In e2e/playwright.config.ts, the mac-platform project uses Chromium reporting a Mac navigator.platform so isMac and TipTap Mod resolve to the Command key. It proves platform dependent labels and bindings, not real macOS, and only specs tagged @mac-platform run there. Treating it as real macOS coverage would overclaim what the lane proves.

Governs: `e2e/playwright.config.ts`

### The phone project emulates a touch phone

In e2e/playwright.config.ts, the phone project uses Chromium with a Pixel 7 viewport, touch, and isMobile so pointer coarse matches and hover never applies. Only specs tagged @touch run there, and only they may use touch input. A desktop viewport would not exercise the coarse pointer media the touch paths depend on.

Governs: `e2e/playwright.config.ts`

### The frame-rate lane stays separate from the E2E suite

In e2e/playwright.frames.config.ts, the frame-rate lane for issue 372 runs only through pnpm bench:frames, separate from the E2E suite and its keyboard only guard. These are measurements, so the config uses one worker and no retries, and each test launches the engine its source needs from e2e/frames/scenarios.frames.ts. Merging it into the E2E suite would subject measurements to spec rules and pollute timings.

Governs: `e2e/playwright.frames.config.ts`

### One frame scenario per test needs a long timeout

In e2e/playwright.frames.config.ts, one test is one scenario covering seed, warm-up, and every repetition, which on a slow phone or with --repeat runs for minutes, so the timeout is 300000. Splitting repetitions into separate tests would change the warm-up and repetition sequence being measured. The timeout follows the single scenario shape.

Governs: `e2e/playwright.frames.config.ts`

### The Plugins bench lane stays separate and runner driven

In e2e/playwright.plugins-bench.config.ts, the Plugins bench for issue 448 runs only through pnpm bench:plugins, separate from the E2E suite and the frame-rate lane, with its own testDir, one worker, and no retries because its tests are measurements. The runner names the sample folder through PLUGINS_BENCH_OUT, so the config refuses a direct playwright test. Running it directly would write samples nowhere the runner reads.

Governs: `e2e/playwright.plugins-bench.config.ts`

### One Plugins bench test measures a whole batch

In e2e/playwright.plugins-bench.config.ts, one test measures a whole batch covering seeding, warm-ups, and every sample, so the timeout is 300000. Splitting those phases into separate tests would lose the batch sequence being measured. The timeout follows the batch shape.

Governs: `e2e/playwright.plugins-bench.config.ts`

### The Reader bench lane stays separate and runner driven

In e2e/playwright.reader-bench.config.ts, the Reader performance lane for issue 653 runs only through pnpm bench:reader, separate from the E2E suite and the other bench lanes, with its own testDir, one worker, and no retries because its tests are measurements. The runner names the JSON folder through READER_BENCH_OUT, so the config refuses a direct playwright test. Running it directly would write JSON nowhere the runner reads.

Governs: `e2e/playwright.reader-bench.config.ts`

### One Reader bench spec measures a whole batch

In e2e/playwright.reader-bench.config.ts, one spec measures a whole batch covering 30 s of settle, warm-ups, and every turn, so the timeout is 900000. Splitting the settle and turns into separate tests would change the sequence being measured. The timeout follows the batch shape.

Governs: `e2e/playwright.reader-bench.config.ts`

### The Sync lane runner owns its servers

In e2e/playwright.sync.config.ts, the Sync lane for issue 222 runs specs in specs/sync against a real PocketBase that run-sync.mjs starts (E2E_SYNC_URL) and the web build it serves on a free port (E2E_SYNC_BASE_URL), only through pnpm test:e2e:sync. The runner owns the web server rather than Playwright webServer because an interrupted Playwright leaves that server holding its port, and the lane keeps the same keyboard contract, guard, and seeds as the main suite. Running playwright test directly would leave the specs with no servers.

Governs: `e2e/playwright.sync.config.ts`

### Sync timeouts cover multi device round trips

In e2e/playwright.sync.config.ts, the timeout is 120000 because up to three devices each sign in, sync, and reload over real round trips, and the longest WebKit tests take about 40 s on an idle host and passed 60 s on a loaded one (load average 32 on 16 cores). A main suite length timeout would fail those round trips on a loaded host. The value is a measured limit.

Governs: `e2e/playwright.sync.config.ts`

### Sync workers are capped for memory

In e2e/playwright.sync.config.ts, workers use a quarter of the cores up to four because each test runs two or three browser contexts plus a share of PocketBase, so the main suite half the cores rule would exhaust memory on a busy host. Raising the sync cap to the main rule risks memory exhaustion from the extra contexts and server share. The divisor follows the per test resource shape.

Governs: `e2e/playwright.sync.config.ts`

### Keeps the Plugins bench separate from the E2E suite

e2e/plugins-bench/plugins.bench.ts runs only under e2e/playwright.plugins-bench.config.ts, whose testDir is ./plugins-bench, so the E2E suite and the frame-rate lane never pick the file up. These tests are measurements that write PLUGINS_BENCH_OUT files for the runner to assemble, not specs, so the keyboard contract does not apply and warm-up loads or keystrokes are discarded where a measurement needs them. Folding this file into the E2E suite would run bench measurements as specs and pollute their samples.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Discards two warm-up loads before sampling launch time

e2e/plugins-bench/plugins.bench.ts sets WARMUPS to 2 because a measurement needs two loads before it is stable, and launch discards them. Sampling the first loads would let cold startup cost decide the launch result.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Lists EVERYTHING_PERMISSIONS in manifest order

e2e/plugins-bench/plugins.bench.ts mirrors fixture-everything's required Plugin Permissions in manifest order in EVERYTHING_PERMISSIONS. Reordering the list breaks the mirror of the built manifest and obscures drift between the bench approval and the fixture declaration.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Lists ECHOES_PERMISSIONS in manifest order

e2e/plugins-bench/plugins.bench.ts mirrors Echoes' required Plugin Permissions in manifest order in ECHOES_PERMISSIONS. Reordering the list breaks the mirror of the Echoes manifest and obscures drift between the bench approval and the declaration.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Reads the stamp Shortcut chord from the built manifest

e2e/plugins-bench/plugins.bench.ts reads fixture-everything's stamp default Shortcut from its built manifest in stampShortcut and maps Mod to Playwright's ControlOrMeta, because the host's Mod key is that chord. The Command's first visible effect is the notification its Worker shows, and that text is the fixture's own and is not declared in the manifest. Hard-coding the chord or the effect text would drift from the fixture the bench measures.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Types the same ECHO_TEXT at two paces so pace is the only difference

e2e/plugins-bench/plugins.bench.ts types ECHO_TEXT in both the echo and burst measurements so the pace is the only difference between them. Changing the text for one pace would confound the typing pace with the content typed.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Leaves the Chapter list focused while sampling the stamp Command

e2e/plugins-bench/plugins.bench.ts leaves the Chapter list focused in openChapter so the open Chapter stays the target stamp resolves and the editor does not hold focus. The editor is a typing target where modifier Shortcuts are suppressed, so leaving focus in the editor would make stamp presses fire nothing.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Each stamp sample waits for the previous toast to leave the DOM

In measureCommand in e2e/plugins-bench/plugins.bench.ts, every stamp press but the last is followed by waitForStampToastGone, which waits until no role="status" element carries STAMP_EFFECT. The press runs as the author's own Command run, and ADR 0048 exempts notifications.show from its minIntervalMs while that run is in flight, so the 5 s rate limit does not apply and the 2 s toast lifetime bounds the wait. pressStamp's MutationObserver matches the same text, so a lingering toast could be read as the next press's effect; waiting for it to leave gives each sample its own effect. The old fixed 5300 ms wait was both longer than needed and a hand-copied guess at the interval.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Discards echo warm-up keys and records lost text as a budget miss

e2e/plugins-bench/plugins.bench.ts discards ECHO_WARMUP_KEYS warm-up characters in measureEcho before arming, so a cold first keystroke from JIT or the first Remote UI update does not decide p95. When the full typed text never echoes within the timeout, measureEcho returns textLost instead of throwing because the loss is a budget miss (exit 1), not a run that cannot measure, and samples gathered before the loss still count. Sampling the first keystroke or throwing on the loss would report startup cost as steady-state latency or discard usable samples.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Ends an echo sample at DOM commit instead of the next frame

e2e/plugins-bench/plugins.bench.ts ends each sample in measureEcho when the echo is committed to the DOM, not at the next requestAnimationFrame. The frame tail adds up to one frame of phase noise that measures the display rather than the Plugin round trip, and keystroke-to-next-frame timing belongs to bench:frames in its plugin-remote-ui scenario.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Waits for the echo observer to record the full text before sampling

e2e/plugins-bench/plugins.bench.ts waits in measureEcho for the observer to have recorded the full typed value, not just for the text to show it, so the last sample or the only sample of a coalesced burst is never lost. A timeout means the text was lost, so it records the loss as a miss and keeps the samples gathered before it. Waiting only for visible text would lose the final sample.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Matches each key to the first echo containing its prefix

e2e/plugins-bench/plugins.bench.ts matches each key in measureEcho to the first recorded echo containing that key's prefix. A later echo of a longer prefix still contains this key's prefix, so a burst the Worker coalesces into one update still yields one sample per key, and an earlier mutation is always shorter, so the first match is the echo this key produced. Requiring an exact-prefix echo would drop samples from every coalesced burst.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Discards ECHOES_WARMUPS samples before computing p95

e2e/plugins-bench/plugins.bench.ts discards ECHOES_WARMUPS highlight samples before p95 in e2e/plugins-bench/plugins.bench.ts, so a cold first refresh never decides the Echoes latency rows. Keeping the first samples would report first-refresh startup cost as steady-state latency.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Types one fresh four-letter word twice to make a nearby echo

e2e/plugins-bench/plugins.bench.ts builds each sample token in echoSampleToken as one fresh four-letter word used twice in a row, because two uses of one fresh word in a row make a nearby echo in Echoes. Typing a single or reused token would not reliably trigger the highlight refresh being measured.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Arms the Echoes probe on the last keydown before a sample

e2e/plugins-bench/plugins.bench.ts arms the page probe once in armEchoesProbe to record the last keydown time while armed, so a sample's refresh latency is measured from the last keystroke. The decoration update itself is read from the host's plugin.highlights measure, which editor.view.dispatch records after it has synchronously committed the decorations to the DOM, in the dispatch rather than a later paint. Measuring from the first keystroke or reading a later paint would misattribute earlier keystrokes or display timing to the refresh.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Finds Echoes Workers by the recompute ring on each Worker global

e2e/plugins-bench/plugins.bench.ts finds the dedicated Workers carrying Echoes' recompute ring in echoesWorkers by looking for the ring on each Worker's global. The Plugin Worker runs inside the sandbox frame, so it cannot be found reliably by URL. Removing the global probe would miss the Worker or read the wrong one.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Treats the Echoes sidebar entry as proof its Commands are live

e2e/plugins-bench/plugins.bench.ts waits in measureEchoesHighlights for the Echoes sidebar entry because the on-demand Echoes Plugin warm-starts at launch through its global Open Echoes Command, so the entry appearing means its Commands are live. Pressing the toggle Shortcut before that point would toggle nothing.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Starts each Echoes sample token with a space so it stays a separate word

e2e/plugins-bench/plugins.bench.ts types a leading space before each token in measureEchoesHighlights so the token stays a separate word and its two uses form a nearby echo however the previous sample ended. Dropping the space could glue the token onto the previous word and suppress the echo.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Seeds Echoes through the Built-in seam because maibuk- is a reserved prefix

e2e/plugins-bench/plugins.bench.ts seeds Echoes with builtInPlugins in the echoesHighlights test because maibuk- is a reserved id prefix, so the folder only parses as a Built-in, and the E2E and bench builds seed the Built-in seam. Seeding it as a plain Plugin folder would not parse.

Governs: `e2e/plugins-bench/plugins.bench.ts`

### Distinguishes the Chromium and WebKitGTK bench lanes on PluginsBenchEngine

e2e/plugins-bench/report.ts defines PluginsBenchEngine with chromium running the bench specs in Playwright and webkitgtk driving the real Tauri Linux binary in e2e/plugins-bench/webkitgtk.ts. Collapsing the lanes would measure Playwright's WebKit instead of the WebKitGTK build the shell ships.

Governs: `e2e/plugins-bench/report.ts`

### Keeps samples gathered before a lost echo text in EchoMeasurement

e2e/plugins-bench/report.ts keeps per-key samples and a lost-text flag together in EchoMeasurement because a lost text is a budget miss that adds a text-kept row, not a run that cannot measure. Discarding the earlier samples would throw away usable measurements and misreport the miss.

Governs: `e2e/plugins-bench/report.ts`

### Turns missing or malformed bench files into unmeasured reasons in assembleReport

e2e/plugins-bench/report.ts turns a missing file, invalid JSON, or a value of the wrong shape into an unmeasured reason in assembleReport, so an incomplete run never reads as a pass or a miss. The report engine field also uses the report vocabulary chromium or webkit, while webkitgtk is only the lane name and maps to webkit too. Treating a bad file as empty samples would let an incomplete run pass.

Governs: `e2e/plugins-bench/report.ts`

### Keeps missing optional measurements empty unless they are required

e2e/plugins-bench/report.ts treats a missing optional measurement file as empty in optionalNumbers unless required is set for the Chromium lane's Echoes rows, while a present-but-wrong shape is always an unmeasured reason. Making every missing file an error would fail lanes that legitimately write none, and ignoring a wrong shape would hide corrupt output.

Governs: `e2e/plugins-bench/report.ts`

### Requires Echoes highlight rows only on the Chromium lane

e2e/plugins-bench/report.ts requires the Echoes highlight rows (#451) only for chromium in assembleReport because they are the Chromium lane's own and the WebKitGTK lane writes none. Requiring them on WebKitGTK would mark every WebKitGTK run unmeasured.

Governs: `e2e/plugins-bench/report.ts`

### Returns an empty unmeasured report with reasons for a failed lane

e2e/plugins-bench/report.ts returns every required sample array empty with a non-empty unmeasured list from unmeasuredReport for a lane a harness failure kept from running, so the budget check exits 2. Returning sample arrays without reasons would let a failed lane read as a pass or a budget miss.

Governs: `e2e/plugins-bench/report.ts`

### Builds fixture Plugins on every bench run unless reuse finds every folder

e2e/plugins-bench/report.ts builds the source-built fixture Plugins into e2e/.output/plugins before a lane in shouldBuildPluginFixtures on every run, because the WebKitGTK lane reads the folders directly and nothing else builds them when only that engine is asked for. A reuse run skips the build only when every fixture folder is already on disk. Honouring reuse alone would leave a WebKitGTK-only run with no fixture folders.

Governs: `e2e/plugins-bench/report.ts`

### Keeps the WebKitGTK lane plan pure and separate from its process shell

e2e/plugins-bench/webkitgtk-plan.ts holds everything the WebKitGTK lane decides before it touches a process, with no I/O, so the runner's plan is unit-tested without building or launching anything, and e2e/plugins-bench/webkitgtk.ts is the process and socket shell around it. The lane drives the real Tauri Linux binary because Playwright's WebKit is not the WebKitGTK build the shell ships. Merging planning into the shell would make the plan untestable without launching the app.

Governs: `e2e/plugins-bench/webkitgtk-plan.ts`

### Mirrors the three Chromium launch configs in WebkitLaunchConfig

e2e/plugins-bench/webkitgtk-plan.ts mirrors the same three launch configurations the Chromium lane runs in WebkitLaunchConfig, so both lanes measure baseline, installed20, and persistent3. Diverging the configs would compare different launch conditions across lanes.

Governs: `e2e/plugins-bench/webkitgtk-plan.ts`

### Lists EVERYTHING_REQUIRED in manifest order

e2e/plugins-bench/webkitgtk-plan.ts mirrors fixture-everything's required Plugin Permissions in manifest order in EVERYTHING_REQUIRED. Reordering the list breaks the mirror of the built manifest and obscures drift between the approval record and the fixture declaration.

Governs: `e2e/plugins-bench/webkitgtk-plan.ts`

### Uses zero clones in PluginFolderPlan to mean one plain copy

e2e/plugins-bench/webkitgtk-plan.ts uses clones of 0 in PluginFolderPlan to mean one plain copy of from rather than no folder. Reading 0 as no folder would seed nothing for single-folder scenarios.

Governs: `e2e/plugins-bench/webkitgtk-plan.ts`

### Plans one fresh WebKitGTK launch per start-to-ready sample

e2e/plugins-bench/webkitgtk-plan.ts reloads samples + 2 times and discards two warm-ups for launch, exactly as the Chromium lane does per config, in launchPlan. startToReady needs one fresh launch per sample because the plugin.start measure is created once per start, so a reload is the only way to a fresh one, and the rest take every sample inside one launch. Reusing one launch for start-to-ready would resample the first start's measure.

Governs: `e2e/plugins-bench/webkitgtk-plan.ts`

### Keeps one launch's samples isolated in LaunchCapture

e2e/plugins-bench/webkitgtk-plan.ts folds one launch's posted samples and done flag in LaunchCapture, and the runner resets it before a launch and reads it after, so exactly one launch's samples reach the report. Skipping the reset would mix samples from successive launches into one measurement.

Governs: `e2e/plugins-bench/webkitgtk-plan.ts`

### Identifies stale bench launches by a HOME inside the bench tree

e2e/plugins-bench/webkitgtk-plan.ts matches only a HOME under root in isStaleBenchInstance because a launch the killed runner could not reap keeps the single-instance lock and makes every later launch exit at once as if the app died. Only a HOME under the bench output tree matches, so the author's own app is never touched. Matching by process name alone could kill the author's app.

Governs: `e2e/plugins-bench/webkitgtk-plan.ts`

### Drives the real Tauri binary in the WebKitGTK bench lane

e2e/plugins-bench/webkitgtk.ts drives the real Tauri Linux binary because Playwright's WebKit is not the WebKitGTK build the shell ships, reusing the conformance lane's build, launch, collector, and config override rather than copying them. Each launch gets a fresh temporary HOME and XDG tree so the author's real Library is never touched, and any missing prerequisite or harness failure throws so the runner records it as unmeasured and exits 2. This lane stays out of CI because real app timing on a shared machine is noise.

Governs: `e2e/plugins-bench/webkitgtk.ts`

### Adds the desktop platform so fixture surfaces register on Tauri

e2e/support/storage.ts adds the desktop host platform in withDesktopPlatform, applied by pluginFolderFiles and clonePluginVariants so a seeded fixture's surfaces register on Tauri. e2e/plugins-bench/webkitgtk.ts seeds every folder through those helpers. Without it the desktop host filters the fixture's Commands, pages, and sidebar entries out and the lane measures nothing.

Governs: `e2e/support/storage.ts`

### Hashes WebKitGTK fixture folders over the exact bytes written

e2e/support/storage.ts's pluginFolderFiles and clonePluginVariants build a folder's files from the fixture bytes with a clone's rewritten manifest and the desktop host platform added, because E2E fixtures declare web only and the desktop host filters by platform in contributions.ts. e2e/plugins-bench/webkitgtk.ts's seedFoldersFor pins each folder's hash over exactly these bytes, so it matches what Rust hashes on read. Hashing the pre-rewrite bytes would pin a hash the desktop host never sees.

Governs: `e2e/support/storage.ts`

### Derives clone folders from one shared clone helper

e2e/support/storage.ts's clonePluginManifests is the one derivation of a clone's id and rewritten manifest, clonePluginVariants adds the folder files on top, and both clonePluginSeeds and e2e/plugins-bench/webkitgtk.ts's seedFoldersFor consume that derivation, so ids and rewritten manifests match the E2E lane's and the count has one source. Each folder's pinned hash is computed over the exact bytes written, so it matches what Rust hashes on read. Hand-rolling clone ids or manifests in a caller would drift from the E2E lane and pin wrong hashes.

Governs: `e2e/support/storage.ts`

### Stops stale bench launches before starting a new one

e2e/plugins-bench/webkitgtk.ts stops any bench launch a killed runner left behind in stopStaleBenchInstances, because such a launch keeps the single-instance lock and the next launch exits at once. Skipping the sweep would make the next run fail as if the app had died.

Governs: `e2e/plugins-bench/webkitgtk.ts`

### Answers CORS preflight requests in the WebKitGTK collector

e2e/plugins-bench/webkitgtk.ts answers the browser's CORS preflight for the JSON POST in the collector handle, so the actual measurement POST is not blocked. Dropping the preflight answer would block the driver's measurement posts.

Governs: `e2e/plugins-bench/webkitgtk.ts`

### Writes lost echo text beside its samples for the budget check

e2e/plugins-bench/webkitgtk.ts writes an echo or burst file carrying both the samples and whether the full typed text was lost, because the budget check turns a lost text into a miss (exit 1). Writing samples alone would lose the distinction between a slow echo and a lost one.

Governs: `e2e/plugins-bench/webkitgtk.ts`

### Writes the bench seed to both app directories

e2e/plugins-bench/webkitgtk.ts writes the driver seed to both the app config and app data directories in runLaunch because the driver reads the config dir first and the data dir second, and the product fs scope only permits one of them. Writing only one would leave the seed unreadable on whichever capability the build allows.

Governs: `e2e/plugins-bench/webkitgtk.ts`

### Types the preview server control without enabling allowJs

e2e/preview-server.d.mts declares the types for the plain-JavaScript preview server control so tsc can type-check its tests without enabling allowJs project-wide. Enabling allowJs project-wide to cover one control file would widen checking for the whole repo.

Governs: `e2e/preview-server.d.mts`

### Owns the vite preview server outside Playwright webServer

e2e/preview-server.mjs owns the web build server for both E2E runners as vite preview on a free port in its own process group, with a pid-named run directory the next run sweeps when a runner dies without cleaning up. Owning it outside Playwright's webServer keeps an interrupted run from leaving a preview on its port.

Governs: `e2e/preview-server.mjs`

### Allows a cold vite preview sixty seconds to become ready

e2e/preview-server.mjs sets READY_TIMEOUT_MS to the old Playwright webServer timeout because a cold vite preview on a loaded host takes far longer than PocketBase. A shorter ready timeout would fail runs on loaded machines.

Governs: `e2e/preview-server.mjs`

### Treats EPERM from kill zero as alive in isAlive

e2e/preview-server.mjs treats an EPERM error from process.kill(pid, 0) in isAlive as alive and owned by someone else, because kill zero on another user's process raises EPERM rather than succeeding. Returning false for EPERM would treat a live other-user process as dead.

Governs: `e2e/preview-server.mjs`

### Checks the recorded command before killing a recycled pid

e2e/preview-server.mjs checks in runs whether a pid still runs the vite preview pattern before it is killed, so a recycled pid is never killed. Killing by recorded pid alone could kill an unrelated process that reused the pid.

Governs: `e2e/preview-server.mjs`

### Routes all process checks through processProbe for test fakes

e2e/preview-server.mjs routes all process checks through processProbe so tests can inject fakes instead of signalling real processes. Calling process.kill and ps directly from the sweep and kill helpers would make those paths untestable without real processes.

Governs: `e2e/preview-server.mjs`

### Kills a recorded preview by pid file before deleting its run directory

e2e/preview-server.mjs kills the preview whose pid a run directory records in killRecordedPreview only if that pid still runs vite preview, because a runner stopped while its preview is still starting has no handle on it yet and its teardown calls this before deleting the directory. Deleting the directory first would orphan the starting preview.

Governs: `e2e/preview-server.mjs`

### Kills the preview process group so pnpm and vite go together

e2e/preview-server.mjs kills the negative pid in killRecordedPreview because the preview leads its own process group, so pnpm and vite are taken together. Killing only the recorded pid would leave the vite child running.

Governs: `e2e/preview-server.mjs`

### Stages a new run directory beside the runs directory before renaming it

e2e/preview-server.mjs stages a new run directory beside runsDir in createRunDir so a concurrent sweep never sees it without its owner pid file. Creating the final directory in place would let a sweep delete a run whose owner file is not yet written.

Governs: `e2e/preview-server.mjs`

### Serves the web build in its own process group for the runner to stop

e2e/preview-server.mjs serves the web build on a free port in startPreview in a process group of its own so stop takes the whole pnpm and vite tree with it, and records its pid in runDir for killRecordedPreview and the next run's sweep. The runner owns it instead of Playwright's webServer, which an interrupted Playwright leaves running on its port. Serving it in the runner's group would leak the preview on interruption.

Governs: `e2e/preview-server.mjs`

### Disables Node 26 experimental Web Storage for Playwright workers

e2e/preview-server.mjs playwrightEnv puts --no-experimental-webstorage into NODE_OPTIONS because Node 26 turns Web Storage on, so without it the localStorage getter returns undefined instead of throwing and zustand persist crashes in global setup (issue #881). It is the same flag the Vitest workers use in vite.config.ts. Removing it brings back the setup crash.

Governs: `e2e/preview-server.mjs`

### Runs the Reader memory control as its own page load

e2e/reader-bench/control.bench.ts runs the control test as a separate page load from the document run, with Reader disabled and the same Settings visit, 30 s settle, and forced GC heap read, so its growth is what any in-app visit leaves behind and the runner subtracts it from Reader growth in scripts/reader-bench-budget.mjs readerGrowthBytes. Sharing one load would give the control no baseline of its own.

Governs: `e2e/reader-bench/control.bench.ts`

### Moves sidebar focus with arrows after the single Tab stop

e2e/reader-bench/control.bench.ts tabs to Books, the sidebar listbox's one stop, then moves focus with arrows as openReader and goHome do for Reader in e2e/reader-bench/support.ts. Tabbing to each sidebar option would not reach them because the listbox uses roving focus.

Governs: `e2e/reader-bench/control.bench.ts`

### The document bench gates memory against a control visit and attributes long tasks to the Reader Frame

e2e/reader-bench/document.bench.ts measures jank and memory against a control visit in control.bench.ts, and installs the longtask observer before app code in the top frame only. The runner subtracts control growth and attributes entries by iframe through attributeLongTasks in scripts/reader-bench-budget.mjs. Reversing the control or the top frame install makes the gates read app startup noise or the wrong frame.

Governs: `e2e/reader-bench/document.bench.ts`

### The document bench waits 30 seconds after leaving Reader before reading the heap

LEAVE_SETTLE_MS in e2e/reader-bench/document.bench.ts is the 30 second quiet period the gate names after leaving Reader. Reading the heap earlier counts settling work as retained memory. Shortening it makes the memory gate pass or fail on timing noise.

Governs: `e2e/reader-bench/document.bench.ts`

### The document bench expected counts mirror the runner generated fixtures

PDF_PAGES, PDF_HITS and EPUB_HITS in e2e/reader-bench/document.bench.ts mirror the page count and search hits of the fixtures the runner generates. The test waits for those exact counts to know the first page and the search landed. Changing a fixture without changing the constants makes the bench wait for a state that never arrives.

Governs: `e2e/reader-bench/document.bench.ts`

### The document bench records every iframe so attribution can mean Reader only

In e2e/reader-bench/document.bench.ts the iframes reading runs with the Document open and records each iframe title, aria hidden state and sandbox. The runner requires every iframe to be the Reader Frame or the Plugin hidden sandbox host. Dropping the check lets a foreign iframe absorb or donate long tasks and breaks Reader attribution.

Governs: `e2e/reader-bench/document.bench.ts`

### The document bench leaves no Frame handle alive before the after leave heap read

In e2e/reader-bench/document.bench.ts the test re-resolves locators per use and keeps no Frame handle before the heap read after leaving Reader. Only Playwright InjectedScript remains in the Frame context and it goes with the Frame on unmount, while the runner control subtracts the rest. Keeping a handle pins the Frame context and inflates the after leave heap.

Governs: `e2e/reader-bench/document.bench.ts`

### The shelf paint bench writes the Worker open message to a file for the spec to read

e2e/reader-bench/shelf-open.ts builds the Worker open message under tsx from Reader view model and catalogs because the Playwright spec loader refuses the JSON catalog import attribute those modules need. The runner writes the message to a file and the spec reads it. Importing the Worker modules in the spec fails at load.

Governs: `e2e/reader-bench/shelf-open.ts`

### The shelf open message stands in null reading labels because session.ts pulls in pdf assets

In shelfOpenMessage in e2e/reader-bench/shelf-open.ts labels is null and the Frame shelf labels stand in, because plugins/maibuk-reader/session.ts pulls in pdf.js assets that tsx cannot load. Importing those labels through session.ts breaks the runner that builds the message. The stand in keeps the Shelf open message buildable under tsx.

Governs: `e2e/reader-bench/shelf-open.ts`

### The shelf paint measure times only the Frame own work under a fake origin

e2e/reader-bench/shelf-paint.ts serves the built shelf.html and reader.js under a fake origin with a MessageChannel in place of the host Frame port. The timed work is therefore the Frame query, virtual window and first paint. Serving the app shell or timing through the driver puts host work in a number that gates Frame paint.

Governs: `e2e/reader-bench/shelf-paint.ts`

### prepareShelfFrame accepts a page or a whole browser context

prepareShelfFrame in e2e/reader-bench/shelf-paint.ts routes Frame files and installs the MessageChannel on a Page or a BrowserContext. The Android physical device lane passes a context for its Chrome browser. Narrowing the target to Page breaks that lane routing.

Governs: `e2e/reader-bench/shelf-paint.ts`

### paintShelfOnce times from the posted open message on the page clock

paintShelfOnce in e2e/reader-bench/shelf-paint.ts times from posting the open message to the first frame painted after the grid cells exist, using the page own clock. No driver round trip enters the number. Timing from Playwright inflates the paint time the budget judges.

Governs: `e2e/reader-bench/shelf-paint.ts`

### paintShelfOnce waits one more frame after the cells exist

In paintShelfOnce in e2e/reader-bench/shelf-paint.ts the extra frame after the gridcell query succeeds is the frame that paints those cells. Returning at the query would stop the clock before paint. The number would then gate layout ready instead of painted.

Governs: `e2e/reader-bench/shelf-paint.ts`

### The shelf bench discards warm up loads and samples fresh pages

e2e/reader-bench/shelf.bench.ts states that the runner builds the Reader bundle into its source folder first, then the spec throws away two warm up loads and takes each sample on a fresh page. Reusing one page carries prior paint state into later samples. Skipping the build leaves no Frame files to serve.

Governs: `e2e/reader-bench/shelf.bench.ts`

### frameDir points at the folder the runner builds reader.js into

frameDir in e2e/reader-bench/shelf.bench.ts resolves plugins/maibuk-reader/assets/ui, the folder the runner builds reader.js into before the spec runs. Pointing it elsewhere serves a stale or missing bundle. The paint number then measures no Frame work or the wrong build.

Governs: `e2e/reader-bench/shelf.bench.ts`

### openMessage reads the open message the runner wrote from shelf-open.ts

openMessage in e2e/reader-bench/shelf.bench.ts reads the Worker open message file the runner wrote using shelf-open.ts. The spec cannot build that message itself under its loader. Building a local copy drifts from the Worker message shape the Frame receives.

Governs: `e2e/reader-bench/shelf.bench.ts`

### The threading spike identifies the Plugin Worker as the first blob Worker

e2e/reader-bench/spike.bench.ts treats the first blob Worker as the Plugin Worker because the sandbox boots it from a Blob and the nested pdf.js core Worker is created later at open. A 5 ms timer in that Worker records stall while inline mode sets __maibukDebugPdfCoreInline, which nothing else sets. Picking a later Worker measures the nested core instead of the Plugin message loop that answers health.check.

Governs: `e2e/reader-bench/spike.bench.ts`

### The threading spike fails at load without a mode instead of skipping

In e2e/reader-bench/spike.bench.ts the runner pnpm bench:reader --spike names the file and sets READER_BENCH_SPIKE_MODE per pass, and the module throws at load when no mode is set. Silently skipping would report no stall measurement as success. The fail fast choice keeps an unrun spike visible.

Governs: `e2e/reader-bench/spike.bench.ts`

### The startup bench times to the Reader nav so the launch scan is included

e2e/reader-bench/startup.bench.ts samples from page load to the Books nav, and to the Reader nav when Reader is enabled, after discarding warm up starts and reading the heap after a forced GC on the same page. The Reader nav appears only after its launch scan. Ending at the Books nav drops the scan cost the idle gate exists to catch.

Governs: `e2e/reader-bench/startup.bench.ts`

### startOnce returns the Books time and the ready time separately

startOnce in e2e/reader-bench/startup.bench.ts records the Books nav time before the Reader nav time and returns both. The report can then separate the launch scan cost from the app first paint. Collapsing them into one ready time hides which part regressed.

Governs: `e2e/reader-bench/startup.bench.ts`

### The reader bench specs drive Reader by keyboard only and the runner judges their JSON

e2e/reader-bench/support.ts states that the bench specs are measurements driven the way the reader spec drives Reader, by keyboard with the same helpers and picker double, writing JSON to READER_BENCH_OUT for e2e/run-reader-bench.ts to judge. Driving by pointer or judging in the spec changes the measured path. The numbers stop matching the reader experience they gate.

Governs: `e2e/reader-bench/support.ts`

### readerFrame finds the Reader Frame by its page indicator not by child order

readerFrame in e2e/reader-bench/support.ts returns the child frame that holds the page indicator. The Shelf Plugin frame is a child frame too, so the first child picks the wrong document and waits forever. Searching by the indicator selects the Reader Frame own document.

Governs: `e2e/reader-bench/support.ts`

### openReader expects the Shelf heading inside the reader page Frame

In openReader in e2e/reader-bench/support.ts the Shelf heading is expected inside documentFrame because the Shelf draws in the reader page Frame, headed All Documents on the Wide toolbar. Looking on the host page never finds it. The locator must stay in the Frame document.

Governs: `e2e/reader-bench/support.ts`

### armHostCommand leaves palette typing outside the timed window

armHostCommand in e2e/reader-bench/support.ts leaves the Frame, opens the palette and makes the label the active result so the caller Enter starts the timed window. Palette typing stays outside the measurement. Running the command through the palette helper inside the window times typing instead of the action.

Governs: `e2e/reader-bench/support.ts`

### nowIn reads the page clock the long task entries use

nowIn in e2e/reader-bench/support.ts reads performance.now in the page, the same clock the longtask entries carry. Action windows and long tasks then share one timeline in the runner. A host clock puts them on different timelines and attribution breaks.

Governs: `e2e/reader-bench/support.ts`

### TurnTiming times come from the Reader Frame own clock

TurnTiming in e2e/reader-bench/support.ts carries firstMs and settledMs from the Frame own clock. The bench compares turn times against long task entries on that clock. Stamping turns from the host clock misaligns the comparison.

Governs: `e2e/reader-bench/support.ts`

### defineNameHelper defines the esbuild name helper the page copy loses

defineNameHelper in e2e/reader-bench/support.ts defines globalThis.__name because under tsx in the Android lane esbuild wraps named functions in __name calls and the copy Playwright sends into the page keeps the call without the helper. The Playwright runner never wraps, so defining it on desktop is harmless. Removing it fails evaluated functions in the Android lane page.

Governs: `e2e/reader-bench/support.ts`

### timeTurnInFrame times a turn inside the Frame without a driver round trip

timeTurnInFrame in e2e/reader-bench/support.ts dispatches the key in the Reader Frame and records animation frames for each DOM change or scroll, stopping settledMs at the last change before 150 ms of quiet with the quiet wait excluded. A page drawn in steps counts in full and the dispatched key works because the Frame handler reads event.key only. Timing from the driver or stopping at the first frame understates a stepped turn.

Governs: `e2e/reader-bench/support.ts`

### The Android lane runs locally on emulators or measures only Shelf paint on a physical device

e2e/run-android-lane.ts runs on both AVDs that scripts/android-avds.sh creates and checks medians against the 917 targets, writing its report under e2e/.output/android-lane. It never runs in CI because it boots emulators, and it needs the AVDs created once plus adb on PATH. The device mode touches only Shelf paint in Chrome and never the app or its data.

Governs: `e2e/run-android-lane.ts`

### AVDS mirrors the AVD names the android-avds script creates

AVDS in e2e/run-android-lane.ts lists maibuk_api26 and maibuk_api36, the AVDs scripts/android-avds.sh create makes. Booting any other name fails because no such AVD exists. Renaming one side without the other breaks the lane boot.

Governs: `e2e/run-android-lane.ts`

### BUILD_TARGET is x86_64 because the AVD images are x86_64

BUILD_TARGET in e2e/run-android-lane.ts is x86_64, the target both APKs build for because the AVD images are x86_64. Building for another architecture installs an APK the emulator cannot run. The target must stay matched to the images.

Governs: `e2e/run-android-lane.ts`

### The Android lane turns pages before keeping the Reading Position

TURNS in e2e/run-android-lane.ts is the number of pages turned and timed in each fixture before its Reading Position is kept. Turning first puts the kept position mid Document. Keeping the position at the first page measures a first open instead of a restore.

Governs: `e2e/run-android-lane.ts`

### The Android shelf paint discards warm ups as the desktop bench does

SHELF_WARM_UPS and SHELF_SAMPLES in e2e/run-android-lane.ts follow the desktop bench method, warm up loads thrown away, then samples taken. First load effects leave the medians. Counting warm ups as samples skews the Shelf paint number.

Governs: `e2e/run-android-lane.ts`

### FRAME_DIR is the folder the lane builds reader.js into

FRAME_DIR in e2e/run-android-lane.ts is plugins/maibuk-reader/assets/ui, which the lane builds reader.js into first. Serving from another folder sends a stale bundle to the Frame. The Shelf paint timing then measures the wrong files.

Governs: `e2e/run-android-lane.ts`

### The Android lane reads the Reader timing names as the host emits them

READER_START and READER_HEARTBEAT_MISS in e2e/run-android-lane.ts come from pluginStartMeasure and pluginHeartbeatMissMarkName for maibuk-reader, the User Timing names as the host emits them. Fabricated names match no performance entries. The lane then reports missing start and heartbeat data.

Governs: `e2e/run-android-lane.ts`

### The device option restricts a physical phone run to Shelf paint in Chrome

Options.device in e2e/run-android-lane.ts marks a physical device serial whose run is Shelf paint only in its Chrome, with no app data touched. Treating the serial as an emulator run would install and drive the app on a phone holding real data. The field must keep that mode separate.

Governs: `e2e/run-android-lane.ts`

### Fixture titles follow Reader metadata titles where Reader applies one

Fixture.title in e2e/run-android-lane.ts is the title Reader shows on the Shelf card, the file metadata title such as the EPUB dc:title where Reader applies one, else the file name stem. Shelf lookups search by that shown title. Using the stem for a metadata titled fixture finds no cell.

Governs: `e2e/run-android-lane.ts`

### DeviceCheck records what the AVD showed beside the bench numbers

DeviceCheck in e2e/run-android-lane.ts carries a 917 story result that only a real Android WebView proves, with the detail of what the AVD showed. A failed check is reported beside the numbers instead of thrown away. Throwing loses both the numbers and the failure detail.

Governs: `e2e/run-android-lane.ts`

### writeFixtures uses the same generators as the Reader bench

writeFixtures in e2e/run-android-lane.ts writes the three fixtures with the same generators the Reader bench uses. Comparable fixtures keep Android and desktop numbers on the same Documents. A different generator changes page counts and hits under the same names.

Governs: `e2e/run-android-lane.ts`

### Fixture titles must not appear inside another fixture title

In writeFixtures in e2e/run-android-lane.ts the titles are file stems or metadata titles and each must not appear inside another title. Shelf cells are found by title text, so a substring title matches the wrong fixture. The names bench-scan and bench-comic stay disjoint for that reason.

Governs: `e2e/run-android-lane.ts`

### stopAvd never replaces a measurement error with a shutdown failure

stopAvd in e2e/run-android-lane.ts catches a shutdown failure and warns instead of throwing. A failure here never replaces the measurement own error in the finally path that calls it. Throwing from stop masks the result the lane exists to report.

Governs: `e2e/run-android-lane.ts`

### runConformance reads the conformance JSON because the exit code misleads on Android

runConformance in e2e/run-android-lane.ts reads Plugin timings from the JSON the conformance lane wrote. Android T2-frame-ipc fails by design, so the exit code is not the result. Judging by exit code alone fails every Android run.

Governs: `e2e/run-android-lane.ts`

### backToShelf clicks the Back button in the page at phone width

backToShelf in e2e/run-android-lane.ts clicks the reading bar Back button in the page because at phone width the bars hide while reading. A tap on the hidden bar never lands. The in page click returns to the Shelf reliably.

Governs: `e2e/run-android-lane.ts`

### enableReader turns Reader on because a Built-in Plugin starts disabled on first sight

enableReader in e2e/run-android-lane.ts turns Reader on once per install because a Built-in Plugin starts disabled on first sight under approveBuiltInCopy. Without the enable step the Reader page never opens on a fresh install. The lane measures that first sight path on purpose.

Governs: `e2e/run-android-lane.ts`

### enableReader tolerates the one time Tutorial offer being absent

In enableReader in e2e/run-android-lane.ts a fresh install offers the Tutorial first and the offer comes once, so the Not now click may find nothing and is caught. Requiring the button makes a run without the offer fail before Reader is enabled. The catch encodes the once only offer.

Governs: `e2e/run-android-lane.ts`

### enableReader drives the hidden React Aria switch by keyboard

In enableReader in e2e/run-android-lane.ts the Enable Reader switch input is visually hidden by React Aria, so it takes keys and not a pointer click. Clicking the hidden input by pointer does not toggle it. Focusing and pressing Space toggles it.

Governs: `e2e/run-android-lane.ts`

### tapSystemUi finds a stale picker node again before tapping

tapSystemUi in e2e/run-android-lane.ts re-finds a system UI element when a tap throws StaleObjectException. The picker redraws while it loads, so a node found a moment ago can go stale before the tap lands. Tapping the stale node once fails the pick.

Governs: `e2e/run-android-lane.ts`

### shelve handles the picker reopening in Downloads and picks the row by id

In shelve in e2e/run-android-lane.ts the system picker reopens where it was last, so after the first pick the file is already in view. Otherwise the lane goes through the roots drawer and picks the Downloads row by android:id/title because the toolbar title also reads Downloads by then. Picking by text alone can tap the toolbar instead of the row.

Governs: `e2e/run-android-lane.ts`

### turnAndKeep leaves the Reading Position mid Document for the timed opens

turnAndKeep in e2e/run-android-lane.ts opens a fixture once, turns TURNS pages timing each, and goes back, so the Reading Position Reader keeps is mid Document. The timed opens that follow restore a real position, not the first page. Skipping the turns measures first page opens instead.

Governs: `e2e/run-android-lane.ts`

### The folder import fixture puts one match on top, one nested and one skipped

FOLDER_NAME in e2e/run-android-lane.ts names the on device folder holding one supported file on top, one in a subfolder and one unsupported file. The folder import check then proves the walk reaches subfolders and skips the rest. A flat folder proves neither half.

Governs: `e2e/run-android-lane.ts`

### FOLDER_TITLES are the metadata titles the folder matches take on the Shelf

FOLDER_TITLES in e2e/run-android-lane.ts lists Dune and Notes from the Archive, the Shelf titles the folder two matches take from their metadata. The check waits for those titles on the Shelf. Waiting for file stems finds no cell.

Governs: `e2e/run-android-lane.ts`

### check bounds each device check so a silent picker cannot hang the lane

In check in e2e/run-android-lane.ts the run races a 90 second limit because a system picker that never answers must not hang the lane and lose its numbers. Timing out turns the hang into a failed row with its message. Removing the bound stalls the whole lane on one picker.

Governs: `e2e/run-android-lane.ts`

### checkFolderImport proves the Android folder walk no unit test reaches

checkFolderImport in e2e/run-android-lane.ts proves story 25 on Android, where Import Folder picks a folder in the system tree picker and Reader shelves every supported file in it and its subfolders. That walk is the Kotlin code behind files.rs Android pick_folder, which no unit test reaches. Only the device lane exercises it.

Governs: `e2e/run-android-lane.ts`

### checkFolderImport navigates the tree picker from where the file picks left it

In checkFolderImport in e2e/run-android-lane.ts the tree picker opens where the file picks left it, in Downloads, and otherwise the lane goes through the roots drawer as shelve does. Assuming the picker home folder misses the folder. The shared navigation matches the picker actual state.

Governs: `e2e/run-android-lane.ts`

### checkFolderImport closes the background Import report with Escape before returning

checkFolderImport in e2e/run-android-lane.ts presses Escape at the end because the Import it triggers runs in the background and its report may appear after the check's Shelf assertions. Dismissing it leaves no overlay for the steps that follow. The press is only a courtesy for a report that may never show, so nothing asserts it.

Governs: `e2e/run-android-lane.ts`

### checkFolderImport matches the tree picker button labels per Android version

In checkFolderImport in e2e/run-android-lane.ts Android 8 labels the button SELECT, later versions USE THIS FOLDER and then ALLOW, and UiAutomator matches text exactly with case included. Trying one label can never tap the button on the other versions. The lane tries each exact casing in turn.

Governs: `e2e/run-android-lane.ts`

### checkLongPressSelection uses a held swipe because emulated touch has no long press

checkLongPressSelection in e2e/run-android-lane.ts proves story 85 with an input swipe held in place, because Chromium emulated touch has no long press gesture and only a device proves it. The press point is the WebView bounds from UiAutomator plus the word CSS box scaled by the device pixel ratio. An emulated tap selects nothing.

Governs: `e2e/run-android-lane.ts`

### measureShelfPaint requires the Frame files routed before it runs

measureShelfPaint in e2e/run-android-lane.ts times Shelf paints after warm ups and states that the Frame files must be routed already by prepareShelfFrame. Calling it first serves no shelf.html and the paint never happens. The routing order is a precondition of the measure.

Governs: `e2e/run-android-lane.ts`

### buildReaderFrame builds the Frame bundle into its source folder as the desktop bench does

buildReaderFrame in e2e/run-android-lane.ts builds the Reader Frame bundle into plugins/maibuk-reader, as the desktop bench does, so FRAME_DIR holds the current reader.js. Building elsewhere leaves the served bundle stale. The paint numbers then describe an old build.

Governs: `e2e/run-android-lane.ts`

### measureReader may leave the app for Shelf paint because the emulator holds no data

measureReader in e2e/run-android-lane.ts installs the bench APK, shelves fixtures, times turns and opens to the kept Reading Position, then runs Shelf paint in the app WebView. The emulator holds no one data, so the page may leave the app for the fake origin paint. That safety premise is what permits the routing.

Governs: `e2e/run-android-lane.ts`

### measureReader clean installs every run so Reader first sight is what it measures

In measureReader in e2e/run-android-lane.ts the bench APK is clean installed every run because an earlier run data keeps an older Reader copy pinned, and the first sight path in enableReader is what the lane measures. The AVD holds no one data and measureDevice never comes here. Reinstalling over old data measures the pinned copy instead.

Governs: `e2e/run-android-lane.ts`

### measureReader captures the device screen when a step fails

In the catch in measureReader in e2e/run-android-lane.ts the failure screenshot is the device screenshot, not the page screenshot, because a system picker left open covers the WebView and the page screenshot then never returns. The device shot shows what the AVD showed for the next run fix. A page screenshot hangs or shows nothing in that state.

Governs: `e2e/run-android-lane.ts`

### measureDevice never touches the app WebView or its data on a physical phone

measureDevice in e2e/run-android-lane.ts times Shelf paint in the phone Chrome with Frame files served from this machine through Playwright routing. The app, its WebView and its data are never touched and only a Chrome tab opens and closes. Driving the installed app would put a personal device at risk for a paint number.

Governs: `e2e/run-android-lane.ts`

### The frame rate lane never runs in CI and reports lane failures with exit 2

e2e/run-frames.ts builds and serves the web app, runs the frame scenarios through Playwright, writes the JSON report and exits 1 when a scenario misses its budget and 2 when the lane could not run. It never runs in CI because frame timing on a shared runner is noise. The prerequisite checks and the lane rules are recorded in e2e/README.md Frame-rate lane.

Governs: `e2e/run-frames.ts`

### ScenarioFile prerequisite marks a setup stop apart from a measurement

ScenarioFile.prerequisite in e2e/run-frames.ts is true when the scenario stopped on a setup problem such as PrerequisiteMissing, not a measurement. The runner exits 2 on that mark instead of judging a budget. Treating it as a result reports a setup failure as a frame miss.

Governs: `e2e/run-frames.ts`

### Long animation frames are named through web source maps only

In e2e/run-frames.ts each long animation frame is named through the web build source maps via resolveLongFrameSources, because the Android app bundle is not served here. Applying it to Android runs has no map to read. The web only attribution keeps the names honest.

Governs: `e2e/run-frames.ts`

### installTestKitGlobals in e2e/run-mcp-eval.ts copies every jsdom window global Node lacks

The Plugin test kit imports host UI modules that touch jsdom window globals such as MutationObserver at load time. installTestKitGlobals in e2e/run-mcp-eval.ts installs the seeds DOM globals and then copies every other jsdom window global that Node lacks, as the Vitest jsdom environment allows. Installing only the seed globals leaves later imports failing on missing globals.

Governs: `e2e/run-mcp-eval.ts`

### installTestKitGlobals skips jsdom getters that throw outside a document context

Some jsdom window getters throw when read outside a document context. installTestKitGlobals in e2e/run-mcp-eval.ts skips those globals because nothing in the test kit loads them. Failing the install on an unused throwing getter stops the eval runner before any task starts.

Governs: `e2e/run-mcp-eval.ts`

### The Plugins bench isolates its bench build and measures WebKitGTK apart from Chromium

In e2e/run-plugins-bench.ts the Plugins bench builds the web app with VITE_PLUGIN_BENCH=1 into its own directory so the flag never leaks into the E2E build. Harness errors and missing prerequisites become unmeasured reasons with exit 2 instead of crashes, and the lane never runs in CI because browser timing on a shared runner is noise. The WebKitGTK lane measures the real Tauri Linux binary because Playwright WebKit is not the WebKitGTK build the shell ships. Measuring that lane through Playwright WebKit or leaking the bench flag into the E2E build measures the wrong engine or build.

Governs: `e2e/run-plugins-bench.ts`

### The Plugins bench records a Playwright failure as unmeasured in measureChromium

measureChromium in e2e/run-plugins-bench.ts adds a Playwright failure to the report unmeasured reasons instead of treating its output as a measurement. A failed Playwright run is a harness problem, so no per measurement JSON from it can support a gate verdict. Treating it as a measurement lets a broken harness pass or fail budgets on missing data.

Governs: `e2e/run-plugins-bench.ts`

### The Plugins bench builds source-built fixture Plugins once before any lane runs

main in e2e/run-plugins-bench.ts builds the source-built fixture Plugins once before any lane runs. Both the Chromium specs and the WebKitGTK lane read those Plugins from e2e/.output/plugins, and a webkitgtk only run builds nothing else that would create them. Skipping the build on a webkitgtk only run leaves both lanes reading missing fixture Plugins, and the reuse build flag skips the build only when the folders are already on disk.

Governs: `e2e/run-plugins-bench.ts`

### DEFAULT_SAMPLES in e2e/run-reader-bench.ts defaults to 20 samples

DEFAULT_SAMPLES in e2e/run-reader-bench.ts is 20 because the enabled versus disabled start-up delta is noisy below that count. The reader bench compares Reader enabled and disabled start-up times, so too few samples let noise decide the delta. Lowering the default makes the start-up comparison swing between runs.

Governs: `e2e/run-reader-bench.ts`

### The Reader bench generates fresh fixtures with the same generators as the committed small fixtures

main in e2e/run-reader-bench.ts generates its large PDF and EPUB fresh into a temporary folder each run using the same generators as the committed small fixtures, and removes the folder after the run. Fresh generation keeps large fixtures out of the repository while preserving generator parity with the small fixtures. Hand written per run fixtures or committed large files break that parity and bloat the repository.

Governs: `e2e/run-reader-bench.ts`

### The Reader bench builds the Reader Frame bundle before the Shelf paint spec runs

main in e2e/run-reader-bench.ts builds the Reader Frame bundle from this checkout before the Shelf paint spec runs, as the Vitest setup does. The Shelf paint spec serves the Frame from the Reader source folder in plugins/maibuk-reader. Running the spec before the build serves a stale or missing Frame bundle.

Governs: `e2e/run-reader-bench.ts`

### The Reader bench converts harness failures to could not measure exit 2

The top level handler in e2e/run-reader-bench.ts catches a harness failure, prints could not measure, and exits 2. A harness failure means the bench produced no measurement, so exit 2 distinguishes it from a gate failure at exit 1. Crashing instead loses that distinction for callers reading the exit code.

Governs: `e2e/run-reader-bench.ts`

### e2e/run-steps.d.mts mirrors run-steps.mjs types for the TypeScript frame runner

The TypeScript frame runner in e2e/run-frames.ts imports the plain JavaScript steps from e2e/run-steps.mjs. e2e/run-steps.d.mts declares those step types so the TypeScript runner imports them typed. Without the mirror types the frame runner cannot import the shared steps with types.

Governs: `e2e/run-steps.d.mts`

### buildWeb in e2e/run-steps.mjs fetches the dictation WASM first and builds to the caller chosen directory

buildWeb in e2e/run-steps.mjs imports the vendored Moonshine WASM, so on a clean checkout it fetches that runtime first and caches it by digest, making later fetches no-ops. E2E_REUSE_BUILD=1 skips the whole build when iterating on specs only, and the frame-rate lane asks for sourcemaps to name the code behind a long animation frame. The outDir option lets a lane such as the Plugins bench build into its own directory so its VITE_PLUGIN_BENCH=1 flag never leaks into the E2E build, and env adds build time variables on top of the E2E only Built-in seed, Plugin Endpoint seam, and Update seam flags. Building before the fetch on a clean checkout or sharing the E2E output directory breaks the build or leaks lane flags into it.

Governs: `e2e/run-steps.mjs`

### buildWeb in e2e/run-steps.mjs compiles the E2E only Built-in seed in only for E2E builds

buildWeb in e2e/run-steps.mjs sets VITE_BUILD_TARGET=web and VITE_E2E_BUILTIN_SEED=1 for the E2E web build. The E2E only Built-in seed in src/features/plugins/builtin.ts compiles in only there, and every other build drops it. Setting the seed in shared build paths ships test seed Plugins in builds that must not carry them.

Governs: `e2e/run-steps.mjs`

### buildWeb in e2e/run-steps.mjs compiles the E2E only Update seam in only for E2E builds

buildWeb in e2e/run-steps.mjs sets VITE_E2E_UPDATE_SEAM=1 for the E2E web build. The E2E only Update seam in src/features/update/e2e-seam.ts, which exposes window.__maibukUpdateSeam for the Update specs, compiles in only there, and every other build drops it. Gating the seam on the Built-in seed flag tied two unrelated test seams together and hid which build actually installs the updater seam.

Governs: `e2e/run-steps.mjs`

### buildWeb in e2e/run-steps.mjs compiles the E2E only Plugin Endpoint seam in only for E2E builds

buildWeb in e2e/run-steps.mjs sets VITE_E2E_ENDPOINT_SEAM=1 for the E2E web build. The E2E only Plugin Endpoint seam in src/features/plugins/endpoint-seam.ts and the Plugin launch seam in src/features/plugins/launch-seam.ts, gated by ENDPOINT_SEAM_ENABLED in src/main.tsx, compile in only there, and every other build drops them. Gating the seams on the Built-in seed flag tied unrelated test seams together and hid which build actually installs the Endpoint seam.

Governs: `e2e/run-steps.mjs`, `src/main.tsx`

### The Sync E2E lane runs a fresh PocketBase per run and sweeps SIGKILL leftovers on the next run

e2e/run-sync.mjs starts a fresh PocketBase with the maibuk-sync migrations and the web build for this run only, then stops both and deletes the data however the run ends, including Ctrl+C or a crash. A runner killed outright with SIGKILL cannot clean up, so the next run sweeps what it left behind. The lane stays out of pnpm test:e2e and out of CI, with arguments passed to playwright test. Sharing one server across runs or skipping the sweep carries state or orphan servers into later runs.

Governs: `e2e/run-sync.mjs`

### The E2E runner reserves --allow-planned for slices being built and --no-preflight for screenshot before runs

In e2e/run.mjs the --allow-planned option lets the coverage guard accept planned matrix rows while a slice is being built, and the finished suite never needs it. The --no-preflight option skips the guard, its self-tests, and the typecheck for the before run in scripts/pr-screenshots.sh. E2E_REUSE_BUILD=1 skips the web build when iterating on specs only. Accepting planned rows in the finished suite masks missing specs, and using --no-preflight elsewhere skips the guard and typecheck that normally gate the E2E run.

Governs: `e2e/run.mjs`

### e2e/sync-server.d.mts mirrors sync-server.mjs types without enabling allowJs project-wide

tsc type-checks the sync server tests against e2e/sync-server.mjs through the declarations in e2e/sync-server.d.mts. Declaring the types in a mirror file keeps allowJs off project-wide. Enabling allowJs project-wide to import the plain JavaScript module widens type-checking far beyond this control module.

Governs: `e2e/sync-server.d.mts`

### e2e/sync-server.mjs never prints passwords, tokens, or note content

The local sync server in e2e/sync-server.mjs runs PocketBase with the maibuk-sync migrations on a free port with its own data directory, deleted when the server stops. run-sync.mjs owns the process lifecycle around it. Nothing in the module prints a password, a token, or note content, so lane logs stay free of the superuser credential and Library content it seeds. Printing those values puts credentials and author content in terminal output and logs.

Governs: `e2e/sync-server.mjs`

### sweepStaleRuns in e2e/sync-server.mjs kills a leftover PocketBase pid only after confirming it still runs PocketBase

sweepStaleRuns in e2e/sync-server.mjs removes what an earlier Sync lane run left behind when its runner died without cleaning up, including its PocketBase, its web server, and its data directory. It kills the recorded PocketBase pid only when that pid still runs PocketBase. Killing a recorded pid without that check can kill an unrelated process that reused the pid after the runner died.

Governs: `e2e/sync-server.mjs`

### startSyncServer in e2e/sync-server.mjs returns stopSync for exit handlers beside the waiting stop

startSyncServer in e2e/sync-server.mjs starts PocketBase with a fresh data directory and one superuser, and returns its URL, the superuser credentials for seeding accounts through the admin API, and stop. stop kills the process and deletes the directory after waiting for exit, and stopSync does the same without waiting for an exit handler. An exit handler cannot await the graceful stop, so emergency teardown uses stopSync.

Governs: `e2e/sync-server.mjs`

### startSyncServer in e2e/sync-server.mjs upserts the superuser before serving so the migrations apply first

startSyncServer in e2e/sync-server.mjs runs the PocketBase superuser upsert with the system and maibuk-sync migrations directory before it spawns serve with the same migrations directory. The upsert applies those migrations before serve starts and creates the superuser the lane seeds accounts with through the admin API. Serving before the upsert starts PocketBase without the migrations the upsert was relied on to apply for this run.

Governs: `e2e/sync-server.mjs`
