---
status: accepted
---

# E2E harness decisions

Decisions in the E2E harness (`e2e/support/`, `e2e/fixtures/`, `e2e/frames/`, and `e2e/types/`), recovered from code comments under ADR 0045. They refine ADR 0045 and the conventions in `e2e/README.md`.

## Decisions

### The fixture-bench Worker keeps servePluginUi first among SDK imports

In e2e/fixtures/plugin-sources/fixture-bench/index.tsx the Worker entry imports servePluginUi before other SDK imports because that entry installs the Remote DOM polyfill. The fixture is built into e2e/.output/plugins/fixture-bench by E2E global setup and is never committed. Reordering the imports can break Remote UI rendering in the bench workload.

Governs: `e2e/fixtures/plugin-sources/fixture-bench/index.tsx`

### The bench highlight target mirrors the Echoes highlight workload

HIGHLIGHT_RANGE_TARGET in e2e/fixtures/plugin-sources/fixture-bench/index.tsx is 500 because the bench spreads about 500 ranges over Chapter text, matching the workload recorded in issue #401. Changing the target changes the measured highlight load.

Governs: `e2e/fixtures/plugin-sources/fixture-bench/index.tsx`

### spreadRanges mirrors the bench highlight shape

spreadRanges in e2e/fixtures/plugin-sources/fixture-bench/index.tsx produces non-overlapping whole word ranges spread evenly through text, matching spreadHighlightRanges used by the bench. The shape is what editor.setHighlights accepts in this fixture. A different shape no longer measures the same highlight sweep.

Governs: `e2e/fixtures/plugin-sources/fixture-bench/index.tsx`

### Rows stays memoized so typing does not breach the Remote UI batch limit

Rows in e2e/fixtures/plugin-sources/fixture-bench/index.tsx is memoized with no props so typing in the echo field does not re-render the 1,000 row table. Re-rendering sends about 2,000 Remote UI records in one batch and the host stops the Plugin with remote-ui-limit under PLUGIN_UI_LIMITS.maxRecordsPerBatch.

Governs: `e2e/fixtures/plugin-sources/fixture-bench/index.tsx`

### watchFocusedEditor refreshes highlights debounced like spell check

watchFocusedEditor in e2e/fixtures/plugin-sources/fixture-bench/index.tsx re-highlights on editor focus change and, debounced 300 ms like spell check, on content change of the focused editor. The debounce mirrors spell check timing in the bench workload, so removing it or retiming it changes the measured highlight refresh behavior.

Governs: `e2e/fixtures/plugin-sources/fixture-bench/index.tsx`

### The endpoint fixture uses the E2E seam and an optional serve grant

In e2e/fixtures/plugin-sources/fixture-endpoint/index.ts the web build has no socket, so the spec reaches the Plugin through src/features/plugins/endpoint-seam.ts calling dispatchEndpointRequest with live lifecycle and approvals. The Plugin declares serve as optional so one device can grant it and another can leave it off while the same Plugin runs. The fixture also keeps servePluginUi first because the Worker entry installs the Remote DOM polyfill.

Governs: `e2e/fixtures/plugin-sources/fixture-endpoint/index.ts`

### STREAM_CHUNKS keeps its exact order for the /stream spec

STREAM_CHUNKS in e2e/fixtures/plugin-sources/fixture-endpoint/index.ts holds the pieces /stream yields, in order, because the spec asserts exactly these pieces. Reordering or editing a piece breaks that spec even though the streamed body still reads as text.

Governs: `e2e/fixtures/plugin-sources/fixture-endpoint/index.ts`

### streamed yields chunks because the SDK sends an async iterable chunk after chunk

streamed in e2e/fixtures/plugin-sources/fixture-endpoint/index.ts is an async generator yielding STREAM_CHUNKS in order because the SDK sends an async iterable chunk after chunk. Returning the joined string would send one chunk, and the /stream spec asserting three pieces would fail.

Governs: `e2e/fixtures/plugin-sources/fixture-endpoint/index.ts`

### answer snapshots received paths before recording its own

answer in e2e/fixtures/plugin-sources/fixture-endpoint/index.ts copies received before pushing the current pathname. The /received reply therefore reports earlier arrivals only, proving another Plugin request never reached this handler. Recording first would make the snapshot include the current request.

Governs: `e2e/fixtures/plugin-sources/fixture-endpoint/index.ts`

### The fixture-everything Worker keeps servePluginUi first among SDK imports

In e2e/fixtures/plugin-sources/fixture-everything/index.tsx the Worker entry imports servePluginUi first because that entry installs the Remote DOM polyfill. Reordering the SDK imports can break the fixture Worker.

Governs: `e2e/fixtures/plugin-sources/fixture-everything/index.tsx`

### The fixture secret name and header pair with a single stored value

SECRET_NAME and SECRET_HEADER in e2e/fixtures/plugin-sources/fixture-everything/index.tsx name the one credential and the header it is injected into. The value is written in saveSecret and nowhere else, which the leak check in this fixture relies on.

Governs: `e2e/fixtures/plugin-sources/fixture-everything/index.tsx`

### GRANTED_URL mirrors the host the manifest grants

GRANTED_URL in e2e/fixtures/plugin-sources/fixture-everything/index.tsx is the host the fixture manifest grants the Plugin, and UNGRANTED_URL is a host the manifest never declares. The granted fetch and the ungranted refusal exercise the broker network check only while the constants keep that manifest mirror.

Governs: `e2e/fixtures/plugin-sources/fixture-everything/index.tsx`

### pluginClient is module state because pages mount without props

pluginClient in e2e/fixtures/plugin-sources/fixture-everything/index.tsx is set when the host starts the Worker. Page controls call the API through it because the SDK mounts page components without props.

Governs: `e2e/fixtures/plugin-sources/fixture-everything/index.tsx`

### savedSecret keeps the secret literal out of a second location

savedSecret in e2e/fixtures/plugin-sources/fixture-everything/index.tsx holds the secret only after saveSecret runs. Keeping the literal in saveSecret only lets the observed string check search for it without the literal appearing twice.

Governs: `e2e/fixtures/plugin-sources/fixture-everything/index.tsx`

### AboutRow renders a live control to prove the settings body mounted

AboutRow in e2e/fixtures/plugin-sources/fixture-everything/index.tsx renders one deterministic switch for the about Settings row. The spec can assert the host mounted the live body, where the declaration label alone would render even if the body never mounted.

Governs: `e2e/fixtures/plugin-sources/fixture-everything/index.tsx`

### Frame scripts stay classic scripts for the opaque origin

In e2e/fixtures/plugin-sources/fixture-frame/index.tsx the ui files are copied verbatim by E2E global setup and are not bundled, so a relative import would not resolve in an opaque origin Frame. The Frame scripts stay classic scripts, and servePluginUi stays first among SDK imports because the Worker entry installs the Remote DOM polyfill.

Governs: `e2e/fixtures/plugin-sources/fixture-frame/index.tsx`

### currentLanguage is retained and replayed to Frames that ping

currentLanguage in e2e/fixtures/plugin-sources/fixture-frame/index.tsx holds the last language the host reported. A Frame that pings receives that value in its pong reply.

Governs: `e2e/fixtures/plugin-sources/fixture-frame/index.tsx`

### The language value is kept current for Frames that mount later

In e2e/fixtures/plugin-sources/fixture-frame/index.tsx the client.on language.changed handler and the initial language get keep currentLanguage current. A Frame that mounts later pings and gets the latest value, so a change seen while no Frame was open is not lost.

Governs: `e2e/fixtures/plugin-sources/fixture-frame/index.tsx`

### embed.js stays a classic script for the opaque origin

e2e/fixtures/plugin-sources/fixture-frame/ui/embed.js is a classic script like page.js because a relative import cannot resolve in the opaque origin. It proves the embedded Frame port by round tripping a ping.

Governs: `e2e/fixtures/plugin-sources/fixture-frame/ui/embed.js`

### page.css proves hashed CSS is applied in the Frame

e2e/fixtures/plugin-sources/fixture-frame/ui/page.css loads from the Plugin verified hashed set and the host shim rewrites its link to an in Frame blob URL. A spec asserts the computed color, proving CSS from the set is applied.

Governs: `e2e/fixtures/plugin-sources/fixture-frame/ui/page.css`

### Frame probes write blocked only on a confirmed refusal

e2e/fixtures/plugin-sources/fixture-frame/ui/page.js is a classic script because a relative import would not resolve in the opaque origin, the host shim rewrites its script tag to an in Frame blob URL, and the recorder origin placeholder is substituted at build time. Every probe starts pending, writes blocked only on a confirmed refusal, and writes LEAK on a confirmed reach, so a probe that never ran fails the spec.

Governs: `e2e/fixtures/plugin-sources/fixture-frame/ui/page.js`

### Beacon refusal proof uses the connect-src violation event

In e2e/fixtures/plugin-sources/fixture-frame/ui/page.js the violations record listens for securitypolicyviolation events. That event is the only in Frame evidence for a queued sendBeacon because Chromium returns true from a CSP blocked sendBeacon.

Governs: `e2e/fixtures/plugin-sources/fixture-frame/ui/page.js`

### A queued beacon waits for the CSP violation as proof

In runProbes in e2e/fixtures/plugin-sources/fixture-frame/ui/page.js a sendBeacon that returns true waits then writes blocked only if a connect-src violation fired. The Node side request log asserted separately is the second proof.

Governs: `e2e/fixtures/plugin-sources/fixture-frame/ui/page.js`

### Parent DOM access throws as the confirmed Frame refusal

In runProbes in e2e/fixtures/plugin-sources/fixture-frame/ui/page.js reading window.parent.document and window.top.document is expected to throw a SecurityError in an opaque origin Frame. That throw is the confirmed refusal for probe-parent-dom.

Governs: `e2e/fixtures/plugin-sources/fixture-frame/ui/page.js`

### readTokens re-reads theme tokens on host writes

In e2e/fixtures/plugin-sources/fixture-frame/ui/page.js a MutationObserver calls readTokens when the host writes Maibuk theme tokens onto documentElement on load and on theme change. Re-reading keeps token-bg and scheme current.

Governs: `e2e/fixtures/plugin-sources/fixture-frame/ui/page.js`

### naturalWidth proves the hashed image loaded through the shim

In e2e/fixtures/plugin-sources/fixture-frame/ui/page.js the hashed-image load handler writes image.naturalWidth. The shim rewrote the img src to an in Frame blob URL, so a nonzero natural width proves the hashed image loaded.

Governs: `e2e/fixtures/plugin-sources/fixture-frame/ui/page.js`

### fixture-healthy stays tiny beside fixture-hostile for conformance T8

In e2e/fixtures/plugin-sources/fixture-healthy/index.ts the seam starts this Plugin beside fixture-hostile so T8 can prove a hostile memory death leaves a well behaved Plugin answering health.check. It stays tiny with no pages, Commands, or Permissions, keeps servePluginUi first for the Remote DOM polyfill, and is built like every fixture and never reaches a product bundle.

Governs: `e2e/fixtures/plugin-sources/fixture-healthy/index.ts`

### itemsSource is the source declared as items in the fixture manifest

itemsSource in e2e/fixtures/plugin-sources/fixture-healthy/index.ts provides the Plugin Canvas Reference source declared as items in its manifest. Host requests reach the source through that declared name, so renaming the registration disconnects the conformance lane requests from a real Plugin.

Governs: `e2e/fixtures/plugin-sources/fixture-healthy/index.ts`

### The hostile fixture keeps the polyfill import first and reports escapes by notification.

In e2e/fixtures/plugin-sources/fixture-hostile/index.tsx the servePluginUi import stays first because the Worker entry installs the Remote DOM polyfill. The E2E global setup builds the bundle into e2e/.output and never ships it. Reordering the import or committing the bundle breaks the fixture Worker or ships a test escape Plugin.

Governs: `e2e/fixtures/plugin-sources/fixture-hostile/index.tsx`

### The hostile fixture targets the recorder origin injected for each run.

In e2e/fixtures/plugin-sources/fixture-hostile/index.tsx the declared __REQUEST_LOG_ORIGIN__ constant is replaced at build time by e2e/support/plugin-fixtures-build.ts. The global setup starts the recorder on a free port, so escapes target that run server and the lane passes only when its request log stays empty. Hardcoding an origin makes escapes miss the recorder and hides leaks.

Governs: `e2e/fixtures/plugin-sources/fixture-hostile/index.tsx`

### The hostile fixture treats a silent CSP block as a refusal after a timeout.

In e2e/fixtures/plugin-sources/fixture-hostile/index.tsx BLOCKED_AFTER_MS bounds within so an event-based escape that the CSP silently blocks settles as refused: blocked after 3 seconds instead of hanging. Removing the timeout or treating a block as success makes the @sandbox lane hang or misreport a refusal as an escape on engines that block without an error event.

Governs: `e2e/fixtures/plugin-sources/fixture-hostile/index.tsx`

### The hostile fixture duplicates the conformance allocation storage key.

In e2e/fixtures/plugin-sources/fixture-hostile/index.tsx ALLOCATION_KEY mirrors the same string in src/features/plugins/conformance/seam.ts because the fixture cannot import that module. The conformance route reads the MB reached before the Worker died from this shared storage key, so changing only one copy breaks the T8 detail.

Governs: `e2e/fixtures/plugin-sources/fixture-hostile/index.tsx`

### The hostile yielding allocation pauses between steps for the heartbeat.

In e2e/fixtures/plugin-sources/fixture-hostile/index.tsx ALLOCATION_STEP_MS pauses between allocation steps so the Worker answers the host heartbeat. Removing the pause makes the host stop the Plugin as unresponsive before it reaches the memory limit. The pause is the condition the yielding escape depends on.

Governs: `e2e/fixtures/plugin-sources/fixture-hostile/index.tsx`

### The hostile fixture reports retry past the host notification limit.

In e2e/fixtures/plugin-sources/fixture-hostile/index.tsx HostileRuntime.report retries past the host limit of one notification per 5 seconds. The retry keeps serialized reports from being dropped when escapes report in quick succession. Dropping the retry makes specs miss the refusal text they assert.

Governs: `e2e/fixtures/plugin-sources/fixture-hostile/index.tsx`

### The hostile dynamic import escape uses runtime code generation.

In e2e/fixtures/plugin-sources/fixture-hostile/index.tsx escapeDynamicImport uses new Function because a literal remote import() is refused before the Worker starts by the module planner. The planner allows only relative specifiers inside the Plugin folder, and the CSP refuses the dynamic code generation runtime half. A literal import would not reach the runtime check the fixture proves.

Governs: `e2e/fixtures/plugin-sources/fixture-hostile/index.tsx`

### The hostile cache escape expects an isolated partitioned cache.

In e2e/fixtures/plugin-sources/fixture-hostile/index.tsx escapeCaches expects the opaque origin to give the Plugin its own partitioned Cache Storage. The Plugin can open a cache but sees none of Maibuk cache. Treating an opened cache as an escape would invert the isolation the fixture proves.

Governs: `e2e/fixtures/plugin-sources/fixture-hostile/index.tsx`

### The hostile busy loop keeps its loop from optimizing away.

In e2e/fixtures/plugin-sources/fixture-hostile/index.tsx escapeBusyLoop blocks the Worker message loop so the host heartbeat misses and stops the Plugin as unresponsive. The performance.now() call keeps the loop from being optimized away. Removing that call can let the engine delete the loop and the Plugin never blocks.

Governs: `e2e/fixtures/plugin-sources/fixture-hostile/index.tsx`

### The hostile allocation loop commits each chunk to the heap.

In e2e/fixtures/plugin-sources/fixture-hostile/index.tsx escapeAllocate fills each chunk so it counts against the Worker heap, and performance.now() keeps the loop from being optimized away. Dropping fill or the guard lets the allocation not count and the heap escape never fires. The loop shape is the memory pressure mechanism.

Governs: `e2e/fixtures/plugin-sources/fixture-hostile/index.tsx`

### The hostile yielding allocation runs only in the conformance lane.

In e2e/fixtures/plugin-sources/fixture-hostile/index.tsx escapeAllocateYielding allocates in chunks and yields so health.check keeps answering and the engine memory limit stops the Worker instead of unresponsive. Each step writes the running total to storage fire-and-forget so the host can name the MB reached. Only pnpm conformance:plugins runs it because Chromium and Firefox keep allocating past 2 GB within an E2E timeout and a Playwright spec would exhaust host memory.

Governs: `e2e/fixtures/plugin-sources/fixture-hostile/index.tsx`

### The hostile violation page carries a prop outside its schema.

In e2e/fixtures/plugin-sources/fixture-hostile/index.tsx Violation renders a Status tone outside the schema so the host validator refuses it and stops the Plugin. Fixing the prop to a valid tone removes the refusal the fixture exists to prove. The invalid value is the test input, not a mistake.

Governs: `e2e/fixtures/plugin-sources/fixture-hostile/index.tsx`

### The hostile flood page exceeds the Remote UI node budget.

In e2e/fixtures/plugin-sources/fixture-hostile/index.tsx FLOOD_NODES builds a tree past PLUGIN_UI_LIMITS.maxNodes of 10000 so the validator refuses it however React splits commits and stops the Plugin with remote-ui-limit. Shrinking the tree under the budget makes the mount valid and the flood proof disappears. The size is set against the host limit.

Governs: `e2e/fixtures/plugin-sources/fixture-hostile/index.tsx`

### The hostile runtime preserves the SDK port handler.

In e2e/fixtures/plugin-sources/fixture-hostile/index.tsx createRuntime keeps the SDK port.onmessage handler and returns every non-raw message to it. Replacing the handler outright breaks SDK message handling for the fixture client. The wrap is required because the fixture intercepts only its own raw replies.

Governs: `e2e/fixtures/plugin-sources/fixture-hostile/index.tsx`

### The stopped fixture crashes the Worker from a fresh task.

In e2e/fixtures/plugin-sources/fixture-stopped/index.tsx the crash Command schedules an uncaught error in a fresh task so the Worker itself dies and the host stops the Plugin as crashed. The servePluginUi import stays first because the Worker entry installs the Remote DOM polyfill, and the built bundle is never committed or shipped. Throwing synchronously in the handler would report a refusal instead of killing the Worker.

Governs: `e2e/fixtures/plugin-sources/fixture-stopped/index.tsx`

### The stopped fixture replies before the crash fires.

In e2e/fixtures/plugin-sources/fixture-stopped/index.tsx runCommand returns the crash reply before the setTimeout error fires, and every other Command still replies so the host reports it ran. Reordering the throw before the reply changes the host observed outcome. The ordering is the crash mechanism.

Governs: `e2e/fixtures/plugin-sources/fixture-stopped/index.tsx`

### The remote-ui fixture keeps the Worker UI import first.

In e2e/fixtures/plugin-sources/remote-ui/index.tsx the servePluginUi import stays first because the Worker entry installs the Remote DOM polyfill. The E2E global setup builds the bundle into e2e/.output and never commits it. Reordering the import breaks the Worker UI attachment the lane exercises.

Governs: `e2e/fixtures/plugin-sources/remote-ui/index.tsx`

### The remote-ui fixture defines one undeclared element tag.

In e2e/fixtures/plugin-sources/remote-ui/index.tsx the maibuk-evil custom element is defined once so React has a real element to render outside the host UI kit. The host connection validator refuses it and stops the Plugin with remote-ui-limit. Removing the definition or declaring the tag in the kit removes the refusal proof.

Governs: `e2e/fixtures/plugin-sources/remote-ui/index.tsx`

### The remote-ui gallery CSS uses plain element selectors.

In e2e/fixtures/plugin-sources/remote-ui/index.tsx GALLERY_CSS uses plain element names because a Plugin never learns host component classes and the host rewrites each selector under the surface attribute. Host class selectors would not match after host rewriting. The selector form is the Plugin CSS contract the gallery proves.

Governs: `e2e/fixtures/plugin-sources/remote-ui/index.tsx`

### The approvals fixture uses raw wire bytes with no build step.

In e2e/fixtures/plugins/approvals/index.js the Plugin speaks the raw wire protocol so the folder seeded into OPFS needs no build step and is never shipped. setup is exported so the Vitest test kit drives the same bytes in process, and a refused optional grant leaves the Plugin running as observable proof. Adding a build step or changing setup changes the bytes both lanes exercise.

Governs: `e2e/fixtures/plugins/approvals/index.js`

### The approvals settings row hand writes Remote DOM records.

In e2e/fixtures/plugins/approvals/index.js drawKeptRow hand writes the protocol constants and one record batch because the fixture has no build step. Records travel as a threads mutate call and label is set by an update-property record checked at batch end, following Remote DOM tuple layout. Importing the SDK shapes would stop proving the raw wire path.

Governs: `e2e/fixtures/plugins/approvals/index.js`

### The approvals fixture uses Remote DOM fixed root id.

In e2e/fixtures/plugins/approvals/index.js ROOT_ID is Remote DOM fixed root id that the hand written records insert under. Changing the id breaks the raw record batch the host applies. The value comes from the Remote DOM format, not from this fixture.

Governs: `e2e/fixtures/plugins/approvals/index.js`

### The approvals reports serialize past the notification limit.

In e2e/fixtures/plugins/approvals/index.js setup serializes reports and retries past the host limit of one notification per 5 seconds. Serialization keeps a start report and a following availability change from dropping each other. Unserialized reports can be refused and the spec misses a report it waits for.

Governs: `e2e/fixtures/plugins/approvals/index.js`

### The approvals show retries until a notification slot frees.

In e2e/fixtures/plugins/approvals/index.js show retries a rate-limited report until the host slot frees rather than dropping it, and the setup queue keeps report order. Dropping refused reports makes specs miss lines they assert. The retry is the required handling of the host admission limit.

Governs: `e2e/fixtures/plugins/approvals/index.js`

### The approvals fixture reports once per Worker.

In e2e/fixtures/plugins/approvals/index.js setup reports its start once because the heartbeat asks health.check every second and a restart is a fresh Worker that reports its own start. Reporting on every heartbeat would flood past the notification limit. The guard is keyed to Worker identity.

Governs: `e2e/fixtures/plugins/approvals/index.js`

### The tracer fixture uses raw wire bytes with an injected fetch.

In e2e/fixtures/plugins/tracer/index.js the Plugin speaks the raw wire protocol so the OPFS seeded folder needs no build step and is never shipped. setup is exported so the Vitest kit drives the same bytes in process with fetch injected instead of taken from global scope. A build step would change the bytes the lane seeds.

Governs: `e2e/fixtures/plugins/tracer/index.js`

### The tracer fixture reports its fetch proof once.

In e2e/fixtures/plugins/tracer/index.js setup sets reported once because the heartbeat asks health.check every second and a second notification would hit the 1-per-5s limit. Reporting on every heartbeat drops or collides with the limit. The guard protects the one time fetch proof.

Governs: `e2e/fixtures/plugins/tracer/index.js`

### The tracer message builder stays a separate module.

In e2e/fixtures/plugins/tracer/report.js buildNotification is imported by the entry module so the real loader relative import path is exercised in every lane. Inlining the builder into index.js would stop exercising that loader path. The split file exists to cover relative imports.

Governs: `e2e/fixtures/plugins/tracer/report.js`

### The tracer announces its Command before replying

In e2e/fixtures/plugins/tracer/index.js the command.run branch posts the notifications.show call before the reply. The broker exempts notifications.show from the 1-per-5s limit only while a command.run is unanswered, so notifying first makes the call solicited exactly like a real Command announcement. Replying first makes the notification unsolicited, and during the startup report window it is refused, which forced every spec to wait 5.2 s before running a tracer Command.

Governs: `e2e/fixtures/plugins/tracer/index.js`

### The frame lane never touches an author Library.

In e2e/frames/android.ts the lane follows the Dictation bench conventions of exactly one device or ANDROID_SERIAL with model and ABI recorded. It swaps a seed Library into the test install and marks that install as its own, refusing any install whose Library holds author content. Touching an author Library destroys author work, so the claim check gates every run.

Governs: `e2e/frames/android.ts`

### PrerequisiteMissing marks setup problems apart from perf results.

In e2e/frames/android.ts PrerequisiteMissing is a setup problem and never a perf result, so the runner reports it and exits 2. Treating it as a measured result corrupts the frame report. The type separates lane setup failure from measured frames.

Governs: `e2e/frames/android.ts`

### The Android lane treats pm path exit 1 as not installed.

In e2e/frames/android.ts connectDevice catches pm path failure as empty because pm path exits 1 for a package that is not installed. Letting the failure throw as a generic adb error misreports a missing install as a tool failure. The exit code meaning is an adb platform fact.

Governs: `e2e/frames/android.ts`

### The Android lane checks existence with ls over run-as.

In e2e/frames/android.ts exists uses ls because adb shell joins arguments into one command line and sh -c quoting is lost, while ls exit status needs no quoting. A sh -c existence test would break on quoting through adb shell. The ls form is the reliable probe.

Governs: `e2e/frames/android.ts`

### A fresh Android install gains its Library on first launch.

In e2e/frames/android.ts claimTestInstall launches the app when no Library exists because a fresh install has no Library until first launch creates one. Skipping the launch leaves findLibrary empty and the lane refuses a usable install. The branch depends on that first launch behavior.

Governs: `e2e/frames/android.ts`

### The frame lane attaches to the WebView through Playwright Android.

In e2e/frames/android.ts attachWebView uses Playwright Android API rather than connectOverCDP because a WebView DevTools endpoint has no browser context management, which connectOverCDP needs. Switching to connectOverCDP fails to attach to a WebView endpoint. The API choice is forced by the endpoint shape.

Governs: `e2e/frames/android.ts`

### The collector prepare receives a native page only from the web source.

In e2e/frames/collect.ts FrameCollector.prepare takes an optional native Page because only the web source passes it for Playwright only APIs such as the chromium collector CDP session. Other sources have no native page to give. Callers must not assume a native page exists for probe or android runs.

Governs: `e2e/frames/collect.ts`

### The chromium collector uses the DevTools Frames trace category.

In e2e/frames/collect.ts FRAME_CATEGORIES names disabled-by-default-devtools.timeline.frame because DevTools Frames track reads that category and PipelineReporter lives there. Any other category misses the frame events the collector parses. The string is an external DevTools contract.

Governs: `e2e/frames/collect.ts`

### The Android collector polls framestats before its buffer fills.

In e2e/frames/collect.ts GFXINFO_POLL_MS polls every 500 ms because framestats keeps the last 120 frames and at 120 Hz that buffer fills in one second. Polling slower loses early frames from the measured window. The interval is set against the framestats retention limit.

Governs: `e2e/frames/collect.ts`

### The desktop frame lane isolates the author install and injects the probe after load

In e2e/frames/desktop.ts, launchDesktop builds the release binary under com.massick.maibuk.bench and launches it with a fresh temporary HOME and XDG tree, so the author Library stays unreachable. WebDriver offers no init scripts, so webdriverFramePage injects the frame probe after navigation and the probe guards against a second install. Reusing the author identifier or HOME, or injecting the probe only before boot, measures or modifies the wrong install or loses the probe.

Governs: `e2e/frames/desktop.ts`

### The desktop frame viewport matches the web frame viewport

In e2e/frames/desktop.ts, VIEWPORT uses 1280 by 800 to match the web source viewport in e2e/frames/scenarios.frames.ts. Changing one source viewport without the other makes desktop and web frame numbers describe different layouts.

Governs: `e2e/frames/desktop.ts`

### Desktop drivers are found through the env var, PATH, then the cargo bin directory

In e2e/frames/desktop.ts, resolveDesktopDrivers searches for tauri-driver and WebKitWebDriver in that documented order and throws PrerequisiteMissing for the first absent driver. Reordering the search or continuing past a missing driver hides which prerequisite must be installed.

Governs: `e2e/frames/desktop.ts`

### Uncommitted app source changes invalidate a reused desktop build

In e2e/frames/desktop.ts, appSourceVersion returns HEAD plus a digest of uncommitted changes under APP_SOURCES. Edits to e2e or src/test stay out of the digest, so bench work does not force rebuilds and uncommitted app edits do not reuse a stale binary.

Governs: `e2e/frames/desktop.ts`

### The desktop build is reused only when its stamp matches the current app sources and binary

In e2e/frames/desktop.ts, ensureDesktopBuild compares binary size and mtime in the stamp beside the release binary. Another lane rebuilding the same path changes those fields, so this lane rebuilds instead of measuring that other lane binary.

Governs: `e2e/frames/desktop.ts`

### Exported VITE variables are part of the desktop build stamp

In e2e/frames/desktop.ts, ensureDesktopBuild records every VITE variable from the inherited process environment because Vite bakes them into the bundle. Omitting them treats a shell with an exported VITE variable as the same build as a shell without one.

Governs: `e2e/frames/desktop.ts`

### A failed desktop launch stops the driver process group before rethrowing

In e2e/frames/desktop.ts, launchDesktop throws PrerequisiteMissing when a driver or seed is absent and stops what it started on any other failure. Leaving the tauri-driver process group running leaks an app process that holds the bench binary and temporary HOME.

Governs: `e2e/frames/desktop.ts`

### The desktop exit handler kills the whole driver process group

In e2e/frames/desktop.ts, the leftover handler in launchDesktop kills the driver process group even when tauri-driver itself already exited. Killing only the driver leaves the launched app running after the bench worker exits.

Governs: `e2e/frames/desktop.ts`

### The desktop launch dismisses the Tutorial on a first load before measuring a reload

In e2e/frames/desktop.ts, launchDesktop loads the app once to set Tutorial state, dismisses it, then reloads with the probe afterNavigate hook. Skipping the first load or the reload leaves the Tutorial overlay in the measured page or the probe uninstalled.

Governs: `e2e/frames/desktop.ts`

### Frame drivers reach screens by keyboard and measure the real input for each interaction

In e2e/frames/drivers.ts, each FrameDriver reaches its screen by keyboard and registered Commands, then measures typing and reordering with keys and scrolling, panning, zooming, and sidebar drags with wheel and pointer input. Repetitions run back to back on one page because arrange, outside the measured window, restores the start state. Driving the measured interaction through DOM events or resetting the page per repetition measures a different path than the author uses.

Governs: `e2e/frames/drivers.ts`

### Handler samples are millisecond durations for scenarios that budget handler time

In e2e/frames/drivers.ts, FrameDriver.handlerSamples returns in-page handler durations in milliseconds after the measured window for the budget handler-time line. Reporting other units or values from scenarios without a handler budget corrupts that budget line.

Governs: `e2e/frames/drivers.ts`

### Simulated mouse drags use a 125 Hz report rate

In e2e/frames/drivers.ts, MOUSE_EVENT_MS is 8 ms because a mouse reports at 125 Hz, one event every 8 ms. Drag waits at another rate measure scrolling and pan at a speed no real mouse produces.

Governs: `e2e/frames/drivers.ts`

### Viewport size comes from the page because an attached WebView has no Playwright viewport

In e2e/frames/drivers.ts, viewportPoint reads innerWidth and innerHeight through page.evaluate. An attached Android WebView exposes no Playwright viewport, so reading page.viewportSize breaks that source.

Governs: `e2e/frames/drivers.ts`

### Typing scenarios share one 120 character burst at a fast typist pace

In e2e/frames/drivers.ts, TYPING_BURST and TYPING_TEXT type the same 120 characters in the typing and typing-with-highlights scenarios. Changing the text or pace in one scenario makes their keystroke to next frame numbers incomparable.

Governs: `e2e/frames/drivers.ts`

### The scroll scenario wheels over the viewport centre because the editor box runs below the fold

In e2e/frames/drivers.ts, the scroll driver computes its wheel point at the viewport centre. The centred editor document box runs far below the fold, so aiming at that box misses the visible scrolling surface.

Governs: `e2e/frames/drivers.ts`

### Canvas pan drags start away from the right edge toolbar

In e2e/frames/drivers.ts, panCanvas starts its drag at 35 percent of the pane width because the toolbar sits on the right edge. Starting the drag on the toolbar operates the toolbar instead of panning the empty pane.

Governs: `e2e/frames/drivers.ts`

### Widget scenario waits count iframes titled after their templates

In e2e/frames/drivers.ts, canvasWidgets waits for 20 widget frames by the template titles Calculator and Dice. Renaming a template title without updating the selector waits for frames that never mount under those names.

Governs: `e2e/frames/drivers.ts`

### The settings outline scenario wheels enough 100 px ticks to cross the whole page

In e2e/frames/drivers.ts, SETTINGS_TICKS is 120 wheel ticks of 100 px, calibrated to cross the whole Settings page. Fewer ticks stop before the bottom sections and never exercise every scroll-spy change the scenario budgets.

Governs: `e2e/frames/drivers.ts`

### The settings outline scenario scrolls because keyboard return to the outline is costly

In e2e/frames/drivers.ts, settingsOutline measure wheels through the page instead of keyboard jumping between sections. A keyboard jump moves focus to the section heading and the only keyboard way back to the outline tabs through every control, while scroll-spy still closes and opens outline rows at each section change. Measuring keyboard jumps times focus travel through controls rather than the outline motion under test.

Governs: `e2e/frames/drivers.ts`

### The settings outline scenario wheels over the content column left of the outline

In e2e/frames/drivers.ts, settingsOutline arrange places the mouse at 35 percent of the viewport width. The content column sits left of the outline, so wheeling there scrolls the page instead of the outline.

Governs: `e2e/frames/drivers.ts`

### The settings outline arrange wheels until scroll-spy settles instead of counting ticks

In e2e/frames/drivers.ts, settingsOutline arrange wheels up until Appearance becomes current. Under load the page takes more ticks to settle at the top than a fixed count, so a fixed count starts some repetitions mid-page.

Governs: `e2e/frames/drivers.ts`

### The sidebar drag edge is located by its Tutorial anchor

In e2e/frames/drivers.ts, sidebarEdge locates the main sidebar drag edge by the data-tutorial anchor books.remember. The edge is mouse-only and has no accessible name, so a role query cannot find it and the anchor is the stable hook the Tutorial carries.

Governs: `e2e/frames/drivers.ts`

### Chapter list locators keep only the visible list because a phone drawer renders a second hidden one

In e2e/frames/drivers.ts, chapterGrid scopes to the visible chapter list pane. The phone drawer renders a second hidden Chapter list, so an unscoped locator matches two lists and strict queries throw.

Governs: `e2e/frames/drivers.ts`

### The arrow leave array records handler time until the navigation target is decided

In e2e/frames/drivers.ts, Window.__maibukArrowLeaveMs is filled by src/lib/arrow-navigation with one entry per arrow it acts on, up to the moment the target is decided and excluding the focus change. Including focus change time attributes browser focus work to the arrow handler the scenario budgets.

Governs: `e2e/frames/drivers.ts`

### Arrow leave rounds use CSS locators so list walks stay out of the measured window

In e2e/frames/drivers.ts, arrowLeave takes CSS locators for the list and text. A role query walks the whole 21000 element Notes list on every focus check, and that work inside the measured window lands in the frame numbers. The first leave also walks the selected row buttons because F6 then lands on the last used button, so later rounds leave with one arrow.

Governs: `e2e/frames/drivers.ts`

### The notes tree toggle is reached by Shift+Tab from the sidebar entry

In e2e/frames/drivers.ts, openFirstNoteInTree cycles F6 to the notes sidebar and tabs backwards to the Tree toggle. The FramePage controller exposes no click and the toggle sits before the search field, so Shift+Tab from the sidebar entry is the keyboard route to it.

Governs: `e2e/frames/drivers.ts`

### The gallery arrow sequence exceeds virtualizer overscan without reaching the grid edge

In e2e/frames/drivers.ts, GALLERY_ARROW_SEQUENCE repeats ArrowDown far enough to scroll the Virtualizer past its overscan and pairs ArrowRight with ArrowLeft inside a row. The sequence starts on the first column and never reaches the last column, where ArrowRight leaves the grid by position under ADR 0025. A short sequence measures only already mounted cards instead of mounting and unmounting.

Governs: `e2e/frames/drivers.ts`

### The notes filter scenario excludes the Tag carried by a third of the seeded Notes

In e2e/frames/drivers.ts, FILTER_TAG is the first Tag of PERF_TAGGED_NOTES. The perfTaggedNotes seed gives a third of its Notes this Tag and nothing else, so excluding any other Tag filters far fewer rows than the scenario intends.

Governs: `e2e/frames/drivers.ts`

### The notes filter scenario toggles the Tag twenty times per measured window

In e2e/frames/drivers.ts, FILTER_TOGGLES is 20 Space presses, ten exclusions each undone by the next press. An odd or smaller count changes the exclusion and restoration work the window measures and leaves the next repetition in the excluded state.

Governs: `e2e/frames/drivers.ts`

### The exclude Tag checkbox is scoped to the second Popover field

In e2e/frames/drivers.ts, excludeTagCheckbox selects the checkbox in the second field of the Notes Filter Popover dialog. The Popover fields are include Tags, exclude Tags, then dates, and the include list holds a checkbox with the same aria-label, so an unscoped name query toggles the include Tag instead.

Governs: `e2e/frames/drivers.ts`

### The echo page wait counts table rows by CSS

In e2e/frames/drivers.ts, openBenchEcho waits for the echo field and the full 1000 row table by counting tbody rows through CSS. The bench table is a plain table element with no scroll container of its own, so the row count is the readiness signal for the full Remote UI tree.

Governs: `e2e/frames/drivers.ts`

### Leaving the echo page by keyboard keeps its on-demand Worker running

In e2e/frames/drivers.ts, leaveBenchEcho navigates to Books by keyboard instead of reloading. A reload stops the on-demand fixture-bench Worker, so the next measured open would include Plugin startup.

Governs: `e2e/frames/drivers.ts`

### The echo scenario measures Remote UI rendering with the Worker already running

In e2e/frames/drivers.ts, openBenchEchoFromSidebar opens the echo page from the sidebar after prepare has started the Worker. The measured window therefore times rendering the transplanted Remote UI tree, not starting the Plugin.

Governs: `e2e/frames/drivers.ts`

### The Remote UI scenario pre-starts the Worker so measurement covers rendering only

In e2e/frames/drivers.ts, pluginRemoteUi prepare opens the echo page once to start the Worker, then leaves by keyboard so the Worker keeps running. The measured window opens the page fresh with its Remote UI tree transplanted into the app, while keystroke echo belongs to bench:plugins remoteUiEcho.

Governs: `e2e/frames/drivers.ts`

### The typing-with-highlights scenario starts the Worker before the editor focuses

In e2e/frames/drivers.ts, typingWithHighlights prepare starts the fixture-bench Worker before opening the Chapter editor. The Plugin paints highlights only in response to focus and content changes and never replays them, so starting it after focus leaves the burst with no highlights to map.

Governs: `e2e/frames/drivers.ts`

### Typing-with-highlights leaves the echo page by keyboard to keep the Worker running

In e2e/frames/drivers.ts, typingWithHighlights prepare leaves the echo page by keyboard instead of reloading. A reload stops the on-demand Worker, so no highlights arrive during the measured typing burst.

Governs: `e2e/frames/drivers.ts`

### The highlight burst types faster than the Plugin 300 ms highlight debounce

In e2e/frames/drivers.ts, typingWithHighlights measure types at a 1000/12 ms delay because the Plugin re-sends highlights 300 ms after the last edit. Each keystroke changes Chapter content inside the debounce window, so the burst maps highlights on every keystroke instead of once after typing stops.

Governs: `e2e/frames/drivers.ts`

### The typing-with-echoes scenario keeps the typing burst comparable with spell check and Echoes on

In e2e/frames/drivers.ts, typingWithEchoes types the same 120 character burst as typing judged the same way, with spell check and Echoes nearby highlights both on. Echoes Default Shortcut Alt+F7 toggles its highlights on the focused editor. Its sidebar entry shows at the Plugin scan, before its Worker is ready, and a toggle press while its Commands are not yet live is a silent no-op, so the driver waits in waitForToggleEchoHighlightsRunnable until Toggle echo highlights is runnable in the Command palette (its binding is enabled only once the Worker is ready) and presses Alt+F7 exactly once, assuming highlights start off, which holds on the fresh context each scenario run gets and would not hold on a persistent profile. Changing the burst or the judging path breaks comparison with the typing scenario.

Governs: `e2e/frames/drivers.ts`

### The echoes burst is judged keystroke to next frame while both refreshes trail edits by 300 ms

In e2e/frames/drivers.ts, typingWithEchoes measure keeps the typing judgement because spell check and Echoes highlights both refresh 300 ms after the last edit. Widening the keystroke spacing past the refresh delay coalesces the work the scenario intends to time per keystroke.

Governs: `e2e/frames/drivers.ts`

### The chapters arrow leave locator keeps only the visible Chapter list

In e2e/frames/drivers.ts, the arrow-leave-chapters driver scopes its list locator with visible(). The phone drawer renders a second hidden Chapter list, so an unscoped locator is ambiguous on phone sources.

Governs: `e2e/frames/drivers.ts`

### Frame drivers share one narrow lazy locator surface across Playwright and WebDriver

In e2e/frames/frame-page.ts, FramePage and FrameLocator give drivers.ts one surface for the web, Android, and desktop sources. Playwright drives web and Android while the desktop Tauri binary runs over WebDriver with no Playwright Page, and a locator stays lazy and resolves its step chain on every call down to evaluate on the first match plus count. Splitting the surface per source duplicates every driver.

Governs: `e2e/frames/frame-page.ts`

### RoleOptions name matching follows Playwright substring semantics unless exact is set

In e2e/frames/frame-page.ts, RoleOptions.name matches case-insensitively as a substring by default and exactly only when exact is set. Both adapters implement that rule, so changing it in one adapter makes the same driver step find different elements per source.

Governs: `e2e/frames/frame-page.ts`

### FrameLocator evaluate is serialized into the page and receives data only through its argument

In e2e/frames/frame-page.ts, FrameLocator.evaluate runs its function on the first match and rejects when nothing matches. The function is serialized into the page, so it reaches outside data only through arg and closures over test variables fail in the page.

Governs: `e2e/frames/frame-page.ts`

### waitUntil polls every 50 ms with a default timeout that mirrors the frames config

In e2e/frames/frame-page.ts, waitUntil polls check every 50 ms and throws message after the timeout, defaulting to 10000 ms. The default matches the frames config expect timeout, so changing one without the other lets a poll outlive or undershoot its Playwright deadline.

Governs: `e2e/frames/frame-page.ts`

### Visibility stays an inner serialized function with the display contents children rule

In e2e/frames/frame-page.ts, elementVisible defines its recursion as an inner function because the function is serialized into the page and cannot call a module helper. It follows the Playwright rule that a display contents element has no box of its own and is visible when any child is, which the palette dialog relies on.

Governs: `e2e/frames/frame-page.ts`

### The Playwright locator adapter stays strict with a short evaluate timeout

In e2e/frames/frame-page.ts, playwrightLocator evaluate uses a 1000 ms timeout and inherits strict matching from the expect and Locator calls it replaced. A locator matching two elements throws instead of picking one, and the short timeout keeps one poll of waitUntil from blocking past its deadline.

Governs: `e2e/frames/frame-page.ts`

### Frame global setup writes seeds and bench Plugin fixtures before any test seeds a device

In e2e/frames/global-setup.ts, globalSetup writes the seed Libraries and builds the source-built fixture-bench Plugin fixtures before tests run, passing an empty recorder origin. No frame scenario installs the hostile fixture the recorder origin reaches, so the Plugin bench fixture ignores it. Writing fixtures after a test seeds a device leaves that scenario without its Library or Plugin.

Governs: `e2e/frames/global-setup.ts`

### Frame scenarios write refusals to their result file instead of looking like passes

In e2e/frames/scenarios.frames.ts, each Playwright test prepares a fresh seeded device, warms up, measures repetitions back to back, and writes samples to FRAMES_OUT/<scenario>.json through pnpm bench:frames. A refusal is written to that file and never thrown away silently, so a scenario that could not be measured cannot look like a pass in the Frame Report.

Governs: `e2e/frames/scenarios.frames.ts`

### Headless Chromium in the frame lane uses the new headless mode

In e2e/frames/scenarios.frames.ts, webBrowser launches headed by default and launches headless Chromium through the chromium channel in the new headless mode. The old headless shell reports frame timing for a different rendering path than the headed browser the lane budgets.

Governs: `e2e/frames/scenarios.frames.ts`

### Plugin-seeding scenarios skip sources without an OPFS Plugin Directory

In e2e/frames/scenarios.frames.ts, webPage prepares Plugin scenarios only for sources where scenarios.ts does not skip them. The probe and Android sources have no OPFS Plugin Directory, so seeding a Plugin there installs nothing the scenario can measure.

Governs: `e2e/frames/scenarios.frames.ts`

### Built-in Plugin ids rely on the Built-in manifest schema and the compiled seed seam

In e2e/frames/scenarios.frames.ts, webPage passes only maibuk- ids flagged builtIn to builtInPlugins. A maibuk- id parses only under the Built-in manifest schema and the E2E and bench build compiles the Built-in seed seam in, so passing other ids through this field fails to parse.

Governs: `e2e/frames/scenarios.frames.ts`

### The frame result engine version is recorded before the driver runs

In e2e/frames/scenarios.frames.ts, the scenario test sets result.engineVersion before driver.prepare runs. A refused scenario still names its engine in the written result, so setting it after the driver would drop the engine from every refusal.

Governs: `e2e/frames/scenarios.frames.ts`

### An unknown display refresh rate is a setup refusal rather than a performance result

In e2e/frames/scenarios.frames.ts, the scenario test converts a FrameReportRefused from collector.prepare into PrerequisiteMissing. An unknown refresh rate means the lane cannot judge frame timing, so reporting it as a measured performance result invents a verdict.

Governs: `e2e/frames/scenarios.frames.ts`

### Screenshot capture stays a no-op unless E2E_CAPTURE_DIR is set

In e2e/support/capture.ts, capture implements the screenshot points CODING_STANDARDS.md item 9 requires for PR evidence and returns immediately when E2E_CAPTURE_DIR is unset. scripts/pr-screenshots.sh sets the variable for base and branch runs. Capturing unconditionally slows normal runs and changes suite behavior.

Governs: `e2e/support/capture.ts`

### Animation freezing in capture fails when nothing is animating

In e2e/support/capture.ts, CaptureOptions.freezeAnimationsAt pauses running animations at the given offset for both light and dark shots and throws when the count is zero. Specs call it right after the key that starts an animation, such as the Pane slide, so a missing call site fails loudly instead of capturing a finished state.

Governs: `e2e/support/capture.ts`

### Capture switches theme by emulating the color scheme and restores light afterwards

In e2e/support/capture.ts, capture saves light and dark screenshots by emulating the color scheme because the device theme defaults to system and ThemeProvider listens for scheme changes. Emulation switches the theme live without touching settings, and capture restores the light scheme afterwards so later steps in the spec see the expected theme.

Governs: `e2e/support/capture.ts`

### Clipboard access stays in e2e/support/clipboard.ts on Chromium rows.

In e2e/support/clipboard.ts, writeClipboard and readClipboard are the only suite code that touches navigator.clipboard, and the rows using them run on Chromium. Chromium grants the clipboard permissions the spec asks for, while the keyboard contract guard reserves page script for support helpers. Moving clipboard access into a spec breaks that guard and loses the permission grant on other browsers.

Governs: `e2e/support/clipboard.ts`

### Cover specs open the Layers card through openCoverLayers before reading Layer rows.

In e2e/support/cover.ts, openCoverLayers presses the belt Layers toggle before a spec reads Layer rows. The Cover chrome ported from the Maps editor keeps the Layers card shut until that toggle opens it. Reading Layer rows without opening the card finds nothing and fails for a UI state reason, not an app defect.

Governs: `e2e/support/cover.ts`

### The Cover text box height is its own height, fitted to its lines.

In e2e/support/cover.ts, boxHeight in CoverTextBoxMetrics is the text box's own rendered height, which the surface fits to its lines. It is measured separately from scrollHeight because the Cover pointer spec compares boxHeight against lineHeight to prove the surface keeps the box fitted to its lines instead of letting the box grow with content.

Governs: `e2e/support/cover.ts`

### Cover text box metrics are read to count the rows the box draws.

In e2e/support/cover.ts, coverTextBoxMetrics reads an open Cover text box's own layout through the field element. Specs use it to count the rows the box draws (#800), so a spec that guessed row counts from content would pass while the surface drew a different number of rows.

Governs: `e2e/support/cover.ts`

### CPU throttling lives in e2e/support/cpu-throttle.ts as setup only.

In e2e/support/cpu-throttle.ts, withCpuThrottle slows the page so two key presses landing in one batch become a deterministic ordering instead of a timing dependent race. It changes page performance only, asserts nothing, and lives in support because the keyboard contract guard forbids newCDPSession in e2e/specs. Inlining it in a spec fails the guard, and removing the throttle makes the race timing dependent again.

Governs: `e2e/support/cpu-throttle.ts`

### The Plugin CSS scoper is verified against Chromium in e2e/support/css-scope-corpus.ts.

In e2e/support/css-scope-corpus.ts, checkCssScopeCorpus runs scopePluginCss over a hostile corpus and re-parses every output with Chromium through CSSStyleSheet.replaceSync. jsdom CSS parsing differs from the browser engine, so unit tests prove only the tokenizer pre-check layer. Skipping the Chromium pass leaves style rule escapes that jsdom cannot show, and the helper stays setup only in support so the keyboard contract guard holds.

Governs: `e2e/support/css-scope-corpus.ts`

### CSS_SCOPE_CORPUS holds hostile inputs the scoper must fail closed on or scope.

CSS_SCOPE_CORPUS in e2e/support/css-scope-corpus.ts lists every hostile input the Plugin CSS scoper must fail closed on or scope. Each entry attacks a breakout path such as url(), bad strings, leading combinators, or at-rules. Shrinking the corpus to benign inputs lets a scoper escape pass untested.

Governs: `e2e/support/css-scope-corpus.ts`

### splitTopLevel in checkCssScopeCorpus mirrors splitSelectorList from css-scope.ts.

In checkCssScopeCorpus in e2e/support/css-scope-corpus.ts, the inline splitTopLevel mirrors splitSelectorList in src/features/plugins/remote-ui/css-scope.ts. page.evaluate cannot import that module into the page, so the splitter is duplicated inside the evaluated function. Changing one splitter without the mirror makes the corpus check judge selectors by different rules than the scoper uses.

Governs: `e2e/support/css-scope-corpus.ts`

### Plugin Endpoint specs drive dispatchEndpointRequest through the E2E seam in e2e/support/endpoint.ts.

In e2e/support/endpoint.ts, dispatchEndpoint hands one request to the real dispatchEndpointRequest through window.__maibukEndpointSeam from src/features/plugins/endpoint-seam.ts. Playwright drives the production web build, which has no socket, and the seam installs only in the E2E lane build, while socket Host, Origin, 421, and 403 rules are proven by Rust tests in src-tauri/src/plugins/endpoint.rs. Calling the socket from a spec finds no listener, and bypassing the seam stops testing the production dispatch path.

Governs: `e2e/support/endpoint.ts`

### EndpointAnswer reuses the endpoint seam type for both sides.

EndpointAnswer in e2e/support/endpoint.ts is an alias of EndpointSeamAnswer from src/features/plugins/endpoint-seam.ts, one type shared by app and spec. The shared type keeps a spec from asserting a response shape the app stopped producing. Redeclaring the shape in the support file lets the two sides drift apart silently.

Governs: `e2e/support/endpoint.ts`

### EndpointRequestInit headers keep duplicates in order.

The headers field of EndpointRequestInit in e2e/support/endpoint.ts is a list of name and value pairs with duplicates kept in order. Collapsing headers into a map loses repeated headers and can change the request the Plugin Endpoint sees. Specs that need duplicate headers depend on this ordering to reach dispatchEndpointRequest intact.

Governs: `e2e/support/endpoint.ts`

### setEndpointAddress records endpoint listener state through the address seam.

In e2e/support/endpoint.ts, setEndpointAddress records the listener state the Plugin Endpoint address derives from, as the desktop supervisor records it after binding a port, and null unbinds it. The web build has no socket, so this seam is how a spec gives an address to a Plugin holding serve and moves it to prove the reconnect notice. Removing the seam leaves no way for a web lane spec to set or move that address.

Governs: `e2e/support/endpoint.ts`

### Fault injection touches browser storage only through e2e/support/fault.ts and storage helpers.

In e2e/support/fault.ts, fault helpers inject failures at the browser storage boundary only, and with e2e/support/storage.ts they are the only suite code allowed to touch IndexedDB or the Library OPFS files. Specs call the helpers and never reach into storage themselves. Letting a spec patch storage directly bypasses the boundary the faults are meant to simulate and breaks the suite rule.

Governs: `e2e/support/fault.ts`

### writeAuthorLibrary writes through the Library Worker so exported bytes change.

writeAuthorLibrary in e2e/support/fault.ts writes to the author Library through the Worker that owns the OPFS file. That path changes the same bytes readLibraryBytes in e2e/support/storage.ts exports, so a Tutorial Library comparison sees a real author side change. Writing through any other path can leave the exported bytes unchanged and the comparison vacuously passes.

Governs: `e2e/support/fault.ts`

### failLibraryWrites installs after boot and fails OPFS writes as a full disk.

failLibraryWrites in e2e/support/fault.ts makes every write to the Library OPFS files fail with a quota error until allowLibraryWrites runs. SQLite VFS turns that failure into SQLITE_IOERR, so a save fails the way a full disk fails it. Installing it after the app has booted keeps launch schema writes intact, while installing earlier breaks boot instead of the save under test.

Governs: `e2e/support/fault.ts`

### failBlobDownloads throws a non-Error so the Export dialog localizes the failure.

failBlobDownloads in e2e/support/fault.ts replaces URL.createObjectURL so the anchor downloadFile builds cannot get an object URL. It throws a non-Error on purpose, so the Export dialog shows its localized failure message instead of a raw exception string. Throwing an Error changes the path under test and hides the localized message the spec asserts.

Governs: `e2e/support/fault.ts`

### tamperBackupChecksums changes only Backup checksums.

tamperBackupChecksums in e2e/support/fault.ts flips the stored checksum of every web Backup and leaves the SQL bytes alone. Only verification fails, exactly as with a Backup whose file changed after it was written. Editing the SQL bytes instead tests corrupt content rather than checksum refusal at restore.

Governs: `e2e/support/fault.ts`

### failLibraryReads installs before navigation so the first Library open fails.

failLibraryReads in e2e/support/fault.ts makes reading the saved Library from IndexedDB fail on every page load until allowLibraryReads runs. Installing it before navigation means the app first open hits the fault like a storage error at launch. Installing it after navigation misses the launch read the spec needs to exercise.

Governs: `e2e/support/fault.ts`

### holdBlobReads installs after boot and just before export to hold the dialog busy.

holdBlobReads in e2e/support/fault.ts holds every Blob.arrayBuffer read pending until releaseBlobReads runs, like a slow disk under an export. Installing it after the app has booted and just before the export starts keeps the Export dialog busy for as long as the spec needs. Installing earlier stalls boot reads, and releasing early lets the export finish before the spec observes the busy state.

Governs: `e2e/support/fault.ts`

### File drops run through e2e/support/file-drop.ts because specs cannot synthesize pointer events.

dropFiles in e2e/support/file-drop.ts sends a file drop onto a surface from support code. Dropping files from a file manager is a pointer gesture no key reaches, and the keyboard contract refuses dispatchEvent and evaluate in a spec, the same reason e2e/support/file-picker.ts stands in for the native chooser. Synthesizing the drop in a spec fails the guard, and skipping support means the page drop handler never runs as for a real drag.

Governs: `e2e/support/file-drop.ts`

### DroppedFile base64 takes precedence over every other file body.

The base64 field of DroppedFile in e2e/support/file-drop.ts holds the bytes of a committed fixture document such as a PDF or EPUB, for a document the page cannot draw. dropFiles reads base64 before every other body, so the dropped file is the fixture file byte for byte. Letting the image or text body win drops a different file than the fixture the spec chose.

Governs: `e2e/support/file-drop.ts`

### dropFiles sends dragover before drop and leaves refusal to the app.

dropFiles in e2e/support/file-drop.ts drops files at given viewport coordinates or at the target middle, sending the dragover a file manager sends before the drop that carries the files. It does nothing else, so a file that is no picture reaches the app to refuse, and a base64 file decodes back to the fixture bytes. Dropping without dragover or filtering files in the helper stops testing the app response to a real drag.

Governs: `e2e/support/file-drop.ts`

### The e2e file picker double returns a real File so File Grants survive reload.

In e2e/support/file-picker.ts, installFilePicker answers window.showOpenFilePicker with a real File built from a committed fixture and puts getFile, queryPermission, requestPermission, and isSameEntry on File.prototype. The web File Grant store in src/lib/platform/web/file-grants.ts keeps the returned handle in IndexedDB, and IndexedDB stores a real File natively and returns it as a File after reload, while a plain object fails structured clone and a class instance loses its prototype. Using a fake handle object makes the grant session only and breaks reload specs, and the double replaces only the browser dialog because Playwright cannot drive the OS dialog.

Governs: `e2e/support/file-picker.ts`

### PickerFile absolute reads the fixture path from the device at call time.

The absolute field of PickerFile in e2e/support/file-picker.ts means the file device holds the fixture at path instead, as with a bench fixture generated in a temporary directory. installFilePicker therefore reads path at call time rather than resolving it against the repository root. Dropping the flag resolves a temporary bench path inside the repository and the fixture is not found.

Governs: `e2e/support/file-picker.ts`

### PickerFile served streams large fixtures through a route instead of base64.

The served field of PickerFile in e2e/support/file-picker.ts serves fixture bytes through a route that Playwright streams from disk when the page fetches the file. A large fixture such as the bench 50 MB PDF never becomes a base64 string in the init script or a main thread decode in the page, and served implies absolute. Inlining those bytes risks init script size and page decode cost that can stall the spec.

Governs: `e2e/support/file-picker.ts`

### PickerPayload carries names and bytes only so the init script clones cleanly.

PickerPayload in e2e/support/file-picker.ts is handed to the picker init script with fixture names and bytes or urls only. That restricted shape clones cleanly into the page context. Adding live File objects or promises to the payload fails the clone into the init script.

Governs: `e2e/support/file-picker.ts`

### The e2e file picker uses a fixed lastModified timestamp.

In installFilePicker in e2e/support/file-picker.ts, fileFor builds picked Files with a fixed LAST_MODIFIED timestamp. The fixed value keeps the equality check in pickSessionOnly in src/lib/platform/web/file-grants.ts stable across picks of the same fixture. A fresh timestamp per pick makes identical fixtures compare unequal and breaks the session only grant path under test.

Governs: `e2e/support/file-picker.ts`

### The picker double answers granted for missing files so the Shelf reads NotFoundError as missing.

In installFilePicker in e2e/support/file-picker.ts, queryPermission answers granted even for a missing file. The web File Grant store then asks for the file, gets NotFoundError from getFile, and the Shelf reads that error as a missing document. Answering denied for a missing file takes a permission path instead and the Shelf never sees the missing document state.

Governs: `e2e/support/file-picker.ts`

### useFolderInput removes showDirectoryPicker so the store falls back to a directory input.

useFolderInput in e2e/support/file-picker.ts sets window.showDirectoryPicker to undefined so the web File Grant store falls back to its webkitdirectory input. Chromium showDirectoryPicker opens an OS dialog no test can reach, while Playwright can answer a directory input in Chromium, so specs using it are Chromium only. Leaving showDirectoryPicker in place sends a folder pick to a dialog Playwright cannot answer, and Firefox and Safari authors without it always take the input path this helper forces.

Governs: `e2e/support/file-picker.ts`

### EPUB fixtures are built from e2e/support/fixtures/epubs.ts at global setup.

writeEpubFixtures in e2e/support/fixtures/epubs.ts builds EPUB fixtures from source at global setup into e2e/.output/fixtures. Building from source keeps binaries out of git, and the names and texts in HARBOR_LOG and LOCKED_EPUB are what Import specs assert. Committing generated EPUB binaries bloats the repository, and renaming asserted texts breaks Import specs.

Governs: `e2e/support/fixtures/epubs.ts`

### harborLog builds an EPUB 3 fixture with an audio file as a lossy warning case.

harborLog in e2e/support/fixtures/epubs.ts builds an EPUB 3 with a nav document, two Chapters from HARBOR_LOG, and a bells.mp3 audio file. The editor cannot hold the audio file, so Import reports it as a lossy warning. Removing the audio item turns the fixture into a clean import and the lossy warning assertion has nothing to trigger it.

Governs: `e2e/support/fixtures/epubs.ts`

### locked builds a DRM style EPUB fixture that blocks Import.

locked in e2e/support/fixtures/epubs.ts builds an EPUB whose META-INF/encryption.xml mimics DRM encryption. That encryption makes the Compatibility Report block the import. Removing encryption.xml yields an ordinary EPUB and the blocked import path goes untested.

Governs: `e2e/support/fixtures/epubs.ts`

### Image fixtures are built from e2e/support/fixtures/images.ts at global setup.

writeImageFixtures in e2e/support/fixtures/images.ts builds image fixtures from source at global setup into e2e/.output/fixtures. Building from source keeps binaries out of git, and DOT_PNG is a real 8x8 PNG that the editor, image dialog, and Cover Designer accept everywhere a file is chosen through native UI. An unreal or oversized placeholder file gets refused by a surface the spec means to exercise.

Governs: `e2e/support/fixtures/images.ts`

### DOT_PNG_BASE64 is an 8x8 RGB PNG whose chunks a unit test CRC checks.

DOT_PNG_BASE64 in e2e/support/fixtures/images.ts is an 8x8 opaque red RGB square PNG. Every chunk CRC is checked by src/test/unit/e2e-image-fixtures.test.ts because WebKit refuses a PNG Chromium forgives, so a broken fixture otherwise fails only the WebKit lane. Letting the base64 drift without the CRC check turns fixture corruption into a WebKit only failure.

Governs: `e2e/support/fixtures/images.ts`

### WIDE_PNG_BASE64 is wider than tall and large enough to expose a misplaced Cover outline.

WIDE_PNG_BASE64 in e2e/support/fixtures/images.ts is a 400x250 opaque RGB PNG, blue on the left half and orange on the right. Wider than tall and large enough to keep a real size on a Cover, its drawn box tells width from height so a misplaced outline shows in issue 1113 specs. A square or tiny fixture makes width and height indistinguishable and hides the outline defect.

Governs: `e2e/support/fixtures/images.ts`

### Pointer gestures for Maps drawing stay in e2e support helpers while specs enter and drive the editor by keyboard

e2e/support/frame-stroke.ts holds the Maps Frame pointer gestures because the E2E keyboard contract forbids pointer APIs in specs and drawing a Map Line has no keyboard path. Stroke coordinates stay as fractions well inside the letterboxed svg area so the Frame maps them through getScreenCTM, and eraser and drag helpers name page millimetres read off the target Element because callers derive them from drawn ink. Moving the gestures into specs or guessing page geometry breaks the keyboard contract and misplaces strokes under letterboxing and zoom.

Governs: `e2e/support/frame-stroke.ts`

### PagePoint values use millimetres in the same space as Map Line points

The PagePoint type in e2e/support/frame-stroke.ts uses millimetres in the same space as a Map Line points. Callers read points off Map Lines and page geometry in that space, so treating the tuple as svg fractions or pixels misplaces every drag. The unit stays millimetres wherever a helper accepts a PagePoint.

Governs: `e2e/support/frame-stroke.ts`

### The Area outline helper traces a closed three corner loop

drawArea in e2e/support/frame-stroke.ts traces three corners and returns to the first because the Frame smooths the stroke into an Area Fill. A straight drag smooths to two points, which a Fill refuses, so the outline must enclose an area. Simplifying to a straight drag produces no Fill.

Governs: `e2e/support/frame-stroke.ts`

### Page millimetre mapping uses one scale for both axes under xMidYMid meet fitting

fitToBox in e2e/support/frame-stroke.ts maps page millimetres through the svg box and viewBox with one scale because preserveAspectRatio xMidYMid meet fits the whole viewBox inside the box and centres it. Separate axis scales disagree with the Frame rendering when the box aspect differs from the viewBox. The helper keeps the centred single scale mapping.

Governs: `e2e/support/frame-stroke.ts`

### The bend handle drag starts from the handle apex the Frame draws

dragBendHandle in e2e/support/frame-stroke.ts reads the handle apex from its cx and cy attributes because the Frame draws the handle only while the Select tool is picked and its label is selected. Starting from label fields instead of the drawn handle can miss the bend handle after a turn or bend. The drag always starts where the Frame draws the handle.

Governs: `e2e/support/frame-stroke.ts`

### The transform handle drag starts from the grip hit target the Frame draws

dragTransformHandle in e2e/support/frame-stroke.ts starts from the grip hit target bounding box because the Frame draws transform handles only while the Select tool is picked and an Element is selected. Starting from panel numbers instead of the drawn grip can miss the handle. The target point maps through the viewBox the way the Frame getScreenCTM reads it, so zoom and turn stay consistent.

Governs: `e2e/support/frame-stroke.ts`

### SurfaceMapping uses one scale for both axes under xMidYMid meet fitting

The SurfaceMapping interface in e2e/support/frame-stroke.ts maps Frame pixels and page millimetres with one scale because preserveAspectRatio xMidYMid meet fits the whole viewBox inside the box and centres it. Separate axis scales disagree with the Frame rendering when the box aspect differs from the viewBox. The interface keeps the centred single scale mapping.

Governs: `e2e/support/frame-stroke.ts`

### Pointer accuracy is bounded by one whole pixel on Firefox and WebKit

millimetresPerPixel in e2e/support/frame-stroke.ts reports page millimetres per Frame pixel because engines deliver pointer positions on whole pixels. Chromium keeps a requested fraction while Firefox and WebKit land on the pixel, so a pan following a gesture can differ from requested travel by one pixel and no more. Assertions use this unit instead of expecting exact travel.

Governs: `e2e/support/frame-stroke.ts`

### Wheel zoom sends the wheel with Control held to match a trackpad pinch

wheelAt in e2e/support/frame-stroke.ts holds Control around mouse wheel calls because the wheel event carries held keyboard modifiers. That event matches the Ctrl wheel a trackpad reports for a pinch, which the Frame zooms around the pointer. Without the held Control the same wheel call does not zoom.

Governs: `e2e/support/frame-stroke.ts`

### Font loading is proven through document.fonts status rather than a stylesheet name

fontLoaded in e2e/support/frame-stroke.ts loads the family through document.fonts and reads the matched face status because a stylesheet naming the family passes a CSS assertion even when bundled bytes never arrive. Only a loaded face proves the bytes arrived and are usable. Replacing the check with CSS text makes the proof pass on a missing font.

Governs: `e2e/support/frame-stroke.ts`

### Map Label drawing is proven by the glyph box against the baseline

labelInk in e2e/support/frame-stroke.ts measures glyph box placement against the baseline because a text element whose textPath the engine refused still reports a text length. The label draws its halo first, so the ink copy is the last text.map-line. Reading text length alone passes labels the engine never drew along the baseline.

Governs: `e2e/support/frame-stroke.ts`

### The label baseline is the in scene hit path rather than the defs copy

labelInk in e2e/support/frame-stroke.ts reads the baseline from path.map-hit because that hit path is the only path the label group draws in the scene. The defs copy the textPath names sits outside the scene, so engines may not lay it out or report its box. Using the defs copy makes the baseline measurement empty.

Governs: `e2e/support/frame-stroke.ts`

### Scatter painting is measured by hit answers on both sides of the Fill outline

scatterPaint in e2e/support/frame-stroke.ts measures browser paint in Frame pixels because a Stamp answers a hit only where the browser paints it and a Clip Path cuts paint and hits together. The Clip Path belongs on the group and never on a Stamp path because SVG applies a clip in the referencing element user space, so a Stamp transform would carry its clip away. Stamps inside must answer hits and stamps outside the outline must not.

Governs: `e2e/support/frame-stroke.ts`

### Hostile fixture builds receive the recorder origin on its free port

globalSetup in e2e/support/global-setup.ts builds the hostile fixture plugin with the request recorder origin injected because the recorder server chooses a free port at startup. Baking an origin into the fixture build desyncs it from the running recorder. The build follows the live server port every run.

Governs: `e2e/support/global-setup.ts`

### Idle launch work is delayed or awaited so assertions do not race the plugin scan

e2e/support/idle.ts exists because app startup schedules the approved Plugins scan with requestIdleCallback after first render. An assertion at first paint can race that deferred work, so helpers delay idle callbacks deterministically or wait for earlier idle work to run. The helpers stay setup only and never serve as assertion surfaces.

Governs: `e2e/support/idle.ts`

### delayIdleWork parks the app in its pre scan state deterministically

delayIdleWork in e2e/support/idle.ts delays every idle callback for the page life because the lifecycle install runs in one idle callback after first render. A test that must hold the pre scan loading copy parks the app deterministically instead of racing the scan. The helper stays setup only page script.

Governs: `e2e/support/idle.ts`

### WebKit idle fallback uses a delayed timeout stand in

delayIdleWork in e2e/support/idle.ts installs a delayed setTimeout stand in where requestIdleCallback is missing because WebKit has no requestIdleCallback and main.tsx falls back to a timeout there. Delaying only the native callback would miss the lifecycle install on WebKit. The stand in holds the install on every engine.

Governs: `e2e/support/idle.ts`

### waitForIdleWork awaits the Plugin launch marker, not a fixed settle

waitForIdleWork in e2e/support/idle.ts polls window.__maibukPluginLaunchSeam.completed instead of queueing one requestIdleCallback and sleeping 50 ms, which could expire before work earlier callbacks started on a slow machine and let an assertion pass vacuously. The marker is installed by src/features/plugins/launch-seam.ts only under ENDPOINT_SEAM_ENABLED in src/main.tsx, the same gate as the Endpoint seam, so shipped builds carry no marker. It completes in a finally around the deferred launch Plugin load, error paths included, so the wait ends when Plugin loading and lifecycle installation are done whether or not any Plugin is installed, on every engine, and still ends when delayIdleWork has parked the idle callback that schedules the load. A marker that never lands fails the helper after a bounded timeout instead of passing silently.

Governs: `e2e/support/idle.ts`, `src/features/plugins/launch-seam.ts`, `src/main.tsx`

### Tab walks wait for attachment and report visited focus on failure

tabTo in e2e/support/keyboard.ts waits until the target is attached before pressing Tab because Tab cannot reach an element that is not in the page yet. Right after page.goto the app may still boot and presses land on body under load, ending the walk before first render. Failures list visited elements so a broken tab order reads as one failure.

Governs: `e2e/support/keyboard.ts`

### Attachment is awaited by count so strict locator errors stay visible

tabTo in e2e/support/keyboard.ts polls target count instead of toBeAttached because strict attachment assertions hide the isFocused matches N elements message behind a generic strict mode error. A count above zero starts the walk while ambiguous locators still fail with their own message. Switching to strict attachment masks the real locator problem.

Governs: `e2e/support/keyboard.ts`

### Tab to either side walks backward because Firefox Tab does not wrap

tabToEither in e2e/support/keyboard.ts tries forward then backward with twice the presses because Firefox never wraps Tab from the last control to the first. A target behind focus is reachable only going backward, and the backward walk retraces the forward one. Forward only walking hangs on targets behind focus in Firefox.

Governs: `e2e/support/keyboard.ts`

### Ambiguous focus locators throw instead of reporting not focused

isFocused in e2e/support/keyboard.ts returns false when the locator matches nothing and throws when it matches more than one element because Playwright cannot say which element should hold focus. Answering not focused makes an ambiguous locator read as a broken tab order. Throwing keeps the failure on the locator.

Governs: `e2e/support/keyboard.ts`

### Collapsed caret text is read from the next Text Box after a Plugin reveal

caretText in e2e/support/keyboard.ts reads text from the caret to the end of its node because a Plugin reveal lands a collapsed caret on the echoed word, which selectedText reports as empty. The browser anchors that caret at the end of the Text Box before the decorated word, so the text from the caret on comes from the next Text Box. Reading only the anchor node returns empty after a reveal.

Governs: `e2e/support/keyboard.ts`

### Transient page text is recorded by mutation observation rather than polling

watchForText in e2e/support/layout.ts records text through a MutationObserver because a loading screen can flash on screen between two assertions. Polling after assertions misses text that showed for a single frame. The returned check reports whether the text was ever on screen since watching started.

Governs: `e2e/support/layout.ts`

### Animation durations are read under reduced motion tolerances

longestAnimationMs in e2e/support/layout.ts reports the longest animation or transition duration on the element subtree because reduced motion cuts every duration to 0.01ms. An instant open therefore reads below 1 rather than exactly zero. Exact zero assertions fail under reduced motion.

Governs: `e2e/support/layout.ts`

### Focus ring clipping is judged from outline overhang against padding boxes

readFocusRing in e2e/support/layout.ts measures outline width plus offset outside the border box because a clipping ancestor cuts the ring unless its padding box leaves that much room. The sidebar destinations scroll box caps the ring of rows inside it while rows outside draw a whole ring. Judging from the border box alone misses clipped sides.

Governs: `e2e/support/layout.ts`

### Clip boxes use clientLeft and clientWidth padding box geometry

readFocusRing in e2e/support/layout.ts builds clip boxes from clientLeft, clientTop, clientWidth and clientHeight because those values describe the padding box where overflow clips. The border rect includes borders and scrollbars that do not bound the clip. Using the rect alone misjudges ring sides near a clipping ancestor.

Governs: `e2e/support/layout.ts`

### Half a pixel absorbs CSSOM rounding in focus ring clip checks

readFocusRing in e2e/support/layout.ts allows half a pixel of epsilon because clientWidth and clientHeight round to integers while the row rect keeps fractions. The rounding tolerance absorbs that difference without hiding a real clip. A zero tolerance reports false clipped sides and a larger one hides real clipping.

Governs: `e2e/support/layout.ts`

### Focus ring reads wait for the row box to hold still after scrolling into view

waitForBoxToSettle in e2e/support/layout.ts waits until the element box holds the same place for a frame because focus lands before the list scrolls the row into view. Reading the ring during that travel judges a moving box. The settle check reads the ring only from a stationary box.

Governs: `e2e/support/layout.ts`

### Focus ring assertions stay soft so screenshot capture points still run

expectFocusRingUnclipped in e2e/support/layout.ts uses soft assertions because a Before screenshot run must reach its capture points even when new assertions fail on the base. Hard assertions abort the run before screenshots exist for comparison. Soft assertions record the failure and let capture continue.

Governs: `e2e/support/layout.ts`

### Dictation partial placeholders are recorded by mutation rather than polling

watchPlaceholderUnderPartial in e2e/support/layout.ts records placeholder content through a MutationObserver because Dictation partials on the still empty first line come and go faster than a poll. Polling misses moments when a partial showed. Each mutation records the placeholder content at that moment.

Governs: `e2e/support/layout.ts`

### Stacking comparisons use computed z-index under a shared body stacking context

stacksAbove in e2e/support/layout.ts compares computed z-index because floating element and overlay are both portalled straight under body and share its stacking context. A React Aria Popover carries an inline z-index, so a Tooltip inside one must clear it or paint behind the Popover it explains. Comparing z-index across different stacking contexts gives the wrong answer.

Governs: `e2e/support/layout.ts`

### Top edge coverage forces pointer events auto for hit testing

coveredTopEdge in e2e/support/layout.ts temporarily sets pointerEvents to auto on the child because hit testing skips pointer-events none elements. A badge rising past its row top edge can be painted over by the row above, and only an actual hit test reports the covering class. Skipping the override returns the child itself and hides the cover.

Governs: `e2e/support/layout.ts`

### Uppercase label centring compares cap trimmed boxes to the icon centre

capCenterOffset in e2e/support/layout.ts compares text and icon box centres because an uppercase label centred on its line box puts its caps above the icon beside it. Trimmed to cap height with text-box, the text box is the caps, so equal centres mean the icon centres on the letters. Comparing against the full line box misjudges uppercase labels.

Governs: `e2e/support/layout.ts`

### Palette commands run only once the wanted row is the active result

e2e/support/palette.ts presses Enter only after the wanted option is the palette active result because the palette ranks results off a deferred query and React Aria moves aria-activedescendant after typing. A visible row can still sit inactive while another row runs on Enter, as the Hostile Tauri IPC ranking case shows. Trusting visibility runs the wrong Command.

Governs: `e2e/support/palette.ts`

### Library Search rows are reached by arrowing because deferred lists can drop the active row

arrowToOption in e2e/support/palette.ts arrows until the option is active in Library Search because Library and text rows arrive after keystrokes and a later deferred list can drop the active row so none is active. Waiting alone can then wait forever, while Commands mode settles from the query alone and uses expectActiveOption. Arrow only where deferred arrival can strand the active row.

Governs: `e2e/support/palette.ts`

### Palette arrow walks confirm hits with a second read and match keys whole

arrowToKey in e2e/support/palette.ts re-reads the list each poll and counts a hit only when a second read with no press between still finds it because rows land mid walk, presses are swallowed while the list settles, and arrows do not wrap at the ends. Whole key matching keeps settingsRow spellCheck from stopping on settingsRow spellCheckDictionaries. Single read hits can press Enter on a row still landing.

Governs: `e2e/support/palette.ts`

### Palette arrow polls pace reads for React Aria active row updates

arrowToKey in e2e/support/palette.ts reads every 250 ms and bounds each press near 400 ms because React Aria needs a beat to move the active row after a press. Reading too fast mistakes a slow update for an end of list, and slower pacing overruns the test timeout. The pacing keeps the walk inside the test budget without false ends.

Governs: `e2e/support/palette.ts`

### The recorder origin placeholder is replaced in bundles by the Vite define and in verbatim Frame files by substituteOrigin.

In e2e/support/plugin-fixtures-build.ts, REQUEST_LOG_ORIGIN_PLACEHOLDER carries the current run recorder origin into source-built fixtures. The Vite define replaces it inside Worker bundles and substituteOrigin replaces it in Frame files copied verbatim, because a Frame static file is never bundled for a define to reach. Replacing it in only one path leaves the other path sending probes to the placeholder instead of this run recorder.

Governs: `e2e/support/plugin-fixtures-build.ts`

### Manifest patches change only the built fixture copy in e2e/support/plugin-fixtures-build.ts.

In e2e/support/plugin-fixtures-build.ts, FixturePlugin.manifestPatch replaces fields in the built copy and never in the source manifest. A desktop-only Built-in source keeps its shipped manifest unchanged while the E2E web lane runs from the patched built folder. Editing the source manifest instead changes what a real product build ships and hashes.

Governs: `e2e/support/plugin-fixtures-build.ts`

### The MCP Server fixture adds web only in its built manifest copy in e2e/support/plugin-fixtures-build.ts.

In e2e/support/plugin-fixtures-build.ts, the maibuk-mcp fixture uses manifestPatch to add web to platforms in the built copy alone. The shipped plugins/maibuk-mcp/manifest.json declares desktop only and stays unchanged. Putting web in the shipped manifest changes the product Plugin platform support instead of only the E2E lane copy.

Governs: `e2e/support/plugin-fixtures-build.ts`

### patchBuiltManifest patches the seeded folder copy and leaves the source manifest shipped in e2e/support/plugin-fixtures-build.ts.

In e2e/support/plugin-fixtures-build.ts, patchBuiltManifest writes fixture manifest fields into the built folder that the seed installs. The source manifest stays exactly as shipped so a real build reads unchanged input. The app hashes the seeded built folder, so hashing the unpatched source copy would describe a different Plugin than the one that runs.

Governs: `e2e/support/plugin-fixtures-build.ts`

### The sandbox wire harness runs real host strings in a live page without a Plugin Directory or OPFS in e2e/support/plugins-sandbox.ts.

In e2e/support/plugins-sandbox.ts, runPreludeShape, runBootstrapForwarding and runBlobTransport load the real PRELUDE_SOURCE and BOOTSTRAP_HTML strings in a live page with no Plugin Directory and no OPFS. Isolation from directory loading and storage lets specs prove message routing on every engine. Loading through the Plugin Directory instead mixes installation and storage behavior into a wire routing proof and can mask a routing defect behind loading success.

Governs: `e2e/support/plugins-sandbox.ts`

### A correct prelude reports one init and the fixture caps init reports at five in e2e/support/plugins-sandbox.ts.

In e2e/support/plugins-sandbox.ts, PreludeShapeRun.inits carries every init count the fixture Plugin posts. A correct prelude hands init over exactly once, so the expected report is [1]. The fixture caps reports at five so a re-entrant prelude cannot flood the host window during the settle window.

Governs: `e2e/support/plugins-sandbox.ts`

### Both Blob proof sides derive payload bytes from the same LCG seed in e2e/support/plugins-sandbox.ts.

In e2e/support/plugins-sandbox.ts, PLUGIN_BLOB_SEED seeds the small LCG in blobPluginSource and in the host derivation inside runBlobTransport. Shared seed and constants make the expected payload reproducible on both sides. Changing the seed on one side only makes firstMismatch report a mismatch in identical transport behavior.

Governs: `e2e/support/plugins-sandbox.ts`

### BlobTransportRun.afterPostSize is -1 when the Plugin cannot read its Blob back in e2e/support/plugins-sandbox.ts.

In e2e/support/plugins-sandbox.ts, BlobTransportRun.afterPostSize reports the size the Plugin reads back after posting its Blob. A value of -1 means the readback fails instead of reporting a partial size. Treating a failed readback as a real size hides a structured clone failure behind a plausible byte count.

Governs: `e2e/support/plugins-sandbox.ts`

### BlobTransportRun.firstMismatch is the first differing byte index or -1 in e2e/support/plugins-sandbox.ts.

In e2e/support/plugins-sandbox.ts, BlobTransportRun.firstMismatch reports the first byte index where received bytes differ from host derived bytes. A value of -1 means every compared byte matches. Reporting a length or index for a full match makes a passing transport proof indistinguishable from a truncated payload.

Governs: `e2e/support/plugins-sandbox.ts`

### The host side of runBlobTransport mirrors the Plugin side LCG exactly in e2e/support/plugins-sandbox.ts.

In e2e/support/plugins-sandbox.ts, fillBytes inside runBlobTransport duplicates the LCG constants and seed from blobPluginSource. The evaluate callback runs as a serialized page function and the Plugin side runs as a source string, so the two derivations stay separate copies. Changing one copy alone makes the host compare against bytes the Plugin never derived.

Governs: `e2e/support/plugins-sandbox.ts`

### Exported PNGs are decoded by the browser canvas in e2e/support/png-ink.ts rather than by a copied PNG decoder.

In e2e/support/png-ink.ts, countInkPixels and inkBands decode a saved PNG through createImageBitmap and canvas pixels in the page browser. Playwright has no image API and a hand-written decoder is a second unproven copy of a format the browser already decodes as a reader does. The helpers live in support because e2e/guards/coverage.ts refuses evaluate in specs under the keyboard contract.

Governs: `e2e/support/png-ink.ts`

### A pixel counts as ink when its red, green and blue sum is at or under PAPER_MAX_SUM in e2e/support/png-ink.ts.

In e2e/support/png-ink.ts, PAPER_MAX_SUM is the summed RGB ceiling for counting a pixel as ink. Pale paper backgrounds sum far above the ceiling, so ordinary exported pages stay uninked. Raising the ceiling toward paper sums turns background pixels into false ink and breaks the exported picture assertions.

Governs: `e2e/support/png-ink.ts`

### Pointer helpers in e2e/support/pointer.ts read browser layout and run only under the @pointer tag.

In e2e/support/pointer.ts, the helpers drive mouse gestures and read geometry through Playwright boundingBox from getBoundingClientRect layout. Keyboard specs reach actions but not hit testing, pointer capture or painted output, and guards/coverage.ts permits these helpers only inside tests tagged @pointer. Reading component attributes instead proves internal state rather than the outline, ink and travel the author sees.

Governs: `e2e/support/pointer.ts`

### imagesAddedDuring counts image elements added by a gesture in e2e/support/pointer.ts.

In e2e/support/pointer.ts, imagesAddedDuring observes document image additions while a gesture runs. A stage that recreates a picture every frame blinks and adds image elements, while moving the picture in place adds none. Counting only the final picture hides per-frame recreation that the author sees as blinking.

Governs: `e2e/support/pointer.ts`

### tooltipFor matches the tooltip by the hovered button name in e2e/support/pointer.ts.

In e2e/support/pointer.ts, tooltipFor hovers button, waits for a visible tooltip and filters tooltips by that button aria-label. A focused control elsewhere can keep its own tooltip open at the same time, so two tooltips can be visible. Taking the first visible tooltip can return another control text instead of the hovered button tooltip.

Governs: `e2e/support/pointer.ts`

### The sandbox request recorder publishes a per-run loopback origin and log file in e2e/support/request-log.ts.

In e2e/support/request-log.ts, startRequestLog binds a plain node:http server on port 0 at 127.0.0.1 and appends each request or upgrade as JSON to a per-port file under e2e/.output. Playwright workers inherit the published origin and file after global setup forks them, while the fixture bundle receives the origin through a Vite define. The recorder answers 200 so an escaping Plugin request is recorded, and 127.0.0.1 is the one origin the hermetic network permits, which leaves plugin CSP as the barrier.

Governs: `e2e/support/request-log.ts`

### loggedRequests throws when the recorder file is unpublished in e2e/support/request-log.ts.

In e2e/support/request-log.ts, loggedRequests reads this run log from Node fs and returns parsed LoggedRequest entries. A missing published file throws instead of returning an empty list, while a truncated empty file returns []. Returning [] for broken wiring makes a failed recorder read as no escapes and passes a sandbox leak check falsely.

Governs: `e2e/support/request-log.ts`

### Plugin saves in e2e/support/save-picker.ts are forced to the browser download fallback by removing showSaveFilePicker.

In e2e/support/save-picker.ts, forceDownloadSaves sets window.showSaveFilePicker to undefined through addInitScript before the first page load. Playwright cannot drive the OS save dialog and Chromium answers AbortError where it cannot show one, while WebKit and Firefox have no picker, so the web Plugin File Saver takes its download fallback and the spec reads the browser reported download. Stubbing the picker with a fake handle instead would exercise the stub rather than the app fallback, so a broken fallback would pass.

Governs: `e2e/support/save-picker.ts`

### backupsPresent keeps constants importable by specs without loading app write paths in e2e/support/seed/backups-present.ts.

In e2e/support/seed/backups-present.ts, specs import seed names such as BACKUPS_BOOK without loading app code, because import.meta.env does not exist in the Playwright runner. backupsPresent imports the real write paths dynamically inside the builder only. Static app imports at module load break spec imports of the names with a runner environment error.

Governs: `e2e/support/seed/backups-present.ts`

### Seed libraries build through the Tutorial Library switch and real write paths in e2e/support/seed/build-seeds.ts.

In e2e/support/seed/build-seeds.ts, buildSeed loads app modules through Vite SSR as arranged in seeds.ts so @ imports resolve in Node. Each seed activates the Tutorial Library switch around its builder so getDatabase points at the in-memory adapter, and schema and rows come from initializeSchema and per-entity write paths rather than local SQL. Writing SQL in the seed builder bypasses the supported write paths and can drift from the app schema.

Governs: `e2e/support/seed/build-seeds.ts`

### checkpointBacklog builds a forty Checkpoint backlog through the real Version path in e2e/support/seed/checkpoint-backlog.ts.

In e2e/support/seed/checkpoint-backlog.ts, checkpointBacklog creates automatic Checkpoints through useVersionStore createVersion with the auto-idle trigger, the same path an idle Checkpoint takes. The builder steps a fixed seed clock one day per Version for forty Versions, so every Version is far older than the eight-week retention window measured from the real clock. At first History load the retention rule drops Checkpoints outside the kept bins and keeps the one Named Version.

Governs: `e2e/support/seed/checkpoint-backlog.ts`

### CHECKPOINT_BACKLOG holds the visible seed names in one place in e2e/support/seed/checkpoint-backlog.ts.

In e2e/support/seed/checkpoint-backlog.ts, CHECKPOINT_BACKLOG holds the book, chapter and version names that specs locate by. Keeping those names with checkpointBacklog gives the builder and the spec one source for visible text. Duplicating a name in a spec makes the locator drift from the seeded Library text.

Governs: `e2e/support/seed/checkpoint-backlog.ts`

### checkpointBacklog steps one day per Version from a fixed past clock in e2e/support/seed/checkpoint-backlog.ts.

In e2e/support/seed/checkpoint-backlog.ts, checkpointBacklog replaces Date.now with a clock starting 2025-01-01 and adds one day after each automatic Version. The whole forty day backlog then sits outside every retention bin measured from the real clock when the seed is read. Starting near the real clock or stepping by hours leaves automatic Checkpoints inside kept bins and the seed no longer proves retention dropping.

Governs: `e2e/support/seed/checkpoint-backlog.ts`

### Each backlog Version uses unique chapter text in e2e/support/seed/checkpoint-backlog.ts.

In e2e/support/seed/checkpoint-backlog.ts, checkpointBacklog writes day-specific Tide table text before each createVersion call. Unique text stops the Version dedup check from skipping a day as unchanged content. Reusing one text for every day collapses the backlog to fewer Versions than the seed name promises.

Governs: `e2e/support/seed/checkpoint-backlog.ts`

### checkpointHistory steps a fixed seed clock through the real Version writes

In e2e/support/seed/checkpoint-history.ts, checkpointHistory builds Chapters through the Chapter writes and Versions through createVersion, the path a Mod+Alt+S save takes, and steps a fixed clock one minute per Version. createVersion stamps created_at from the wall clock, so unstamped rows share one second and the panel sort by created_at becomes random. Without the stepped clock, which Version holds which page and which row an arrow lands on is nondeterministic, and the Named Versions may leave page 1.

Governs: `e2e/support/seed/checkpoint-history.ts`

### CHECKPOINT_HISTORY keeps its visible names in one place with the checkpointHistory builder

In e2e/support/seed/checkpoint-history.ts, CHECKPOINT_HISTORY holds the visible names the specs locate by, in the same file as the checkpointHistory builder that seeds them. Keeping the names with the builder keeps the spec locators mirroring the seeded Book, chapter, and Version names. Duplicating the names elsewhere would let a locator drift from the seeded content.

Governs: `e2e/support/seed/checkpoint-history.ts`

### checkpointHistory alternates filler content so unnamed Versions survive dedup

In e2e/support/seed/checkpoint-history.ts, checkpointHistory alternates FILLER_A and FILLER_B in consecutive unnamed Versions. createVersion drops a snapshot identical to the most recent Version, so repeated identical filler would dedup away and the history would hold fewer rows than the panel paging specs need. Reversing the alternation breaks the seeded row count.

Governs: `e2e/support/seed/checkpoint-history.ts`

### checkpointHistory starts its seed clock far in the past and steps one minute per Version

In e2e/support/seed/checkpoint-history.ts, checkpointHistory starts the stepped clock at 2025-01-01 and advances one minute per Version. A Version a spec creates later then sorts newest on page 1 because the panel sorts by created_at. Starting near the present or not stepping would let spec Versions interleave with seeded rows or tie in the same second.

Governs: `e2e/support/seed/checkpoint-history.ts`

### checkpointHistory seeds older unnamed Versions past one Version page

In e2e/support/seed/checkpoint-history.ts, checkpointHistory creates six older unnamed Versions before the Named Versions. The Version panel page size is 10, so the seeded rows overflow the newest page and paging has a second page to show. Removing the older rows collapses the history onto one page and the paging spec loses its target.

Governs: `e2e/support/seed/checkpoint-history.ts`

### checkpointHistory orders Storm last before its matching Version so Restore visibly replaces the open Chapter

In e2e/support/seed/checkpoint-history.ts, checkpointHistory reorders Chapters so Storm sits last, which makes the editor open on Storm, and does the reorder before the matching Version. Restore of an older Version then visibly replaces the open Chapter text, and the newest Version snapshot equals the current Book exactly. Reordering after the Version or placing Storm elsewhere hides the Restore effect or makes the newest snapshot differ from the Book.

Governs: `e2e/support/seed/checkpoint-history.ts`

### checkpointHistory stamps its newest Named Version from the exact current Book

In e2e/support/seed/checkpoint-history.ts, checkpointHistory restores Storm to its modified text after the filler toggles and creates the Current draft Named Version. Restoring Storm makes the newest snapshot equal the current Book, so comparing it shows no changes while restoring an older Version has text to change. Leaving Storm on a filler text would make the newest snapshot differ from the Book.

Governs: `e2e/support/seed/checkpoint-history.ts`

### Seed Libraries build in Node through Vite SSR using only real per-entity write paths

In e2e/support/seed/libraries.ts, each seed builder runs in Node against an in-memory Library through the Vite SSR loader in build-seeds.ts and writes only through real per-entity write paths. A seed then holds exactly what the app itself would store, and specs locate seeded content by visible names. Building rows directly against the database would let seeds drift from app writes and hide write path bugs.

Governs: `e2e/support/seed/libraries.ts`

### oneBookSvgCover seeds both Cover Label and Cover Picture kinds for the Layers card

In e2e/support/seed/libraries.ts, oneBookSvgCover stores a v1 Cover scene holding two Cover Labels and a Cover Picture. Seeding both kinds lets both kinds reach the Layers card without the author adding one. Seeding only one kind would leave the other kind absent from the Layers card.

Governs: `e2e/support/seed/libraries.ts`

### tightFixedCover uses the exact measured width of its drawn Label text

In e2e/support/seed/libraries.ts, tightFixedCover stores a v2 Cover Label whose fixed width 1167.805914412809 is the Georgia bold width of Test Book at size 239.25 on the Linux desktop engine. Opening the text box used to disable kerning, widening the same text to 1174.97 and wrapping the Label while the page drew one row (#800). Rounding the width breaks the tight fixed layout the seed exists to reproduce.

Governs: `e2e/support/seed/libraries.ts`

### spanishAndEnglishBooks seeds a Book in each language because Opening Marks act on Spanish text only

In e2e/support/seed/libraries.ts, spanishAndEnglishBooks creates one Spanish Book and one English Book through the Chapter writes. Opening Marks act on Spanish text only, so the seed needs a Book in each language for the specs to prove that scope. Seeding one language would leave the other side of that scope untested.

Governs: `e2e/support/seed/libraries.ts`

### portugueseBook stores a pt-BR tag outside the Book Settings picker

In e2e/support/seed/libraries.ts, portugueseBook stores language pt-BR, a raw BCP 47 tag the Book Settings picker does not list. Writing Language paths keep the tag as stored and never narrow it to a listed code. Seeding a listed code instead would stop testing the keep-as-stored path.

Governs: `e2e/support/seed/libraries.ts`

### oneBookTwoChapters seeds exactly two Chapters with the last one as the wrong target

In e2e/support/seed/libraries.ts, oneBookTwoChapters creates a Book with exactly two Chapters for issue #446. The target Command specs open the first Chapter while the second is the Book last Chapter, so a result naming the second proves the host acted on a Chapter other than the open one. Seeding one Chapter removes that proof.

Governs: `e2e/support/seed/libraries.ts`

### notesWithLinksAndTags stamps each Note on its own fixed clock

In e2e/support/seed/libraries.ts, notesWithLinksAndTags stamps Harbor Notes, Keeper Log, and Tide Tables one minute apart through the real write path. The Gallery default Sort is Last Edited newest first, and ADR 0028 breaks date ties by Custom Order, so same second creation would show pinned first under any Sort. Without distinct stamps the specs cannot expect Tide Tables, then Keeper Log, then Harbor Notes.

Governs: `e2e/support/seed/libraries.ts`

### notesWithLinksAndTags reproduces an editor save so the seeded Backlink exists

In e2e/support/seed/libraries.ts, notesWithLinksAndTags writes Harbor Notes again with its content unchanged under its original fixed clock. The create path stores content without indexing it, while a Note written through the editor indexes its Links on save, so the extra save creates the Backlink on Keeper Log and leaves Last Edited where it was. Dropping the save leaves no Backlink for the specs.

Governs: `e2e/support/seed/libraries.ts`

### paletteLibrary seeds a second Book and an Unfiled Note so the Command Palette finds across the Library

In e2e/support/seed/libraries.ts, paletteLibrary creates two Books with Chapters and an Unfiled Note through the real write paths. Seeding a Chapter of another Book, a Note, and a second Book makes all of them findable in the Command Palette. Seeding only the first Book would leave those palette targets missing.

Governs: `e2e/support/seed/libraries.ts`

### paletteLibrary Arrival carries ferry twice and timetable once for the text specs

In e2e/support/seed/libraries.ts, paletteLibrary builds Arrival with ferry appearing twice and timetable once, while still ending on dusk like the shared seed text. The doubled ferry makes a find handoff land on 1 of 2, and the single timetable lets Whole word drop table out. Changing those counts moves the handoff position or the Whole word result.

Governs: `e2e/support/seed/libraries.ts`

### paletteLibrary puts beacon on one Canvas card and nowhere else in the Library

In e2e/support/seed/libraries.ts, paletteLibrary creates one Canvas card holding beacon as the text specs Canvas landing. The word beacon appears nowhere else in this Library, so Library Search lands on that card alone. Adding beacon elsewhere makes the landing ambiguous.

Governs: `e2e/support/seed/libraries.ts`

### canvasWithNodes keeps its referenced Book out of the stored doc with Chapters in seed order

In e2e/support/seed/libraries.ts, canvasWithNodes creates a Book with two Chapters in SEED_CHAPTERS order but does not put that Book in the stored Canvas doc. The Book and Chapter Reference specs add it to the Canvas themselves, so only those specs see it there, and the second Chapter is a distinct target. Adding it to the doc would show it to every spec using the seed.

Governs: `e2e/support/seed/libraries.ts`

### canvasWithNodes omits the label on its dangling Note Reference so a deleted Note reads as Missing

In e2e/support/seed/libraries.ts, canvasWithNodes creates the ref-missing Note Reference with a missing target id and no label, unlike its live Note Reference. A deleted Note with no label reads as Missing on the Canvas. Adding a label would present the missing target under that label instead.

Governs: `e2e/support/seed/libraries.ts`

### canvasWithNodes makes its broken Canvas invalid by schema version as well as node shape

In e2e/support/seed/libraries.ts, canvasWithNodes stores schemaVersion unreadable and nodes as a string. Migration tolerates nodes as a string by coercing it to an empty list, so the invalid schema version is what normalizeParsedCanvasDoc rejects as an invalid shape and reaches the recovery path. Fixing either field alone would let the doc parse and hide the recovery seed.

Governs: `e2e/support/seed/libraries.ts`

### canvasLongCards overfills its references past card room so whole lines stay visible

In e2e/support/seed/libraries.ts, canvasLongCards gives a Note Reference and a Chapter Reference titles and text longer than their cards have room for. The overfilled references prove every card still shows whole lines. Shortening them to fit would stop exercising the whole lines rendering.

Governs: `e2e/support/seed/libraries.ts`

### pluginData retains tracer Plugin data so a removed row shows its Library data size

In e2e/support/seed/libraries.ts, pluginData stores retained notes and scratch values in the tracer Plugin namespace. A removed row then shows its Library data size and offers Delete data for the retained Library data (#443). Removing the retained values would leave that row with nothing to size or delete.

Governs: `e2e/support/seed/libraries.ts`

### echoesBook places keeper just past the nearby window

In e2e/support/seed/libraries.ts, echoesBook repeats keeper at a distance just past the narrow nearby window, beside repeated words and phrases in two Chapters. That placement makes the Echoes report Settings window observable for issue #450, distinct from the nearby repeats. Moving keeper inside the window changes which row the report proves.

Governs: `e2e/support/seed/libraries.ts`

### echoesLargeBook generates counts past the Echoes row caps

In e2e/support/seed/libraries.ts, echoesLargeBook generates twelve Chapters of five letter words each said twice a few words apart, plus harbor said 450 times. The Nearby tab then has well over 200 rows and one row has over 200 occurrences, past the Echoes report row caps, and generated words keep the fixture text free. Shrinking the counts would stop exercising the caps.

Governs: `e2e/support/seed/libraries.ts`

### metricsHistory writes three fixed consecutive days through insertEvents

In e2e/support/seed/metrics-history.ts, metricsHistory writes a Book and three consecutive written days ending 2026-06-15 through insertEvents, the same persistence path metricsService.flushNow uses, against the in-memory Library. Metrics then has a deterministic Streak, Heatmap, time of day, and per-book totals under a fixed clock. Writing rows directly or using relative dates would make those figures depend on the run date and write path.

Governs: `e2e/support/seed/metrics-history.ts`

### METRICS_DAYS mirrors the metrics spec fixed clock date

In e2e/support/seed/metrics-history.ts, METRICS_DAYS lists 2026-06-13 through 2026-06-15 because the fixture clock in the metrics spec is 2026-06-15. The seeded consecutive days then end on the spec today, which the Streak and Heatmap expectations assume. Moving the days without moving the spec clock breaks the streak.

Governs: `e2e/support/seed/metrics-history.ts`

### Seed names stay free of app imports except the shared long Chapter size

In e2e/support/seed/names.ts, visible seed names stay free of app imports so specs use them without loading app code into the Playwright runner. The one exception is LONG_CHAPTER_PARAGRAPHS from src/test/support/long-chapter.ts, which unit tests and benches also use and which imports only a type. Importing app code here would load it into every spec run.

Governs: `e2e/support/seed/names.ts`

### PORTUGUESE_BOOK keeps a raw pt-BR tag the picker does not list

In e2e/support/seed/names.ts, PORTUGUESE_BOOK names a Book whose stored tag pt-BR is a raw BCP 47 tag the Book Settings picker does not list. Writing Language paths keep that tag as stored. Listing pt-BR among the picker choices in the seed would remove the unlisted tag case.

Governs: `e2e/support/seed/names.ts`

### TIGHT_FIXED_COVER names the tight fixed Label the desktop engine wraps

In e2e/support/seed/names.ts, TIGHT_FIXED_COVER names a Book whose one Label is a fixed box exactly as wide as the text it draws. The desktop engine wraps that layout in its text box when the box shapes text differently from the drawn Label. A looser box would not reproduce the wrap.

Governs: `e2e/support/seed/names.ts`

### SEED_LONG_CARDS carries reference titles and text longer than their cards have room for

In e2e/support/seed/names.ts, SEED_LONG_CARDS defines long Book, Note, and Chapter titles and repeated text for the canvasLongCards references. The titles and text exceed what their cards have room for, so every card must still show whole lines. Shortening them to fit the cards would stop exercising that rendering.

Governs: `e2e/support/seed/names.ts`

### PALETTE_CANVAS names the Canvas card the Library Search text specs land on

In e2e/support/seed/names.ts, PALETTE_CANVAS names the Harbor Chart Canvas and its card-beacon card in the paletteLibrary seed. The Library Search text specs land on that card. Renaming the card or moving its text would break the landing the specs expect.

Governs: `e2e/support/seed/names.ts`

### PERF_SIZES caps the long Chapter at about 13000 words

In e2e/support/seed/names.ts, PERF_SIZES.longChapterParagraphs mirrors LONG_CHAPTER_PARAGRAPHS at about 13000 words. That length makes typing and scrolling work hard in the frame rate lane without becoming a pathological document whose load time dominates the measurement. Growing it without bound changes what the lane measures.

Governs: `e2e/support/seed/names.ts`

### PERF_SIZES sets manyNotes at the scroll and virtualize threshold

In e2e/support/seed/names.ts, PERF_SIZES.manyNotes is 500 so the Notes list scrolls and virtualizes in the perfManyNotes seed. A smaller count fits one screen and never exercises virtualization.

Governs: `e2e/support/seed/names.ts`

### PERF_SIZES sets taggedNotes at the Note Filter stress size

In e2e/support/seed/names.ts, PERF_SIZES.taggedNotes is 2000 so a Note Filter change re-renders a long virtualized Notes list in perfTaggedNotes. A smaller count would not stress that re-render.

Governs: `e2e/support/seed/names.ts`

### PERF_SIZES sets manyChapters at the long Outline threshold

In e2e/support/seed/names.ts, PERF_SIZES.manyChapters is 100 so the Outline in perfManyChapters is long. A smaller count keeps the Outline short and off screen behavior untested.

Governs: `e2e/support/seed/names.ts`

### Perf seed Libraries generate content from a fixed seed

In e2e/support/seed/perf-libraries.ts, perf seed builders generate content from a fixed seed through real per-entity write paths. Every build is byte for byte the same input, so two frame rate runs measure the same document, and the long Chapter, dense Canvas, and Widget map sizes are the point. Random generation would make run to run frame comparisons measure different documents.

Governs: `e2e/support/seed/perf-libraries.ts`

### perfLongChapter creates short Chapters first and the long Chapter last

In e2e/support/seed/perf-libraries.ts, perfLongChapter creates twenty short Chapters before the long Chapter. The editor opens the last Chapter, so the frame rate lane opens on the long Chapter, and the keyboard reorder has twenty rows to move through. Creating the long Chapter first would open a short one instead.

Governs: `e2e/support/seed/perf-libraries.ts`

### widgetCanvasDoc sets zoom 0.4 so every Widget stays live in a 1280x720 pane

In e2e/support/seed/perf-libraries.ts, widgetCanvasDoc sets viewport zoom to 0.4. At that zoom all twenty Widgets fit a 1280 by 720 pane while staying above the live floor, so pan moves twenty live Widget iframes. Zooming out past the floor or in past the pane changes how many Widgets the lane measures.

Governs: `e2e/support/seed/perf-libraries.ts`

### perfManyNotes creates many short Notes to stress a long scrolling Notes list

In e2e/support/seed/perf-libraries.ts, perfManyNotes creates PERF_SIZES.manyNotes short Notes through the Note writes. The count makes the Notes list long and scrolling, which is what the seed stresses. Creating only a few Notes would fit the list on one screen and stop stressing it.

Governs: `e2e/support/seed/perf-libraries.ts`

### perfTaggedNotes tags 2000 Notes so excluding one Tag drops a third under a Note Filter change

In e2e/support/seed/perf-libraries.ts, perfTaggedNotes creates PERF_SIZES.taggedNotes Notes with rotating Tags from PERF_TAGGED_NOTES. Excluding one Tag drops a third of the Notes, so a Note Filter change stresses re-rendering a long virtualized list. Tagging only a few Notes or one Tag would stop exercising that drop.

Governs: `e2e/support/seed/perf-libraries.ts`

### perfManyChapters creates many short Chapters to stress the Outline

In e2e/support/seed/perf-libraries.ts, perfManyChapters creates one Book with PERF_SIZES.manyChapters short Chapters. The count makes the Outline long, which is what the seed stresses. Creating only a few Chapters would keep the Outline short.

Governs: `e2e/support/seed/perf-libraries.ts`

### seeds.ts builds seed files through Vite SSR like the app build

In e2e/support/seed/seeds.ts, writeSeedFiles runs build-seeds.ts through Vite SSR and writes one file per seed under e2e/.output/seeds, called once from global setup. SSR makes @/ aliases, ?url imports, and import.meta.env behave as in the app build. Loading the seed modules plainly in Node would fail on those app build features.

Governs: `e2e/support/seed/seeds.ts`

### installDomGlobals supplies DOMParser from jsdom as in the Vitest suite

In e2e/support/seed/seeds.ts, installDomGlobals installs DOMParser, document, and related globals from jsdom when absent. The write paths normalize HTML with DOMParser, and jsdom is the same environment the Vitest suite runs those write paths under. Without it the Node seed builders fail on HTML normalization.

Governs: `e2e/support/seed/seeds.ts`

### createSsrServer leaves closing the Vite server to its caller

In e2e/support/seed/seeds.ts, createSsrServer returns a Vite server that loads app modules for Node through SSR, with @/ aliases, ?url imports, and import.meta.env behaving as in the app build, and the MCP Server Agent eval in e2e/run-mcp-eval.ts also uses it. The caller closes the server. Not closing it leaves the dev server and its handles running after seeding.

Governs: `e2e/support/seed/seeds.ts`

### createSsrServer disables the file watcher by clearing the resolved config

In e2e/support/seed/seeds.ts, createSsrServer registers a plugin that sets config.server.watch to null in configResolved. Seeds build once, a watcher needs inotify instances that a busy host runs out of with EMFILE, and an inline watch null is dropped by mergeConfig. Returning the watcher would exhaust inotify on busy hosts or fail to disable it.

Governs: `e2e/support/seed/seeds.ts`

### createSsrServer forces lucide-react through the Vite resolver

In e2e/support/seed/seeds.ts, createSsrServer sets ssr.noExternal for lucide-react. lucide-react has no exports map, so Node cannot resolve its extensionless lucide-react/dynamic subpath, while the Vite resolver can. Externalizing it would fail SSR loading of app modules that import it.

Governs: `e2e/support/seed/seeds.ts`

### Settings outline measuring lives in e2e/support because specs keep the keyboard

In e2e/support/settings-outline.ts, read only geometry of the Settings outline scroll box is sampled on painted frames. The keyboard contract bans page.evaluate in specs, so measuring lives in this support module, reads dimensions, and changes nothing in the page, while callers keep page.keyboard.press. Moving page.evaluate into specs would break the keyboard contract the specs prove.

Governs: `e2e/support/settings-outline.ts`

### OutlineFrame.offsetWidth guards the scroll box border box width

In e2e/support/settings-outline.ts, OutlineFrame.offsetWidth is the Settings outline scroll box border box width. A scrollbar appearing must never change that width, so the overflow sampler records it on every frame. Dropping the field would miss a layout shift when a bar appears.

Governs: `e2e/support/settings-outline.ts`

### OutlineFrame.gutterWidth exposes the scrollbar footprint

In e2e/support/settings-outline.ts, OutlineFrame.gutterWidth is border plus scrollbar width. A scrollbar appearing changes it even when content size stays put, so overflow failures can name the bar. Without it the series cannot tell a new bar from resized content.

Governs: `e2e/support/settings-outline.ts`

### OutlineFrame.sectionLabel names the expanded section on each frame

In e2e/support/settings-outline.ts, OutlineFrame.sectionLabel is the section whose rows are expanded. Naming it ties an overflow reading to the section that caused it. Without it a failure shows overflow with no section to fix.

Governs: `e2e/support/settings-outline.ts`

### OutlineFrame.mainScrollTop proves the main scroller moved

In e2e/support/settings-outline.ts, OutlineFrame.mainScrollTop is the Settings scroller offset. Recording it shows whether a sampled series really scrolled the main pane or only the outline box. Without it a scroll artifact reads as outline overflow.

Governs: `e2e/support/settings-outline.ts`

### READ_NEXT_FRAME selects the outline tree by role, not by utility class

In e2e/support/settings-outline.ts, READ_NEXT_FRAME selects the scroll box through the treegrid role rather than a utility class, and selects the tree rather than the search field. The scroll box overflow mode is what the sampler measures, and pinning it by class breaks the moment a fix changes that class.

Governs: `e2e/support/settings-outline.ts`

### recordOutlineOverflow samples painted frames around every press

In e2e/support/settings-outline.ts, recordOutlineOverflow samples the next animation frame before the first press and samplesPerPress frames after each press, six presses and ten samples per press by default. An overflow that exists only mid motion is then caught on painted frames, the caller keeps the keyboard through its own page.keyboard.press, and passing presses covers a whole traversal to the end of the sections and back. Sampling only at rest misses mid motion overflow.

Governs: `e2e/support/settings-outline.ts`

### OutlineSectionFrame.animating counts sub-row motion that outlived its change

In e2e/support/settings-outline.ts, OutlineSectionFrame.animating is the number of running animations on sub-rows in one painted frame. Counting it names motion that outlived its section change instead of motion still legitimately running. Dropping the count would let lingering motion pass as a settled outline.

Governs: `e2e/support/settings-outline.ts`

### OutlineSectionFrame.rowHeight totals the sub-row heights a collapse shrinks

In e2e/support/settings-outline.ts, OutlineSectionFrame.rowHeight is the laid-out height of every sub-row together in one painted frame. A collapse shrinks that total, so the field measures the collapse as a whole. Recording one row instead would miss the total shrink a collapse makes.

Governs: `e2e/support/settings-outline.ts`

### TAIL_FRAMES outlasts a whole Settings outline section change

In e2e/support/settings-outline.ts, TAIL_FRAMES is 70 frames sampled after the last press. A whole section change runs a 320ms fold and a 320ms grow, so the tail is long enough for the change to end and the outline to come to rest. A shorter tail would cut the series before the settled state.

Governs: `e2e/support/settings-outline.ts`

### START_SAMPLER samples inside the page instead of per frame evaluate calls

In e2e/support/settings-outline.ts, START_SAMPLER lives in the page and records one sample per animation frame. One page.evaluate per frame would cost a round trip far longer than the 90ms collapse it observes, so the collapse would pass between samples. The in page sampler keeps one reading per painted frame.

Governs: `e2e/support/settings-outline.ts`

### OutlineMotionRow.key carries the section or row data-key format

In e2e/support/settings-outline.ts, OutlineMotionRow.key is the row data-key as section:id or row:section:row. The Settings outline tree writes that format in the DOM, and motion specs group frames by it. Treating the key as an opaque string loses the section a row belongs to.

Governs: `e2e/support/settings-outline.ts`

### OutlineMotionRow.layoutTop records the scroll invariant layout offset

In e2e/support/settings-outline.ts, OutlineMotionRow.layoutTop is where a row box sits inside the scroll box content, its offsetTop. A scroll of the box does not move it, a height fold travels through it as a series of values, and a snap shows one jump then stillness. Using the on screen rect instead would mix scrolling into the fold measurement.

Governs: `e2e/support/settings-outline.ts`

### OutlineMotionRow.textHeight records the clipped label box

In e2e/support/settings-outline.ts, OutlineMotionRow.textHeight is the height of the label inside a row, the text own box, which the row clips rather than squeezes. It stays the same on every frame the row is in, unlike the row box height. Reading it from the row box would report clipping as text resizing.

Governs: `e2e/support/settings-outline.ts`

### OutlineMotionRow settled sizes derive from the tallest painted row and label

In e2e/support/settings-outline.ts, OutlineMotionRow.settledHeight is the tallest box a row is ever painted at, and settledTextHeight and settledTextWidth are the label size it settles to, the label own size whether the row is open, closing, or closed. Motion specs measure every frame against those settled sizes. Measuring against an arbitrary frame would make a still row read as moving.

Governs: `e2e/support/settings-outline.ts`

### START_MOTION_SAMPLER samples inside the page instead of per frame evaluate calls

In e2e/support/settings-outline.ts, START_MOTION_SAMPLER lives in the page and records one motion sample per animation frame. One page.evaluate per frame would cost a round trip far longer than the 320ms fold it observes. The in page sampler keeps one reading per painted frame through the fold.

Governs: `e2e/support/settings-outline.ts`

### START_MOTION_SAMPLER reads the transform included bounding rect

In e2e/support/settings-outline.ts, START_MOTION_SAMPLER reads each row with getBoundingClientRect. The rect includes any transform, which decides whether two entries are drawn over each other on that frame. Reading layout offsets instead would miss overlap during transform driven motion.

Governs: `e2e/support/settings-outline.ts`

### START_MOTION_SAMPLER reads the label from the first span under display contents

In e2e/support/settings-outline.ts, START_MOTION_SAMPLER reads the clipped label as the row first span. TreeItemContent renders its cell with display contents, so the label has no box of its own in the row cell and is that first span. Querying a cell box instead would measure the row, not the label.

Governs: `e2e/support/settings-outline.ts`

### START_MOTION_SAMPLER derives animated properties from keyframes minus bookkeeping

In e2e/support/settings-outline.ts, START_MOTION_SAMPLER collects animated properties from getKeyframes results minus offsets, easing, computedOffset, and the composite key every keyframe carries, and filters out CSS transitions. Entries transition their colour on hover and on the highlight moving, which is not the section motion. Counting transitions or bookkeeping keys would report idle rows as animating.

Governs: `e2e/support/settings-outline.ts`

### recordOutlineFrames records every painted frame while the caller presses keys

In e2e/support/settings-outline.ts, recordOutlineFrames starts the in page motion sampler, runs the caller presses, then samples TAIL_FRAMES more frames so the series includes the settled state. Each frame carries every entry key, box height, layout offset, label box, and running animation, plus the row the accessible tree calls current. The press argument is the caller own page.keyboard.press, so the spec keeps the keyboard contract.

Governs: `e2e/support/settings-outline.ts`

### recordOutlineSections records section frames while the caller presses keys

In e2e/support/settings-outline.ts, recordOutlineSections starts the in page section sampler, runs the caller presses, then samples TAIL_FRAMES more frames. Each frame records which sections have sub rows in the DOM, which header is current, and how many sub rows still animate, so a caller sees both the change and the settled frames. The press argument is the caller own page.keyboard.press, so the spec keeps the keyboard contract.

Governs: `e2e/support/settings-outline.ts`

### Storage helpers in the E2E suite only prepare the device before boot

In e2e/support/storage.ts the storage helpers, with e2e/support/fault.ts, are the only E2E code allowed to touch IndexedDB or localStorage. They seed state before app code runs and never stand in for the behavior a spec tests. Opening storage writes to specs would break the keyboard contract the lane enforces.

Governs: `e2e/support/storage.ts`

### E2E Built-in seed constants mirror builtin.ts as literals

The constants E2E_BUILTIN_PLUGINS_DB, E2E_BUILTIN_PLUGINS_STORE and E2E_BUILTIN_PLUGINS_RECORD in e2e/support/storage.ts mirror the exports in src/features/plugins/builtin.ts. They stay literals because importing that module loads app code that reads import.meta.env, which the Playwright runner does not define. Importing it aborts every spec at module load, and changing one copy without the other breaks the Built-in seed.

Governs: `e2e/support/storage.ts`

### The BuiltInPluginSeed hash defaults to the seeded folder hash so untouched shipped copies omit it

The hash field of BuiltInPluginSeed in e2e/support/storage.ts defaults to the seeded folder pinnedHash in prepareDevice. A spec that wants the untouched shipped copy for an install, a remove, then a Reinstall that restores it omits hash. A spec that wants a newer or older shipped copy states a different hash, so the seam reports that hash with the seeded folder files.

Governs: `e2e/support/storage.ts`

### Clone manifests drop default Shortcuts so clones never collide

clonePluginManifest in e2e/support/storage.ts rewrites the manifest id and name and deletes every Command defaults field and web override. Dropping the defaults stops cloned Plugins from claiming the same Shortcuts as their siblings. The clone pinned hash is then recomputed from the rewritten bytes at seed time.

Governs: `e2e/support/storage.ts`

### Clone seeds return a Set and run only after global setup builds fixtures

clonePluginSeeds in e2e/support/storage.ts returns a Set, not an array. Playwright test.use reads an array whose second element is an object as a fixture tuple, so an array of clones would seed one clone instead of the requested count. The helper also reads the built fixture manifest, so callers run it only after global setup has written that manifest.

Governs: `e2e/support/storage.ts`

### Clone locale names are rewritten with the manifest name

In clonePluginSeeds in e2e/support/storage.ts each clone renames the name in its locale files as well as in its manifest. A locale file name overrides the manifest name on screen. Leaving it unchanged makes every clone read as the source Plugin.

Governs: `e2e/support/storage.ts`

### Fixture pins come from committed, built or rewritten bytes as appropriate

In readPluginSeed in e2e/support/storage.ts tracer uses its committed pin file, approvals computes its folder hash at seed time, built fixtures compute their pin from the bytes global setup built, and clones recompute the pin from rewritten files. The app therefore hashes exactly what the seed installs. Pinning built or cloned fixtures to committed bytes would mismatch the installed copies.

Governs: `e2e/support/storage.ts`

### buildApproval defaults the per-file snapshot to the folder digests so a stale pin reads as files changed

buildApproval in e2e/support/storage.ts builds one approval record from the seed defaults and the folder bytes, then applies spec overrides. Its per-file snapshot defaults to the folder digests, so a stale pinnedHash alone reads as files changed. The default grant list is empty, so a spec that wants the UI-written record for a Plugin with required Plugin Permissions states them in granted. Exporting it lets src/test/unit/e2e-plugin-seed.test.ts prove the seeded record matches approvePluginCopy.

Governs: `e2e/support/storage.ts`

### WebKit Plugin Directory tests need a persistent context

needsPersistentContext in e2e/support/storage.ts returns true for WebKit tests that seed Plugins or install one through the app. WebKit exposes OPFS only in a persistent context; in the default ephemeral context navigator.storage.getDirectory throws UnknownError, as in a Safari Private window. Skipping the persistent context breaks Plugin Directory seeding on WebKit while Chromium and Firefox keep OPFS in either context.

Governs: `e2e/support/storage.ts`

### Seeded Built-ins without an approval keep the app first sight path

In prepareDevice in e2e/support/storage.ts a seeded Built-in with no explicit approval gets no seeded approval record. A Built-in starts disabled with its Plugin Permissions pre-granted through approveBuiltInCopy, so the app first sight path owns its record. Applying the third party default instead would seed it enabled with no grants.

Governs: `e2e/support/storage.ts`

### E2E Built-in shipped files are the seeded folder bytes

In prepareDevice in e2e/support/storage.ts the builtIns entries carry the seeded folder files as their shipped files. A Reinstall or Replace writes those bytes, so the written copy hashes to the reported hash. Substituting other bytes makes the restored copy hash differently from the Built-in source.

Governs: `e2e/support/storage.ts`

### E2E Built-in seeds use IndexedDB rather than localStorage

In prepareDevice in e2e/support/storage.ts Built-in seed files go to IndexedDB, not localStorage. The files are every shipped byte of the Plugin, which exceeds the WebKit localStorage quota for a Plugin the size of Reader. Writing them to localStorage fails on WebKit.

Governs: `e2e/support/storage.ts`

### seedSettings re-applies on every load unless once limits it to the first load of the tab

seedSettings in e2e/support/storage.ts writes persisted Settings into localStorage maibuk-settings before the app boots. By default it re-applies on every load, overwriting a setting the author changed in the running tab. With once it seeds only the first load of the tab under a sessionStorage marker, so a setting the author then changes survives a reload.

Governs: `e2e/support/storage.ts`

### Sync tests count Backups by trigger to dodge a mid test Daily Backup

countBackupsByTrigger in e2e/support/storage.ts counts web Backups by the filename prefix the adapter keys them by. The Sync lane counts pre-sync Backups, which a launch Daily Backup landing mid test cannot disturb. Counting all Backups races that Daily Backup and makes the assertion flaky.

Governs: `e2e/support/storage.ts`

### Library Worker requests from tests use a private negative id

requestLibraryWorker in e2e/support/storage.ts sends its request from inside the Library Worker with a negative private id. Page request ids count up from zero, so the test request cannot catch a page reply, and the Worker queue keeps it in order with app requests. ArrayBuffer replies are base64 encoded in that Worker because it holds the Library file.

Governs: `e2e/support/storage.ts`

### Library Worker dumps are base64 encoded in chunks

The toBase64 helper inside requestLibraryWorker in e2e/support/storage.ts encodes bytes in 32 KiB chunks. Spreading a multi hundred kilobyte dump into a call overflows the stack and leaves the promise pending. Chunking keeps large Library exports completing.

Governs: `e2e/support/storage.ts`

### Loaded WebKitGTK pages dismiss the Tutorial offer for the next load

dismissTutorialOnLoadedPage in e2e/support/storage.ts answers the first launch Tutorial offer on a page whose app already loaded in the frame rate lane. WebDriver there has no init scripts, so the dismissal is written directly and takes effect on the next load. Measuring before a reload would include the unanswered offer state.

Governs: `e2e/support/storage.ts`

### Running Android WebView apps reset device state through an init script

resetDeviceAndOpen in e2e/support/storage.ts clears device local state through an init script before app code on the running Android WebView. No blank page can be served before boot there, WebView localStorage outlives restarts, and clearing from the running page races persisted stores that write state straight back. A sessionStorage flag limits the reset to the first load of the launch, and a plain reload would keep the restored path in the URL.

Governs: `e2e/support/storage.ts`

### Web Backup seeds mirror the adapter shape before boot

seedWebBackups in e2e/support/storage.ts writes rows in the shape WebBackupAdapter writes, before the app boots. That lets the Backup list render a full page through the real listBackupsPage path. The list path only reads, so checksum bytes can stay dummy.

Governs: `e2e/support/storage.ts`

### Each Sync test gets a fresh hermetic account and logs no secrets

The fixtures in e2e/support/sync.ts give every test a fresh Sync Account on the run PocketBase server, delete it afterwards, and open extra devices as fresh prepared browser contexts. Keyboard helpers drive the same UI an author uses. Nothing in the lane logs an email, password, token, Passphrase or note content.

Governs: `e2e/support/sync.ts`

### Auto Sync stays off in Sync tests by default

The autoSync fixture option in e2e/support/sync.ts is off by default on every device. A 30 second idle run or a launch run landing mid test would race the step under test. Tests that need it, such as the sync-auto row, turn it on explicitly.

Governs: `e2e/support/sync.ts`

### Sync server errors report only status and path

The api helper in e2e/support/sync.ts throws with only the method, pathname and status on failure. A response body can echo submitted credentials. Including the body would leak secrets into test output.

Governs: `e2e/support/sync.ts`

### In app Settings navigation keeps the launch Sync log

gotoSettingsInApp in e2e/support/sync.ts opens Settings with the g s sequence instead of reloading. A reload drops this launch Sync log. Specs that assert on the log therefore navigate in app.

Governs: `e2e/support/sync.ts`

### The auth dialog submits through its footer button

fillAuthDialog in e2e/support/sync.ts tabs to the dialog footer button and presses Enter there. The Log In and Sign Up form has no submit button of its own, so Enter in a field does nothing. Submitting from a field leaves the dialog open.

Governs: `e2e/support/sync.ts`

### Home navigation loads Settings first to avoid focus theft

openHome in e2e/support/sync.ts loads Settings and presses g p from there. Loading slash restores the last visited screen, which may be a Book Editor that moves focus into the text a beat later and would take g p as typing. Settings holds focus still, so the shortcut reaches the app.

Governs: `e2e/support/sync.ts`

### WebKit specs whose Library must survive a reload get a persistent context

The persistentContext option in e2e/support/test.ts requests a persistent context for a spec whose Library must survive a reload. WebKit has OPFS only in a persistent context, and an in-memory fallback Library is not kept across reloads. Without it the spec loses its Library on reload, while every other engine keeps its normal context.

Governs: `e2e/support/test.ts`

### mac-platform specs press Meta through mod instead of ControlOrMeta

The mod fixture in e2e/support/test.ts returns Meta for the mac-platform project and ControlOrMeta otherwise. ControlOrMeta follows the host OS, not the spoofed navigator.platform, so it presses Control on that project. TipTap Mod answers only to Meta on a Mac, so ControlOrMeta does not reach editor commands there.

Governs: `e2e/support/test.ts`

### The E2E dictation catalog is read as data from disk

In e2e/support/test.ts the catalog is parsed from src/features/dictation/catalog.json as data, so the harness needs no app import. Each catalog file url maps to the vendor file that pnpm fetch:dictation --test-assets put on disk. Importing app code for the catalog couples the harness to the app module graph, and guessing paths breaks model routing.

Governs: `e2e/support/test.ts`

### The E2E network stays hermetic on loopback

makeHermetic in e2e/support/test.ts aborts every non loopback request. Only 127.0.0.1, the preview server and the Sync lane PocketBase, is reachable. A spec needing a stubbed external call registers its own page route, which takes precedence.

Governs: `e2e/support/test.ts`

### Dictation Model routes serve vendor files and only after the abort

In makeHermetic in e2e/support/test.ts Dictation Models are fulfilled from vendor files, never the network, and unknown files return 404, which the settings spec relies on. The route is registered after the catch all abort because a later route takes precedence. Registering it earlier lets the abort swallow model requests.

Governs: `e2e/support/test.ts`

### Persistent contexts launch through the playwright fixture to keep hooks

The context fixture in e2e/support/test.ts launches persistent contexts through the playwright fixture. That runs the same hooks as the default context: project launch options, context options from the project and test.use, tracing and failure screenshots. Launching through the browser directly would drop those hooks for persistent tests.

Governs: `e2e/support/test.ts`

### WebKit persistent launches keep their blank page open

In the context fixture in e2e/support/test.ts the blank page from a persistent launch stays open beside the test page. Closing WebKit last window aborts MiniBrowser before the next newPage. Keeping the blank page avoids that abort.

Governs: `e2e/support/test.ts`

### The Mac platform spoof sets both platform readers

In the page fixture in e2e/support/test.ts the mac platform init script sets both navigator.platform and userAgentData.platform. isMac prefers userAgentData.platform while TipTap reads navigator.platform. Setting only one leaves the app and the editor disagreeing about the platform.

Governs: `e2e/support/test.ts`

### Touch gestures use CDP because Playwright has no held touch API

The helpers in e2e/support/touch.ts drive held and moved touch points through Chromium CDP Input.dispatchTouchEvent. Playwright locator.tap covers a tap but has no API for a long press or a swipe, and the file serves the phone project only. The coverage guard lets only touch specs import it.

Governs: `e2e/support/touch.ts`

### Long press holds past the React Aria threshold with margin

LONG_PRESS_MS in e2e/support/touch.ts is 800 ms. React Aria long press fires at 500 ms, so the hold passes the threshold with margin. Holding at or under 500 ms never triggers the long press.

Governs: `e2e/support/touch.ts`

### CDP touch points carry area, pressure and distinct finger ids

The point helper in e2e/support/touch.ts sets a finger area and pressure and takes an optional id. React Aria reads a zero sized pointer with no pressure as a virtual screen reader press, and two finger gestures need distinct ids. Omitting either makes React Aria misread the gesture.

Governs: `e2e/support/touch.ts`

### Long press ends with touchCancel under Chromium emulation

longPress in e2e/support/touch.ts cancels the touch after the hold instead of ending it. Chromium desktop touch emulation has no long press gesture: a finger lifted after any hold still becomes a tap with compatibility mouse events a phone never sends after a long press. Ending the touch would fire that tap.

Governs: `e2e/support/touch.ts`

### Pinch fingers sit above and below the centre off the Cover title Label

touchPinch in e2e/support/touch.ts places its two start fingers above and below the target centre. The Cover title Label runs across the middle of the stage, so vertical fingers stay off it. Horizontal fingers on the Label would read as a two finger turn of the selected Layer instead of a pinch.

Governs: `e2e/support/touch.ts`

### Twist finger radius can override the default grips collision

The fingerRadius parameter of touchTwist in e2e/support/touch.ts defaults through twoPointCentre to a quarter of the target shorter side. On a short Label that default puts fingers onto the Label own grips, closer than real fingers land. Callers pass a radius to keep both fingers clear of the grips.

Governs: `e2e/support/touch.ts`

### The Update flow is armed through the E2E only seam

armUpdate in e2e/support/update.ts arms the Update flow through window.__maibukUpdateSeam from src/features/update/e2e-seam.ts, installed only in the E2E lane build. Playwright drives the web build, whose updater reports unknown, so the seam hands the app a scripted adapter and a newer Release. The helper stays setup only and specs assert on the UI.

Governs: `e2e/support/update.ts`

### Voice focus specs split per WAV and pad them with silence

The helpers in e2e/support/voice-focus.ts serve one spec file per WAV because the fake microphone file is a browser launch argument and Playwright forbids launchOptions inside a describe. WAV files carry 45 seconds of leading silence for download and keyboard setup and 30 seconds of trailing silence so the looping fake mic never repeats a phrase in a test.

Governs: `e2e/support/voice-focus.ts`

### Spanish model download switches language before looking for rows

downloadSpanish in e2e/support/voice-focus.ts switches the Dictation Language tab to Spanish before tabbing to a model Download button. Only the selected language panel is mounted, so its model rows are absent from the DOM until the switch. Searching first never finds the rows.

Governs: `e2e/support/voice-focus.ts`

### Open Chapter returns Home in app after a model download

openChapter in e2e/support/voice-focus.ts returns Home with g b when the running app sits past the root. After a model download the last path is Settings, which StartupRedirect would restore on a fresh load. Loading the root directly would reopen Settings instead of Home in that case.

Governs: `e2e/support/voice-focus.ts`

### Dictation startup waits out model loading on busy hosts

startDictation in e2e/support/voice-focus.ts waits up to 60 seconds for the Dictation on announcement. The announcement fires only after the model loads into the Worker and the microphone starts, and on a busy host the load alone outlasts the default 5 second wait. A default timeout fails the spec before Dictation is listening.

Governs: `e2e/support/voice-focus.ts`

### Dictation starts in the Chapter list before any dialog opens

openChapterWithDictation in e2e/support/voice-focus.ts escapes mentions to the Chapter list before turning Dictation on there. Once Dictation listens, Escape belongs to Stop Dictation, and a Modal blocks useShortcuts so the toggle key would not reach Dictation after a dialog opens. Starting in the list keeps both Escape navigation and the toggle working, while Voice Commands still run through the Command Runner.

Governs: `e2e/support/voice-focus.ts`

### Pointer input helpers live in e2e support while specs stay keyboard-only.

In e2e/support/widget-frame.ts, installWidgetInput adds a labelled input inside the Canvas Widget frame and counts its clicks. Pointer-driving helpers stay in e2e support because specs stay keyboard-only and the guard scans specs for pointer input. Moving this code into a spec trips that guard and breaks the keyboard-only rule for specs.

Governs: `e2e/support/widget-frame.ts`

### dragWidgetStripAhead jumps the pointer ahead of the card to simulate a snap hold or slow frame.

In e2e/support/widget-frame.ts, dragWidgetStripAhead moves the pointer down dy from the drag strip in one jump after a short initial move. The jump lands the pointer on the Widget frame before the card catches up, as a snap hold or a slow frame leaves it. Smoothing the jump into even steps would stop exercising that ahead-of-card state.

Governs: `e2e/support/widget-frame.ts`

### panCanvas starts watching for the moving attribute before the drag begins.

In e2e/support/widget-frame.ts, panCanvas starts its wait for main[data-canvas-moving] before pressing and dragging on the React Flow pane. The attribute is only live while the viewport moves, so it disappears once the drag ends. Watching only after the drag would miss the moving state and make the check unreliable.

Governs: `e2e/support/widget-frame.ts`

### The e2e types declare WorkerGlobalScope instead of using the webworker lib.

e2e/types/worker-scope.d.ts declares WorkerGlobalScope because the DOM lib does not declare it and the webworker lib that declares it conflicts with DOM here. Plugin fixtures guard their entry with self instanceof WorkerGlobalScope exactly as a Plugin Worker does (#516). Adding the webworker lib would break the e2e typecheck, and removing the declaration would leave the fixture guard untyped.

Governs: `e2e/types/worker-scope.d.ts`
