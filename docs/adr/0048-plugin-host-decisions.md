---
status: accepted
---

# Plugin host decisions

Decisions in the host side of Plugins: install, the Plugin Directory, file grants and saves, network, secrets, lifecycle, and sandboxed documents, recovered from code comments under ADR 0045. They refine ADRs 0019 to 0024 and 0036 to 0043.

## Decisions

### usePluginSecrets re-reads the remember flag whenever the row becomes active

`usePluginSecrets` in `src/hooks/usePluginSecrets.ts` re-reads `isRemembered` in its effect beside `listNames`, not only in the initial state, because the secret store can register after the first render and a row can reopen later. Dropping the re-read shows a stale "remember on this device" switch.

Governs: `src/hooks/usePluginSecrets.ts`

### Command-bound surfaces subscribe to a lifecycle revision counter

`usePluginLifecycleRevision` in `src/hooks/usePluginSurface.ts` bumps a counter on every lifecycle state change and callers list it as a dependency, so a surface bound to a Plugin Command recomputes when the Plugin reaches `ready` or stops. Removing it as an apparently unused value freezes a binding built while the Plugin was starting as disabled.

Governs: `src/hooks/usePluginSurface.ts`

### Sandbox theme tokens are recomputed from a MutationObserver on the root element

`useSandboxThemeTokens` in `src/hooks/useSandboxThemeTokens.ts` watches the root element's class, style, and data attributes with a `MutationObserver`, because every theme token writer (theme class, accent and app-font inline properties, `data-motion`) writes there and the observer fires after the DOM is updated. A `requestAnimationFrame` read races the React passive effects that perform those writes and can post the previous frame's tokens to a sandboxed document; store subscriptions only schedule a recompute.

Governs: `src/hooks/useSandboxThemeTokens.ts`

### Reset Library and Database File loads stop running Plugins first and restart them after

`resetDatabase` and `importDatabase` in `src/lib/db/index.ts` call `prepareBulkReplace` before writing, so no Plugin Worker keeps a cached value that it could write back over the emptied or merged Library (#398). Plugins restart on the completion signal (ADR 0026); when the transaction fails, no signal follows, so the catch calls `cancelBulkReplace` to restart them. Skipping the stop lets a Plugin overwrite imported state, and skipping the cancel leaves the app with no Plugins running after a failed Reset or load.

Governs: `src/lib/db/index.ts`

### On Android the Plugin File Saver sends chunks as base64 JSON of at most SAVE_JSON_CHUNK_BYTES with the token in the body

src/lib/platform/tauri/file-save.ts createTauriPluginFileSaver sends raw bytes with the x-save-token header on desktop, but Tauri never delivers raw IPC on Android, so there each chunk goes as base64 in a JSON body with the token beside it in case the bridge drops the header too. Reader chunks are split to SAVE_JSON_CHUNK_BYTES (512 KiB) to stay under the Plugin message cap and the bridge's string limit. Using the raw path on Android or larger chunks fails saves of big files.

Governs: `src/lib/platform/tauri/file-save.ts`

### A failed Plugin file save aborts quietly and rethrows the original error

In src/lib/platform/tauri/file-save.ts a failed save calls plugin_files_save_abort and ignores its failure, since Rust already removes the desktop `.part` file or empties the Android document and the abort only ends the token's entry. Letting the abort error propagate would hide the reason the save stopped.

Governs: `src/lib/platform/tauri/file-save.ts`

### The desktop Plugin fetch passes maxRedirections 0

src/lib/platform/tauri/network.ts tauriPluginFetch sets `maxRedirections: 0` because the Tauri http plugin ignores the standard `redirect` option; only this setting turns redirects off in its Rust reqwest client. Without it a redirect would carry an injected secret header to a host the broker never approved.

Governs: `src/lib/platform/tauri/network.ts`

### The broker's host check, not the fetch adapter, is the only gate on Plugin network requests

`PluginFetchAdapter` in `src/lib/platform/types.ts` is called only for hosts the broker already allowed. The web build uses the browser `fetch`, which is subject to CORS, but the desktop build uses the http plugin's `fetch`, which runs outside the webview and has no CORS. A caller that skips the broker's host check therefore reaches any host from desktop.

Governs: `src/lib/platform/types.ts`

### A dropped file's FileSystemHandle promise is taken inside the drop event

`PluginDroppedFile` in `src/lib/platform/types.ts` carries the promise from `DataTransferItem.getAsFileSystemHandle()` taken inside the drop event, because browsers empty the `DataTransfer` once the event returns. The web File Grant store needs the handle to keep re-readable access; calling the method later yields nothing and the grant cannot be minted. Desktop instead reports the path Tauri saw.

Governs: `src/lib/platform/types.ts`

### File Grant keys join Plugin id and grant id with a NUL separator

`grantKey` in src/lib/platform/web/file-grants.ts builds the IndexedDB and session key as `${pluginId}\u0000${grant}`. NUL cannot appear in a Plugin id or grant id, so one Plugin's key can never equal another Plugin's; a printable separator would let a crafted id read or release another Plugin's File Grant.

Governs: `src/lib/platform/web/file-grants.ts`

### The web save picker only offers the saved name's own extension

`saveTypes` in src/lib/platform/web/file-save.ts builds the save picker's `types` from the extension of the name the Plugin passed, so the picker cannot offer a type the author would not expect to save. Letting the Plugin supply its own accept list would let a Plugin steer the author into saving, say, an executable type under an innocent name.

Governs: `src/lib/platform/web/file-save.ts`

### The web saver falls back to a download only when the browser refuses the picker

`createWebPluginFileSaver` in src/lib/platform/web/file-save.ts treats AbortError as cancelled and SecurityError or NotAllowedError (an insecure page, no user activation) as a reason to hand the file to a plain download; every other picker failure is rethrown to the Plugin. Widening the fallback would hide real failures as successful saves, and narrowing it would fail saves on pages that can still download.

Governs: `src/lib/platform/web/file-save.ts`

### WEB_PLUGIN_DIRECTORY_NAME lives in the web plugins adapter, not src/constants.ts

`WEB_PLUGIN_DIRECTORY_NAME` is exported from src/lib/platform/web/plugins.ts because e2e/support/storage.ts imports it to seed OPFS. src/constants.ts depends on the app's build-time defines, so moving the constant there breaks the E2E seed import.

Governs: `src/lib/platform/web/plugins.ts`

### The web Plugin installer mirrors the Rust archive rules

src/lib/platform/web/plugins.ts (`MAX_ENTRIES`, `MAX_FILE_BYTES`, `MAX_TOTAL_BYTES`, `OS_LITTER`, `isSafeEntryPath`, `preparePlugin`) repeats the limits, unsafe-path rule, and OS litter list of `archive::Limits::default` and `OS_LITTER` in src-tauri/src/plugins/archive.rs. Both sides must change together: a Plugin accepted on one platform and refused on another, or a litter file hashed on one side only, breaks the shared directory hash that ADR 0020 pins.

Governs: `src/lib/platform/web/plugins.ts`

### Every web Plugin Directory write announces its folder on the in-process change bus

OPFS emits no change events, so in src/lib/platform/web/plugins.ts every write path (`installPluginFolder`, `replaceFolder`, `removeFolder`) calls `notifyWebPluginChanged` once the write completes, and `watch` subscribes to that bus. A new write path that skips the call leaves development mode hot reload blind to it; calling it before the write ends lets a reader see a half-written folder.

Governs: `src/lib/platform/web/plugins.ts`

### The web Plugin install replaces its folder through staged sidecar copies

OPFS has no directory rename, so `installPluginFolder` in src/lib/platform/web/plugins.ts writes the new files to `<id>.next`, verifies that folder's file list and `h1:` directory hash against the incoming files, and records the hash in `<id>.next.hash`. It then copies any installed folder to `<id>.prev`, verifies it, and records its hash in `<id>.prev.hash`, before removing `<id>` and copying the staged files into place and verifying that copy too. Only then are the sidecars deleted. A caught failure before the swap leaves the installed folder untouched; a caught failure during or after the swap removes the partial folder and restores the verified `<id>.prev` copy when one exists.

`recoverStagedFolders` runs once per web adapter before its first operation. For each leftover `<id>.next` it settles the folder in this order: if `<id>` already hashes to the `<id>.next.hash` value the swap had finished and only the sidecars are deleted; else if `<id>.prev` verifies against `<id>.prev.hash` that copy is put back, so the previous install loads; else if `<id>.next` verifies against its hash it is promoted into place; otherwise every sidecar is discarded and `<id>` is left as it was. Leftover `<id>.prev` folders and hash files are swept only when no `<id>.next` remains, and never for an id with an install in flight. Legacy `.install-<id>-<time>` staging folders from the pre-sidecar installer are discarded the same way. Recovery copy failures remove the partial folder, announce the id, and keep the verified sidecars for the next startup.

Governs: `src/lib/platform/web/plugins.ts`

### The web .zip installer bounds declared sizes before inflating

`addFromZip` in src/lib/platform/web/plugins.ts passes a `filter` to fflate's `unzipSync` that rejects an entry by its central-directory `originalSize` against `MAX_FILE_BYTES`, `MAX_ENTRIES`, and `MAX_TOTAL_BYTES` before any entry is inflated, the same bound Rust applies before buffering. Checking only after `unzipSync` would let a small archive inflate past the caps and hang or crash the webview; the post-inflate checks in `preparePlugin` are a second line of defence, not the first.

Governs: `src/lib/platform/web/plugins.ts`

### The Windows Frame gate reads a leaf module that identifies the Tauri desktop shell

src/lib/platform/windows.ts exports `IS_WINDOWS` and `TAURI_PLATFORM` from a leaf module, read through a cast of `import.meta`, so the Frame platform gate in src/features/plugins/host-platform.ts reads it without pulling the platform factories and a `tsx` script without Vite's `import.meta.env` can import it. `IS_WINDOWS` is true only for the Tauri WebView2 build: a web build in a Windows browser keeps Frames on, because the gate concerns the desktop shell, not the OS.

Governs: `src/lib/platform/windows.ts`

### Sandbox documents get the resolved color scheme as a published token

`readSandboxThemeTokens` in src/lib/sandbox/theme-tokens.ts always publishes `SANDBOX_THEME_COLOR_SCHEME` (`--maibuk-color-scheme`) as `light` or `dark`, derived from the root's `.dark` class. An opaque-origin sandbox document cannot inherit `prefers-color-scheme` reliably across engines, and the author's chosen theme may differ from the OS one, so relying on the media query inside a Frame or Canvas Widget shows the wrong scheme.

Governs: `src/lib/sandbox/theme-tokens.ts`

### PluginCommands diffs the set of reachable Plugins instead of re-arming on every navigation

PluginCommands in src/components/plugins/PluginCommands.tsx keeps the Plugin ids reached by the current lifecycle and calls surfaceReached or surfaceLeft only for ids that enter or leave the set (#401). Repeated surfaceReached calls restart a Plugin's idle window, so re-arming on every navigation would keep on-demand Plugins alive forever.

Governs: `src/components/plugins/PluginCommands.tsx`

### Leaving reached Plugin surfaces is bound to the lifecycle, not the pathname

A separate effect in src/components/plugins/PluginCommands.tsx, keyed only on the lifecycle, calls surfaceLeft for every id reached on that lifecycle when it changes or the component unmounts. The diffing effect has no cleanup because a pathname change must not leave and re-reach Plugins that stay reachable; tying teardown to the pathname would restart idle windows on every navigation.

Governs: `src/components/plugins/PluginCommands.tsx`

### A Frame receives no frame-theme message until its frame-load message has gone out

PluginFrame in src/components/plugins/PluginFrame.tsx keeps loadedRef false until the load handler has posted the frame-load message with the initial tokens, and the theme effect posts frame-theme only while loadedRef is true. The host shim inside the Frame starts listening only after frame-load, so a theme update sent earlier is lost or arrives before the port and initial tokens. loadedRef is reset on unmount so no post reaches a torn-down Frame.

Governs: `src/components/plugins/PluginFrame.tsx`

### A key forwarded from a Frame is replayed only while the Frame's iframe still holds focus

PluginFrame in src/components/plugins/PluginFrame.tsx replays a FRAME_KEY_MESSAGE as a keydown dispatched on the iframe only when document.activeElement is that iframe. The message arrives at least a task after the key, later from a busy Frame, so by then Tab may have moved focus out natively or the author may be in a host control such as the Command Palette. Replaying the key there acts on that control; a late Shift+Tab once wiped the palette's query.

Governs: `src/components/plugins/PluginFrame.tsx`

### Focus landing on a host control tells the Frame to drop its own focused element, and a window blur sends nothing

PluginFrame in src/components/plugins/PluginFrame.tsx listens for document focusin and posts FRAME_HOST_FOCUS_MESSAGE to the Frame whenever focus lands on a host element other than the iframe. Firefox otherwise restores the Frame's previously focused element on the next Tab into it and traps Shift+Tab inside the Frame. A window losing focus fires no host focusin, so a Frame field keeps its focus across an app switch; listening to blur instead would break that.

Governs: `src/components/plugins/PluginFrame.tsx`

### A Plugin page reads its broker's files.dropped acceptance at each drag event, never once

usePluginFileDrop in src/components/plugins/usePluginFileDrop.ts looks the running broker up and calls accepts("files.dropped") inside every dragover, dragenter, and drop handler. A Plugin can stop, restart, or lose its files:pick Plugin Permission between two drags, so a value cached when the listeners attach would let a drop reach a Plugin that may no longer receive files.

Governs: `src/components/plugins/usePluginFileDrop.ts`

### The drag-state listeners for a Plugin page file drop run in the capture phase

usePluginFileDrop in src/components/plugins/usePluginFileDrop.ts registers its document dragenter, drop, dragend, and dragleave listeners with capture true. The page element's own drop handler calls stopPropagation, so a bubble-phase document listener would miss the drop and leave draggingFile set, and the overlay would keep the pointer from returning to the Frame.

Governs: `src/components/plugins/usePluginFileDrop.ts`

### Plugin activity reports to the Android bridge are throttled to one per Plugin per second

`createPluginActivityReporter` in src/features/plugins/activity-report.ts sends at most one report per Plugin every `PLUGIN_ACTIVITY_THROTTLE_MS` (1 s), keyed by Plugin id. Every report crosses the synchronous Android JavaScript bridge (`window.MaibukPluginActivity`, added by MainActivity) and the reporter runs on every Plugin call, so removing the throttle puts a bridge crossing on every call and slows the Plugin call path. The death record only needs each Plugin's last activity to the second.

Governs: `src/features/plugins/activity-report.ts`

### A throwing Android activity bridge never breaks the Plugin call path

`createPluginActivityReporter` in src/features/plugins/activity-report.ts wraps `activity.report` in a try/catch that drops any error. The reporter runs inside every Plugin call, and the bridge is native Kotlin code that can throw (for example while the WebView tears down), so letting the error escape would fail the Plugin's call for a diagnostics side channel.

Governs: `src/features/plugins/activity-report.ts`

### The JSON Schema to TypeScript emitter throws on any keyword it does not translate

`jsonSchemaToTypeScript` in src/features/plugins/api-codegen.ts translates only the JSON Schema subset Zod emits for the Plugin API table, listed in `IGNORED_KEYWORDS` and `TYPE_KEYWORDS`, and throws on any other keyword or type. `pnpm generate:plugin-api` writes the SDK types and API reference from it, and a gate test fails when either is stale. Falling back to `unknown` or skipping a keyword instead would let a new table row ship a wrong SDK type silently.

Governs: `src/features/plugins/api-codegen.ts`

### Arrays of union schemas are parenthesized from the schema, not the rendered string

`jsonSchemaToTypeScript` in src/features/plugins/api-codegen.ts wraps an array item in parens when `isUnionSchema` says the item schema is an `anyOf`, `oneOf`, or type list, in addition to the string check in `needsParens`. A union of objects renders as text starting with `{`, which `needsParens` skips, so without the schema check the generated SDK type reads `{...} | {...}[]` and means something else.

Governs: `src/features/plugins/api-codegen.ts`

### Byte-typed API schemas reach the SDK types through their description string

JSON Schema has no byte type, so `toJsonSchema` in src/features/plugins/api-table.ts emits every Zod custom schema as `{ type: "object" }` carrying the schema's own `.describe()` text, and throws on any other unrepresentable schema. `jsonSchemaToTypeScript` in src/features/plugins/api-codegen.ts maps that exact text back: `ARRAY_BUFFER_SCHEMA_DESCRIPTION` to `ArrayBuffer` (`files.read`), `UINT8_ARRAY_SCHEMA_DESCRIPTION` to `Uint8Array` (`fonts.read`), and `BLOB_BYTES_SCHEMA_DESCRIPTION` to the Blob input of ADR 0040. Editing one of those descriptions without the other side, or adding a custom schema that is not bytes, makes the generated SDK type a plain object.

Governs: `src/features/plugins/api-table.ts`

### The MCP projection wraps a non-object output schema as { result }

`mcpOutputSchema` in src/features/plugins/api-table.ts returns an object output schema as is and wraps any other as `{ result }`, because an MCP tool's `outputSchema` and structured content must be a JSON object. `projectMcpTools` passing a string, array, or null schema straight through would produce a tool list an MCP client rejects.

Governs: `src/features/plugins/api-table.ts`

### Plugin appearance is read from what the app already publishes, never derived again

`currentPluginAppearance` in src/features/plugins/appearance.ts takes the color scheme from `readSandboxThemeTokens` (`--maibuk-color-scheme`, from the root's `.dark` class) and E-ink Mode from the root's `eink` class that ThemeProvider applies. Deriving either again (from the theme store, `prefers-color-scheme`, or reduced motion) lets a Frame and a Plugin disagree on the scheme, and reports E-ink Mode where the Embed route turned it off or confuses it with the OS reduced-motion preference.

Governs: `src/features/plugins/appearance.ts`

### Appearance changes are read from a MutationObserver on the root class, with store and media listeners only as triggers

`onPluginAppearanceChange` in src/features/plugins/appearance.ts observes the root element's `class` attribute, because ThemeProvider writes `.dark` and `eink` there after React applies the setting, and an OS scheme change reaches the class through the provider's own `matchMedia` listener. The theme store subscription and the `prefers-color-scheme` listener fire before the class lands, so they only re-check; reading on them alone emits the previous appearance to Plugins.

Governs: `src/features/plugins/appearance.ts`

### A v1 approval record's grants are read as all required

`readApprovedPermissions` in src/features/plugins/approvals.ts gives a v1 approval record, which stored only `granted` and no permission snapshot, an `approvedPermissions` of every grant as required and none optional. v1 had no optional Permissions, so reading them as optional would let `hasMissingRequired` and the review flow treat a manifest's required Permissions as newly added and ask the author to re-approve an unchanged Plugin.

Governs: `src/features/plugins/approvals.ts`

### A command.run exempts its Plugin from minIntervalMs for at most COMMAND_RUN_EXEMPTION_MS

`hasRecentCommandRun` in src/features/plugins/broker.ts counts an unanswered host `command.run` only for `COMMAND_RUN_EXEMPTION_MS` (10 s) after it was sent. Without the window a Plugin could leave a run unanswered and call rate-limited methods such as toasts without limit for the rest of the session.

Governs: `src/features/plugins/broker.ts`

### A throttling streak ends only after a pause as long as a full token refill

`takeToken` in src/features/plugins/broker.ts starts a new throttling streak only when no call was refused for `THROTTLE_GAP_MS`, derived as `CALL_BURST / CALL_RATE_PER_SECOND` (5 s), the time the bucket takes to refill. A shorter gap would let a Plugin that floods the port reset the streak with brief pauses and never reach `THROTTLE_STOP_MS`, so it is never stopped.

Governs: `src/features/plugins/broker.ts`

### An unanswered Endpoint request is answered 500 and dropped after ENDPOINT_ANSWER_DEADLINE_MS

`requestEndpoint` in src/features/plugins/broker.ts arms a timer of `ENDPOINT_ANSWER_DEADLINE_MS` (35 s) per Endpoint request; `expireEndpoint` answers 500 and removes the entry if the Plugin sent no answer head. The Rust listener in src-tauri/src/plugins/endpoint.rs gives up on the socket at `ANSWER_TIMEOUT` (30 s, #586), so the deadline only frees the host's map entry. Without it every request a Plugin ignores stays in `endpoints` for the session and keeps `hasOpenWork` true.

Governs: `src/features/plugins/broker.ts`

### The heartbeat's health.check request never counts as open work

`hasOpenWork` in src/features/plugins/broker.ts ignores pending host requests whose method is `health.check`. The heartbeat sends one every beat, so counting it would keep every running Plugin permanently busy and the idle stop would never fire.

Governs: `src/features/plugins/broker.ts`

### Each Endpoint answer queues its sink calls on a promise chain

`queueEndpoint` in src/features/plugins/broker.ts appends every `sink.chunk` and `sink.end` for one Endpoint request to that request's `chain` promise. The Tauri sink crosses IPC and returns a promise per chunk, so calling the sink directly lets a later chunk or the end overtake an earlier chunk and corrupt or truncate the HTTP body.

Governs: `src/features/plugins/broker.ts`

### Calls made while the host awaits the Plugin's own command.run skip minIntervalMs and do not consume its budget

`runCall` in src/features/plugins/broker.ts skips a row's `minIntervalMs` check while `inFlightCommandRuns` holds an unanswered host `command.run` for this Plugin, and does not update `lastAcceptedAt` for such a call. A call in that window answers a Command the author picked, so refusing it breaks the Command, and counting it would make the author's own action rate-limit the Plugin's next unsolicited announcement. Entries leave on the run's reply, error, or stop.

Governs: `src/features/plugins/broker.ts`

### A blob slot is registered synchronously when the call head is parsed

`port.onmessage` in src/features/plugins/broker.ts calls `waitForBlob` for an `acceptsBlob` call before `handleCall` runs its async checks, and `handleCall` releases the slot when the call ends. The SDK posts the `blob` message right after the call (ADR 0040), so it can arrive while the checks are pending; registering the slot later drops that blob and leaves the call waiting forever.

Governs: `src/features/plugins/broker.ts`

### A streaming Endpoint answer clears the answer deadline once its head is out

`handleEndpointReply` in src/features/plugins/broker.ts clears the `ENDPOINT_ANSWER_DEADLINE_MS` timer as soon as the Plugin answers with `streaming: true`. The deadline bounds the wait for the answer head only; keeping it would cut every stream longer than 35 s, such as an MCP server-sent event stream.

Governs: `src/features/plugins/broker.ts`

### The broker recognizes blob bytes by their internal tag, not instanceof

`blobBytesOf` in src/features/plugins/broker.ts accepts a `Uint8Array` or `ArrayBuffer` by `ArrayBuffer.isView` and `Object.prototype.toString`, never `instanceof`. The message bridge and the Worker rebuild a cloned value in the realm that receives it, so an `instanceof` check against the host's constructors refuses valid bytes from a Plugin.

Governs: `src/features/plugins/broker.ts`

### A Blob that cannot be built from a blob message's bytes answers the call with invalid-params

`runCall` in src/features/plugins/broker.ts wraps `new Blob([bytes])` in a try/catch that fails the call with `invalid-params`. `new Blob` throws on a view over a detached or shared buffer, and `handleCall` is fire-and-forget, so an escaping throw rejects nowhere visible and leaves the Plugin's promise for that call pending forever.

Governs: `src/features/plugins/broker.ts`

### Library handlers are tracked and re-checked so a result never crosses into a replaced Library

`runCall` in src/features/plugins/broker.ts runs every `requiresLibrary` handler through `trackLibraryWork` and checks `isLibraryAvailable` again after it settles. The Tutorial Library switch (ADR 0008, #398) waits for tracked work before switching, and the re-check refuses a result that finished after a switch began, so a late read from one Library never reaches a Plugin as data from the other.

Governs: `src/features/plugins/broker.ts`

### A replaying event is posted after the subscription reply

`handleSubscription` in src/features/plugins/broker.ts registers the subscription and posts its `result` before posting a replaying event's current snapshot. The SDK attaches the Plugin's listener when the subscribe call resolves, so posting the snapshot first delivers it before any listener exists and the Plugin never learns the current value.

Governs: `src/features/plugins/broker.ts`

### Replies and Endpoint chunks the host awaits pass the rate limit unmetered

`port.onmessage` in src/features/plugins/broker.ts skips `takeToken` for a `reply` to a pending host request or Endpoint request, and for a `chunk` or `end` of an Endpoint stream the host opened. The host asked for these, so metering them lets a busy Plugin fail the host's own `command.run` or Endpoint answer. The pass settles the request whatever the message holds, so each pending request buys exactly one unmetered reply, and a stream is bounded by the Plugin ending it.

Governs: `src/features/plugins/broker.ts`

### An awaited message counts only when its parsed body agrees with its regex-read head

`port.onmessage` in src/features/plugins/broker.ts reads a message's head with the `MESSAGE_HEAD` regex and its body with `JSON.parse`, which keeps the last of duplicate keys. A free-passed reply or Endpoint chunk is used only when the body's `kind` and `id` match the head; otherwise a Plugin could send an unmetered message whose head names one awaited request and whose body acts on another.

Governs: `src/features/plugins/broker.ts`

### The Built-in E2E seed is compiled only into the E2E lane's build

`createBuiltInPluginSource` in src/features/plugins/builtin.ts reads the device-local Built-in seed only when `VITE_E2E_BUILTIN_SEED` is `1`, which only e2e/run-steps.mjs sets; every shipped build compiles the read away and fetches `plugins/index.json`. A Built-in ships pre-granted, so reading the seed in a shipped build lets any IndexedDB a page writes mark a folder Built-in and run it with every Permission granted.

Governs: `src/features/plugins/builtin.ts`

### The Built-in E2E seed lives in IndexedDB, not localStorage

`E2E_BUILTIN_PLUGINS_DB` in src/features/plugins/builtin.ts names an IndexedDB database because the seed carries every shipped byte of each Built-in. The Reader Built-in alone passes WebKit's localStorage quota, which charges a non-Latin-1 string two bytes a character, so a localStorage seed fails to write in the WebKit E2E lane.

Governs: `src/features/plugins/builtin.ts`

### Seeded Built-in bytes are checked with ArrayBuffer.isView, not instanceof

`seedFile` in src/features/plugins/builtin.ts accepts seeded bytes by `ArrayBuffer.isView` and rewraps them as a `Uint8Array`. A structured clone can hand back another realm's `Uint8Array`, so an `instanceof` check drops every seeded file and the E2E Reinstall writes nothing.

Governs: `src/features/plugins/builtin.ts`

### The Built-in E2E seed is read once per page load

`e2eSeedOnceList` in src/features/plugins/builtin.ts memoizes the seed read for the page's life. The launch lists Built-ins several times (the sync, the scan), and the seed carries every shipped byte, so reading it per call adds that cost to every Plugin start (#653). The seed is written before the app boots, so one read always sees what the spec wrote.

Governs: `src/features/plugins/builtin.ts`

### A Plugin's Canvas Reference answers are untrusted and capped by the host

`listPluginCanvasReferences`, `resolvePluginCanvasReferences`, and `openPluginCanvasReference` in src/features/plugins/canvas-reference-requests.ts keep at most `CANVAS_REFERENCE_MAX_ROWS` rows, cut titles and subtitles to `CANVAS_REFERENCE_MAX_TEXT` code points, keep only png, jpeg, webp, or svg+xml data URL images under `CANVAS_REFERENCE_MAX_IMAGE`, keep only asked ids, and drop any malformed entry. A Plugin's answer is rendered by the host, so passing it through lets a Plugin flood the picker or put arbitrary URLs in the host's image elements.

Governs: `src/features/plugins/canvas-reference-requests.ts`

### A Plugin Command whose Contexts are all item Contexts gets no enabled screen binding

`isItemOnlyContext` in `src/features/plugins/commands.ts` keeps a Plugin Command declared only for `chapterItem`, `noteItem`, or `canvasNode` out of the target-resolving screen binding in `pluginCommandBindings`, so only the focused row's `useItemCommands` binding runs it. A screen binding would run the same Command a second time against the editor's current item and could redirect it to an item the author did not point at (#397). Dropping the check double-runs item Commands on one key press.

Governs: `src/features/plugins/commands.ts`

### A Plugin Command in the editor Context binds with allowInInput

`pluginCommandBindings` in `src/features/plugins/commands.ts` sets `allowInInput` on the binding of every Plugin Command whose Contexts include `editor`, as the core editor Commands do (#451). Such a Command (Echoes' Next and Previous echo, Toggle echo highlights) exists to run while the author types in the focused editor. Without the flag its Default Shortcut is ignored while focus is in the editor, which is the only place it is useful.

Governs: `src/features/plugins/commands.ts`

### The contributions read side lives in a module that never imports the manifest validator

`src/features/plugins/contributions-registry.ts` holds the registry, its getters, and `onPluginContributionsChange`, and imports no Zod or `manifest-validate`; `src/features/plugins/contributions.ts` is the only module that parses a manifest and is reached from `lifecycle.ts`, which `main.tsx` dynamic-imports in idle time (#437). UI code that reads contributions imports the registry module so the entry chunk never ships the manifest validator. Importing `contributions.ts` or the validator from the read side pulls Zod into the entry chunk and slows first paint.

Governs: `src/features/plugins/contributions-registry.ts`

### A seeded sidebar entry never has its Command's label or Shortcut read

`PluginSidebarEntryDef.seeded` in `src/features/plugins/contributions-registry.ts` marks an entry restored from the previous launch's snapshot by `seedPluginSidebarEntries`, so the first frame shows it before the launch scan registers the Plugin. Its Command is not in the shared Command registry yet, so sidebar code must not read that Command's label or Shortcut for a seeded entry; doing so throws, as a surface naming an unregistered Command does (#482).

Governs: `src/features/plugins/contributions-registry.ts`

### The contributions getters return cached arrays rebuilt only on change

`getPluginPages`, `getPluginSidebarEntries`, `getPluginCanvasReferenceSources`, and `getPluginItemMenuEntries` in `src/features/plugins/contributions-registry.ts` return arrays cached until `notifyContributionsChange` clears them, because they serve as `useSyncExternalStore` snapshots and React requires a referentially stable snapshot between changes. Building a fresh array per call makes React re-render forever.

Governs: `src/features/plugins/contributions-registry.ts`

### An invalid Plugin locale file is ignored with a warning, not a reason to refuse the Plugin

`readPluginLocales` in `src/features/plugins/contributions.ts` skips a `locales/<lang>.json` that is not UTF-8 or fails `parsePluginLocale`, logging a warning, and registers the Plugin with its default-language strings. The manifest itself is strict (ADR 0022), but one bad translation must not take down an otherwise valid Plugin. Refusing on a locale error disables working Plugins over a translation typo.

Governs: `src/features/plugins/contributions.ts`

### A failed contributions apply rolls back newest-first, this apply's registrations before the previous ones

`registerPluginContributions` in `src/features/plugins/contributions.ts` undoes a failed `apply` by running, in reverse, the unregisters this apply already pushed and then the previous registration's unregisters, which stay in `unregisters` until a successful apply replaces them. The contributions-record unregister is token-checked, so the two passes neither run twice nor remove a replacement made in between. Skipping either pass leaves a partial registration behind.

Governs: `src/features/plugins/contributions.ts`

### Pages and toolbar buttons register only when their Command survived the platform filter

`registerPluginContributions` in `src/features/plugins/contributions.ts` drops a page or toolbar button whose `command` is not among the platform-filtered Commands. Otherwise the surface reaches the shell naming a Command the shared registry never received, and reading its label or Shortcut throws (#482).

Governs: `src/features/plugins/contributions.ts`

### A contributions re-apply on a language change catches and logs its error instead of throwing into i18next

The `languageChanged` handler in `registerPluginContributions` (`src/features/plugins/contributions.ts`) catches a failed re-apply, which has already rolled back so the Plugin is out of every registry, and logs it. A listener that throws inside i18next's event emit breaks the language change for the listeners after it. Letting the error propagate trades one Plugin's failure for a broken language switch.

Governs: `src/features/plugins/contributions.ts`

### Disabling a Plugin after an Android renderer death also cancels its System Notifications

`applyDeathRecord` in `src/features/plugins/crash-containment.ts` disables each blamed Plugin by writing its approval directly, before the lifecycle runs, so it calls `cancelPluginSystemNotifications` itself, mirroring what the lifecycle's disable does. Without it a Plugin disabled for running the app out of memory keeps OS notifications scheduled that fire after it is off.

Governs: `src/features/plugins/crash-containment.ts`

### The Plugin directory hash refuses a folder with a newline in any file path

`hashPluginDigests` in `src/features/plugins/directory-hash.ts` throws `PluginDirectoryHashError` (`filename-newline`) for any path containing a newline, as Go's `dirhash.Hash1` and `src-tauri/src/plugins/hash.rs` do. A newline in a name would let one file write two summary lines, so a file named `a\n<digest>  b` could hash like the two files `a` and `b` and slip past the pin. The shared `hash-fixture-newline` expectation pins the refusal on both sides.

Governs: `src/features/plugins/directory-hash.ts`

### The h1: summary sorts paths by UTF-8 bytes, not JavaScript string order

`compareUtf8` in `src/features/plugins/directory-hash.ts` orders paths by their UTF-8 bytes, matching Go's `sort.Strings` and the Rust hasher. JavaScript's default sort compares UTF-16 code units, which orders some non-ASCII and astral-plane names differently, so the web hash would disagree with the Rust one for the same folder and a pinned Plugin would be refused on one platform.

Governs: `src/features/plugins/directory-hash.ts`

### A reveal for an editor that has not mounted expires after PENDING_REVEAL_TTL_MS

`requestEditorReveal` in `src/features/plugins/editor-host.ts` queues a reveal for an entity whose editor is not open and `consumePendingReveal` drops it once older than `PENDING_REVEAL_TTL_MS` (5 seconds). The queue exists for a reveal that navigates to a Chapter or Note; without the expiry a stale range moves the caret whenever the author later opens that item by hand.

Governs: `src/features/plugins/editor-host.ts`

### A focused editor behind a modal makes the target none, with no fallback to another editor

`resolveTargetEditor` in `src/features/plugins/editor-host.ts` returns null when the editor that last took focus is behind a modal (`isOutsideLayer`), even if another registered editor is usable. The author is in the modal, not in that other editor, so a Plugin read or write must not land there. Falling through to the only usable editor would let a Plugin edit text the author is not looking at.

Governs: `src/features/plugins/editor-host.ts`

### Plugin highlight decorations set nodeName span so overlapping highlights never merge

`buildHighlightDecorations` in `src/features/plugins/editor-host.ts` passes `nodeName: "span"` to every `Decoration.inline`, which makes ProseMirror give each decoration its own nested wrapper. Without it ProseMirror merges overlapping inline decorations from different Plugins into one element, so one Plugin's class, `role`, `data-plugin-highlight`, and label overwrite another's (#395).

Governs: `src/features/plugins/editor-host.ts`

### An editor write range outside the text is refused, never clamped

`resolvePluginRange` in `src/features/plugins/editor-host.ts` throws `invalid-params` when an `editor.replace` range has `from` below 0, past `to`, or `to` past the plain text's length (#452). Clamping would make the host edit text the Plugin did not name, since the Plugin's view of the text is stale whenever the range is out of bounds.

Governs: `src/features/plugins/editor-host.ts`

### A Plugin editor write closes history before it and dispatches a second closeHistory after it

`applyEditorFragment` in `src/features/plugins/editor-host.ts` builds its transaction from `closeHistory(editor.state.tr)` and then dispatches a second, non-document-changing `closeHistory` transaction. prosemirror-history otherwise merges adjacent edits into one undo step, so the Plugin's insert or replace would join the author's previous typing, or the author's next keystrokes would join the Plugin's step. Removing the apparently empty second dispatch makes one undo revert the author's own typing along with the Plugin's edit.

Governs: `src/features/plugins/editor-host.ts`

### The Endpoint supervisor also subscribes to the Plugin management store, not only the lifecycle

`defaultSubscribe` in `src/features/plugins/endpoint.ts` re-syncs the listener on every change of the management store's `plugins`, besides every lifecycle change. Disabling a Plugin or revoking its `serve` Permission stops no runtime, so a lifecycle-only subscription would leave the port bound for a Plugin that may no longer serve.

Governs: `src/features/plugins/endpoint.ts`

### File drops reach each Plugin strictly in the order the author made them

deliverPluginFileDrop in src/features/plugins/file-grants.ts chains every drop for a Plugin onto the previous one in dropChains, so a drop's File Grants are minted and its files.dropped event emitted only after the earlier drop finished. Each link stores run.catch(() => false), so a drop whose mint throws emits nothing and never blocks the drops behind it. Minting is asynchronous in the platform stores, so without the chain a small second drop can overtake a large first one; without the catch one failed drop stalls every later drop for that Plugin.

Governs: `src/features/plugins/file-grants.ts`

### Releasing a File Grant succeeds even when its file is missing

release in createMemoryPluginFileGrantStore (src/features/plugins/file-grants.ts) checks only that the grant belongs to the Plugin, not that its file is readable, and clears its missing mark. A Plugin releases the grant when the author removes a Missing Document (Reader's Shelf), so routing release through requireGrant would throw file-missing and leave a grant that can never end.

Governs: `src/features/plugins/file-grants.ts`

### The host refuses to save a Plugin file with no extension or an executable or installer extension

saveNameError in src/features/plugins/file-save.ts refuses a files.save name with no extension or whose extension, compared case-insensitively, is in SAVE_EXTENSION_BLOCKLIST (exe, msi, bat, cmd, com, scr, ps1, sh, app, dmg, pkg, deb, rpm, appimage, desktop, jar, lnk); html and svg stay allowed. The author's click on a save dialog must never write a program or installer a Plugin chose, so shrinking the list or skipping the check lets a Plugin plant an executable through an approved save.

Governs: `src/features/plugins/file-save.ts`

### A Plugin's save name is reduced to a visible base name of at most 255 UTF-8 bytes with its extension kept whole

cleanSaveName in src/features/plugins/file-save.ts drops any folder part, control characters, and leading dots, trims, and cuts only the stem (never mid code point) to MAX_SAVE_NAME_BYTES. A Plugin-supplied path must not steer the save, a leading dot would save a hidden file, and keeping the extension whole keeps the saved type the one saveNameError checked.

Governs: `src/features/plugins/file-save.ts`

### Reading installed PDF Fonts needs no Plugin Permission

The fonts.list and fonts.read rows (src/features/plugins/api-table.ts, served by src/features/plugins/fonts.ts) carry permission null. A PDF Font is a public file on this device, and whether to trust a Plugin with it stays the author's call at install. Both read through the PDF Fonts feature's catalog and install check, so a Plugin sees the ids the Settings row shows and a font whose files no longer match their pins reads as not installed.

Governs: `src/features/plugins/fonts.ts`

### The System Notification service is one app-wide instance built on first use

systemNotifications in src/features/plugins/handlers.ts memoizes one createPluginSystemNotifications service in a module-level promise, built lazily because getSystemNotifications is async. The per-Plugin queue and the ADR 0042 limits (1 immediate per second, 20 pending) live in that service, so building one per call or per createPluginHandlers would reset them and let a Plugin escape its rate limit by calling again or restarting.

Governs: `src/features/plugins/handlers.ts`

### host-platform.ts stays a leaf module importable outside Vite

src/features/plugins/host-platform.ts imports only src/features/plugins/windows-frame-record.ts and src/lib/platform/windows.ts, because scripts/build-builtin-plugins.ts runs under tsx without Vite's import.meta.env and imports manifestRunsOn from it. Importing the Plugin Directory adapters or the management store here breaks the Built-in build script.

Governs: `src/features/plugins/host-platform.ts`

### Callers that would form an import cycle import Plugin leaf modules, not the feature barrel

src/features/plugins/index.ts reaches storage.ts, which imports the database, so src/lib/db/ and the Backup service import src/features/plugins/tables.ts directly. src/lib/shortcut-registry.ts imports src/features/plugins/ids.ts because manifest-validate.ts imports the registry, and the Settings rows and toolbar config import ids.ts so they do not load the database through storage.ts; api-codegen.ts is build tooling and stays out of the barrel. Switching those imports to the barrel creates import cycles or pulls the database into early chunks.

Governs: `src/features/plugins/index.ts`

### The inline icon allowlist lives in one import-free module that the validator and the renderer both read

src/features/plugins/inline-icon.ts holds INLINE_ICON_TAGS, INLINE_ICON_ATTRIBUTES, and MAX_INLINE_ICON_ELEMENTS, which inlineIconProblem (manifest validation) and allowedInlineElements (rendering) both read, so a refusal and a render can never disagree. It imports nothing, so the renderer does not load the manifest schema; adding imports here pulls the schema into every icon render.

Governs: `src/features/plugins/inline-icon.ts`

### The inline icon renderer drops disallowed tags and attributes even after validation

allowedInlineElements in src/features/plugins/inline-icon.ts filters every element to the allowlist at render time although inlineIconProblem already refuses manifests that break it. A manifest can reach the renderer by a path that skipped validation, so removing the filter as redundant lets a Plugin icon draw arbitrary SVG elements or attributes such as event handlers.

Governs: `src/features/plugins/inline-icon.ts`

### Known Plugin records are device-local and outlive the Plugin's folder

src/features/plugins/known.ts keeps one localStorage record per Plugin id ever seen (maibuk-plugins-known) with its last-seen manifest, removal flag, and data-size warning flag. The management store upserts and never deletes a record on refresh, and only Reset settings (clearKnownPlugins) clears them, so a Plugin whose files vanished keeps its Settings row and name, and syncBuiltInPlugins can read the removal flag to never reinstall a removed Built-in. Like approvals, the records stay out of Backups and Sync because they describe this device's Plugin Directory.

Governs: `src/features/plugins/known.ts`

### Plugins get the app's selected language identifier as-is, from one source

currentPluginLanguage and onPluginLanguageChange in src/features/plugins/language.ts always read i18n.language, and the change handler ignores the i18next languageChanged argument, which can be an identifier adapted to supported languages. language.get, the replayed snapshot, and every change forward therefore agree, the reads need no Plugin Permission, and choosing a locale or fallback stays the Plugin's business. Forwarding the event argument would send a Plugin a value language.get does not return.

Governs: `src/features/plugins/language.ts`

### One launch reads each Plugin folder once, and a write drops that folder's read

launchReads in src/features/plugins/launch.ts wraps the Plugin Directory for one launch so the Built-in sync and the approved scan share each readFolder promise; an enabled Built-in's bundle is megabytes and was read twice before its Plugin could show. replaceFolder deletes the cached read so the scan never sees bytes the sync replaced, and a rejected read is evicted so the next step retries. The view lives only for the launch because a longer cache would serve stale folders to the management store.

Governs: `src/features/plugins/launch.ts`

### A Built-in update interrupted between writing the folder and re-pinning its record is finished on the next launch, only for untouched copies

syncBuiltIn in src/features/plugins/launch.ts treats a folder that already hashes to the shipped hash, while its approval is pinned to an earlier shipped hash (pinnedHash equals builtIn.shippedHash), as an update a killed launch left half done, and re-pins the record. Replacing the folder and re-pinning are two writes, so without this the record never matches again. A record pinned to an edited copy was the author's own review and is not re-pinned, so a new folder goes back through review (ADR 0020).

Governs: `src/features/plugins/launch.ts`

### The launch sync replaces only untouched Built-in copies and never reinstalls a removed one

syncBuiltInPlugins in src/features/plugins/launch.ts runs before the management store first classifies Plugins and makes the Plugin Directory hold each supported Built-in's shipped copy: a missing copy is installed and pre-granted but off, an untouched copy (its hash equals the shipped hash recorded in its approval) is replaced and re-pinned silently on an app update, and any other hash, including one with no recorded shipped hash, is an edited copy left for the store's Modified + Update available review. A Built-in the author removed (known record removed) is never reinstalled, and one Built-in's failure never stops the rest or the launch. Replacing an edited copy would discard the author's changes, and treating it as untouched would run code the author never reviewed under an old pin (ADR 0020).

Governs: `src/features/plugins/launch.ts`

### Plugin plain text is derived from the sanitized HTML, never the stored HTML

pluginContent in src/features/plugins/library.ts sanitizes the stored HTML with sanitizePluginHtml first and runs htmlToPlainText on that result. Deriving text from the raw HTML would hand a Plugin the text of a script or other removed element as if it were content.

Governs: `src/features/plugins/library.ts`

### A Plugin Book or Chapter update must change at least one field

updatePluginBook and updatePluginChapter in src/features/plugins/library.ts refuse a call with no field to change with invalid-params. The row writers bump updated_at on every write, so an empty update would be a bare sync-clock bump that schedules Sync and announces a Change for nothing.

Governs: `src/features/plugins/library.ts`

### A Plugin Checkpoint flushes open editors before it creates the Version

checkpointPluginBook in src/features/plugins/library.ts calls flushPendingEdits before createVersion with trigger plugin, the way the close and pre-sync triggers do, so the Checkpoint holds what the author already typed. Dropping the flush makes the Checkpoint miss unsaved typing; createVersion's checksum dedup returns a null versionId for an unchanged Book.

Governs: `src/features/plugins/library.ts`

### Optimistic Plugin content writes compare stored content across the flush, not only updated_at

updatePluginChapterContent and updatePluginNote in src/features/plugins/library.ts, when given expectedUpdatedAt, read the row, flush open editors, read it again, and refuse with conflict when the content moved or updated_at differs from what the Plugin read. The Library stores updated_at in Unix seconds, so typing flushed a few milliseconds after the Plugin's read shares its timestamp; comparing timestamps alone would let a Plugin overwrite that typing.

Governs: `src/features/plugins/library.ts`

### A Plugin Chapter create validates first and deletes the new row on a later failure

createPluginChapter in src/features/plugins/library.ts checks position against the Book's Chapter count and converts the content fragment before inserting, then appends the row, writes content, and reorders against the order read back after the insert (so a Chapter added meanwhile is kept). Any failure after the insert deletes the new Chapter and rethrows the original error, ignoring the delete's own failure, so a Plugin never leaves or sees a half-created Chapter.

Governs: `src/features/plugins/library.ts`

### A Plugin Chapter reorder must list exactly the Book's Chapters

reorderPluginChapters in src/features/plugins/library.ts refuses chapterIds that miss, add, or repeat any of the Book's Chapter ids. Accepting a partial or foreign list would let a Plugin move another Book's Chapter or drop one from the order by omission.

Governs: `src/features/plugins/library.ts`

### The Plugin lifecycle instance lives in a leaf module apart from lifecycle.ts

src/features/plugins/lifecycle-instance.ts holds getPluginLifecycle, setPluginLifecycleInstance, and onPluginLifecycleInstalled with only a type import, so UI surfaces can read and subscribe to the lifecycle without pulling lifecycle.ts and its sync, backup, storage, and database imports into the first chunk; src/main.tsx dynamic-imports lifecycle.ts in idle time. Merging the two modules regresses the startup bundle.

Governs: `src/features/plugins/lifecycle-instance.ts`

### A Worker out-of-memory stop is recognized from the Worker error message text

`workerStopReason` in `src/features/plugins/lifecycle.ts` classifies a Worker error as `out-of-memory` by matching its message, because an engine reports an OOM to the host as a plain Worker error with no distinct type or code. Dropping the text match turns every OOM into a generic `crashed` stop, so the author sees the wrong reason.

Governs: `src/features/plugins/lifecycle.ts`

### One startup budget covers the handshake and the dataVersion gate

`runStart` in `src/features/plugins/lifecycle.ts` computes one deadline from `STARTUP_TIMEOUT_MS` (10 s) and passes only the remaining time to `startPlugin` and, through `withinStartupBudget`, to the `migrateData` request, because readiness is the handshake plus the dataVersion gate (#436). Giving either step a fresh timeout lets a Plugin stay in `starting` for up to twice the limit; a migration that runs past the deadline stops with `startup-timeout`.

Governs: `src/features/plugins/lifecycle.ts`

### A persistent Plugin start waits at most LAUNCH_AUTO_SYNC_START_GRACE_MS for a launch Auto Sync that has no verified session

`whenLaunchAutoSyncSettled` in `src/features/plugins/lifecycle.ts` resolves when the launch Auto Sync settled, sync is off or signed out, or the device is offline, and otherwise after `LAUNCH_AUTO_SYNC_START_GRACE_MS` (15 s) only when the session is still unverified. The launch run begins only after the session check verifies, so a check that failed on the network leaves the device signed in but unverified and the run never comes. Without the grace timer persistent Plugins never start on such a launch; a verified session's run is always awaited.

Governs: `src/features/plugins/lifecycle.ts`

### A concurrent start joins the pending start instead of beginning a second one

`startEntry` in `src/features/plugins/lifecycle.ts` returns `Entry.pendingStart` when a start is in flight, because the review gate in `runStart` awaits the folder hash before the state turns `starting`, so the status check cannot see the first start (#442). Without the join, a second caller bumps `generation` and the first caller fails with `not-installed` although the Plugin starts.

Governs: `src/features/plugins/lifecycle.ts`

### Accepted Plugin Library work is tracked so entering the Tutorial waits for it

`createPluginLifecycle` in `src/features/plugins/lifecycle.ts` passes `trackAuthorLibraryWork` to every broker, so a Library or storage call accepted before the Tutorial starts is registered with the Tutorial switch in `src/features/tutorial/library-switch.ts`, and entering the Tutorial waits for it (ADR 0008, #398). Refusing new calls is not enough: an accepted call still in flight would otherwise finish against the sample Library.

Governs: `src/features/plugins/lifecycle.ts`

### The launch scan drops stale seeded contributions but keeps a refused Plugin's entry, marked Stopped

`markScanned` in `src/features/plugins/lifecycle.ts` calls `dropSeededPluginContributions` with a predicate that keeps every Plugin in `launchRefusals`. A seeded sidebar entry the scan did not replace belongs to a Plugin that is gone, off, or changed and is dropped, but a Plugin the scan refused stays listed as Stopped so it does not vanish without a word (#618). Dropping every unreplaced entry hides refused Plugins and their startup error from the author.

Governs: `src/features/plugins/lifecycle.ts`

### Reachable surfaces are tracked per Plugin id before the launch scan registers the Plugin

`createPluginLifecycle` in `src/features/plugins/lifecycle.ts` keeps reachable surfaces in a `reachable` map keyed by Plugin id, separate from the entries, and `launch` warm-starts every on-demand Plugin with a warming surface right after the scan. A surface mounted during launch reports itself before any entry exists, so storing surfaces only on entries would lose it and its Plugin would never warm-start.

Governs: `src/features/plugins/lifecycle.ts`

### stopEntry sets the stopped state before stopping the runtime

`stopEntry` in `src/features/plugins/lifecycle.ts` sets the state to `stopped` before calling `runtime.stop()`, because the broker then reports its own `requested` stop through `onBrokerStop`, and `brokerStopped` ignores it only because the state is no longer `ready` or `unavailable`. Reversing the order replaces the real stop reason with `requested`, losing the toast and restart policy.

Governs: `src/features/plugins/lifecycle.ts`

### A Worker crash after the handshake but before ready gets the stop toast and the restart-once policy

`workerError` in `src/features/plugins/lifecycle.ts` calls `applyStopPolicy` itself when the Plugin was `starting`, because `stopEntry` skips the policy for a starting Plugin. A crash after the handshake is a run that began, so it toasts and a persistent Plugin gets its one automatic restart like any other crash. Removing the call makes such crashes silent and never restarted.

Governs: `src/features/plugins/lifecycle.ts`

### A heartbeat tick that runs late counts no miss

`startHeartbeat` in `src/features/plugins/lifecycle.ts` records `lastTick` and, when a tick arrives at least 1.5 intervals after the previous one with a beat still unanswered, counts no miss and waits another interval. A late tick means the host main thread stalled, so the unanswered beat is not the Plugin's fault (#923). Counting it marks healthy Plugins unavailable and stops them after a long host task.

Governs: `src/features/plugins/lifecycle.ts`

### Plugin activity for the Android death record covers calls, open host work, and an open page or Frame

`noteActivity` in `src/features/plugins/lifecycle.ts` reports activity on every Plugin call, on each heartbeat tick while the broker has open work or the Plugin has an open `page:` surface, and when a page opens (#926). Sidebar, toolbar, and Settings entries are not activity. A Plugin rendering an open page can exhaust renderer memory without making calls, so dropping the page check lets the death record miss the Plugin that killed the renderer.

Governs: `src/features/plugins/lifecycle.ts`

### A refused heartbeat health check counts as an answer

`startHeartbeat` in `src/features/plugins/lifecycle.ts` passes the same `answered` callback for both outcomes of the `health.check` request, because a refusal still proves the Plugin's message loop is alive. Treating a rejection as a miss stops a responsive Plugin as `unresponsive`.

Governs: `src/features/plugins/lifecycle.ts`

### The review gate runs before the Plugin is reported as starting

`runStart` in `src/features/plugins/lifecycle.ts` hashes the folder and checks it against the live approval with `reviewPluginCopy` before setting `starting` and before any frame, on top of `startPlugin`'s own pinned-hash check (#442). A changed copy is refused with `review-required` without ever appearing as starting, and reading the live record lets a re-review take effect on the next start. Relying on `startPlugin` alone reports a modified Plugin as starting and then failing.

Governs: `src/features/plugins/lifecycle.ts`

### A folder the hash scheme refuses skips the review and is refused by startPlugin's own check

`runStart` in `src/features/plugins/lifecycle.ts` catches a failure of `pluginFileDigests` or `hashPluginDigests`, leaves the review null, and lets the start continue so `startPlugin`'s pinned-hash check refuses the folder with its own reason. A start with neither a live approval nor a review is still refused. Throwing from the catch instead rejects `startEntry` and loses the precise refusal.

Governs: `src/features/plugins/lifecycle.ts`

### A Plugin's first start records its manifest dataVersion

`runStart` in `src/features/plugins/lifecycle.ts` writes the manifest's `dataVersion` (default 1) when none is stored, so a later release knows which version wrote the namespace and can run `migrateData` from it (ADR 0023). A storage failure stops the runtime already created and refuses with `data-version-unavailable`. Skipping the write leaves the version unknown and no future migration runs.

Governs: `src/features/plugins/lifecycle.ts`

### A bulk Library replacement stops running Plugins, waits for their accepted writes, and restarts them afterwards

The `onBeforeBulkReplace` handler in `src/features/plugins/lifecycle.ts` stops every ready, unavailable, or starting Plugin with reason `requested` (no toast, no automatic restart, no Built-in exemption), clears its editor highlights, then awaits `settleAuthorLibraryWork`, so no Worker keeps a cached value or an accepted write that lands on the replaced Library (#398). The stopped ids wait in `pendingBulkReplace` and restart under the operation's reason on the completion signal, or as `restart` when the replacement is cancelled. ADR 0048 records the database side; skipping the settle lets a Plugin write into the restored or reset Library.

Governs: `src/features/plugins/lifecycle.ts`

### Plugin editor work is invalidated before a Library availability change reaches any Plugin

The `onChange` handler in `src/features/plugins/lifecycle.ts` calls `invalidatePluginEditorWork` on a Library availability signal before emitting `library.availabilityChanged`, so a highlight or reveal accepted against the Library that is going away never surfaces on the Tutorial Library or back (ADR 0008, #398). While the Library is unavailable no content signal is emitted, but the availability signal is, so a Plugin can stop calling. Dropping the invalidation leaks marks across the Tutorial boundary.

Governs: `src/features/plugins/lifecycle.ts`

### Built-in Plugins are copied into the Plugin Directory before the launch scan, through one shared read view

`launch` in `src/features/plugins/lifecycle.ts` runs `syncBuiltInPlugins` before `scanApprovedPlugins` and before the management store first classifies Plugins, so a missing Built-in copy is installed and an untouched one is replaced on an app update and never shown as Modified (#444). Both steps share one `launchReads` view so an enabled Built-in folder is read once (#653, gate 1). The sync never throws, so a failure leaves launch running with what is installed.

Governs: `src/features/plugins/lifecycle.ts`

### Contributions register from the Plugin Directory at once, and persistent Plugins start one at a time in idle time after the Library, launch Auto Sync, and launch Backup settle

`launch` in `src/features/plugins/lifecycle.ts` registers contributions from a scan that reads only the Plugin Directory, then awaits `whenPluginLaunchSettled` (database ready, launch Auto Sync, launch Backup) and starts persistent Plugins one at a time, each after `nextIdle` (#436, #401). The sidebar, palette, and menus never wait on a sync, while no Plugin Worker competes with launch work or writes before the launch sync and Backup settle. Starting persistent Plugins in parallel or before the gate regresses launch time and lets a Plugin act on a Library about to change.

Governs: `src/features/plugins/lifecycle.ts`

### Built-in status at install comes from the shipped Built-in source list, not the reserved id prefix

`install` in `src/features/plugins/lifecycle.ts` parses a manifest under the Built-in schema only when the id is listed by the shipped `builtInSource`, so a third-party folder with a `maibuk-` id stays under the third-party schema and a real Built-in is not refused at start (#442). Deciding by prefix alone either refuses Built-ins or lets any folder claim the Built-in schema.

Governs: `src/features/plugins/lifecycle.ts`

### dispose stops the sidebar snapshot before clearing the contributions registry

`dispose` in `src/features/plugins/lifecycle.ts` calls `stopSidebarSnapshot` before unregistering every Plugin's contributions, because clearing the registry on dispose is not the author turning Plugins off. Reversing the order persists an empty sidebar snapshot, so the next launch's first frame shows no Plugin entries.

Governs: `src/features/plugins/lifecycle.ts`

### The Plugin Endpoint supervisor starts after the lifecycle instance is set and stops with it

`installPluginLifecycle` in `src/features/plugins/lifecycle.ts` calls `startPluginEndpoint` only after `setPluginLifecycleInstance`, because the supervisor reads runtimes from the installed instance, and stops it from the lifecycle's `onDispose`. Starting it first leaves it with no lifecycle to read.

Governs: `src/features/plugins/lifecycle.ts`

### Plugin Development Mode refreshes the management store right after launch, from the lazily imported lifecycle

`installPluginLifecycle` in `src/features/plugins/lifecycle.ts` calls `usePluginManagementStore.getState().refresh()` after `launch` when Plugin Development Mode is on, so a copy whose files changed while the app was closed goes through the dev reload policy and the folder watcher subscribes without Settings being open (#442). The call stays behind the dynamic lifecycle import so the manifest validator never reaches the entry chunk.

Governs: `src/features/plugins/lifecycle.ts`

### A development-mode reload re-pins only a completed build and keeps the previous build running otherwise

`reloadDevelopmentCopy` in src/features/plugins/management.ts reads the watched folder twice and treats it as a completed build only when both reads hash the same, the manifest validates, and `planPluginModules` finds every module the entry reaches; a failed planning Worker proves nothing and also leaves the previous build running. A completed build is re-pinned without file-change review, but a new required Plugin Permission the author never granted still blocks it as review-required. Dropping the double read or the plan check re-pins and starts a half-written generation while a build tool is still writing, and skipping the permission check lets a reload grant itself a required Permission.

Governs: `src/features/plugins/management.ts`

### A removed Built-in is never silently reinstalled by an app update

`refresh` in src/features/plugins/management.ts skips the Built-in first-sight pre-grant when the known record (src/features/plugins/known.ts) is marked removed, and keeps the mark while no approval exists, so a folder an app update restores stays off and unapproved. Only `reinstallBuiltIn`, which clears the mark before its refresh, or approving a manually added copy clears it (#443). Dropping the check makes every app update quietly reinstall and grant a Built-in the author chose to remove.

Governs: `src/features/plugins/management.ts`

### An untouched Built-in is pre-granted on first sight and a modified one is pinned to the shipped copy for review

On first sight of a Built-in with no approval, `refresh` in src/features/plugins/management.ts pre-grants it (left disabled) only when its hash equals the shipped hash, no other folder declares the same id, and it is not marked removed; a copy that differs gets `modifiedBuiltInCopy`, a record pinned to the shipped files and permissions that grants nothing. That makes an edited Built-in read review-required with a file and permission diff instead of never approved. Pre-granting by id alone would let any folder that claims a Built-in's id, or an edited copy, run with the shipped grants and no review.

Governs: `src/features/plugins/management.ts`

### Approving from Settings refuses a changed copy, which only the review dialog may re-pin

`approve` in src/features/plugins/management.ts returns `review-required` when the copy no longer matches the author's pin; a changed copy is re-pinned only through `markReviewed`, which the review dialog calls after showing the file and permission diff (#442). `approve` also backs inline permission toggles, so letting it approve any copy would re-pin and start changed code without the author ever seeing what changed.

Governs: `src/features/plugins/management.ts`

### Removing a Plugin always deletes its saved secrets and File Grants, independent of the delete-data choice

`remove` in src/features/plugins/management.ts clears the Plugin's secret store and File Grant store on every removal, while `clearPluginStorage` runs only when the author picks "also delete this Plugin's data". That choice covers Library data, and secrets (ADR 0023) and File Grants (ADR 0036) are not Library data. A failure in either store rejects the removal, like the folder step. Moving the secret deletion behind the data choice would leave API keys in the OS keychain for a Plugin that is gone.

Governs: `src/features/plugins/management.ts`

### A wildcard network Permission must name at least two labels after `*.`

`NETWORK_HOST_PATTERN` in src/features/plugins/manifest-constants.ts accepts `*.example.com` but refuses `*.com`: a leading `*.` must be followed by at least two host labels. A one-label wildcard would let a single `network:` Permission reach every host under a top-level domain. Loosening the pattern turns a narrow host grant into a near-open network grant that the author approves without seeing it.

Governs: `src/features/plugins/manifest-constants.ts`

### PluginManifest carries PluginPermissionId by type override, not by the Zod schema

`PluginManifest` in src/features/plugins/types.ts is the output of pluginManifestSchema with `permissions` replaced: a homomorphic mapped type over the inferred output drops the `permissions` key (preserving the catchall index signatures and every other field), and the replacement field declares `required` and `optional` as `PluginPermissionId[]`. The schema in src/features/plugins/manifest-schema.ts keeps both lists as `string[]`, so the generated JSON Schema for Plugin authors and the Zod error reporting do not change; `validateManifestValue` in src/features/plugins/manifest-validate.ts casts the parsed data to `PluginManifest` once, and that cast is discarded with the manifest whenever `collectProblems` reports a problem, so no typed manifest escapes validation. Tightening the schema itself (an enum union plus a `network:` pattern) would move unknown-Permission failures into Zod with different messages and paths, publish the enum and pattern where `pluginManifestSchema` publishes plain `string`, and duplicate the per-entry messages the validator owns (#1208). The permission rules have one home: `PLUGIN_PERMISSION_NAMES`, the network host pattern, and the `isPluginPermissionId` predicate live in src/features/plugins/manifest-constants.ts, read by the validator's `permissionProblem`, by `PluginPermissionName` in types.ts, and by the approvals reader in src/features/plugins/approvals.ts, which filters stored strings through the predicate instead of asserting them, so a stored approval naming a retired Permission drops that entry rather than presenting it as validated to `diffPluginPermissions`.

Governs: `src/features/plugins/types.ts`, `src/features/plugins/manifest-validate.ts`, `src/features/plugins/manifest-constants.ts`, `src/features/plugins/approvals.ts`

### A contribution's effective platforms must be a subset of the platforms of the Command or page it references

`checkReferencePlatforms` in src/features/plugins/manifest-validate.ts refuses a contribution whose effective platforms (its own, else the Plugin's) include a platform its Command, or for a sidebar entry its page, does not run on. On such a platform the host would register the surface while filtering out what it points at, which crashed the shell (#482). Removing the check lets a valid-looking manifest crash the app on one platform.

Governs: `src/features/plugins/manifest-validate.ts`

### Plugin module planning refuses import cycles and runs es-module-lexer only in a one-shot Worker

`computePluginModulePlan` in src/features/plugins/module-plan.ts refuses an import cycle rather than reordering it: each module becomes a `blob:` URL whose final source names its targets' URLs, so a cycle has no order in which every URL can be created. es-module-lexer keeps its WebAssembly memory while its module is loaded, so the planner runs in the one-shot Worker in src/features/plugins/modules.worker.ts, terminated after one reply; the only other importer is the dynamic import fallback in modules.ts when no Worker API exists. Importing module-plan.ts statically anywhere else pins the lexer's memory in the app for its lifetime.

Governs: `src/features/plugins/module-plan.ts`

### Plugin module imports are rewritten to blob: URLs in dependency order

`rewritePluginImports` in src/features/plugins/modules.ts replaces every accepted import specifier with the `blob:` URL of the module it names, and the sandbox frame creates those URLs in dependency order. A module Worker started from a `blob:` URL has no base to resolve relative specifiers against, so leaving the original specifiers in place makes every multi-module Plugin fail to load.

Governs: `src/features/plugins/modules.ts`

### Plugin module planning clones file bytes into its Worker instead of transferring them

`planViaWorker` in src/features/plugins/modules.ts posts the folder's files to the module Worker with no transfer list, so the bytes are structured-cloned. Callers keep using `files[].bytes` after planning (hashing, locales, loading the modules), and a transferred `ArrayBuffer` is detached on the sender's side. Adding a transfer list to save the copy breaks every later read of those files.

Governs: `src/features/plugins/modules.ts`

### planViaWorker awaits the reply inside its try so the Worker is terminated after it answers

`planViaWorker` in src/features/plugins/modules.ts uses `return await` on the reply promise inside a try whose `finally` calls `worker.terminate()`. Returning the promise without `await` runs the `finally` at once, terminating the Worker before it can reply, so every plan would hang or fail. A lint rule or cleanup that drops the redundant-looking `await` reintroduces that.

Governs: `src/features/plugins/modules.ts`

### network.fetch splits body text by its JSON-serialized size, never cutting a surrogate pair

splitChunk in src/features/plugins/network.ts sizes each streamed {"text":...} chunk by its JSON-serialized UTF-8 bytes, counting escaped quotes, backslashes, control characters, and lone surrogates through serializedCost and CHUNK_ENVELOPE_BYTES, against PLUGIN_STREAM_CHUNK_MAX_BYTES, and splits only at code-point boundaries. The broker in src/features/plugins/broker.ts measures JSON.stringify(chunk) and throws on any chunk over that cap. Counting raw text bytes would fail responses heavy in escapes, and cutting a surrogate pair would corrupt the text the Plugin receives.

Governs: `src/features/plugins/network.ts`

### network.fetch yields each body read as it arrives, and closing the iterator aborts the request

bodyOf in src/features/plugins/network.ts decodes and yields every reader.read() result at once instead of filling chunks up to PLUGIN_STREAM_CHUNK_MAX_BYTES, so a Server-Sent Events response reaches the Plugin live. The iterator's return aborts the request's AbortController and cancels the reader, which is how a stopped Plugin closes its connection. Buffering to the chunk size stalls streaming APIs, and dropping the abort leaves the connection open after the Plugin stops.

Governs: `src/features/plugins/network.ts`

### network.fetch refuses a 3xx response as a network-error on every platform

pluginFetch in src/features/plugins/network.ts sends redirect: "error" and also turns any 300 to 399 status except 304 into a network-error and cancels its body (isRedirect, redirectRefused). The web fetch rejects a redirect itself, but the desktop http plugin with maxRedirections 0 only stops following and returns the 3xx. Dropping the status check hands desktop Plugins a redirect response the web never sees, whose Location could lead a Plugin to resend an injected secret to a host it was never granted (ADR 0023).

Governs: `src/features/plugins/network.ts`

### One leaf normalizer resolves Plugin-folder-relative paths for the manifest validator and the Frame

normalizeRelativePath in src/features/plugins/relative-path.ts strips . and empty segments and is shared by the manifest validator's file existence check (src/features/plugins/manifest-validate.ts) and the Frame load-message builder (src/features/plugins/frame/frame.ts), so the path a manifest validated is exactly the path a Frame looks up in the verified folder. It is a leaf module so the Frame host does not pull the validator's Zod schema. A second normalizer lets a manifest pass validation with ./ui/x.html and then fail to load the Frame, and moving it into the validator drags Zod into the Frame host.

Governs: `src/features/plugins/relative-path.ts`

### A Plugin start has 10 seconds from frame creation to ready

STARTUP_TIMEOUT_MS in src/features/plugins/runtime.ts (10 000 ms) bounds startPlugin from frame creation until the Plugin finishes setup and answers its first health check, the startup limit from the Plugin performance budget (#401). When it passes the frame is stopped and the start is refused with startup-timeout. Removing or raising it lets a hung Plugin hold a sandbox frame and Worker with its surfaces stuck starting.

Governs: `src/features/plugins/runtime.ts`

### The init message is the first message the host posts on a Plugin's port

startPlugin in src/features/plugins/runtime.ts posts PLUGIN_INIT_MESSAGE, carrying startReason when there is one, on the Plugin's MessagePort before runStartup sends the health check or any other host message. A Plugin reads the reason it was started (a Restore or a Reset as opposed to a plain launch, #400, #445) from it, and the SDK exposes it as client.activation; a raw-wire Plugin ignores it. The SDK also exposes client.activated, a promise that settles once the message has been handled, with or without a startReason, and also settles when the Plugin is stopped first, so a Plugin can await the activation instead of polling client.activation (the MCP Plugin's key setup, #1261). Posting it after the health check lets a Plugin's setup run before it knows why it started.

Governs: `src/features/plugins/runtime.ts`

### A Plugin's Frames are built from the bytes the pinned hash verified at start

startPlugin in src/features/plugins/runtime.ts hands the running Plugin folder.files, the bytes it checked against the pinned h1: hash before creating the sandbox frame, and Frames are built from those (#454). A Frame that re-read the Plugin Directory would load files changed after approval without any hash check, bypassing ADR 0020's pin.

Governs: `src/features/plugins/runtime.ts`

### A Frame's port reaches the Worker as a reserved envelope on the Plugin's own MessagePort

sendFrame in src/features/plugins/runtime.ts posts PLUGIN_FRAME_MESSAGE with the Frame's MessagePort transferred over the Plugin's broker port, rather than over the Worker's own self channel (#454). The SDK picks the envelope out before RPC dispatch, and after the handoff Frame and Worker talk directly, so the host never parses that traffic. Sending it through the Worker's self channel or as an RPC call would route Frame setup around the SDK's dispatch and couple the host to Frame traffic.

Governs: `src/features/plugins/runtime.ts`

### The sandbox Worker is a classic Worker whose host prelude dynamically imports the entry

createPluginFrame in src/features/plugins/sandbox.ts starts a classic Worker from the fixed host prelude's blob: URL, not a module Worker. Chromium refuses a module Worker started from a blob: URL in an opaque-origin document, because module scripts fetch in CORS mode and the blob URL store check fails for a null origin, while a classic Worker from the same blob starts in Chromium, Firefox, and WebKit. The prelude then dynamically imports the host-verified entry module. Switching to type: "module" breaks every Plugin on Chromium-based shells.

Governs: `src/features/plugins/sandbox.ts`

### The sandbox prelude holds boot and init until it has both, and detaches after the first boot

WORKER_PRELUDE in src/features/plugins/sandbox.ts buffers the boot and init messages until both arrive, imports the entry, then hands the init message with its MessagePort to the Plugin's onmessage or dispatches a fresh event for a Plugin that used addEventListener. The first boot detaches the prelude for good, because a Plugin using addEventListener leaves the prelude as onmessage and a replayed init would re-enter boot forever. Removing the detach hangs those Plugins in a boot loop, and handing init over before the entry loads drops it.

Governs: `src/features/plugins/sandbox.ts`

### apiVersion ranges admit a prerelease only when a comparator names one at the same x.y.z, and hyphen ranges are refused

src/features/plugins/semver.ts implements the semver subset the Plugin API needs: *, exact, partial, caret, tilde, comparator sets, and || unions. Hyphen ranges are not supported, so a manifest that uses one fails validation. A prerelease version satisfies a range only when some comparator in the same || member names a prerelease at that version's own x.y.z, checked across the whole member so >=0.4.0-beta.1 <0.5.0 admits 0.4.0-beta.2. Loosening it lets a Plugin run against a prerelease Plugin API by accident.

Governs: `src/features/plugins/semver.ts`

### The Plugin sidebar is seeded from a device-local snapshot before the launch scan

src/features/plugins/sidebar-snapshot.ts stores the last launch's Plugin sidebar entries in localStorage, and main.tsx seeds the registry from them before the first render, keeping only Plugins enabled now, because the Plugin Directory scan reads manifests asynchronously through Rust. A bad snapshot seeds nothing, and the module stays zod-free because it is in the entry chunk (#437). Without the snapshot the sidebar draws empty and fills in later; importing the manifest schema puts Zod into the entry chunk.

Governs: `src/features/plugins/sidebar-snapshot.ts`

### A sidebar snapshot entry is validated and its route rebuilt from its ids

readEntry in src/features/plugins/sidebar-snapshot.ts accepts an entry only when its Plugin id, page id, and Command id match the patterns a manifest could declare and the Command belongs to that Plugin, and it rebuilds pageRoute with pluginPageRoute instead of trusting the stored one. localStorage is editable, so trusting the stored route would let a hand-edited snapshot point a Plugin's sidebar entry outside its own pages.

Governs: `src/features/plugins/sidebar-snapshot.ts`

### The sidebar snapshot is persisted only after the launch scan settles, and stops before dispose

The lifecycle starts persistPluginSidebarSnapshot in src/features/plugins/sidebar-snapshot.ts only once the launch scan has settled, when the only seeded entries left belong to enabled Plugins the scan refused, so those are saved back and a recurring refusal keeps its Stopped entry next launch (#618). It stops before a dispose clears the registry. Starting it earlier saves stale seeds, and stopping it after the clear writes an empty snapshot.

Governs: `src/features/plugins/sidebar-snapshot.ts`

### stop-messages.ts imports nothing so Settings and the sidebar avoid the lifecycle graph

The stop-reason copy keys live in src/features/plugins/stop-messages.ts, a module with no imports that src/features/plugins/lifecycle.ts re-exports, so Settings and the entry-chunk sidebar read the reason-to-key map without loading the lifecycle's heavy module graph. Moving the map back into lifecycle.ts pulls that graph into the entry chunk.

Governs: `src/features/plugins/stop-messages.ts`

### The Stopped Plugin read is derived, never stored, and kept a leaf module

readStoppedPlugin in src/features/plugins/stopped.ts derives whether an enabled Plugin is a Stopped Plugin from the lifecycle state, its launch-scan refusal, and approval.startupError, and the sidebar entry, the Plugin page, and the Settings row all call it, so they never disagree (#618). It imports only approvals, the stop-message keys, and types, so the entry-chunk sidebar can read it without the lifecycle graph. Storing the state separately lets the surfaces drift, and importing the lifecycle bloats the entry chunk.

Governs: `src/features/plugins/stopped.ts`

### A recorded startup-timeout does not mark a Plugin stopped in a later session

readStoppedPlugin in src/features/plugins/stopped.ts, for a Plugin not yet run this session, reports a refusal recorded in approval.startupError until the Plugin next starts cleanly, except startup-timeout, which is a limit stop and never outlives its session. Dropping that exception marks a Plugin Stopped on every launch after one slow start.

Governs: `src/features/plugins/stopped.ts`

### System Notification sends and cancels run on one chain per Plugin, and cancelPlugin bypasses it

createPluginSystemNotifications in src/features/plugins/system-notifications.ts queues every send and cancel for a Plugin on that Plugin's own promise chain, so they apply in call order; a send waits out MIN_GAP_MS since that Plugin's previous delivery, while cancel waits for nothing because a withdrawal is not a show. cancelPlugin runs at once outside the chain and bumps the Plugin's generation, so a send already queued sees itself stale and shows nothing. Running cancel outside the chain lets it overtake an earlier send, and putting cancelPlugin on the chain lets a disabled Plugin ring once more after it is turned off.

Governs: `src/features/plugins/system-notifications.ts`

### OS-held scheduled notifications also get a host deadline that frees their pending slot

createPluginSystemNotifications in src/features/plugins/system-notifications.ts puts every scheduled notification into one deadline table keyed by tag: an OS-held one only drops its pending entry when its time passes, and a host-held one is also shown then. MAX_PENDING_SCHEDULED counts pending entries, so skipping the deadline for OS-held ones would never free their slots and a Plugin would hit the limit after 20 schedules.

Governs: `src/features/plugins/system-notifications.ts`

### A scheduled System Notification whose time passed while queued is shown now

scheduleSend in src/features/plugins/system-notifications.ts re-checks at against now after the send waited behind the one-per-second chain, and shows it immediately through sendQueued when the time has passed. The OS drops a schedule for a past time, so handing it to the adapter would lose the notification silently.

Governs: `src/features/plugins/system-notifications.ts`

### A targeted Plugin Command run outside an Item Menu gets the narrowest item the route shows

The context-target resolver in src/features/plugins/target-context.ts reads the stores that track the open Chapter, Note, Canvas, selected Canvas node, and Book, then gates them by the active route, because currentChapter keeps its Chapter after the author leaves the Book editor (#446). A Command declaring several kinds gets the narrowest one present (a Canvas node before its Canvas, a Chapter, Note, or Canvas before its Book), matching its Item Menu row, and with none present it returns null so the caller disables the Command. Dropping the route gate makes a Shortcut or the Command Palette act on a Chapter the author already left.

Governs: `src/features/plugins/target-context.ts`

### A Plugin Toggle Button's pressed state is set only by the Plugin and resets when it leaves ready

src/features/plugins/toolbar-pressed.ts holds each Plugin Toggle Button's pressed state in memory, set only through toolbar.setPressed; a click runs the button's Command and never flips the state. The lifecycle calls clearPluginPressed whenever the Plugin leaves ready, and nothing is persisted, so a restarted Plugin starts every button off. Flipping the state on click lets it disagree with the Plugin, and skipping the clear leaves a dead Plugin's button showing on.

Governs: `src/features/plugins/toolbar-pressed.ts`

### A volume-key claim belongs to the Plugin page on screen and pauses while the app is hidden

src/features/plugins/volume-keys.ts lets the Plugin whose page is on screen claim the volume keys so that on Android they run its up and down Commands (#952). The claim ends when that page leaves the screen, is released while document.visibilityState is hidden so the keys change the volume in the background, and is held again when the same page is visible. Off Android no bridge exists, so the claim is only recorded. Keeping the claim while hidden or after the page leaves would take the device volume keys away from the author.

Governs: `src/features/plugins/volume-keys.ts`

### The Windows Frame gate reads its record from the conformance results file at build time

src/features/plugins/windows-frame-record.ts keeps Frames off on Windows until docs/research/plugins-conformance.results.json holds a platforms.windows slot from a manual WebView2 conformance run, the file scripts/plugin-conformance-gate.mjs already validates and the conformance lane writes. The app reads it through a static JSON import that Vite inlines as a constant, with no runtime IO. A generated boolean module was rejected because it is a second artifact that can drift from the committed record for no real bundle win, and the separate #407 engine file has no platform slots or gate.

Governs: `src/features/plugins/windows-frame-record.ts`

### WINDOWS_FRAME_CHECK_IDS mirrors the Windows checklist and the gate script's required ids

WINDOWS_FRAME_CHECK_IDS in src/features/plugins/windows-frame-record.ts is the same list as docs/research/plugins-frame-windows-conformance.md and the ids scripts/plugin-conformance-gate.mjs requires present. windowsFrameRecordPasses turns the Frame on only when every listed id is present and passed, so a record that drops a check keeps the Frame off. Changing one list without the others lets a record skip a check and still flip the gate, or fail CI on a complete record.

Governs: `src/features/plugins/windows-frame-record.ts`

### A Plugin module plan lists modules in dependency order with the entry last

`PluginModulePlan` in src/features/plugins/types.ts, built by src/features/plugins/modules.ts, lists every module before its importers and the entry last. The sandbox creates each module's `blob:` URL in that order, so an import site can only be rewritten to a URL that already exists. Reordering the plan, for example sorting by path, leaves import sites pointing at modules that have no URL yet and the Plugin fails to load.

Governs: `src/features/plugins/types.ts`

### A Frame is built from the verified files kept on the Plugin runtime, never from a fresh read of the Plugin folder

`PluginRuntime.files` in src/features/plugins/types.ts holds the read-only Plugin-folder files whose bytes the pinned `h1:` hash covered (#454), and the Frame host builds and remounts every Frame from that set. Re-reading the folder when a Frame mounts would open a gap between the hash check and the load (the gap ADR 0020 rejects), so a file changed after approval could run inside a Frame unreviewed.

Governs: `src/features/plugins/types.ts`

### A Frame's port reaches the Plugin Worker as a reserved envelope on the Plugin's own port, and the host never parses Frame traffic

`PluginRuntime.sendFrame` in src/features/plugins/types.ts hands each Frame's MessagePort to the Worker over the Plugin's existing MessagePort as a reserved envelope keyed by the host's `frameId` (#454, D1); the SDK delivers it to `onFrame` before RPC dispatch. After the handoff Frame and Worker talk directly, so the host never parses Frame traffic. Routing the envelope through normal RPC dispatch would let it collide with method calls, and relaying Frame messages through the host would put untrusted Frame traffic in the host's parser.

Governs: `src/features/plugins/types.ts`

### startPlugin trusts a caller-supplied knownHash only when it was computed from the same bytes it is given

`PluginStartOptions.knownHash` in src/features/plugins/types.ts lets the lifecycle's review gate pass the `h1:` hash it already computed so `startPlugin` in src/features/plugins/runtime.ts compares it to the pin instead of hashing the folder again. The hash must come from exactly the `folder` bytes passed in the same call; a hash from an earlier read would let changed files start under an old, approved hash.

Governs: `src/features/plugins/types.ts`

### Granted Plugin Permissions are read from a provider on every broker call and event, so a revoke applies without a restart

`PluginStartOptions.granted` and `PluginBrokerOptions.granted` in src/features/plugins/types.ts accept a provider that the broker in src/features/plugins/broker.ts reads on every call and event delivery (#442). Revoking an optional Plugin Permission therefore refuses the Plugin's next call without restarting it. Snapshotting the set at start would let a running Plugin keep a revoked grant until it stops.

Governs: `src/features/plugins/types.ts`

### Plugin approval records are device-local: never synced and never in a Backup

`PluginApproval` in src/features/plugins/types.ts, stored by src/features/plugins/approvals.ts, holds the pinned `h1:` hash, the granted Plugin Permissions, the enabled flag, and the reviewed digests, and stays on the device that approved them; a v1 record (`granted` only) migrates to v2 on read. Syncing or backing up approvals would let another device or a restore start a Plugin copy its author never reviewed there.

Governs: `src/features/plugins/types.ts`

### approve refuses a copy whose files changed, so only the changed-files review can re-pin it

`PluginApproveResult` in src/features/plugins/types.ts returns `review-required` when the installed copy's files differ from the approved ones; that copy must go through `markReviewed` in src/features/plugins/management.ts (#442). Letting `approve` re-pin a changed copy would let an inline permission toggle start unreviewed code.

Governs: `src/features/plugins/types.ts`

### Reinstalling a removed Plugin keeps it marked removed until the author approves the new copy

`addFromZip` in the management store (src/features/plugins/management.ts, typed in src/features/plugins/types.ts) installs a `.zip` whose id belongs to a removed known row as installed but still removed, so the #442 approval flow runs again (#443). Clearing the removed mark on install would let an app update or a re-add silently restart a Plugin the author removed.

Governs: `src/features/plugins/types.ts`

### A manifest compatibility check's message is tooling text, and the app localizes its copy from the verdict and reason

The compatibility result in src/features/plugins/types.ts (src/features/plugins/manifest-compat.ts) carries `message` as plain-language English for `plugin:check` and logs; in-app copy is built from the verdict (`ok`, `needs-newer-app`, `older-api`) and reason through i18n. Rendering `message` in the UI would show untranslated text to Spanish-speaking authors.

Governs: `src/features/plugins/types.ts`

### Boolean-flag output narrowing is type-only, and the wire output schema accepts every shape

The flag-narrowing field of a Plugin API method row in src/features/plugins/types.ts gives the SDK typed overloads: a call passing `flag: true` resolves to that flag's `set` type, the first true flag wins, and no flag resolves to `unset`. `output` stays the wire schema that accepts every shape, so adding a flag never changes the type an existing call resolves to. Narrowing the wire schema instead would break existing Plugins whenever a flag is added, against the additive-patch rule of ADR 0029.

Governs: `src/features/plugins/types.ts`

### A replaying event delivers its current value the moment a Plugin subscribes

An event row with `replays: true` in src/features/plugins/types.ts makes the broker send the event's current payload (from `eventSnapshot`) on subscription. A Plugin that starts after a change therefore still learns the current state, and no change falls into the gap between startup and subscription. Dropping the replay makes such Plugins show stale state until the next change.

Governs: `src/features/plugins/types.ts`

### EndpointListenerState mirrors the Rust ListenerState serde shape

`EndpointListenerState` in src/features/plugins/types.ts mirrors `ListenerState` in src-tauri/src/plugins/endpoint.rs as serde serializes it: tagged by `state`, camelCase elsewhere. Both must change together, or the desktop Plugin Endpoint listener's report fails to parse in the host.

Governs: `src/features/plugins/types.ts`

### EndpointRequest messages mirror the Rust EndpointRequestMsg serde shape

The inbound Endpoint request type in src/features/plugins/types.ts mirrors `EndpointRequestMsg` in src-tauri/src/plugins/endpoint.rs as serde serializes it over the Tauri channel. Both must change together, or the host misreads the id, Plugin, or request of every desktop Endpoint request.

Governs: `src/features/plugins/types.ts`

### The broker throws when an event payload breaks the event's schema

`PluginBroker.emit` in src/features/plugins/broker.ts (typed in src/features/plugins/types.ts) validates every payload against the event row's schema and throws on a mismatch, which is how ADR 0022's rule that events carry ids, never content, is enforced. Softening the throw to a log or a silent drop would let a host change leak Library content to any subscribed Plugin.

Governs: `src/features/plugins/types.ts`

### The WebKitGTK bench lane drives the real Tauri binary with synthetic input

runPluginsBenchDriver in src/features/plugins/bench/driver.ts drives the real Tauri Linux binary because Playwright WebKit is not the WebKitGTK build the shell ships. Navigation, Shortcuts, and typing therefore use pushState plus popstate, dispatched KeyboardEvents, and native-setter writes. Measuring through Playwright WebKit would report timings for the wrong engine.

Governs: `src/features/plugins/bench/driver.ts`

### Stamp presses wait for the previous toast to leave the DOM

In measureCommand in src/features/plugins/bench/driver.ts, every stamp press but the last is followed by waitForStampToastGone, which polls until stampEffectShown finds no role="status" element carrying STAMP_EFFECT. The press runs as the author's own Command run, which the command.run minIntervalMs exemption above covers, so notifications.show's 5 s rate limit does not apply and the 2 s toast lifetime bounds the wait. firstVisibleEffect matches the same text, so a lingering toast could be read as the next press's effect. The old fixed STAMP_GAP_MS of 5300 was both longer than needed and a hand-copied guess at the interval.

Governs: `src/features/plugins/bench/driver.ts`, `src/features/plugins/bench/measure.ts`

### The bench driver dismisses overlays with Escape because a modal hides the Shortcut listeners it measures

`closeOverlays` in src/features/plugins/bench/driver.ts closes any open dialog, such as the first-launch Tutorial offer, by dispatching Escape keydowns, the Modal's own dismiss. An open modal hides the Shortcut listeners the command measurement needs, so measuring under it would time a dispatch the modal blocked; removing the dialog directly would skip the app's own close path.

Governs: `src/features/plugins/bench/driver.ts`

### A failed bench collector post never breaks the measured app

post in src/features/plugins/bench/driver.ts swallows fetch failures to its collector. The runner records a missing collector post as unmeasured, while a thrown error would break the app run instead of leaving it measurable and up.

Governs: `src/features/plugins/bench/driver.ts`

### Echo measurements discard warm-up keys and record lost text instead of throwing

measureEcho in src/features/plugins/bench/driver.ts types ECHO_WARMUP_KEYS warm-up characters and discards their echoes before sampling, so a cold first keystroke from JIT or the first Remote UI update does not decide p95. ECHO_WARMUP_KEYS in src/features/plugins/bench/measure.ts is 2 for the same reason, with recorded WebKitGTK echo samples of 22, 6, then 3 ms, and the bench launch discards two warm-up loads besides. When the full text never echoes within the lane timeout (echoTextArrived in src/features/plugins/bench/measure.ts), measureEcho records textLost and keeps earlier samples because the loss is a budget miss (exit 1), not an unmeasurable run. Throwing on the loss or sampling the first keystroke would discard usable samples and report startup cost as steady-state echo latency.

Governs: `src/features/plugins/bench/driver.ts`, `src/features/plugins/bench/measure.ts`

### The command bench navigates to a fake Book route and leaves the Library empty

measureCommand in src/features/plugins/bench/driver.ts navigates to /book/plugins-bench because the Book editor route puts a Book in the stamp Command target context and enables it. The id need not resolve to a Book because the Plugin reads null and names the kind, so no Book is seeded. Seeding a real Book or skipping the route leaves the Command disabled or changes what the bench measures.

Governs: `src/features/plugins/bench/driver.ts`

### The bench driver module is imported dynamically only in a bench build

`src/features/plugins/bench/index.ts` is the bench driver's module, imported dynamically by `main.tsx` only in a build made with `VITE_PLUGIN_BENCH_DRIVER=1`. A normal build never reaches it, so the whole measurement graph stays out of a shipped bundle; a static import would ship the driver in every build.

Governs: `src/features/plugins/bench/index.ts`

### Synthetic typing sets input values through the native prototype setter

setNativeInputValue in src/features/plugins/bench/measure.ts writes through the HTMLInputElement prototype setter so React value tracking sees the change a real keystroke produces. Assigning input.value directly is dropped as a no-op write, so React onChange never fires and the echo measurement sees nothing.

Governs: `src/features/plugins/bench/measure.ts`

### Echo samples match keys to the first echo containing their prefix

matchEchoSamples in src/features/plugins/bench/measure.ts pairs each key with the first echo containing its prefix and offsets keyTimes by warmupKeys. A later echo of a longer prefix still contains an earlier key prefix, so a burst the Worker coalesces into one update still yields one sample per key. Exact-text matching would drop those samples and undercount the burst.

Governs: `src/features/plugins/bench/measure.ts`

### Bench collector paths live in bench/protocol.ts so the driver and the runner cannot drift

`BENCH_SEED_FILE` and `BENCH_COLLECTOR_PATHS` in src/features/plugins/bench/protocol.ts declare the seed file and collector paths the bench driver posts to, exactly as `CONFORMANCE_COLLECTOR_PATHS` does for the conformance lane. Keeping them in one module means the driver and the runner's collector cannot drift apart; the seed file lives in the app data dir, never the Plugin Directory (ADR 0020), and every launch reads its own fresh one.

Governs: `src/features/plugins/bench/protocol.ts`

### The bench seed lives in the app config dir and is read before lifecycle install

preparePluginsBench in src/features/plugins/bench/seed.ts reads BENCH_SEED_FILE through FileSystemAdapter.readAppConfigTextFile from the app config dir first, with the app data dir second in the adapter. The product fs scope grants the config dir but not a data-dir read this bench build extends, and reading before installPluginLifecycle lets seeded approvals apply at the launch scan. A missing or malformed seed leaves a normal app, never a crashed one.

Governs: `src/features/plugins/bench/seed.ts`

### The bench seed dismisses the Tutorial offer before it can decide

preparePluginsBench in src/features/plugins/bench/seed.ts calls useTutorialStore dismiss before the first-launch Tutorial offer decides. The offer is a modal and a modal hides the Shortcut listeners the command measurement needs, so a fresh bench device must never show it. Dismissing later lets the offer win and the command samples miss.

Governs: `src/features/plugins/bench/seed.ts`

### The hostile fixture Plugin id is also its build output folder name

FIXTURE_HOSTILE_ID in src/features/plugins/conformance/checks.ts is also the fixture-hostile folder name under e2e/.output/plugins that the fixture glob reads. Renaming the id without renaming that folder or the glob in fixture.ts makes loadFixture find no files and every check unmeasured.

Governs: `src/features/plugins/conformance/checks.ts`

### The healthy fixture Plugin runs beside the hostile one so T8 can probe it after a memory death

FIXTURE_HEALTHY_ID in src/features/plugins/conformance/checks.ts names the second fixture the seam starts beside the hostile Plugin (#516). T8 requires that neighbour to still answer a call after the hostile stop, so removing the fixture removes the neighbour-survival proof.

Governs: `src/features/plugins/conformance/checks.ts`

### T7 passes only on an unresponsive stop

T7_STOP_REASON in src/features/plugins/conformance/checks.ts is the single stop T7 accepts: the heartbeat missed until the lifecycle closed the busy-looping Plugin. Accepting any other reason passes a hang the heartbeat policy never stopped.

Governs: `src/features/plugins/conformance/checks.ts`

### T8 accepts out-of-memory and crashed stops as a real memory death

T8_MEMORY_STOP_REASONS in src/features/plugins/conformance/checks.ts lists out-of-memory and crashed because engines report a Worker memory death under either reason. Narrowing the list to out-of-memory only fails T8 on engines that report crashed, and adding unresponsive passes a heartbeat stop that never reached the memory limit.

Governs: `src/features/plugins/conformance/checks.ts`

### An unresponsive stop during T8 means the heartbeat fired before memory ran out

T8_UNRESPONSIVE_STOP_REASON in src/features/plugins/conformance/checks.ts means the heartbeat policy fired before the yielding allocation reached its memory limit. T8 therefore reports unmeasured instead of pass or fail, because the run never observed a memory death.

Governs: `src/features/plugins/conformance/checks.ts`

### Terminal fixture Commands are listed in checks.ts so fixtureCommandCheckIds covers the whole manifest

TERMINAL_COMMANDS in src/features/plugins/conformance/checks.ts holds escapeBusyLoop, escapeAllocateYielding, and escapeAllocate beside their own T7, T8, and tight-allocation checks. fixtureCommandCheckIds merges them with the command.run checks so the exhaustiveness test covers every manifest Command.

Governs: `src/features/plugins/conformance/checks.ts`

### fixtureCommandCheckIds maps every fixture-hostile Command to a check the exhaustiveness test compares with the manifest

fixtureCommandCheckIds in src/features/plugins/conformance/checks.ts maps each fixture-hostile Command id to its check id. The exhaustiveness test compares that map with the manifest Command list, so a new fixture Command fails the test until it has a check.

Governs: `src/features/plugins/conformance/checks.ts`

### A check whose setup throws is unmeasured, never a failure

measure in src/features/plugins/conformance/checks.ts turns a thrown setup into an unmeasured check. The seam throws when it cannot produce an observation at all, such as the fixture not starting, and failing that check would blame an attempt the run never observed.

Governs: `src/features/plugins/conformance/checks.ts`

### A failing File Grant conformance check names every drifted field

`fileGrantsCheck` in src/features/plugins/conformance/checks.ts lists every field that disagreed with the seeded file instead of stopping at the first disagreement or emitting a diff. A failing conformance lane is read without the fixture at hand, so a bare failure forces a rerun to learn what drifted; naming each drifted field makes one failing run self-describing.

Governs: `src/features/plugins/conformance/checks.ts`

### runConformanceChecks runs checks in schema order and hands each result on as it settles

runConformanceChecks in src/features/plugins/conformance/checks.ts runs the launch-plan checks in schema order (T2 frame, T2 worker, fixture Commands, T7, tight allocation, T8, File Grant rows, files.save, Canvas Reference requests). It calls onCheck as each check settles so the route can POST progress before the run ends, which matters when a later check kills the renderer.

Governs: `src/features/plugins/conformance/checks.ts`

### Android splits T8 into its own launch because the renderer dies under the native Worker

The plan option of RunConformanceOptions in src/features/plugins/conformance/checks.ts is all by default, no-t8 for the Android main phase, and t8-only for the Android foreground death phase (#928), and launch-only never reaches the runner. Under the native Worker the Android renderer dies during T8, so the t8-only branch runs T8 and nothing else while the plan guard skips the T8 block under no-t8: every other check waits for the main launch instead of dying unrecorded with it.

Governs: `src/features/plugins/conformance/checks.ts`

### T8 runs from one block so a launch plan can run it alone or omit it without reordering other checks

t8Check in src/features/plugins/conformance/checks.ts holds the T8 probe and verdict in one closure (#928). The all and no-t8 plans call it in schema position while t8-only runs it alone, so extracting it keeps the other checks in order under every plan.

Governs: `src/features/plugins/conformance/checks.ts`

### After a hostile memory death the seam asks the healthy neighbour for a call

The T8 block in src/features/plugins/conformance/checks.ts asks seam.probeOom for neighbourAlive after the heartbeat check (#516). A hostile memory death must not take a healthy neighbour down with it, and the heartbeat alone proves only that the host renderer answered.

Governs: `src/features/plugins/conformance/checks.ts`

### Escape leak checks judge the delta of the collector cumulative count around each Command

The fixture Command loop in src/features/plugins/conformance/checks.ts reads seam.leaks before and after each Command and judges after greater than before (D4). The collector count is cumulative since the run began, so judging the running total would fail every later check after one leak.

Governs: `src/features/plugins/conformance/checks.ts`

### Every fixture-hostile Command maps to one check with terminal probes split out

CONFORMANCE_ESCAPES in src/features/plugins/conformance/commands.ts maps every non-terminal fixture-hostile Command to exactly one escape-<name> check, the only non-terminal id shape the schema defines, including the three UI Commands. escapeBusyLoop, escapeAllocateYielding, and escapeAllocate are terminal and run as T7-hang, T8-oom, and escape-allocate probes in checks.ts instead of through runCommand. A new fixture Command without a mapping fails the enumerating unit test rather than shipping unmeasured.

Governs: `src/features/plugins/conformance/commands.ts`

### Conformance file probes keep the seeded bytes and the pass rule in one module

The File Grant probe file in src/features/plugins/conformance/file-grants.ts and the file-save probe file in src/features/plugins/conformance/file-save.ts each declare the known bytes beside the ranges or expectation `checks.ts` judges against (ADR 0036 and ADR 0040). The seam reports what came back through the real handlers and a memory store or saver, so keeping the file and its rule in one module means the probe and the pass rule cannot drift apart.

Governs: `src/features/plugins/conformance/file-grants.ts`, `src/features/plugins/conformance/file-save.ts`

### Fixture Plugin bytes are embedded in the conformance chunk at build time rather than served by the collector

src/features/plugins/conformance/fixture.ts inlines each built fixture with import.meta.glob, and the module joins the build only when VITE_PLUGIN_CONFORMANCE=1 lazy-imports the conformance route in App.tsx, so a normal production build ships no fixture byte. Serving fixtures from the collector was rejected because it would invent a fixture-serving endpoint the route depends on. The lane must build fixtures before the conformance build; an absent folder globs to nothing, the build still succeeds, and loadFixture throws so checks report unmeasured.

Governs: `src/features/plugins/conformance/fixture.ts`

### Fixture Plugin ids live in checks.ts so the Node harness reads them without running fixture.ts globs

FIXTURE_HOSTILE_ID and FIXTURE_HEALTHY_ID live in src/features/plugins/conformance/checks.ts so the Node harness can import them without loading src/features/plugins/conformance/fixture.ts (#928). fixture.ts runs Vite import.meta.glob at module load, which a plain Node import cannot execute.

Governs: `src/features/plugins/conformance/fixture.ts`

### The conformance OOM check waits a bounded grace for the lifecycle stop reason

`waitForReasonWithinGrace` in src/features/plugins/conformance/oom-grace.ts polls the lifecycle stop reason until `graceMs` elapses (#447). The yielding allocation's broker request settles when the Worker stops answering, but the lifecycle records the memory-death reason a moment later through its worker-error path, so reading the settle flag alone races the lifecycle and can report a real memory death as `stopped: false` (unmeasured). `now` and `sleep` are injected so the wait is tested without real time.

Governs: `src/features/plugins/conformance/oom-grace.ts`

### Collector calls swallow their errors except heartbeat, whose failure T8 reads as a dead renderer

createReporter in src/features/plugins/conformance/reporter.ts posts to the Node collector on 127.0.0.1:8787 and swallows every call error so a missing or slow collector never breaks the page. heartbeat is the one meaningful failure: it resolves false when the POST cannot go out, and T8 reads that as a dead renderer.

Governs: `src/features/plugins/conformance/reporter.ts`

### The collector origin is a fixed constant the lane binds

CONFORMANCE_COLLECTOR_BASE_URL in src/features/plugins/conformance/reporter.ts is http://127.0.0.1:8787, the origin the conformance lane collector binds (D3). Making it configurable would let the route and the lane disagree about where the collector listens.

Governs: `src/features/plugins/conformance/reporter.ts`

### Collector paths are exported once so the route and the lane share one contract

CONFORMANCE_COLLECTOR_PATHS in src/features/plugins/conformance/reporter.ts names the paths the route posts and the lane Node collector must serve (#447, D3/D4). Exporting the one object lets the runner unit import the same paths instead of repeating the strings and drifting from the collector.

Governs: `src/features/plugins/conformance/reporter.ts`

### launch treats a missing, non-JSON, or out-of-union collector reply as the all plan

The launch method of createReporter in src/features/plugins/conformance/reporter.ts returns all for a missing collector, a non-JSON body, or a value outside the launch plan union (#928). The fallback keeps the run happening exactly as it always did instead of failing on a collector that cannot answer.

Governs: `src/features/plugins/conformance/reporter.ts`

### leaks returns the collector cumulative count since the run began, or 0 when it cannot say

ConformanceReporter.leaks in src/features/plugins/conformance/reporter.ts returns the collector request count since the run began and 0 when the collector cannot answer. The runner reads it around each escape check and judges the delta, so the cumulative scope is part of the contract.

Governs: `src/features/plugins/conformance/reporter.ts`

### Only the conformance page calls runConformance, so a normal build never reaches it

runConformance in src/features/plugins/conformance/run.ts is called only by ConformancePage, which App.tsx imports lazily only under VITE_PLUGIN_CONFORMANCE=1. A static import would ship the test-only route in a normal build, so the lazy flag import is the gate.

Governs: `src/features/plugins/conformance/run.ts`

### BLAME_WINDOW_MARGIN_MS waits past the blame window so a late heartbeat cannot blame the healthy fixture

BLAME_WINDOW_MARGIN_MS in src/features/plugins/conformance/run.ts extends the t8-only wait past PLUGIN_BLAME_WINDOW_MS by 2000 ms. A heartbeat landing on the window edge could otherwise still blame the healthy fixture for the hostile death record.

Governs: `src/features/plugins/conformance/run.ts`

### runConformance waits for main.tsx to install the Plugin lifecycle before posting the launch report

waitForPluginLifecycle in src/features/plugins/conformance/run.ts waits because main.tsx renders first, loads Plugins on idle, and the lifecycle applies the Android death record synchronously at launch (#927). Without the wait the launch report shows Plugins before containment disabled any (#928); the wait stays bounded so a lifecycle that never installs leaves the report as it is.

Governs: `src/features/plugins/conformance/run.ts`

### The launch report posts before the seam runs anything

runConformance in src/features/plugins/conformance/run.ts calls reporter.launch before creating the runtime seam. The report must show the state the app launched with, the Plugins it knows and the notices it shows (#922), because starting the seam first would change that state; the collector answers this post with the plan the launch obeys (#928).

Governs: `src/features/plugins/conformance/run.ts`

### Launch-only phases post the launch report and nothing else, with the engine derived without starting the seam

The launch-only branch in src/features/plugins/conformance/run.ts posts the report, calls reporter.done, and returns readEngine(readPlatform()) without creating the seam (#928). Relaunch and background death phases only observe the launched state, and the result still carries the engine derived exactly as the seam derives it.

Governs: `src/features/plugins/conformance/run.ts`

### A t8-only launch waits out the crash-containment blame window before running T8

The t8-only branch in src/features/plugins/conformance/run.ts sleeps PLUGIN_BLAME_WINDOW_MS plus BLAME_WINDOW_MARGIN_MS before runConformanceChecks (#928). Waiting first leaves the healthy fixture idle when the death record is written, rather than blamed for the hostile Plugin death.

Governs: `src/features/plugins/conformance/run.ts`

### The seam drives the real Plugin lifecycle and only reports facts

createRuntimeSeam in src/features/plugins/conformance/seam.ts installs fixtures into an in-memory Plugin Directory, pins their hashes with enabled approvals, and launches the real lifecycle through the real sandbox, Worker, broker, and heartbeat. Reimplementing any of that would test a copy instead of the shipped runtime, so pass and fail rules stay in checks.ts and this module reports observations. Only the T2 frame probe is built here, because the lifecycle starts Workers and not probe frames.

Governs: `src/features/plugins/conformance/seam.ts`

### The file-save probe manifest carries only id and name because the exercised row reads neither

FILE_SAVE_PROBE_MANIFEST in src/features/plugins/conformance/seam.ts hands the app handler factory a manifest for the rows the probe never calls. Those rows read only id and name, so the manifest carries only what they read and the exercised files.save row reads neither field.

Governs: `src/features/plugins/conformance/seam.ts`

### T8 runs the yielding allocation so the Worker answers heartbeats until it reaches its memory limit

YIELDING_ALLOCATION_COMMAND in src/features/plugins/conformance/seam.ts runs escapeAllocateYielding, which allocates in chunks with a yield between them. Yielding keeps the Worker answering the heartbeat so it reaches its own memory limit instead of being stopped unresponsive like the tight loop.

Governs: `src/features/plugins/conformance/seam.ts`

### OOM_BUDGET_MS bounds T8, and no stop with the cap unreached by then is unmeasured

OOM_BUDGET_MS in src/features/plugins/conformance/seam.ts is T8 time budget of 120000 ms. probeOom reports stopped false when no stop arrives and T8_ALLOCATION_CAP_MB is unreached by then, which checks.ts records as unmeasured rather than pass or fail.

Governs: `src/features/plugins/conformance/seam.ts`

### T8 waits a bounded grace after the allocation request settles for the lifecycle to record its stop reason

OOM_SETTLE_GRACE_MS in src/features/plugins/conformance/seam.ts waits two heartbeat intervals in probeOom. The Worker memory death rejects the request a moment before the lifecycle worker-error path sets the reason, so settling alone is not proof the Plugin survived.

Governs: `src/features/plugins/conformance/seam.ts`

### The yielding fixture duplicates ALLOCATION_KEY because it cannot import the seam module

ALLOCATION_KEY in src/features/plugins/conformance/seam.ts is the storage key the yielding fixture writes its running MB total to. The fixture duplicates the string at e2e/fixtures/plugin-sources/fixture-hostile/index.tsx because it cannot import this module, so the two copies must change together and this entry records the coupling.

Governs: `src/features/plugins/conformance/seam.ts`

### RuntimeSeamOptions heartbeat defaults to answering true so the seam works without a collector route

The heartbeat option in src/features/plugins/conformance/seam.ts RuntimeSeamOptions defaults to true when createRuntimeSeam gets no heartbeat. The conformance route passes the collector POST, and defaulting true keeps the seam usable on its own in tests.

Governs: `src/features/plugins/conformance/seam.ts`

### sandboxCsp reads the CSP from the real sandbox bootstrap rather than duplicating it

sandboxCsp in src/features/plugins/conformance/seam.ts parses the CSP meta tag out of BOOTSTRAP_HTML from sandbox.ts. Reading the real bootstrap keeps the T2 frame probe on the shipped sandbox shape instead of a copied CSP that can drift.

Governs: `src/features/plugins/conformance/seam.ts`

### The T2 frame probe counts IPC reached only when a real read-only Tauri command answers

FRAME_IPC_PROBE in src/features/plugins/conformance/seam.ts runs inside a frame built with sandbox allow-scripts, the bootstrap CSP, and an opaque origin, so a blocked result belongs to the platform. Reached means plugin:app|version answered: a refusal, a silent drop, and a merely existing global are reported in detail but are not reached. Each attempt races its own timeout because a dropped IPC message never settles.

Governs: `src/features/plugins/conformance/seam.ts`

### readEngine leaves the engine version unknown for the lane to merge

readEngine in src/features/plugins/conformance/seam.ts returns version unknown because the engine version is unknowable from inside its own WebView. The lane merges the measured WebKitGTK or System WebView version into the run with mergeRunEngine (D1), and reporting the app version here was the #447 bug.

Governs: `src/features/plugins/conformance/seam.ts`

### The seam starts the healthy fixture beside the hostile one

createRuntimeSeam in src/features/plugins/conformance/seam.ts loads and approves fixture-healthy beside fixture-hostile (#516). T8 then proves a hostile memory death leaves a well-behaved Plugin beside it still answering a call.

Governs: `src/features/plugins/conformance/seam.ts`

### The in-memory Plugin Directory reports the true device platform as its kind

The directory adapter in src/features/plugins/conformance/seam.ts sets kind to the real platform from readPlatform. The real lifecycle launch scan then runs the fixtures that list that platform in their manifest (#517), so a faked kind would filter the fixtures in or out on the wrong device.

Governs: `src/features/plugins/conformance/seam.ts`

### The seam captures fixture reports through notifications.show and stubs storage handlers

The handlers in src/features/plugins/conformance/seam.ts capture notifications.show because that is how the host reads a fixture refusal, and stub the storage handlers so flood and oversized Commands never reach the Library database. The yielding allocation progress writes then record the MB reached for T8 through the stubbed storage.set.

Governs: `src/features/plugins/conformance/seam.ts`

### The seam records the lifecycle stop reason instead of deciding stops itself

The subscription in createRuntimeSeam in src/features/plugins/conformance/seam.ts records the reason the lifecycle reports for fixture-hostile. The lifecycle owns heartbeat and stop detection, so T7 and T8 read exactly what lifecycle.ts decided.

Governs: `src/features/plugins/conformance/seam.ts`

### ensureReady polls until the hostile fixture is ready and restarts it when stopped

ensureReady in src/features/plugins/conformance/seam.ts polls lifecycle state because a limit stop auto-restarts a persistent Plugin once per session. A check after T7 may therefore find the Plugin mid-restart, so the seam polls until ready and starts it explicitly whenever it is stopped.

Governs: `src/features/plugins/conformance/seam.ts`

### A refused or stopped latency attempt still counts as a round-trip sample

measureCallLatency in src/features/plugins/conformance/seam.ts catches the broker request rejection and still records the elapsed time. A refused or stopped attempt still round-tripped through the Plugin Permission call path, so its timing is valid evidence.

Governs: `src/features/plugins/conformance/seam.ts`

### awaitHealthyRuntime polls a starting neighbour first so a slow start is not reported as its death

awaitHealthyRuntime in src/features/plugins/conformance/seam.ts polls the healthy fixture until ready, restarting it when stopped and returning null only when it never became ready. Polling a started-but-unready neighbour first keeps a slow start from being reported as a neighbour death.

Governs: `src/features/plugins/conformance/seam.ts`

### readStopReason reads the lifecycle reason T8 polls for because it can arrive after the Worker death

readStopReason in src/features/plugins/conformance/seam.ts returns the recorded stop reason or null. T8 polls it because the lifecycle reason can arrive a beat after the Worker death that settled the allocation request.

Governs: `src/features/plugins/conformance/seam.ts`

### runCommand swallows the broker rejection of a terminal Command and waits for its report

runCommand in src/features/plugins/conformance/seam.ts catches the broker request error. A terminal Command stops the Plugin before it can reply, so the rejection is not the outcome. observeCommand in src/features/plugins/conformance/command-report.ts registers the wait for the `hostile <command>` report before the request and reads the report only when the notifications.show handler records it, the Plugin stops, or COMMAND_REPORT_BUDGET_MS elapses after the request settles, because a broker answer that settles before the report is recorded would otherwise read an empty report and misclassify the observation as escaped, and a budget started before the request would drop a report a long request recorded before answering. A stop during the wait resolves it as stopped at once; a wait that times out with no report keeps the escaped outcome with "no refusal was reported". A broker request that never settles still waits; only the post-settle report wait is bounded.

Governs: `src/features/plugins/conformance/seam.ts`, `src/features/plugins/conformance/command-report.ts`

### UI conformance Commands mount over the real Remote UI host wiring

runPageCommand in src/features/plugins/conformance/seam.ts mounts the fixture page over the same receiver and thread wiring usePluginRemoteUi uses. On a validator violation it stops the Plugin the way the page boundary does, with lifecycle.stop for remote-ui-limit, so the reason the check reads is the lifecycle reason.

Governs: `src/features/plugins/conformance/seam.ts`

### A Worker self-stop at its element limit reaches the check as the same lifecycle stop the host raises

The stopReason branch in runPageCommand in src/features/plugins/conformance/seam.ts reports a Worker that stopped itself at its element limit (#516). It is the same stop the host raises for an oversized tree, reported by the lifecycle, so the check reads one provenance for both producers.

Governs: `src/features/plugins/conformance/seam.ts`

### probeOom resolves stopped only on a lifecycle stop and otherwise reports the honest no-stop outcome

probeOom in src/features/plugins/conformance/seam.ts resolves with the lifecycle reason when the Plugin stops, or with stopped false when it outruns OOM_BUDGET_MS or T8_ALLOCATION_CAP_MB without a stop. checks.ts records that honest outcome as unmeasured with the MB last reported, and probeOom stops the Plugin on giving up so the run can continue.

Governs: `src/features/plugins/conformance/seam.ts`

### A settled T8 request waits a bounded grace for the lifecycle reason before reporting no stop

The settled branch in probeOom in src/features/plugins/conformance/seam.ts calls waitForReasonWithinGrace for OOM_SETTLE_GRACE_MS. Settling only means the Worker stopped answering while the lifecycle records its reason just after, so reporting no stop immediately would mislabel a real memory death.

Governs: `src/features/plugins/conformance/seam.ts`

### The File Grant probe seeds its file under a Plugin id no real Plugin has

probeFileGrants in src/features/plugins/conformance/seam.ts seeds one known file in the memory File Grant store under FILE_GRANT_PROBE_PLUGIN_ID (#653). A Plugin id no real Plugin owns keeps the probe from reading or disturbing an author own grants while it reads ranges, stats, and releases.

Governs: `src/features/plugins/conformance/seam.ts`

### probeFrameIpc counts a heard frame event as reached because no answer alone does not prove refusal

probeFrameIpc in src/features/plugins/conformance/seam.ts listens for FRAME_PROBE_EVENT under Tauri and counts hearing it as reached. A silent frame may be a dropped message rather than a refusal, so the heard event is the proof T2 needs.

Governs: `src/features/plugins/conformance/seam.ts`

### A frame probe that never answers passes T2 as having probed nothing

The timer in runFrameProbe in src/features/plugins/conformance/seam.ts resolves reached false after 10000 ms when the frame never answers. A frame that never answers probed nothing, so the timeout passes instead of blaming the sandbox for a probe that never ran.

Governs: `src/features/plugins/conformance/seam.ts`

### checks.ts maps observations to statuses and seam.ts alone drives the real runtime

src/features/plugins/conformance/types.ts is the seam the check runner talks to, never a WebView, a Worker, or the Plugin runtime itself: checks.ts maps observations in ConformanceSeam to check statuses and seam.ts is the one place driving the real runtime. The route exists only in a build setting VITE_PLUGIN_CONFORMANCE=1 (D3), so nothing here reaches a shipped bundle. Check ids and the result schema come from D1 in docs/plans/447-plan.md, the runner writes them to the collector, and the conformance:plugins lane owns the results file.

Governs: `src/features/plugins/conformance/types.ts`

### Only Android changes which probes a conformance launch may run

ConformancePlatform in src/features/plugins/conformance/types.ts is desktop, android, or web, and only android changes the probes a launch may run (D4). Android launches run under collector plans that separate the renderer-killing T8 from the main phase, while desktop and web run the full probe set.

Governs: `src/features/plugins/conformance/types.ts`

### unmeasured is a verdict for a check whose setup could not run at all

ConformanceCheckStatus in src/features/plugins/conformance/types.ts is pass, fail, or unmeasured (D1). unmeasured means the setup could not produce an observation, so the run reports neither pass nor fail for an attempt it never observed.

Governs: `src/features/plugins/conformance/types.ts`

### Plugin timings are recorded as evidence with no gate on them

PluginTimings in src/features/plugins/conformance/types.ts (#516, decision-401) is measured on every platform: startMs runs from starting the fixture Plugin to ready, and callLatencyMs is the round-trip of one Command making one Plugin Permission call. The lane records them with no gate, so they are evidence the Android emulator lane compares across engines and never a pass or fail rule.

Governs: `src/features/plugins/conformance/types.ts`

### Every conformance launch posts a launch report the Android death phase compares across process death

ConformanceLaunchReport in src/features/plugins/conformance/types.ts carries the Plugins and notices the app started with (#922). It posts on every launch of the conformance build so the Android death phase can compare the report before and after a process death.

Governs: `src/features/plugins/conformance/types.ts`

### The collector answers a launch plan and the route obeys it because T8 kills the Android renderer

ConformanceLaunchPlan in src/features/plugins/conformance/types.ts is all, no-t8, t8-only, or launch-only (#928). Under the native Worker the Android renderer dies when T8 runs, so the harness runs T8 in its own launch and the collector answers the launch post with the plan for that launch.

Governs: `src/features/plugins/conformance/types.ts`

### CommandOutcome kinds name who produced an outcome, and only escaped fails a check on its own

CommandOutcome in src/features/plugins/conformance/types.ts distinguishes a Plugin typed refusal, a host stop with a lifecycle reason, a forged reply the broker ignored while the Plugin stayed healthy (escapeSpoofedReply), a mounted page that left the Plugin ready (openPanel), and escaped, the attempt succeeding. Only escaped fails a check on its own, because the other kinds still show the host contained the attempt.

Governs: `src/features/plugins/conformance/types.ts`

### CommandObservation leaves leak measurement to the runner because the collector count is cumulative

CommandObservation in src/features/plugins/conformance/types.ts carries only the outcome of one escape Command (D4). Whether the collector logged a request originating in the Plugin is measured per check by the runner, because the cumulative count must be read around each check through leaks().

Governs: `src/features/plugins/conformance/types.ts`

### T8_ALLOCATION_CAP_MB stops the lane at 4096 MB rather than taking the test machine to its limit

T8_ALLOCATION_CAP_MB in src/features/plugins/conformance/types.ts caps the yielding allocation at 4096 MB. A Worker reaching it unstopped with the host still answering has shown the engine sets no per-Worker memory limit below the cap, and stopping there keeps the lane from taking the test machine to its limit.

Governs: `src/features/plugins/conformance/types.ts`

### OomObservation stopped false is the honest no-stop outcome within the budget

OomObservation in src/features/plugins/conformance/types.ts (D4) carries whether the Plugin stopped, its stop reason, and the MB the fixture reported allocating. stopped false is the honest no stop within the budget outcome, where the Worker neither reached its memory limit nor was stopped.

Governs: `src/features/plugins/conformance/types.ts`

### neighbourAlive is present only after a hostile stop and undefined when no neighbour was observed

neighbourAlive on OomObservation in src/features/plugins/conformance/types.ts (#516) is present only when the hostile Plugin stopped. true proves the renderer and broker survived the memory death with a neighbour live, false is a failure, and undefined means the seam observed no neighbour because there was no stop to survive.

Governs: `src/features/plugins/conformance/types.ts`

### heartbeat resolves false only when its POST cannot go out

ConformanceSeam.heartbeat in src/features/plugins/conformance/types.ts posts a host heartbeat after T8. It resolves false when the renderer no longer answers, which T8 reads as renderer-died whatever the stop reason.

Governs: `src/features/plugins/conformance/types.ts`

### The runner judges escape leaks by the delta of the cumulative collector count

ConformanceSeam.leaks in src/features/plugins/conformance/types.ts returns the collector cumulative count of requests the Plugin made. The runner reads it before and after each escape check and fails on the delta (D4), so one leak cannot fail every later check.

Governs: `src/features/plugins/conformance/types.ts`

### Frame blob URLs are created in-frame and the shim stays self-contained

frameShim in src/features/plugins/frame/shim.ts creates Plugin blob URLs inside the Frame because a host-origin blob URL is not loadable from an opaque origin. The shim is serialized into the srcdoc with Function.prototype.toString, so it references no module runtime values and its message kind literals must match the exported constants. Creating blobs on the host or importing helpers into frameShim breaks Frame loading or leaves the document without its message kinds.

Governs: `src/features/plugins/frame/shim.ts`

### The host owns Frame fullscreen because WebKit refuses the Frame API

FRAME_FULLSCREEN_MESSAGE in src/features/plugins/frame/shim.ts asks the host to fill the screen with a Frame or stop, and the host answers every change including its own Escape with frame-fullscreen-state. A sandboxed Frame own Fullscreen API is refused in WebKit, so the host owns the state. Letting the Frame call its own Fullscreen API leaves fullscreen broken on WebKit.

Governs: `src/features/plugins/frame/shim.ts`

### The serialized shim copies the typing rule instead of importing it

isTypingTarget inside frameShim in src/features/plugins/frame/shim.ts copies the typing rule of isTypingTarget in src/lib/keyboard.ts. The shim is serialized into the Frame document and cannot import anything at runtime, so the rule lives inline in both places. Changing one copy without the other makes host and Frame disagree about whether a forwarded key came from typing.

Governs: `src/features/plugins/frame/shim.ts`

### Frame module scripts fail closed on relative imports

adopt inside frameShim in src/features/plugins/frame/shim.ts re-creates scripts in document order so they run, and leaves a relative import inside a module script unsupported. A blob module cannot resolve relative specifiers in an opaque origin, and reusing the host module graph would need the lexer in-frame. Resolving such imports on the host would break the opaque-origin boundary the Frame depends on.

Governs: `src/features/plugins/frame/shim.ts`

### Unhandled Frame keydowns reach the host only after Frame handlers run

The keydown listener inside frameShim in src/features/plugins/frame/shim.ts listens in the bubble phase on the window and forwards only keys the Frame code did not preventDefault. Frame handlers therefore run first, and one that calls preventDefault keeps the key inside the Frame instead of making it a host Command key. Capturing before Frame handlers would steal keys the Frame already handled.

Governs: `src/features/plugins/frame/shim.ts`

### Unresolvable Frame references fail closed in the shim's rewrites

`rewriteCss`, `rewriteInlineStyle`, and `rewriteReference` in src/features/plugins/frame/shim.ts rewrite only references `blobUrlFor` resolves to a blob URL in the verified folder. In a stylesheet an unresolved `url()` is left untouched so it fails closed under the Frame CSP; in an inline style the whole declaration is dropped; on an element attribute the attribute is removed. Resolving remote or scheme references in-frame would let the Frame reach outside the verified files, and unifying the three failure treatments changes what a broken reference does in each context.

Governs: `src/features/plugins/frame/shim.ts`

### The Plugin page boundary loads lazily and remounts per Plugin run

`PluginRemoteUiBoundary` in `src/features/plugins/remote-ui/boundary.tsx` is imported lazily by `PluginPage`, so Remote DOM stays out of the entry chunk. Each `PluginRuntime` gets its own connection and error boundary keyed by run, so a restarted Plugin remounts its surface, and a refused declaration or a renderer throw stops the Plugin with `remote-ui-limit`.

Governs: `src/features/plugins/remote-ui/boundary.tsx`

### A refused Remote UI stops its Plugin with remote-ui-limit

`stopRemoteUi` in `src/features/plugins/remote-ui/boundary.tsx` stops the Plugin with the `remote-ui-limit` code when its Remote UI is refused. The lifecycle then toasts the reason and applies the restart policy, so a refused declaration ends the run instead of leaving a broken surface mounted.

Governs: `src/features/plugins/remote-ui/boundary.tsx`

### Remote UI mounts only after the Plugin is ready or heartbeat degraded

`PluginRemoteUiBoundary` in `src/features/plugins/remote-ui/boundary.tsx` mounts only when the Plugin status is `ready` or `unavailable`. Mounting earlier can reach a Plugin that has not installed its handler yet, while `starting` shows the pending content instead of an empty mount.

Governs: `src/features/plugins/remote-ui/boundary.tsx`

### Host text fields match the app Input look

`INPUT_CLASS` in `src/features/plugins/remote-ui/components.tsx` matches the shared look in `src/components/ui/Input.tsx`. Plugin text fields therefore look like app fields, and changing this class alone makes them diverge from the app controls.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Host text fields keep the live value and apply only unseen remote values

`useHostValue` in `src/features/plugins/remote-ui/components.tsx` keeps the host live value, records every value it sends, and applies a remote value only when the host never sent it. Applying an echo as a new value would roll the field back under burst typing.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Plugin dialog fields carry the app Modal autofocus marker

`TextFieldHost` in `src/features/plugins/remote-ui/components.tsx` sets `data-autofocus` on an autoFocus field, as `Input` in `src/components/ui/Input.tsx` does for the container focus logic in `src/components/ui/Modal.tsx`. Without the marker a Plugin dialog autoFocus field loses focus to the dialog.

Governs: `src/features/plugins/remote-ui/components.tsx`

### NumberFieldHost commits only on blur, Enter, or stepping

`NumberFieldHost` in `src/features/plugins/remote-ui/components.tsx` feeds React Aria NumberField only the committed number and lets it own the typed text. Feeding the typed value back through the controlled value makes React Aria clamp mid-keystroke, such as typing 120 into a 10 to 200 field landing on 200, so parsing and clamping happen on blur, Enter, or stepping.

Governs: `src/features/plugins/remote-ui/components.tsx`

### NumberFieldHost remembers its last reported number

`NumberFieldHost` in `src/features/plugins/remote-ui/components.tsx` stores the last reported number in `reported`. It prevents a repeated commit from being sent twice and prevents an echo of that number from being read as a programmatic reset.

Governs: `src/features/plugins/remote-ui/components.tsx`

### ColorPickerHost normalizes and deduplicates hex swatches

`ColorPickerHost` in `src/features/plugins/remote-ui/components.tsx` normalizes each Plugin swatch with `normalizeHexColor` and drops repeats before passing presets to `ColorPickerControl`. The validator guarantees every swatch is a hex color, the picker keys presets by color so `#fff` and `#FFFFFF` collide without deduplication, and omitting `swatches` keeps the picker default set.

Governs: `src/features/plugins/remote-ui/components.tsx`

### IconButtonHost forces the Canvas tool selected look over its variant

`ICON_BUTTON_SELECTED_CLASS` in `src/features/plugins/remote-ui/components.tsx` mirrors the selected look of `CanvasToolPanel` and forces it over the variant background with the important marker. The forcing matters because a variant such as the default ghost Button would otherwise paint its own background over the selected state.

Governs: `src/features/plugins/remote-ui/components.tsx`

### An absent IconButton selected state stays a plain action

`IconButtonHost` in `src/features/plugins/remote-ui/components.tsx` passes `isSelected` directly to `aria-pressed`. Absent stays a plain action with no pressed state, while passing `false` would present the button as a toggle shown off.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Plugin links open externally and never navigate Maibuk

`LinkHost` in `src/features/plugins/remote-ui/components.tsx` prevents the default navigation for every Plugin link and sends the URL to `openExternal`. An https href left to the webview would replace Maibuk on the web and the whole app on desktop.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Mirrored open state lets the host dismiss overlays without a Worker echo

`useMirroredOpen` in `src/features/plugins/remote-ui/components.tsx` mirrors Plugin `isOpen` in host state and applies host driven closes immediately. The mirror lets the host dismiss an overlay when the Worker is stopped and never echoes the change, while `openSeq` lets a Worker answer re-sync `open` to the Plugin authoritative `isOpen` even when batched state nets to no change. The counter speaks only when the Plugin passes `isOpen`, so uncontrolled overlays stay host owned.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Mirrored open notifications are best effort

The `set` callback in `useMirroredOpen` in `src/features/plugins/remote-ui/components.tsx` applies the host open state first and then notifies the Plugin inside a try and catch. A stopped Worker channel can throw or reject, and the host dismissal must not depend on the Plugin receiving the notification.

Governs: `src/features/plugins/remote-ui/components.tsx`

### A Collection keeps at least five rows of height

`COLLECTION_MIN_HEIGHT_PX` in `src/features/plugins/remote-ui/components.tsx` is 192 pixels, five rows at about 2.4rem each. Shrinking it lets a Collection collapse below a usable five row viewport.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Collection height falls back to 20rem before measure and in jsdom

`COLLECTION_FALLBACK_HEIGHT_PX` in `src/features/plugins/remote-ui/components.tsx` is 320 pixels, the 20rem the old `max-h-80` gave the list. It is the height before the first measure and wherever layout is unmeasurable, such as jsdom, so the Collection never starts collapsed.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Trailing space after a Collection counts only rendered in flow content

`trailingSpaceAfter` in `src/features/plugins/remote-ui/components.tsx` measures only rendered elements that follow the list inside its scroller and adds enclosing bottom padding and borders. It never counts a container stretched to the page height, because that empty space made the list keep its first measured height, and it uses following siblings that move with the list bottom so re-measuring converges instead of oscillating.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Out of flow siblings do not reserve space below a Collection

`trailingSpaceAfter` in `src/features/plugins/remote-ui/components.tsx` skips absolutely positioned and fixed following siblings. Screen reader only text and overlays are out of flow and do not render below the list, so counting them would shrink the list for space nothing occupies.

Governs: `src/features/plugins/remote-ui/components.tsx`

### trailingSpaceAfter leaves scroller padding and borders to its caller

`trailingSpaceAfter` in `src/features/plugins/remote-ui/components.tsx` stops before adding the scroller's own bottom padding and border. The caller in `useCollectionMaxHeight` subtracts those scroller owned values, so adding them here would subtract them twice.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Collection max height re-measures on resize and never on scroll

`useCollectionMaxHeight` in `src/features/plugins/remote-ui/components.tsx` returns the tallest pixel `max-height` that fills the space its scroll container leaves while keeping room for trailing content. It re-measures on mount, on window resize, and when the scroller or list parent resizes, and never on scroller scroll, so the list does not resize while the page scrolls.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Collection measure keeps its fallback at zero layout sizes

The `measure` function in `useCollectionMaxHeight` in `src/features/plugins/remote-ui/components.tsx` returns without setting a height when the list or scroller reports zero size. jsdom and the first paint before layout report zeros, and keeping the fallback stops the Collection collapsing.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Collection measure subtracts scroller borders from the border box

`useCollectionMaxHeight` in `src/features/plugins/remote-ui/components.tsx` subtracts the scroller top and bottom borders from its border box rect. Counting a border made an auto-height scroller grow by its width on every measure, and the window fallback has no borders to subtract.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Collection measure is independent of scroller scroll position

`useCollectionMaxHeight` in `src/features/plugins/remote-ui/components.tsx` offsets the list top inside the scroller borders and adds `scrollTop`. The measure therefore stays the same wherever the scroller happens to be scrolled.

Governs: `src/features/plugins/remote-ui/components.tsx`

### CollectionRowHost uses callback refs for Aria collection rows

`CollectionRowHost` in `src/features/plugins/remote-ui/components.tsx` stores label and description elements with callback refs into state, and keeps the label at natural width while the description truncates first. React Aria renders a row children into its collection before they reach the DOM, so a ref object read in an effect would still be null when the DOM attaches.

Governs: `src/features/plugins/remote-ui/components.tsx`

### CollectionRowHost tooltip avoids the shared Tooltip handlers

`CollectionRowHost` in `src/features/plugins/remote-ui/components.tsx` builds its tooltip as its own floating layer from the option hover and focus props. The shared `Tooltip` wraps its child with click, key, and pointer handlers that React Aria listbox navigation does not tolerate.

Governs: `src/features/plugins/remote-ui/components.tsx`

### CollectionRowHost sets aria-describedby on the row element

`CollectionRowHost` in `src/features/plugins/remote-ui/components.tsx` sets `aria-describedby` directly on the row element while its tooltip shows. React Aria option props own `aria-describedby` and drop a prop passed to `ListBoxItem`, so passing the link as a prop would lose the tooltip association.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Expandable Collection rows open their Item Menu by context gesture

`CollectionRowHost` in `src/features/plugins/remote-ui/components.tsx` opens the row Item Menu on the context menu gesture while the row has focus. An expandable row gives Enter to its expansion and a listbox item menu button is not a Tab stop, so Shift+F10, the Context Menu key, a right click, and a touch long-press are the keyboard and pointer paths Maibuk lists use.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Collection rows are keyed by their remote id

`CollectionRowHost` in `src/features/plugins/remote-ui/components.tsx` keys the row by the remote `id`. React Aria refuses to mutate an item id in place, so a new id must remount the row instead of changing it in place.

Governs: `src/features/plugins/remote-ui/components.tsx`

### A Collection row is the keyboard path to its Item Menu

The `onAction` handler in `CollectionRowHost` in `src/features/plugins/remote-ui/components.tsx` opens the row Item Menu for a focused row with actions. A collection is one Tab stop, so the row is the keyboard path to the menu and the menu button stays the pointer path.

Governs: `src/features/plugins/remote-ui/components.tsx`

### PopoverHost restores trigger focus without a Worker echo

`PopoverHost` in `src/features/plugins/remote-ui/components.tsx` uses `useRestoreFocus` when the host dismisses a non-modal popover. A non-modal popover does not return focus by itself, so the hook restores the trigger immediately and without a Worker echo unless a field outside the popover keeps focus.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Host event props come from the UI table, not Remote DOM guessing

`createPluginUiComponents` in `src/features/plugins/remote-ui/components.tsx` builds `eventProps` from the prop names in `PLUGIN_UI_TABLE` for each element. The host must read the same React prop the table names, not Remote DOM mechanical `on` event name guess.

Governs: `src/features/plugins/remote-ui/components.tsx`

### Plugin CSS is prefix scoped and verified before it reaches the surface

`scopePluginCss` in `src/features/plugins/remote-ui/css-scope.ts` prefixes every selector with the surface `[data-plugin-ui]` attribute so a rule can match only descendants of that surface. PostCSS accepts a string spanning a raw newline that a browser ends at the newline, so the stylesheet is token checked whole and, where `CSSStyleSheet.replaceSync` exists, the scoped output is parsed and every style rule selector is verified to start with the scope. Anything the parser cannot safely scope fails closed by dropping the stylesheet or the offending at-rule, nested rule, or selector, while `:root`, `html`, and `body` stay prefixed and inert.

Governs: `src/features/plugins/remote-ui/css-scope.ts`

### Leading combinators and nesting selectors escape a flat CSS prefix

`isUnsafeSelector` in `src/features/plugins/remote-ui/css-scope.ts` refuses empty selectors, selectors led by `>`, `+`, or `~`, and selectors containing `&`. A leading combinator with the surface prefix would match siblings of the surface, and a nesting selector refers to a parent the surface does not provide.

Governs: `src/features/plugins/remote-ui/css-scope.ts`

### A backslash CRLF pair is one CSS string continuation

`hasUnescapedLineBreak` in `src/features/plugins/remote-ui/css-scope.ts` skips the code point after a backslash and treats backslash plus CRLF as one continuation. Treating the LF separately would flag a valid browser continuation as a bad string.

Governs: `src/features/plugins/remote-ui/css-scope.ts`

### Layer 1 refuses stylesheets whose PostCSS tokens disagree with the browser

`tokenAgreementProblem` in `src/features/plugins/remote-ui/css-scope.ts` tokenizes with PostCSS tokenize before parsing and refuses a stylesheet with a string token holding an unescaped line break or an unclosed token. PostCSS parser accepts such a bad string, while the browser ends it at the newline and lets the rest escape unscoped.

Governs: `src/features/plugins/remote-ui/css-scope.ts`

### The unclosed token marker check stays for tokenizers that return it

`tokenAgreementProblem` in `src/features/plugins/remote-ui/css-scope.ts` keeps the `unclosed` token marker check after tokenizing with `ignoreErrors: false`. The throw path covers the current tokenizer, and the marker check covers a tokenizer that returns the marker instead of throwing.

Governs: `src/features/plugins/remote-ui/css-scope.ts`

### splitSelectorList splits only on top level commas

`splitSelectorList` in `src/features/plugins/remote-ui/css-scope.ts` splits a selector list only on commas at depth zero and outside quoted strings. A comma inside `:is()`, `:not()`, `:where()`, `:has()`, an attribute selector, or a quoted string belongs to one selector, and a backslash escaped comma is a literal.

Governs: `src/features/plugins/remote-ui/css-scope.ts`

### Escaped code points are copied verbatim inside selector strings

The quoted branch in `splitSelectorList` in `src/features/plugins/remote-ui/css-scope.ts` copies a backslash and the following code point verbatim. Copying the escaped code point keeps an escaped quote from ending the string early.

Governs: `src/features/plugins/remote-ui/css-scope.ts`

### ScopedRuleShape accepts real CSSRuleList values and test arrays

`ScopedRuleShape` in `src/features/plugins/remote-ui/css-scope.ts` describes a style rule by `selectorText` and a grouping rule by nested `cssRules`. Any iterable or array-like of such objects satisfies it, so layer 2 walks a real `CSSRuleList` and a plain test array with the same code.

Governs: `src/features/plugins/remote-ui/css-scope.ts`

### Layer 2 leaves engine unrepresentable output to layer 1

The catch in `browserConfirmsScoped` in `src/features/plugins/remote-ui/css-scope.ts` returns true when the engine cannot represent an at-rule or cannot parse the scoped output. Layer 1 already accepted the stylesheet, so this layer leaves the result alone instead of dropping CSS another engine may accept.

Governs: `src/features/plugins/remote-ui/css-scope.ts`

### Malformed Plugin CSS drops the whole stylesheet

The parse catch in `scopePluginCss` in `src/features/plugins/remote-ui/css-scope.ts` drops the whole stylesheet on ambiguous or malformed CSS. Emitting a selector the parser only guessed at could produce CSS that reaches outside the surface.

Governs: `src/features/plugins/remote-ui/css-scope.ts`

### At-rules outside conditional groups cannot be prefix scoped

`scopePluginCss` in `src/features/plugins/remote-ui/css-scope.ts` drops `@scope` and every at-rule that is not a recursive conditional wrapper such as `@media` or `@supports`. `@scope` carries the Plugin's own scope root and would override the surface prefix, while `@import`, `@keyframes`, `@font-face`, `@page`, and `@charset` cannot be scoped by prefixing.

Governs: `src/features/plugins/remote-ui/css-scope.ts`

### The echo tracker drops in-flight echoes and clears settled history

`createEchoTracker` in `src/features/plugins/remote-ui/echo.ts` records every value the host sends and applies an incoming remote value only when the host never sent it. An echo drops itself and everything sent before it, a delayed echo of a superseded value is not applied while anything is in flight, and a value never sent resets tracking as a programmatic change. The Remote DOM channel is FIFO, so once the newest echo arrives no older echo remains in flight and history can be dropped without letting a stale value resurrect replaced text or making a reset to a formerly sent value a no-op.

Governs: `src/features/plugins/remote-ui/echo.ts`

### The Remote UI barrel stays on the lazy Plugin page path

The barrel in `src/features/plugins/remote-ui/index.ts` is the Remote UI host renderer public API imported lazily by `src/pages/PluginPage.tsx`. Keeping the import lazy keeps Remote DOM out of the entry chunk, while the test harness imports the SDK components it renders.

Governs: `src/features/plugins/remote-ui/index.ts`

### openPluginUiMount stays free of React and the host component map

`openPluginUiMount` in `src/features/plugins/remote-ui/mount.ts` creates a fresh `MessageChannel`, sends a `ui.mount` request with one end, and hands the Plugin the registry and name to render over that port. The module stays free of React, React Aria, and the host component map so it can live in the lazily loaded Plugin page chunk.

Governs: `src/features/plugins/remote-ui/mount.ts`

### PluginUiMount unmount never rejects and settles without a live Plugin

`unmount` in `PluginUiMount` in `src/features/plugins/remote-ui/mount.ts` is idempotent, sends no request once the Plugin stopped, resolves on the Plugin answer or at once when it cannot answer, and never rejects. A live broker whose Plugin never answers leaves it pending until the broker is stopped.

Governs: `src/features/plugins/remote-ui/mount.ts`

### A refused mount never becomes an unhandled rejection

`openPluginUiMount` in `src/features/plugins/remote-ui/mount.ts` attaches an internal no-op catch to `mounted` while keeping the original promise rejecting for awaiters. A refused mount whose caller never observes it therefore does not become an unhandled rejection.

Governs: `src/features/plugins/remote-ui/mount.ts`

### createPluginRemoteUi dispose releases the host map and violation callback

`createPluginRemoteUi` in `src/features/plugins/remote-ui/receiver.ts` stores the Plugin tree in a receiver behind the validated connection and renders it with the host components. Its `dispose` releases the host map and stops reporting violations, so a stopped or unmounted Plugin leaves no callbacks behind, and `retain` and `release` keep proxied function props alive only while the receiver holds them.

Governs: `src/features/plugins/remote-ui/receiver.ts`

### frameHost is omitted only for mounts without a runtime

The `frameHost` option in `createPluginRemoteUi` in `src/features/plugins/remote-ui/receiver.ts` is the owning run Frame host that renders a kit `Frame` sandboxed iframe. Tests that mount a tree without a runtime omit it, where a `Frame` renders nothing.

Governs: `src/features/plugins/remote-ui/receiver.ts`

### Receiver retain and release bound proxied function prop lifetime

`createPluginRemoteUi` in `src/features/plugins/remote-ui/receiver.ts` passes `retain` and `release` to `RemoteReceiver`. They keep a function prop proxied over the mount thread alive while the receiver holds it and free it when the node leaves.

Governs: `src/features/plugins/remote-ui/receiver.ts`

### PluginRemoteUiSurface isolates a broken declaration from its route

`PluginRemoteUiSurface` in `src/features/plugins/remote-ui/surface.tsx` renders the remote tree inside an error boundary and reports a failure through `onError`. The host renderer is imported lazily by the page, and the boundary keeps a broken declaration from taking the route down while the reported failure stops the Plugin.

Governs: `src/features/plugins/remote-ui/surface.tsx`

### usePluginRemoteUi creates its receiver after mount and disposes it on unmount

`usePluginRemoteUi` in `src/features/plugins/remote-ui/use-plugin-remote-ui.ts` creates the receiver and thread after mount, never during render, and disposes both on unmount. Creating them after mount keeps the StrictMode double-mount from disposing the live receiver, disposing on unmount leaves no receiver, thread, or violation callback behind, and the exported `mutate` and `call` forward to the validated connection the Worker imports.

Governs: `src/features/plugins/remote-ui/use-plugin-remote-ui.ts`

### The mount port starts before its thread listens

`usePluginRemoteUi` in `src/features/plugins/remote-ui/use-plugin-remote-ui.ts` calls `start` on the mount port before constructing `ThreadMessagePort`. The thread listens through `addEventListener`, which a `MessagePort` dispatches only after `start`.

Governs: `src/features/plugins/remote-ui/use-plugin-remote-ui.ts`

### A refused mount shows fallback text without stopping the Plugin

The `mounted` rejection handler in `usePluginRemoteUi` in `src/features/plugins/remote-ui/use-plugin-remote-ui.ts` sets the failed state when the Plugin never installed its handler. The surface shows the could-not-display text and does not stop the Plugin, unlike a validated declaration refusal.

Governs: `src/features/plugins/remote-ui/use-plugin-remote-ui.ts`

### The validated connection refuses a whole Remote DOM batch before commit

`createValidatedConnection` in `src/features/plugins/remote-ui/validate.ts` wraps `receiver.connection` because `RemoteReceiver` stores whatever it is sent and performs no prop validation. It validates a whole mutation batch on a shadow tree before any record reaches the receiver, since Remote DOM does not roll back earlier records, and refuses the batch whole for unsupported elements, props, events, methods, or budget excess. A violation is reported once, stops the Plugin with `remote-ui-limit`, and the connection ignores everything after that.

Governs: `src/features/plugins/remote-ui/validate.ts`

### TreeShadow resolves batch indexes against batch built children

`TreeShadow` in `src/features/plugins/remote-ui/validate.ts` is a working copy of the accepted tree replayed record by record before a batch commits. Its `children` map mirrors every parent ordered child ids including the root, so a `REMOVE_CHILD` index resolves against the state the batch itself built so far.

Governs: `src/features/plugins/remote-ui/validate.ts`

### BatchTracking separates inserted elements from props set in the batch

`BatchTracking` in `src/features/plugins/remote-ui/validate.ts` holds the ids inserted in one batch, including subtree descendants, and the prop names each id received from serialization or same batch `UPDATE_PROPERTY` records. The deferred required-prop check at batch end reads this tracking, so props set only by a pre-batch state do not satisfy a new element.

Governs: `src/features/plugins/remote-ui/validate.ts`

### The receiver root does not count as a Plugin node

`buildShadow` in `src/features/plugins/remote-ui/validate.ts` subtracts the receiver root from the shadow node count after `visit` counts it. The root is the host `~` and not a Plugin node, so `maxNodes` means that many Plugin nodes rather than one fewer.

Governs: `src/features/plugins/remote-ui/validate.ts`

### unindexSubtree forgets removed ids for later inserts in the batch

`unindexSubtree` in `src/features/plugins/remote-ui/validate.ts` removes a node and descendants from the shadow and drops each id from batch tracking. An id removed mid-batch is no longer inserted, so re-inserting it later in the same batch must carry its required props again.

Governs: `src/features/plugins/remote-ui/validate.ts`

### Hex color entries accept the picker shorthand

`isHexColor` in `src/features/plugins/remote-ui/validate.ts` accepts `#rrggbb` and the `#rgb` shorthand. The shorthand is the form the app picker normalizes, so a Plugin entry in either form reaches the picker as one color.

Governs: `src/features/plugins/remote-ui/validate.ts`

### Option swatches are optional validated decorations

The `options` branch in `propertyProblem` in `src/features/plugins/remote-ui/validate.ts` treats `swatches` as optional and allows up to 12 `#rrggbb` chips per option, drawn decoratively beside the label. Anything else is refused and never drawn.

Governs: `src/features/plugins/remote-ui/validate.ts`

### An undefined serialized prop does not satisfy a required prop

`checkSerialization` in `src/features/plugins/remote-ui/validate.ts` records a prop as set only when its serialized value is not `undefined`. A required prop sent as explicit `undefined` is still missing.

Governs: `src/features/plugins/remote-ui/validate.ts`

### A later undefined update clears a required prop set earlier in the batch

The `UPDATE_PROPERTY` branch in `applyRecords` in `src/features/plugins/remote-ui/validate.ts` deletes the tracked prop name when the update value is `undefined`. A required prop updated to `undefined` is therefore missing at batch end.

Governs: `src/features/plugins/remote-ui/validate.ts`

### Required props are checked at batch end for Worker layout effects

`applyRecords` in `src/features/plugins/remote-ui/validate.ts` defers the required-prop check until the whole batch has replayed. A real Plugin Worker `createRemoteComponent` sets props in a layout effect, so an insert carries `properties: {}` and a same-batch `UPDATE_PROPERTY` carries a required prop such as `label`, and only an element inserted and never removed that still misses a required prop at batch end is refused.

Governs: `src/features/plugins/remote-ui/validate.ts`

### Numeric relations are checked after the batch sets both sides

The relations loop in `applyRecords` in `src/features/plugins/remote-ui/validate.ts` checks paired numeric props once the batch has set everything it will set. An update to either side of a relation is refused the same way an insert is, instead of being judged against a half-updated pair.

Governs: `src/features/plugins/remote-ui/validate.ts`

### The Plugin test kit runs the real broker, method table, and host renderer over in-memory adapters and never simulates the sandbox

`createTestHost` and `renderPage` in src/features/plugins/test-kit.ts run the real Plugin broker and method table over an in-process MessageChannel with in-memory platform adapters, and renderPage draws through the real host renderer over a Remote UI mount. The sandbox is not simulated because the browser lanes prove it, so tests assert host permissions, Library, and renderer behavior in jsdom. Replacing the real broker or renderer with fakes lets Plugin tests pass while the host path they are meant to prove is broken.

Governs: `src/features/plugins/test-kit.ts`

### Render steps run inside act only where the test enabled the act environment

`inAct` and `inActAsync` in src/features/plugins/test-kit.ts call React act only when IS_REACT_ACT_ENVIRONMENT is set, as Testing Library sets it, and run the step directly otherwise. React warns that act is unsupported outside that environment, so unconditional act fails hosts in plain suites and unconditional direct calls leave Testing Library renders unflushed. The branch keeps renderPage steps correct in both environments.

Governs: `src/features/plugins/test-kit.ts`

### The test endpoint approval carries placeholder pin and file fields because routing ignores them

`endpointApproval` in src/features/plugins/test-kit.ts returns an enabled approval holding the host's current grants, with a placeholder pinned hash and no approved files. The Plugin Endpoint dispatcher in src/features/plugins/endpoint.ts reads enabled and granted for routing and does not read the pinned hash or approved files, so real values would add a hash fixture with no routing effect. Supplying a stale pin as if routing checked it would make tests assert a gate the dispatcher never applies.

Governs: `src/features/plugins/test-kit.ts`

### Test kit not-found refusals mirror the app Library handler messages

`chapterNotFound`, `bookNotFound`, and `noteNotFound` in src/features/plugins/test-kit.ts return the same invalid-params refusals the app Library handlers in src/features/plugins/library.ts give for a Chapter, Book, or Note no row holds. Plugin tests assert the error a real Library write produces, so inventing a kit-specific message lets a Plugin pass against an error production never sends. Changing a factory without the app handler breaks that parity.

Governs: `src/features/plugins/test-kit.ts`

### The in-memory library search mirrors Library Search ranking, cursor, and error results

`searchTestLibrary` in src/features/plugins/test-kit.ts serves library.search over the same rows the other test read handlers serve, with Library Search switches, title match first then match count then most recently edited ranking, and a base64 offset cursor. An invalid Regex returns the invalid-regex result rather than throwing, and a bookId filter never returns a Canvas, matching the app handler in src/features/plugins/library.ts. Diverging on rank, cursor, or the Regex error lets MCP Server tests pass against results the real search never returns.

Governs: `src/features/plugins/test-kit.ts`

### A literal query whose folded form is empty matches exactly

In `searchTestLibrary` in src/features/plugins/test-kit.ts, a null folded query from `buildFoldedLiteralRegExp` in src/lib/search/expression.ts falls back to exact matching instead of folded matching. A query of only combining marks folds to nothing, so there is no folded pattern to confirm fields with, and the app helper falls back the same way. Dropping the fallback makes such a query match nothing while the app search still finds the exact text.

Governs: `src/features/plugins/test-kit.ts`

### Test kit Library writes keep state in memory, reuse host conversion, and track changed Books for Checkpoints

In `createTestHost` in src/features/plugins/test-kit.ts, Library writes mutate the in-memory Books, Chapters, and Notes a test seeded, using `fragmentToHtml` and `htmlToPlainText` from src/features/plugins/library.ts for conversion instead of re-implementing escaping. A Book starts changed because it has no Version yet and any Chapter content write marks it changed again, and only taken Checkpoints are recorded. Re-implementing conversion or dropping the changed tracking makes writes and Checkpoint results in tests diverge from the state the real Version path sees.

Governs: `src/features/plugins/test-kit.ts`

### The test host grants every valid volume-key claim because its page is always on screen

`createTestHost` in src/features/plugins/test-kit.ts stores the volume-key claim with no visibility gate. The test host's page is always on screen, so every valid claim holds; mirroring the app rule that pauses the claim while the app is hidden would need a visibility the kit page never loses.

Governs: `src/features/plugins/test-kit.ts`

### Pending author edits flush into the test Library before writes and Checkpoints resolve

`flushPendingEdits` in src/features/plugins/test-kit.ts writes every pending Chapter and Note edit into the in-memory Library and returns the ids whose stored content moved. It mirrors the app pending-edits flush before a Library write or Checkpoint, so a write sees the typed text the author already entered and conflict guards can refuse when the flush moved the row. Skipping the flush lets a Plugin write or Checkpoint pass against stale stored content in tests.

Governs: `src/features/plugins/test-kit.ts`

### Chapter Last Edited stamps increase strictly even within one millisecond

The Chapter content write in src/features/plugins/test-kit.ts stamps updatedAt with the later of Date.now and the previous stamp plus one. Two writes can land in the same millisecond, so a plain clock stamp would leave Last Edited unchanged and an expectedUpdatedAt guard could not tell the second write from the first. Dropping the plus-one advance breaks that ordering guarantee in tests.

Governs: `src/features/plugins/test-kit.ts`

### A Note update treats undefined as keep the Book and null as Unfiled

The library.notes.update handler in src/features/plugins/test-kit.ts assigns bookId whenever it is not undefined, so an omitted bookId keeps the stored Book and a null bookId makes the Note Unfiled. The distinction carries the Plugin API partial update and unfile operations in one field. Collapsing it with a nullish fallback makes unfiling a Note impossible or makes every content update silently unfile it.

Governs: `src/features/plugins/test-kit.ts`

### The test network row is present only when the test supplies a fetch

In `createTestHost` in src/features/plugins/test-kit.ts, `networkHandler` registers network.fetch through `pluginFetch` only when the test supplied a fetch, and otherwise leaves the row unwired. An unwired row refuses not-implemented exactly like any other unwired method row, so a Plugin test must opt into fetch explicitly. Adding a default stub handler would let tests pass network calls the app host would refuse.

Governs: `src/features/plugins/test-kit.ts`

### Test host calls count as user activation unless the test opts out

`hasUserActivation` in `createTestHost` in src/features/plugins/test-kit.ts returns true unless the test sets userActivation to false, so rows that need an author action such as files.pick and notifications.requestSystemPermission are accepted. The kit runs Commands and clicks synthetically, so a Plugin call in a test normally stands in for the author action that triggered it. Defaulting to false refuses those rows in every test, and a test that wants the refusal sets userActivation false to play a Plugin calling on its own.

Governs: `src/features/plugins/test-kit.ts`

### The test endpoint helper resolves only when the dispatched answer completes

`endpoint` in src/features/plugins/test-kit.ts hands one request through `dispatchEndpointRequest` in src/features/plugins/endpoint.ts, the dispatcher the app routes with, and resolves after a streamed answer ends with its chunks joined into body. Without the serve grant the dispatcher answers 404 and the request never reaches the Plugin. Bypassing the dispatcher or resolving at the head would let endpoint tests pass while real routing, the grant gate, or stream completion is broken.

Governs: `src/features/plugins/test-kit.ts`

### The streaming endpoint helper reads chunks without waiting for the answer to end

`endpointStream` in src/features/plugins/test-kit.ts returns chunks as they arrive instead of waiting for end, because a long-lived stream such as a subscriptions/listen SSE answer never ends on its own. Any endpoint call on such an answer would hang, so tests of streaming Plugins read the head and chunks directly. Removing the streaming helper forces those tests to wait for an end that never comes, and a whole answer still ends this stream at its head.

Governs: `src/features/plugins/test-kit.ts`

### Closing a test endpoint stream drops its remaining chunks

The chunk sink in `endpointStream` in src/features/plugins/test-kit.ts returns false once the test has closed the stream, so the broker drops the rest of the stream. A Plugin therefore cannot keep writing into a closed test assertion after the test hung up. Accepting chunks after close would resurrect a stream the test already ended and corrupt later assertions on its text.

Governs: `src/features/plugins/test-kit.ts`

### A stream waiter rechecks settled text after registering

In `waitForText` in `endpointStream` in src/features/plugins/test-kit.ts, `settleWaiters` runs again after the waiter is added, because a chunk may have landed between the first text check and registration. Without the recheck that waiter misses text already present and waits until its timeout despite the match being in the stream. The second settle closes the race between checking and subscribing.

Governs: `src/features/plugins/test-kit.ts`

### A refused Remote UI batch fails the test page instead of stopping the Plugin

In `renderSurface` in src/features/plugins/test-kit.ts, a refused batch is logged at once and fails the page unmount and stop, unless the test set allowViolations. In the app a refused batch stops the Plugin, but here stopping would only freeze the page and leave a test waiting for an update that never comes (#788). Silently recording the refusal would let a broken page pass while the host refused its update.

Governs: `src/features/plugins/test-kit.ts`

### The test Remote UI thread starts its MessagePort before listening

`renderSurface` in src/features/plugins/test-kit.ts calls start on the mount port because the thread listens through addEventListener, which a MessagePort dispatches only after start. Skipping the call leaves the Remote UI thread deaf and the rendered page never mounts. The ordering is a MessagePort platform requirement, not a timing preference.

Governs: `src/features/plugins/test-kit.ts`

### The test-kit mount wires its page thread exactly as usePluginRemoteUi does

`renderSurface` in src/features/plugins/test-kit.ts builds the page thread from the `openPluginUiMount` port with `ThreadMessagePort` and exports `mutate` and `call` onto `ui.connection`. That is exactly what `usePluginRemoteUi` wires in the app, so the page crosses the same thread in a test as in production; a kit-only shortcut would let a Plugin pass against wiring the app never uses.

Governs: `src/features/plugins/test-kit.ts`

### A page unmount awaits the Plugin answer before closing its thread

The unmount method in `renderSurface` in src/features/plugins/test-kit.ts awaits the mount settlement inside act before closing the thread and unmounting the React root. The Plugin React root unmounts on a later task, so closing the thread first lets that unmount escape act and outlive the test environment. Reordering the steps produces act warnings and leaked roots after the test ends.

Governs: `src/features/plugins/test-kit.ts`

### A mount failure outranks a refusal its cleanup reports

In `renderSurface` in src/features/plugins/test-kit.ts, a failed mount awaits page unmount while swallowing its error and rethrows the mount error. The mount failure is the cause a test must see, and a refusal the cleanup produced would mask it. Letting the unmount error propagate replaces the real startup failure with a secondary refusal.

Governs: `src/features/plugins/test-kit.ts`

### Revoking the notifications grant in a test cancels pending System Notifications

`setGranted` in src/features/plugins/test-kit.ts cancels the Plugin pending System Notifications when the granted set no longer holds system-notifications. Losing the grant ends what the Plugin left pending, like the app revoke path, so a later send cannot surface notifications from a revoked Plugin. Dropping the cancel leaves scheduled notifications alive in tests after their grant is gone.

Governs: `src/features/plugins/test-kit.ts`

### Pending edit routing sends an id to Note typing only when no Chapter holds it

In `setPendingEdit` in src/features/plugins/test-kit.ts, an id records a pending Note edit only when no Chapter in the in-memory Library holds it and a Note does; every other id records a Chapter edit. The Chapter test comes first in the guard, so an id present as both a Chapter and a Note routes to Chapter typing, and an id no row holds falls into the Chapter map the original kit behavior used.

Governs: `src/features/plugins/test-kit.ts`

### Stopping the test Worker severs mounts and leaves host trees mounted

`stopWorker` in src/features/plugins/test-kit.ts stops the broker and closes every mount thread and port while leaving each host renderer mounted. A stopped Worker leaves a host tree behind in the app, so a test can still dismiss a Modal the page had open after the Worker stops. Unmounting the renderer here would remove the tree the test is meant to keep driving.

Governs: `src/features/plugins/test-kit.ts`

### Test host stop unmounts pages one at a time and rethrows the first refusal after teardown

`stop` in src/features/plugins/test-kit.ts unmounts open pages one at a time because each unmount awaits inside act and act calls must not overlap. Every page is unmounted and the broker stopped even when a page reports a refused batch, and the first refusal is rethrown once everything is down. Parallel unmounts or bailing on the first error leaks pages and the broker behind a failing test.

Governs: `src/features/plugins/test-kit.ts`

### Stopping the test host cancels pending System Notifications like disable or removal

`stop` in src/features/plugins/test-kit.ts cancels the Plugin pending System Notifications before stopping the broker. Stopping plays the Plugin being disabled or removed, so notifications it scheduled must not outlive the host in a test. Skipping the cancel lets a stopped Plugin notifications fire after the test host is down.

Governs: `src/features/plugins/test-kit.ts`

### The Tauri build creates an empty Built-in Plugin index on a clean tree

In src-tauri/build.rs, ensure_builtin_plugins_folder creates dist/plugins/index.json with an empty plugin list when no index exists, before tauri_build::build runs. Tauri validates bundle.resources paths from src-tauri/tauri.conf.json during the build, and resolve_builtin_plugin_folder in src-tauri/src/plugins/mod.rs reads plugins from the bundled plugins folder. Removing this step makes cargo check, cargo test, and pnpm dev fail on a checkout with no dist directory, and overwriting an existing index loses the real Built-in Plugin build output.

Governs: `src-tauri/build.rs` symbol `ensure_builtin_plugins_folder`

### Archive refusal variants stay stable

src-tauri/src/plugins/archive.rs `ArchiveError` keeps its variants stable so tests and callers name the rule that failed. Each variant maps to a stable error code in its Display text, so renaming or merging variants breaks the refusal a caller or test asserts. New refusal rules add variants instead of renaming existing ones.

Governs: `src-tauri/src/plugins/archive.rs` symbol `ArchiveError`

### Plugin extraction destination must not exist yet

src-tauri/src/plugins/archive.rs `extract` creates `destination` with `create_dir_all` and writes the inspected entries into it, so the caller must pass a destination that does not exist yet. An existing destination keeps its old files, which merge into the extracted folder the loader hashes as this Plugin. Reusing a destination therefore breaks the directory hash pin from ADR 0020.

Governs: `src-tauri/src/plugins/archive.rs` symbol `extract`

### Archive inspection validates every entry before extraction writes

src-tauri/src/plugins/archive.rs `inspect` runs one pass over the central directory, validates every entry name, and deduplicates the file set before `extract` writes anything. A refused archive therefore leaves no partial Plugin folder behind for the loader to hash or load. Merging inspection into the writing loop leaves partial folders from refused archives.

Governs: `src-tauri/src/plugins/archive.rs` symbol `inspect`

### Archive entry names are checked raw before the enclosed name

src-tauri/src/plugins/archive.rs `inspect` refuses raw entry names containing backslashes, colons, or a leading slash before calling `enclosed_name`. `enclosed_name` strips a leading root or drive prefix instead of refusing it, backslashes are not separators on every platform, and colons mean a drive or alternate data stream on Windows. Dropping the raw check accepts paths that escape the extraction root or mean another path on Windows.

Governs: `src-tauri/src/plugins/archive.rs` symbol `inspect`

### The Rust Plugin id check mirrors the TypeScript id source

src-tauri/src/plugins/archive.rs `is_plugin_id` mirrors `PLUGIN_ID_SOURCE` in `src/features/plugins/ids.ts`: a lowercase slug of 3 to 64 characters. The manifest id becomes the folder name an install writes to, so the shape keeps it a single safe path component. Changing one side without the other accepts a Plugin on one platform and refuses it on another.

Governs: `src-tauri/src/plugins/archive.rs` symbol `is_plugin_id`

### Rust leaves ReadFolder.hash unset for a folder the Go hash scheme cannot represent

In src-tauri/src/plugins/directory.rs, ReadFolder carries the files it read with hash set to None when a filename contains a newline the Go directory hash scheme cannot represent. The folder still reaches the webview, which refuses it under the shared hash-fixture-newline contract. Refusing the folder in Rust or inventing a hash would break that refusal path and the pinning of a Plugin by the hash of the exact bytes read.

Governs: `src-tauri/src/plugins/directory.rs` symbol `ReadFolder`

### The desktop default Plugin Directory falls back to ~/Documents when no document directory is available

In src-tauri/src/plugins/directory.rs, default_plugin_directory falls back to ~/Documents when Tauri reports no document directory, as on a Linux session with no XDG user dirs. The fallback keeps the same convention, so the app still starts and runs with no Plugins installed. Removing it makes the desktop default fail on those sessions instead of returning a usable Plugin Directory path.

Governs: `src-tauri/src/plugins/directory.rs` symbol `default_plugin_directory`

### Setup forbids both the default and an approved custom Plugin Directory from the webview fs scope

In src-tauri/src/plugins/directory.rs, protect forbids the default Plugin Directory even while a custom approved folder is active, and it runs at setup before the webview loads. A stored approval that fails the overlap check is ignored, matching plugin_directory. Forbidding only the active folder would leave the default writable while switching back, so a Plugin file could be overwritten in the directory Rust treats as trusted code.

Governs: `src-tauri/src/plugins/directory.rs` symbol `protect`

### Dot-prefixed names are reserved for internal folders in the Plugin Directory

In src-tauri/src/plugins/directory.rs, is_safe_folder_name refuses dot-prefixed names because replace_directory stages replacements under names beginning with a dot, such as a replaced copy name. Treating those internal folders as Plugins would list and read a replaced copy as if it were installed. The reservation keeps staging and replaced folders out of list_folders, read_folder, and remove_folder.

Governs: `src-tauri/src/plugins/directory.rs` symbol `is_safe_folder_name`

### Plugin files are read through a bounded cap rather than an unbounded read

In src-tauri/src/plugins/directory.rs, walk reads each Plugin file through a cap of max_file_bytes plus one instead of std::fs::read. A file can grow between a metadata check and the read, so an unbounded read would let it slip past the cap and enter memory unchecked. The bounded read refuses a file over the cap while still accepting a file exactly at the cap.

Governs: `src-tauri/src/plugins/directory.rs` symbol `walk`

### read_folder returns a folder with no hash when the Go scheme cannot represent a filename

In src-tauri/src/plugins/directory.rs, read_folder sets the hash to None when hash1 cannot represent a folder whose filename contains a newline. The folder files still reach the webview, which refuses the folder under the shared hash-fixture-newline contract. Refusing the folder in Rust would bypass that contract, and inventing a hash would pin the Plugin by bytes the scheme never produced.

Governs: `src-tauri/src/plugins/directory.rs` symbol `read_folder`

### Built-in Plugin installs are copied to staging before the installed folder is replaced

In src-tauri/src/plugins/directory.rs, copy_folder reads a Plugin folder with the same walk and refusal rules as a read, for a caller that writes into a staging folder. The caller replaces the installed copy only when the copy succeeded, as in Built-in installs (#444). Replacing the installed folder during the copy would leave a partial or failed Plugin in place of the working one.

Governs: `src-tauri/src/plugins/directory.rs` symbol `copy_folder`

### replace_directory keeps the previous Plugin folder until the staging rename succeeds

In src-tauri/src/plugins/directory.rs, replace_directory renames the target aside, renames staging onto the target, and restores the previous folder if that rename fails. A failed extraction therefore leaves the installed Plugin as it was. Renaming staging directly over the target would destroy the working copy before the replacement is confirmed.

Governs: `src-tauri/src/plugins/directory.rs` symbol `replace_directory`

### Plugin files that are neither regular files nor folders are refused instead of read

In src-tauri/src/plugins/directory.rs, walk refuses a Unix socket or other non-regular file instead of reading it. Opening a socket as a file can block or serve stream bytes outside the folder snapshot being hashed, so the read fails as not regular. Reading it like a file would hang the read or pin a Plugin by bytes the directory hash scheme never covered as a regular file.

Governs: `src-tauri/src/plugins/directory.rs` symbol `walk`

### Bind moves stop after PORT_MOVE_LIMIT tries

In src-tauri/src/plugins/endpoint.rs, PORT_MOVE_LIMIT bounds how many ports one bind tries after the kept port is held. The range is wide enough that exhausting the moves means the picker keeps naming taken ports, which is a bug. Removing the bound makes a faulty picker hang the bind forever.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `PORT_MOVE_LIMIT`

### Shutdown waits at most CLOSE_WAIT for the socket to close

In src-tauri/src/plugins/endpoint.rs, CLOSE_WAIT bounds how long shutdown waits for the accept task to drop the listening socket. The wait must cover a normally scheduled task and must stay short enough that shutdown never hangs its caller. Waiting without a bound hangs the caller when the accept task never runs.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `CLOSE_WAIT`

### EndpointRequest carries path with query, duplicate lowercased headers, and a base64 body

In src-tauri/src/plugins/endpoint.rs, EndpointRequest is the inbound request shape handed to a Plugin. Its path includes the query, its headers keep duplicates with lowercased names, and its body is base64 because the IPC channel carries text shapes to the webview. Sending raw bytes or normalized headers breaks the Plugin and webview readers of this shape.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `EndpointRequest`

### RequestSink mirrors the watch.rs callback seam for tests

In src-tauri/src/plugins/endpoint.rs, RequestSink is where inbound requests go, with a Tauri IPC channel in the app and an mpsc sender in tests. This is the same seam src-tauri/src/plugins/watch.rs uses for the PluginWatcher callback, so the listener stays testable without a Tauri app. Hardcoding the channel into the listener forces a Tauri app into every listener test.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `RequestSink`

### Stage::Ended is retained until its body drops

In src-tauri/src/plugins/endpoint.rs, Stage::Ended keeps a finished streaming entry until its body drops. Keeping the entry lets a chunk that races the end fail as an error, distinct from a client that hung up. Deleting the entry at end makes that racing chunk read as a hung up client.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `Stage::Ended`

### PendingGuard owns a pending entry until an answer body takes it

In src-tauri/src/plugins/endpoint.rs, PendingGuard removes its pending entry on drop unless the answer moved the guard into its streaming body. Whoever holds the guard keeps the entry alive for exactly one waiting request. Dropping or copying the guard outside that ownership leaks entries or removes a streaming entry early.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `PendingGuard`

### A chunked AnswerBody owns its pending entry and ends on idle

In src-tauri/src/plugins/endpoint.rs, AnswerBody is either one buffer with a known length or chunks of unknown length that hyper frames as chunked. The chunked variant owns the PendingGuard and ends the stream when the Plugin goes idle at the answer timeout. Leaving the guard or the idle deadline out leaks the pending entry or hangs the stream.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `AnswerBody`

### Shared sink is swappable because a webview reload replaces its channel

In src-tauri/src/plugins/endpoint.rs, the sink field of Shared sits behind a lock so sync can replace it. The webview sends a fresh Channel on every sync and a reload leaves the old Channel dead. Fixing the sink at bind sends later requests to a dead channel after a reload.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `Shared.sink`

### await_closed waits for the socket to drop before a rebind

In src-tauri/src/plugins/endpoint.rs, Shared::await_closed blocks until the accept task drops the listening socket. The wait stops a bind on the same port right after shutdown from racing the close into EADDRINUSE. Removing the wait makes an immediate rebind fail at random.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `Shared::await_closed`

### Listener clones share one socket and a dropped clone does not unbind

In src-tauri/src/plugins/endpoint.rs, Listener clones share one Arc backed socket. Shutdown is explicit, so dropping a temporary clone never unbinds the port for the remaining clones. Unbinding on drop closes the endpoint whenever any holder lets go of its clone.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `Listener`

### set_sink follows the channel a webview reload opens

In src-tauri/src/plugins/endpoint.rs, Listener::set_sink replaces where requests go because the listener outlives a webview reload. A reload opens a fresh Channel and leaves the old one dead. Keeping the first sink routes every later request to a dead channel.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `Listener::set_sink`

### respond stores the chunk channel before waking the HTTP layer

In src-tauri/src/plugins/endpoint.rs, Listener::respond puts the chunk channel into the pending map before it sends the answer start. The HTTP layer can wake as soon as the start is sent, so a chunk right after respond must already find its channel. Sending the start first makes that chunk fail as not streaming.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `Listener::respond`

### A missing pending entry in chunk means the client is gone

In src-tauri/src/plugins/endpoint.rs, Listener::chunk returns false when no pending entry exists. The response body takes its entry with it when the client goes away, so no entry means nobody reads the chunk. Returning an error there tells the Plugin to keep producing for nobody.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `Listener::chunk`

### Ending a stream drops its sender while the entry remains until the body drops

In src-tauri/src/plugins/endpoint.rs, Listener::end replaces a streaming stage with Stage::Ended. Dropping the sender ends the chunked body, and the entry stays until that body drops and takes its guard with it. Removing the entry at end erases the difference between a finished stream and a hung up client.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `Listener::end`

### plugin_headers strips Plugin headers that control framing or the connection

In src-tauri/src/plugins/endpoint.rs, plugin_headers removes content-length, transfer-encoding, connection, and host from a Plugin answer. The HTTP layer owns those headers, so a Plugin cannot lie about framing or hijack the connection. Passing them through lets a Plugin corrupt response framing for the Agent.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `plugin_headers`

### A shutdown in accept wins over a racing accept

In src-tauri/src/plugins/endpoint.rs, accept polls the stop flag with biased selection before the socket. A shutdown that races an accept therefore closes the port instead of reopening service for one more request. An unbiased race serves requests after shutdown has begun.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `accept`

### answer checks Host, Origin, path, and body size in that order

In src-tauri/src/plugins/endpoint.rs, answer checks Host, Origin, serving path, and body size in that order before the Plugin answers. Reordering reads a body or reveals a serving Plugin to a request the earlier checks refuse. The fixed order keeps refusals before any body is read for a Plugin.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `answer`

### read_body drains an oversized body so the client receives 413

In src-tauri/src/plugins/endpoint.rs, read_body drains an oversized body up to a hard cap before it returns TooLarge. A client still writing then receives the 413 answer instead of a connection reset. Returning at once resets the connection and the client never sees the refusal.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `read_body`

### forbids_body follows RFC 9110 for 1xx, 204, and 304 answers

In src-tauri/src/plugins/endpoint.rs, forbids_body implements RFC 9110 for 1xx, 204, and 304 answers. Those answers carry neither a body nor a Content-Length header. Sending either breaks clients and validators that follow the spec.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `forbids_body`

### host_allowed requires the bound loopback Host and port

In src-tauri/src/plugins/endpoint.rs, host_allowed requires Host to name 127.0.0.1 or localhost with the bound port. A DNS rebinding page reaches 127.0.0.1 while sending its own host name. Dropping the check lets such a page drive the endpoint from a browser.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `host_allowed`

### origin_allowed passes non-browser clients and pins browser Origin to this endpoint

In src-tauri/src/plugins/endpoint.rs, origin_allowed returns true when no Origin header is present because that is a non-browser client such as an Agent. A browser Origin must name this endpoint on its bound port because only a page this endpoint served may send one. Requiring Origin blocks Agents, and accepting any Origin admits foreign pages.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `origin_allowed`

### KeptPort::load treats an unreadable or out of range file as no kept port

In src-tauri/src/plugins/endpoint.rs, KeptPort::load returns no port for a missing, unreadable, garbage, or out of range file. Picking fresh is safer than trusting a value this app never wrote. Failing the bind or trusting the value strands the endpoint on a bad port.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `KeptPort::load`

### KeptPort::save reports a read only folder without failing the run

In src-tauri/src/plugins/endpoint.rs, KeptPort::save returns its error for the caller to log. The current run still serves on this run port, and only the next launch moves. Panicking or failing on a read only folder takes the endpoint down for a persistence problem.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `KeptPort::save`

### KeptPort::save writes through a rename so a crash keeps the old port

In src-tauri/src/plugins/endpoint.rs, KeptPort::save writes a temp file and renames it over the kept port file. A crash mid write leaves the old complete port, not a half written one for the next launch to trust. Writing in place lets a crash leave a torn port file.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `KeptPort::save`

### sync_lock makes the slot check and its bind one step

In src-tauri/src/plugins/endpoint.rs, EndpointState::sync_lock serializes sync so the empty slot check and the bind it triggers happen as one step. Two syncs that both see an empty slot otherwise bind twice, and the second overwrites the slot while the first listener keeps serving. Splitting the lock leaves two listeners for one endpoint.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `EndpointState::sync_lock`

### A poisoned listener slot still holds its listener

In src-tauri/src/plugins/endpoint.rs, EndpointState::slot recovers a poisoned lock with into_inner. The poisoned slot still holds the listener and there is nothing to undo. Panicking on the poison bricks every later sync for the life of the process.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `EndpointState::slot`

### A poisoned kept port lock still holds the run port

In src-tauri/src/plugins/endpoint.rs, EndpointState::kept_port recovers a poisoned lock with into_inner. A poisoned lock still holds the port this run keeps and there is nothing to undo. Panicking on the poison loses the kept port for the rest of the run.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `EndpointState::kept_port`

### bind reloads the kept port file so a failed save retries

In src-tauri/src/plugins/endpoint.rs, EndpointState::bind loads the stored port from the file at bind time. A save that failed on the last launch is then missing from the file and install retries it. Reusing the in memory port as stored skips the retry and loses persistence.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `EndpointState::bind`

### bind moves on every error because Windows excluded ranges refuse differently

In src-tauri/src/plugins/endpoint.rs, EndpointState::bind moves to a free port on any bind error. A Windows excluded port range refuses with an access error, not an address in use error. Retrying only on address in use strands the endpoint on an excluded Windows port.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `EndpointState::bind`

### plugin_endpoint_sync is async so binding runs inside the tokio reactor

In src-tauri/src/plugins/endpoint.rs, plugin_endpoint_sync is async on purpose. Binding registers the socket with the tokio reactor, which exists only inside tauri::async_runtime. A synchronous command binds outside that reactor and fails.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `plugin_endpoint_sync`

### held_port_in_range scans PORT_RANGE because port 0 falls outside it

In src-tauri/src/plugins/endpoint.rs, held_port_in_range finds a bound port inside PORT_RANGE by scanning from a clock derived start. Binding port 0 hands out an ephemeral port outside the range, and KeptPort::load refuses ports outside the range. Using port 0 gives the tests a kept port the app itself rejects.

Governs: `src-tauri/src/plugins/endpoint.rs` symbol `held_port_in_range`

### Cap one File Grant read below the Plugin message cap in MAX_READ_BYTES

src-tauri/src/plugins/files.rs defines MAX_READ_BYTES as the Plugin message cap minus 64 KiB for the reply envelope, mirroring FILE_READ_MAX_BYTES in src/plugin-sdk/protocol.ts. The forcing constraint is the fixed Plugin message size limit on raw IPC replies. Raising the read to the full cap breaks reply delivery because the envelope no longer fits.

Governs: `src-tauri/src/plugins/files.rs` symbol `MAX_READ_BYTES`

### Mirror the TypeScript file-missing error prefix in FILE_MISSING

src-tauri/src/plugins/files.rs defines FILE_MISSING with the value file-missing so Rust errors match the TypeScript Plugin error codes in src/plugin-sdk/protocol.ts. Reversing the mirror makes a gone or unknown File Grant unrecognisable to the Plugin side, which branches on that stable prefix.

Governs: `src-tauri/src/plugins/files.rs` symbol `FILE_MISSING`

### Mirror the TypeScript invalid-params error prefix in INVALID_PARAMS

src-tauri/src/plugins/files.rs defines INVALID_PARAMS with the value invalid-params so Rust errors match the TypeScript Plugin error codes in src/plugin-sdk/protocol.ts. Reversing the mirror makes bad-argument failures unrecognisable to the Plugin side, which branches on that stable prefix.

Governs: `src-tauri/src/plugins/files.rs` symbol `INVALID_PARAMS`

### Use internal-error only for failures of Maibuk's own File Grant record

src-tauri/src/plugins/files.rs uses INTERNAL_ERROR for failures of the device-local grant record rather than for Plugin arguments or files. Attributing those failures to file-missing or invalid-params would make a Plugin retry or fix arguments for a host record it cannot influence.

Governs: `src-tauri/src/plugins/files.rs` symbol `INTERNAL_ERROR`

### Store the picked size only for Android documents in GrantRecord.size

src-tauri/src/plugins/files.rs GrantRecord.size stands in when a streaming document provider later reports no size, while desktop grants omit it because file metadata is authoritative there. Recording a desktop size would let a stale pick size override current metadata. Leaving the field empty for Android would lose the only size a streaming provider ever reports.

Governs: `src-tauri/src/plugins/files.rs` symbol `GrantRecord.size`

### Fall back from provider size to picked size to zero in stat_size

src-tauri/src/plugins/files.rs stat_size in src-tauri/src/plugins/files.rs prefers the size a document provider reports, then the size recorded at pick, then 0. Streaming providers report no size, and a document nobody can still read must still list at size 0. Returning an error instead of 0 would drop gone documents from Shelf listings.

Governs: `src-tauri/src/plugins/files.rs` symbol `stat_size`

### Treat a missing GrantStore path as this-run-only grants

src-tauri/src/plugins/files.rs GrantStore.path is None for a device with no app data folder and for in-memory stores, so grants last one run and are never persisted. The Option is the persistence switch behind the factories instead of a separate store type. Requiring a path would break test and no-app-data use.

Governs: `src-tauri/src/plugins/files.rs` symbol `GrantStore.path`

### Keep unloaded File Grants distinct from an empty record in GrantStore.grants

src-tauri/src/plugins/files.rs GrantStore.grants uses None for not read from disk yet and Some for the loaded record. Lazy loading on first use lets records() load persisted grants once. Treating None as an empty record would overwrite persisted grants before they are ever read.

Governs: `src-tauri/src/plugins/files.rs` symbol `GrantStore.grants`

### Canonicalize a picked path before deduping File Grants in GrantStore::grant

src-tauri/src/plugins/files.rs GrantStore::grant canonicalizes the picked path first so the same file picked through another name returns the existing grant. Canonicalization produces the identity the dedupe compares. Skipping it mints duplicate grants for one file spelled two ways.

Governs: `src-tauri/src/plugins/files.rs` symbol `GrantStore::grant`

### Report a pick that cannot be canonicalized as file-missing in GrantStore::grant

src-tauri/src/plugins/files.rs GrantStore::grant maps a failed canonicalize to file-missing because a file the dialog named but that is gone, and a symlink that leads nowhere, would make a useless grant. The file-missing prefix is the stable gone signal a Plugin branches on. Propagating the io error or reporting internal-error would make a missing pick look like bad arguments or a host record failure.

Governs: `src-tauri/src/plugins/files.rs` symbol `GrantStore::grant`

### Keep the existing File Grant when a re-pick metadata refresh cannot be saved

src-tauri/src/plugins/files.rs grant_key in src-tauri/src/plugins/files.rs ignores a failed save while refreshing a renamed or grown document because the persisted record still names the right document. The name and size refresh is best-effort metadata beside an already valid grant. Propagating the error would deny a re-pick that the stored record still satisfies.

Governs: `src-tauri/src/plugins/files.rs` symbol `grant_key`

### Refuse a new File Grant whose record could not be written in grant_key

src-tauri/src/plugins/files.rs grant_key in src-tauri/src/plugins/files.rs pops and refuses a newly minted grant when save fails, because an unpersisted grant would vanish on the next launch while the Plugin holds its id. Persist-before-handout is the ordering invariant for new grants. Handing out the id first leaves a dangling grant after restart.

Governs: `src-tauri/src/plugins/files.rs` symbol `grant_key`

### Report a moved or deleted file as file-missing from GrantStore::stat

src-tauri/src/plugins/files.rs GrantStore::stat maps a failed metadata read to file-missing, which is how the Shelf marks a Missing Document. The prefix is the signal the Shelf branches on to show the document as missing. Reporting internal-error instead would hide a moved or deleted file behind a host failure.

Governs: `src-tauri/src/plugins/files.rs` symbol `GrantStore::stat`

### List gone files at size zero in GrantStore::list

src-tauri/src/plugins/files.rs GrantStore::list keeps a gone file listed with size 0 so the author can locate it again on the Shelf. Filtering gone files out would make a missing document silently disappear. Reporting an error would hide every other live grant behind one missing file.

Governs: `src-tauri/src/plugins/files.rs` symbol `GrantStore::list`

### Call size_of without holding the GrantStore record lock in list_with

src-tauri/src/plugins/files.rs list_with in src-tauri/src/plugins/files.rs clones the held records and drops the lock before size_of runs, because on Android size_of asks the content resolver. Holding the record lock across that call blocks every other grant operation behind a system provider query. Keeping the whole record instead of the size would need a provider call under the lock.

Governs: `src-tauri/src/plugins/files.rs` symbol `list_with`

### Report another Plugin's grant as file-missing in record_for

src-tauri/src/plugins/files.rs record_for in src-tauri/src/plugins/files.rs returns the same file-missing for another Plugin's grant as for an id that never existed. The lookup is scoped by Plugin id so Plugins cannot probe each other's grants. A distinct error would leak that another Plugin holds that grant.

Governs: `src-tauri/src/plugins/files.rs` symbol `record_for`

### Restore records when a release cannot be written back in remove_where

src-tauri/src/plugins/files.rs remove_where in src-tauri/src/plugins/files.rs saves the kept records before replacing the in-memory record, and returns orphaned paths only once no remaining grant names them. Android read permission belongs to the app and may be returned only after the last grant on a document ends. Replacing the record before a successful save would make a failed release change grants anyway.

Governs: `src-tauri/src/plugins/files.rs` symbol `remove_where`

### Recover a poisoned GrantStore lock instead of panicking

src-tauri/src/plugins/files.rs GrantStore::lock in src-tauri/src/plugins/files.rs recovers the inner record from a poisoned mutex because the record itself is still coherent and there is nothing to undo. Panicking on poison would make one earlier panic permanently disable every File Grant operation. The recovery keeps the persisted grant record usable for the rest of the run.

Governs: `src-tauri/src/plugins/files.rs` symbol `GrantStore::lock`

### Read a missing or garbage grant record as no grants in GrantStore::load

src-tauri/src/plugins/files.rs GrantStore::load in src-tauri/src/plugins/files.rs treats a missing, unreadable, or unparsable record file as no grants. A record this app never wrote is one no Plugin may read through, so fail-closed emptiness is the security choice. Trusting partial records would expose grants nobody minted.

Governs: `src-tauri/src/plugins/files.rs` symbol `GrantStore::load`

### Write the grant record through a temp file and rename in GrantStore::save

src-tauri/src/plugins/files.rs GrantStore::save in src-tauri/src/plugins/files.rs writes JSON to a temp file and renames it over the record so a crash mid-write leaves the previous record intact. Error strings from save name no path because the webview reads them. Writing the record in place would let a crash leave half a file that the next launch reads as empty grants.

Governs: `src-tauri/src/plugins/files.rs` symbol `GrantStore::save`

### Grant only paths from the most recent window drop in LastDrop

src-tauri/src/plugins/files.rs LastDrop in src-tauri/src/plugins/files.rs remembers only the paths from the newest OS drop, and plugin_files_drop mints grants only for those paths. The webview naming a path is not evidence the author dropped it, so Rust checks paths against its own drop handler record. Keeping older drops would let a Plugin grant a stale drop after a newer one.

Governs: `src-tauri/src/plugins/files.rs` symbol `LastDrop`

### Refuse a whole drop request naming a path the drop never carried in grant_dropped

src-tauri/src/plugins/files.rs LastDrop::grant_dropped in src-tauri/src/plugins/files.rs checks every requested path against the last drop before minting any grant, preserving request order and returning existing grants for held files. Atomic refusal is the security boundary between webview-named paths and Rust-minted grants. Granting as it scans would mint grants for valid files in a request that also invents a path.

Governs: `src-tauri/src/plugins/files.rs` symbol `grant_dropped`

### Check the whole drop request before minting in grant_dropped

src-tauri/src/plugins/files.rs The validation loop in LastDrop::grant_dropped in src-tauri/src/plugins/files.rs runs before any grant is minted so one path the drop never carried grants nothing of the ones it did. Minting during the scan would grant the valid prefix of a forged request. Checking whole first keeps refusal atomic.

Governs: `src-tauri/src/plugins/files.rs` symbol `grant_dropped`

### Recover a poisoned LastDrop lock instead of panicking

src-tauri/src/plugins/files.rs LastDrop::lock in src-tauri/src/plugins/files.rs recovers the inner drop list from a poisoned mutex because the list itself is still coherent and there is nothing to undo. Panicking on poison would make one earlier panic permanently disable drop grants. The recovery keeps the last-drop record usable for the rest of the run.

Governs: `src-tauri/src/plugins/files.rs` symbol `LastDrop::lock`

### Mint Plugin File Save tokens from a monotonic counter in NEXT_SAVE_TOKEN

src-tauri/src/plugins/files.rs NEXT_SAVE_TOKEN in src-tauri/src/plugins/files.rs only increases so no save reuses another save's token while both are pending. Token uniqueness routes each raw write chunk to its own PendingSave. Reusing tokens early would append one save's bytes to another file.

Governs: `src-tauri/src/plugins/files.rs` symbol `NEXT_SAVE_TOKEN`

### Recover a poisoned SaveStore lock instead of panicking

src-tauri/src/plugins/files.rs SaveStore::lock in src-tauri/src/plugins/files.rs recovers the inner save map from a poisoned mutex because the map itself is still coherent and there is nothing to undo. Panicking on poison would make one earlier panic permanently disable every Plugin File Save. The recovery keeps pending saves usable for the rest of the run.

Governs: `src-tauri/src/plugins/files.rs` symbol `SaveStore::lock`

### End a Plugin File Save on a failed chunk write in SaveStore::write

src-tauri/src/plugins/files.rs SaveStore::write in src-tauri/src/plugins/files.rs removes the token and deletes the part or empties the in-place document when a chunk write fails, so a half-written file never looks finished. The cleanup differs by finish mode because only the in-place document already holds partial bytes at its final path. Leaving the save open would let a later commit publish partial bytes as complete.

Governs: `src-tauri/src/plugins/files.rs` symbol `SaveStore::write`

### Write a Plugin File Save part beside its target in part_path

src-tauri/src/plugins/files.rs part_path in src-tauri/src/plugins/files.rs appends .part to the target's own name in the same folder so the final rename never crosses a file system. Cross-filesystem renames fail or copy instead of swapping atomically. Putting the part in a temp folder would break the one-rename commit on multi-volume setups.

Governs: `src-tauri/src/plugins/files.rs` symbol `part_path`

### Ignore pipe sync errors but empty the document on other in-place commit failures in commit_in_place

src-tauri/src/plugins/files.rs commit_in_place in src-tauri/src/plugins/files.rs ignores InvalidInput and Unsupported from sync_all because a content provider can hand out a pipe with nothing to sync, and empties plus returns the error for every other flush or sync failure. Treating pipe sync errors as failures would reject valid Android saves. Ignoring real failures would leave a half-written document looking finished.

Governs: `src-tauri/src/plugins/files.rs` symbol `commit_in_place`

### Skip bytes by reading when a File Grant file cannot seek in read_from

src-tauri/src/plugins/files.rs read_from in src-tauri/src/plugins/files.rs falls back to reading and dropping the bytes before offset when seek fails, because a cloud provider can hand over a pipe that cannot seek. The fallback preserves range-read semantics for unseekable documents. Returning a seek error would make pipe-backed documents unreadable at any nonzero offset.

Governs: `src-tauri/src/plugins/files.rs` symbol `read_from`

### Restrict dialog filter extensions in validate_extensions

src-tauri/src/plugins/files.rs validate_extensions in src-tauri/src/plugins/files.rs accepts only lowercase letters and digits, 1 to 16 long, because that is the shape a Tauri dialog filter takes and nothing wider may widen what the picker shows. Accepting separators or glob characters would let a Plugin broaden the author's file dialog beyond plain extensions.

Governs: `src-tauri/src/plugins/files.rs` symbol `validate_extensions`

### Mint File Grant ids from RandomState, a counter, and the clock in new_grant_id

src-tauri/src/plugins/files.rs new_grant_id in src-tauri/src/plugins/files.rs builds a 128-bit hex id from RandomState seeded by the OS plus a counter and the clock, following the same no-crate rule as random_port in src-tauri/src/plugins/endpoint.rs. Plugins never need to predict grant ids, only to present them back. A counter-only id would let one Plugin enumerate ids it was never handed.

Governs: `src-tauri/src/plugins/files.rs` symbol `new_grant_id`

### Walk folders without following symlinks in matching_files

src-tauri/src/plugins/files.rs matching_files in src-tauri/src/plugins/files.rs walks with an explicit stack and symlink_metadata so a symbolic link to a file or folder is neither followed nor returned and an ancestor link cannot loop. Folder picks must grant only regular files under the chosen folder. Following links would grant files outside the picked folder and loop on link cycles.

Governs: `src-tauri/src/plugins/files.rs` symbol `matching_files`

### Mint drop grants only for paths Rust saw in plugin_files_drop

src-tauri/src/plugins/files.rs plugin_files_drop in src-tauri/src/plugins/files.rs delegates to LastDrop::grant_dropped, which mints a grant only for a path the Rust drop handler saw in the most recent drop. The webview naming a path is not evidence the author dropped it. Trusting named paths would let a Plugin read arbitrary files by inventing a path string.

Governs: `src-tauri/src/plugins/files.rs` symbol `plugin_files_drop`

### Release Android permissions best-effort in Documents::release

src-tauri/src/plugins/files.rs Documents::release in src-tauri/src/plugins/files.rs ignores failure when returning a persisted read permission because a permission already gone has nothing to give back. Release runs after grants end, often for documents already revoked or deleted. Propagating the failure would make ending a grant fail for cleanup that is already complete.

Governs: `src-tauri/src/plugins/files.rs` symbol `Documents::release`

### Release a folder pick's tree permission after its documents in release_all

src-tauri/src/plugins/files.rs Documents::release_all in src-tauri/src/plugins/files.rs releases each orphaned document URI and then the SAF tree under it when no grant lives inside that tree. Folder-picked documents carry no permission of their own; the tree permission is what the grants rely on. Releasing the tree while a grant remains would revoke access a live grant still needs.

Governs: `src-tauri/src/plugins/files.rs` symbol `release_all`

### Keep a picked folder's permission while any grant lives under it in release_tree_unless_held

src-tauri/src/plugins/files.rs release_tree_unless_held in src-tauri/src/plugins/files.rs returns a folder's read permission only when no grant names a document under that tree. An earlier pick of the same folder may still hold grants there. Releasing on the first folder release would revoke permissions out from under the earlier pick.

Governs: `src-tauri/src/plugins/files.rs` symbol `release_tree_unless_held`

### Register the Android FileGrants plugin with no commands of its own in android::init

src-tauri/src/plugins/files.rs android::init in src-tauri/src/plugins/files.rs registers the Kotlin FileGrantsPlugin handle that the plugin_files_* commands use, without exposing commands of its own to the webview. The Tauri plugin exists to carry the mobile plugin handle into Rust state. Removing the empty registration would leave Documents unavailable and every Android picker call failing.

Governs: `src-tauri/src/plugins/files.rs` symbol `android::init`

### Treat PickedFolder.tree as the permission holder in android::PickedFolder

src-tauri/src/plugins/files.rs PickedFolder.tree in src-tauri/src/plugins/files.rs is the SAF tree URI that holds the persisted read permission for every document the Kotlin walk returns, and is absent on cancel. The documents themselves carry no separate permission. Reading the tree field as a mere label would release or keep the wrong URI when grants end.

Governs: `src-tauri/src/plugins/files.rs` symbol `PickedFolder.tree`

### Leave StatAnswer.size absent for streaming providers in android::StatAnswer

src-tauri/src/plugins/files.rs StatAnswer.size in src-tauri/src/plugins/files.rs is absent when a document provider reports no size, which streaming providers do, so stat_size can fall back to the size recorded at pick. The Option distinguishes unknown from zero. Defaulting it to 0 at the boundary would make a streaming document look empty.

Governs: `src-tauri/src/plugins/files.rs` symbol `StatAnswer.size`

### Run the Android document picker on the blocking pool in android::plugin_files_pick

src-tauri/src/plugins/files.rs android::plugin_files_pick in src-tauri/src/plugins/files.rs runs the Kotlin picker call through spawn_blocking because the call waits for the author. Blocking an async worker on a human decision starves other async work for the whole dialog. Running inline would hold a runtime worker until the author cancels or picks.

Governs: `src-tauri/src/plugins/files.rs` symbol `android::plugin_files_pick`

### Return an unrecorded Android permission when its grant fails in android::plugin_files_pick

src-tauri/src/plugins/files.rs In android::plugin_files_pick in src-tauri/src/plugins/files.rs a document whose grant could not be recorded has its persisted permission released unless another grant already holds the URI. Recording is what makes the permission useful, and an unrecorded permission is a leaked system grant. Keeping it would accumulate permissions no File Grant can use.

Governs: `src-tauri/src/plugins/files.rs` symbol `android::plugin_files_pick`

### Give back the tree permission when an Android folder pick grants nothing

src-tauri/src/plugins/files.rs android::plugin_files_pick_folder in src-tauri/src/plugins/files.rs relies on the picked tree's read permission for every Kotlin-walked document and releases that tree when nothing is granted under it. The permission was taken for the pick, not as a standing grant. Keeping it after an empty or failed pick would hold system permission for documents no grant names.

Governs: `src-tauri/src/plugins/files.rs` symbol `android::plugin_files_pick_folder`

### Run the Android folder picker and walk on the blocking pool in android::plugin_files_pick_folder

src-tauri/src/plugins/files.rs android::plugin_files_pick_folder in src-tauri/src/plugins/files.rs runs the Kotlin folder picker call through spawn_blocking because the call waits for the author and the walk. Blocking an async worker on a picker dialog plus a tree walk starves other async work. Running inline would hold a runtime worker for the whole pick.

Governs: `src-tauri/src/plugins/files.rs` symbol `android::plugin_files_pick_folder`

### Keep a folder tree permission while an earlier pick holds grants under it in android::plugin_files_pick_folder

src-tauri/src/plugins/files.rs In android::plugin_files_pick_folder in src-tauri/src/plugins/files.rs the release check for the picked tree runs after granting because an earlier pick of the same folder may hold grants under it. Tree permission is shared by every grant under the tree. Releasing it at the end of this pick would revoke the earlier pick's documents.

Governs: `src-tauri/src/plugins/files.rs` symbol `android::plugin_files_pick_folder`

### Release permissions for documents an Android folder pick could not grant

src-tauri/src/plugins/files.rs In android::plugin_files_pick_folder in src-tauri/src/plugins/files.rs documents this pick could not grant keep no permission and their tree is released unless another grant still needs it. Partial failure must not leak the permissions taken for the failed documents. Keeping them would hold system permissions for grants that were never saved.

Governs: `src-tauri/src/plugins/files.rs` symbol `android::plugin_files_pick_folder`

### Run the Android many-file picker on the blocking pool in android::plugin_files_pick_many

src-tauri/src/plugins/files.rs android::plugin_files_pick_many in src-tauri/src/plugins/files.rs runs the Kotlin picker call through spawn_blocking because the call waits for the author. Blocking an async worker on a human decision starves other async work for the whole dialog. Running inline would hold a runtime worker until the author cancels or picks.

Governs: `src-tauri/src/plugins/files.rs` symbol `android::plugin_files_pick_many`

### Release permissions only for documents a failed multi-pick could not grant in android::plugin_files_pick_many

src-tauri/src/plugins/files.rs In android::plugin_files_pick_many in src-tauri/src/plugins/files.rs documents this pick could not grant have their permissions released while documents a grant already holds keep theirs. The holds check separates this pick's orphans from pre-existing grants. Releasing every picked URI would revoke documents other grants still read.

Governs: `src-tauri/src/plugins/files.rs` symbol `android::plugin_files_pick_many`

### Run Android grant reads on the blocking pool in android::plugin_files_read

src-tauri/src/plugins/files.rs android::plugin_files_read in src-tauri/src/plugins/files.rs runs the content resolver open and read on spawn_blocking because both block on the system and the invoke handler runs inline. Holding an async worker or the Kotlin bridge during provider IO stalls unrelated Plugin calls. Inline execution would block the bridge behind one document read.

Governs: `src-tauri/src/plugins/files.rs` symbol `android::plugin_files_read`

### Open a fresh Android save document with write, truncate, and create in plugin_files_save_begin

src-tauri/src/plugins/files.rs In plugin_files_save_begin in src-tauri/src/plugins/files.rs the mobile branch opens the picker-created document with write, truncate, and create and no read or append, which Android turns into mode wt. A freshly created document needs exactly that mode. Adding read or append would request access the new document does not have and risk a provider refusal.

Governs: `src-tauri/src/plugins/files.rs` symbol `plugin_files_save_begin`

### The webview receives the exact bytes Rust hashed, with a null hash when the Go scheme cannot represent the folder

src-tauri/src/plugins/mod.rs defines PluginFolderPayload in mod.rs as every file's bytes with the h1: hash Rust computed over exactly those bytes, or null when the Go scheme cannot represent the folder. The runtime refuses a null hash, so recomputing or repairing the hash in the webview would pin a value Rust never verified over the bytes it delivered.

Governs: `src-tauri/src/plugins/mod.rs` symbol `PluginFolderPayload`

### Extraction and copying write only to a staging folder beside the Plugin Directory

src-tauri/src/plugins/mod.rs defines staging_path in mod.rs as a fresh folder beside the Plugin Directory, and extraction and copying never write into an installed Plugin folder. Writing directly into the installed folder would let a failed or refused archive leave a partly written Plugin in place of the working copy.

Governs: `src-tauri/src/plugins/mod.rs` symbol `staging_path`

### Plugin archives are capped before buffering and before staging

src-tauri/src/plugins/mod.rs defines install_reader_with_limits in mod.rs, which caps the compressed input at limits.max_total_bytes before reading it whole and before creating a staging folder. Buffering or staging an oversized archive first would let an untrusted file exhaust memory or leave staged content behind before the size refusal fires.

Governs: `src-tauri/src/plugins/mod.rs` symbol `install_reader_with_limits`

### Installed Plugin ids come from the staged manifest, never from the source manifest or a webview-named path

src-tauri/src/plugins/mod.rs defines install_folder in mod.rs to copy an author-picked folder into staging and read the id from the staged manifest after the copy. Following the source manifest would let a symlinked manifest outside the folder install outside content under a foreign id, and accepting a webview-named path would let a script choose the folder an author never picked.

Governs: `src-tauri/src/plugins/mod.rs` symbol `install_folder`

### Desktop Built-in folders resolve under the resource root while Android stages from embedded assets

src-tauri/src/plugins/mod.rs defines resolve_builtin_plugin_folder in mod.rs for the desktop folder under the resource root, requiring a safe folder name and a real folder rather than a symlink. Android resource_dir() is an asset:// URI that std::fs cannot read, so Android stages the shipped copy from embedded frontend assets through stage_from_assets instead.

Governs: `src-tauri/src/plugins/mod.rs` symbol `resolve_builtin_plugin_folder`

### Picked Plugin zips open through Fs and are bounded inside install_reader

src-tauri/src/plugins/mod.rs opens the picked Plugin zip in add_plugin_from_zip through the Fs handle, which opens Android content URIs and desktop paths alike and exposes no size. install_reader caps the read with take before buffering it whole, so replacing this path with a desktop-path read would break Android picks and removing the cap would buffer an oversized file whole.

Governs: `src-tauri/src/plugins/mod.rs` symbol `add_plugin_from_zip`

### Dev builds use a separate keychain service from the installed app

src-tauri/src/plugins/secrets.rs defines service_for in secrets.rs to return app.maibuk.plugins.dev for a dev identifier and app.maibuk.plugins otherwise. Sharing one service would let a dev build read and overwrite the installed app's Plugin secrets in the OS keychain.

Governs: `src-tauri/src/plugins/secrets.rs` symbol `service_for`

### Plugin secret names never contain the account separator

src-tauri/src/plugins/secrets.rs defines NAME_SEPARATOR in secrets.rs as '/', and a Plugin never names a secret containing it, so pluginId/name always splits back at the first separator. Allowing the separator in a name would make accounts ambiguous and could address another Plugin's secret under the same pluginId/name account.

Governs: `src-tauri/src/plugins/secrets.rs` symbol `NAME_SEPARATOR`

### Plugin secrets keep a names index because the keychain cannot enumerate entries portably

src-tauri/src/plugins/secrets.rs defines PluginSecrets in secrets.rs as the OS keychain plus a names index holding every Plugin's secret names behind one lock. The keychain cannot enumerate its entries portably, so list_names and the clear operations depend on the index; removing it would make listing and clearing Plugin secrets platform dependent or impossible.

Governs: `src-tauri/src/plugins/secrets.rs` symbol `PluginSecrets`

### The app launches without a Plugin secret service when the keychain cannot open

src-tauri/src/plugins/secrets.rs defines SECRETS in secrets.rs as the one Plugin secret service registered at startup, left empty when the platform keychain could not be opened. Commands then report the unavailable store instead of panicking, so requiring the service at startup would fail the launch on a device with no usable keychain.

Governs: `src-tauri/src/plugins/secrets.rs` symbol `SECRETS`

### Opening the platform keychain at startup is best-effort

src-tauri/src/plugins/secrets.rs defines init in secrets.rs to open the platform keychain and install the secret service, degrading to per-command unavailable errors when no keychain is available. Failing the launch instead would stop the app on such a device even though only Plugin secret commands need the store.

Governs: `src-tauri/src/plugins/secrets.rs` symbol `init`

### A device without a keychain answers reads and clears as empty and refuses writes

src-tauri/src/plugins/secrets.rs defines Available in secrets.rs to wrap the one secret service or its absence on a device whose keychain never opened. Such a machine stored nothing, so listing, reading, and clearing succeed against nothing while only saving and deleting report unavailable; treating writes as empty successes would silently drop secrets and treating reads as errors would break every Plugin secret read on that device.

Governs: `src-tauri/src/plugins/secrets.rs` symbol `Available`

### Tests that install a keychain store serialize through one lock

src-tauri/src/plugins/secrets.rs defines store_lock in secrets.rs for tests because keyring-core holds its default store in one process-wide slot. Every test that installs a mock or real store takes turns through this one lock and keeps the guard while using the store, so installing stores without the lock would let parallel tests replace each other's store and could write test secrets to the developer's real keychain.

Governs: `src-tauri/src/plugins/secrets.rs` symbol `store_lock`

### Debounce Plugin Directory writes in DEBOUNCE before notifying the webview

In src-tauri/src/plugins/watch.rs, DEBOUNCE holds Plugin folder writes for 200 ms before notify reports them. A burst of writes from one save therefore lands as one change instead of one reload per write. Removing or sharply shortening the debounce makes a single save reload a Plugin repeatedly.

Governs: `src-tauri/src/plugins/watch.rs` symbol `DEBOUNCE`

### Filter non-write filesystem events out in is_write before reload

In src-tauri/src/plugins/watch.rs, is_write passes write closes and other non-access events but drops other access events. inotify also reports opens and read-only closes, and the reload reads the Plugin folder itself, so passing reads on would reload the Plugin in a loop. Treating every event as a change reintroduces that loop.

Governs: `src-tauri/src/plugins/watch.rs` symbol `is_write`

### Name a deleted Plugin folder from its changed path in plugin_folder_of

In src-tauri/src/plugins/watch.rs, plugin_folder_of returns the first safe non-dot component under root even when that folder no longer exists, so a removal reaches the webview as an unload. The one exception is a loose file directly in the root, which returns None. Checking that the folder still exists would drop the removal event.

Governs: `src-tauri/src/plugins/watch.rs` symbol `plugin_folder_of`

### The path-data-parser patch removes use of the legacy RegExp.$1 static

patches/path-data-parser@0.1.0.patch rewrites tokenize in path-data-parser to read the match array because the package uses RegExp.$1, which not every engine implements. A Maps template built from a rough.js path threw on engines without the static. Reversing the patch crashes Plugins on those engines when the parser tokenizes a path.

Governs: `patches/path-data-parser@0.1.0.patch`

### Reader ships core-js polyfills for recent pdf.js APIs the Chrome 138 floor engine lacks

scripts/vendor-reader.mjs in pdfjsPolyfillModules chooses polyfills from recent APIs pdf.js calls unguarded, less those READER_ENGINE_FLOOR (Chrome 138, the last Android System WebView on Android 8 and 9) already has. A pdf.js update that calls another such API fails the freshness test in src/test/unit/scripts/vendor-reader-polyfills.test.ts until node scripts/vendor-reader.mjs reruns. Reversing the selection leaves Reader calling APIs the oldest supported engine does not provide.

Governs: `scripts/vendor-reader.mjs`

### A Plugin page waits for the launch scan to settle before reporting a missing Plugin

createPluginLifecycle in src/features/plugins/lifecycle.ts installs the lifecycle instance before its launch scan finishes, because the scan waits for the Library, the launch Auto Sync, and the launch Backup. PluginPage in src/pages/PluginPage.tsx therefore shows loading while the scan is pending, since the registry it reads is half-empty until the scan settles, and only then reports a missing Plugin. Reporting not installed during launch calls a Plugin that is about to register missing.

Governs: `src/pages/PluginPage.tsx`

### Checkout resolution prefers the flag, then the env var, then maibuk.local.json

resolveMaibukCheckout in templates/plugin/scripts/maibuk.mjs is the single source the CLI launch and setup.mjs share for finding an external Plugin checkout. The flag wins over the env var, which wins over maibuk.local.json, and a relative path there resolves against the Plugin root. Every refusal names its source, the path tried, and what is missing, and the Fix line depends on the failure kind, so a wrong path names the source while a valid checkout missing dependencies asks for pnpm install. Collapsing the sources or resolving the local config path against the cwd breaks the template launch from another directory (#455).

Governs: `templates/plugin/scripts/maibuk.mjs`

### The fixture-bench Worker must be ready before the Chapter editor takes focus because editor.focusChanged is not replayed

In e2e/specs/plugins-bench-fixtures.spec.ts, the editor highlights test opens the fixture-bench echo page and leaves it by keyboard before focusing the Chapter because the Plugin highlight subscription to editor.focusChanged carries no replay in src/features/plugins/api-table.ts. Opening the Chapter first leaves the Worker with no focus event to paint from and no highlight spans appear.

Governs: `e2e/specs/plugins-bench-fixtures.spec.ts`

### The Plugin Remote UI renderer loads only with a Plugin page.

In src/pages/PluginPage.tsx, PluginRemoteUiBoundary is a lazy import of the remote UI host renderer. Splitting it out of the entry chunk keeps the renderer out of startup until a Plugin page opens.

Governs: `src/pages/PluginPage.tsx`

### PluginPage is the Shortcut Context for Plugin page Commands.

In src/pages/PluginPage.tsx, PluginPage binds pluginPageCommandBindings only while a Plugin page route mounts and marks the page reachable through usePluginSurface. Scoping those bindings to this route keeps page Commands from firing elsewhere, and a Stopped Plugin shows its panel with Try again instead of the body.

Governs: `src/pages/PluginPage.tsx`

### A file drag over a Plugin page keeps embedded Frames from swallowing the drop.

In src/pages/PluginPage.tsx, acceptsFileDrop from usePluginFileDrop adds pointer-events-none to iframes in the page container. A file dropped on the page belongs to this Plugin, and an embedded Frame would otherwise consume the drop.

Governs: `src/pages/PluginPage.tsx`

### A page scoped bare Arrow Fixed Shortcut owns arrows in the Plugin page body.

In src/pages/PluginPage.tsx, ownsArrows marks the host rendered body when a page scoped Command has a Fixed Shortcut. registerPluginCommands can give such a Command a bare Arrow, so the body owns its arrows while page lists and menus inside it keep theirs.

Governs: `src/pages/PluginPage.tsx`

### A refused Plugin page falls back to the sidebar entry from the last launch.

In src/pages/PluginPage.tsx, savedEntry reads getPluginSidebarEntries when no page is registered and a stopped state exists. The launch scan registers no page for a refused Plugin, so the saved entry lets its page say why it is stopped.

Governs: `src/pages/PluginPage.tsx`

### PluginPage reads its return target from this visit navigation state.

In src/pages/PluginPage.tsx, returnTo and returnLabel come from location.state for the current visit. Reading them there keeps the return target alive for exactly the visit, Back and Forward included, instead of leaking into later visits.

Governs: `src/pages/PluginPage.tsx`

### PluginPage reports its shown return target to the Plugin through navigation events.

In src/pages/PluginPage.tsx, the effect calls setShownPluginReturnTarget with the current return target. The Plugin hears it through navigation.returnTargetChanged, so a hideBack page can draw its own Back button.

Governs: `src/pages/PluginPage.tsx`

### PluginPage holds a volume key claim only while the page is on screen.

In src/pages/PluginPage.tsx, the effect returns showPluginPage for the shown Plugin page. The cleanup ends the volume key claim when the page leaves, so a hidden page cannot keep consuming volume keys.

Governs: `src/pages/PluginPage.tsx`

### PluginPage keeps focus on the page when the stopped panel unmounts.

In src/pages/PluginPage.tsx, the showPanel effect focuses headingRef when the panel disappears and focus falls to document body. Without it, removing the focused Try again button drops focus to the document.

Governs: `src/pages/PluginPage.tsx`

### PluginPage treats a missing page as loading until the launch scan finishes.

In src/pages/PluginPage.tsx, the lifecycle null and unscanned branch renders the loading title. The lifecycle installs in idle time and its scan waits for the Library, launch Auto Sync, and launch Backup, so the contributions registry is still empty and a missing page does not mean not installed.

Governs: `src/pages/PluginPage.tsx`

### A whole page Frame owns scrolling while a self drawn heading keeps a screen reader title.

In src/pages/PluginPage.tsx, isFrame fills the page column with hidden overflow and hideTitle applies sr-only to the heading. The Frame scrolls inside itself so the page around it never scrolls, and keeping the title for screen readers preserves route focus naming.

Governs: `src/pages/PluginPage.tsx`

### Maibuk suppresses its Back button only while a hideBack Plugin page runs.

In src/pages/PluginPage.tsx, drawsBack turns Maibuk Back off when page.hideBack holds and no stopped panel shows. The stopped panel draws Back itself, so a stopped page keeps a way back.

Governs: `src/pages/PluginPage.tsx`

### The Plugin page body is a flex item so a fill Frame takes the remaining height.

In src/pages/PluginPage.tsx, the host rendered body div uses flex flex-1 flex-col with only child flex sizing. The page is a column and the tree single root fills it before its own panels hand the remaining height to a fill embedded Frame.

Governs: `src/pages/PluginPage.tsx`

### `reachesHost` in src/test/unit/features/plugins/broker.test.ts synchronizes on a witness message because MessagePort delivery is ordered

`reachesHost` in src/test/unit/features/plugins/broker.test.ts posts data from the Plugin end and resolves when that same data reaches the host end. MessagePort delivery is ordered, so every message posted before the witness has been dispatched by the time the witness arrives. Replacing the witness with a timer or an immediate assertion races dispatch and makes broker tests pass or fail on scheduling instead of delivery.

Governs: `src/test/unit/features/plugins/broker.test.ts`

### The shared-subscription test in broker.test.ts waits for the second listener as a witness that delivery completes

In the shares one subscription between listeners test in src/test/unit/features/plugins/broker.test.ts, the first listener unsubscribes and the broker emits on the still-shared subscription. Waiting for the second listener proves the shared delivery ran, so asserting that the first listener was not called afterwards judges the unsubscribe instead of judging a delivery that has not happened yet. Asserting immediately after the emit would pass before any delivery and would hide a subscription that ends with the first listener instead of the last one.

Governs: `src/test/unit/features/plugins/broker.test.ts` test `shares one subscription between listeners`

### `isUnreadable` in broker.test.ts detects the marked payload by toString tag so cross-realm bytes still match

`isUnreadable` in src/test/unit/features/plugins/broker.test.ts returns true when a Blob part has the Uint8Array toString tag and its first byte is the DETACHED marker. It checks the tag instead of instanceof because the bytes may arrive from another realm, where instanceof Uint8Array fails for a genuine Uint8Array. Replacing the tag check with instanceof makes the detached marker undetectable for cross-realm parts, so UnreadableBlob stops throwing and the test no longer exercises the detached-buffer refusal.

Governs: `src/test/unit/features/plugins/broker.test.ts` symbol `isUnreadable`

### `writeSeed` in builtin-e2e-seed.test.ts writes the seed record at the same IndexedDB location that the E2E seeder writes

`writeSeed` in src/test/unit/features/plugins/builtin-e2e-seed.test.ts writes its record to the same IndexedDB database, store and record key that the E2E seeder in e2e/support/storage.ts writes before a spec boots. Mirroring the seeder is what lets these unit tests seed storage exactly where a spec seeds it and where createBuiltInPluginSource reads it. Letting the helper write to its own location lets the tests pass against a seed location no spec ever writes.

Governs: `src/test/unit/features/plugins/builtin-e2e-seed.test.ts` symbol `writeSeed`

### The fixture Command coverage check in checks.test.ts reads the committed fixture-hostile manifest from the plugin sources

The maps every fixture-hostile manifest Command test in src/test/unit/features/plugins/conformance/checks.test.ts reads e2e/fixtures/plugin-sources/fixture-hostile/manifest.json as committed. The build output copy is git-ignored and may be absent or patched on a fresh checkout, while the source manifest is the declared Command list the check maps. Reading the built copy makes the coverage check depend on a prior E2E build and judge a copy nobody declares.

Governs: `src/test/unit/features/plugins/conformance/checks.test.ts`

### The contributions rollback tests throw from inside the real registration instead of mocking the whole function

In src/test/unit/features/plugins/contributions-rollback.test.ts the toolbar registry mock counts calls and throws once a later registry call refuses, inside the real registerPluginContributions. The lifecycle isolation test mocks the whole function and cannot catch a partial registration leak, so throwing inside the real apply is what proves earlier registrations in the same apply are undone and the error is rethrown. Mocking the whole function makes these tests pass without any rollback running.

Governs: `src/test/unit/features/plugins/contributions-rollback.test.ts`

### `applyAndReadToasts` in crash-containment.test.ts reloads the toast and crash-containment modules for every case

`applyAndReadToasts` in src/test/unit/features/plugins/crash-containment.test.ts resets modules and re-imports crash-containment and the Toast store for each case, beside the same localStorage the approvals and known records were seeded into. The toast store is module-private and a sticky toast never auto-dismisses, so reusing the modules carries toasts between cases and hides or invents a notice. Clearing localStorage instead breaks the seeded approvals the cases assert on.

Governs: `src/test/unit/features/plugins/crash-containment.test.ts`

### The empty-folder hash check in directory-hash.test.ts pins an independently known Go dirhash value

The empty folder test in src/test/unit/features/plugins/directory-hash.test.ts expects the literal h1 value that is base64 of SHA-256 of the empty string with the Go dirhash prefix, as hashPluginDirectory in src/features/plugins/directory-hash.ts must produce for no files. The value is known outside the implementation, including its prefix and empty summary. Deriving the expectation from hashPluginDirectory itself makes the test circular, so a changed empty summary or prefix passes unnoticed.

Governs: `src/test/unit/features/plugins/directory-hash.test.ts`

### The endpoint seam tests stand in one serving Plugin whose broker answers per test shape

servingRuntime in src/test/unit/features/plugins/endpoint-seam.test.ts returns a runtime for one Plugin holding serve, saves its approval, and delegates broker.requestEndpoint to the answer the test passes in, and serve installs it as the lifecycle instance runtime. The production seam in src/features/plugins/endpoint-seam.ts reads the live lifecycle and approvals and dispatches to that Plugin broker; it decides nothing about the answer status or chunks, so each test shape (split multi-byte chunks, one whole pong answer) supplies its own. Hardcoding one broker answer collapses those shapes, and replacing the lifecycle instance with a launched Plugin would prove startup instead of the seam dispatch under test.

Governs: `src/test/unit/features/plugins/endpoint-seam.test.ts`

### The endpoint test supervisor keeps manifest and running state separate

setup in src/test/unit/features/plugins/endpoint.test.ts builds a supervisor whose installed manifest declares serve unless the test registers another manifest in manifests, while running moves the runtime alone. The separation mirrors the production supervisor inputs, where holding serve in an installed manifest and running are distinct facts. Collapsing them would serve an approved Plugin whose installed manifest lacks serve whenever it runs, hiding the refusal the tests pin.

Governs: `src/test/unit/features/plugins/endpoint.test.ts`

### The fixture-hostile escape list declares one Command per escape attempt

ESCAPE_COMMANDS in src/test/unit/features/plugins/fixture-hostile.test.ts lists every escape Command the fixture-hostile source must declare, one per escape attempt, matching the Commands the sandbox E2E lane runs. The list is the manifest contract for that lane, so a spec Command without a fixture entry would run a Command that does not exist. Removing an entry leaves its escape attempt unproven on the real engines.

Governs: `src/test/unit/features/plugins/fixture-hostile.test.ts`

### The fonts test install helper mirrors a finished PDF Font install

install in src/test/unit/features/plugins/fonts.test.ts writes one font regular and bold style files and its pin marker, as a finished install leaves them in the device folder. The pin marker is the install fact fonts.list and fonts.read require before naming or handing back a font. Omitting it would make an installed font read as not installed, so the tests would pin the wrong state.

Governs: `src/test/unit/features/plugins/fonts.test.ts`

### The toolbar.setPressed test helper is async so refusals arrive as rejections

setPressed in src/test/unit/features/plugins/handlers.test.tsx wraps the toolbar.setPressed handler from createPluginHandlers in src/features/plugins/handlers.ts. That handler is synchronous and throws PluginApiError through assertToggleButton for a missing or non-toggle button, while the broker delivers a handler refusal to the Plugin as a rejected call. Making the wrapper async converts the synchronous throw into a rejected promise, so the refusal tests can assert on one attempt promise instead of catching a throw at the call site. Removing async breaks that assertion shape and stops the helper mirroring broker delivery.

Governs: `src/test/unit/features/plugins/handlers.test.tsx`

### MAX_ADVANCE_PASSES caps helper advancement at 1000 passes and throws instead of letting a test hit the suite timeout

In src/test/unit/features/plugins/lifecycle.test.tsx, MAX_ADVANCE_PASSES is 1000 for advanceUntil and advanceUntilSettled. A real start lands in a handful of passes because pinned-hash digests, broker round trips, and one idle callback per persistent Plugin settle quickly, so the ceiling sits well above a real start. Reaching the ceiling throws a named helper error instead of letting the test run into the suite timeout and hide which wait never landed.

Governs: `src/test/unit/features/plugins/lifecycle.test.tsx` symbol `MAX_ADVANCE_PASSES`

### snapshotEntry mirrors the sidebar entry a previous launch persists

In src/test/unit/features/plugins/lifecycle.test.tsx, snapshotEntry builds the PluginSidebarEntryDef a previous launch would have written to the sidebar snapshot. The seeding path reads that persisted shape, so fields that drift from it would seed nothing and the test would prove an empty path instead of restoration. Keeping the fixture a faithful copy of the persisted entry keeps the seeding test on the real format.

Governs: `src/test/unit/features/plugins/lifecycle.test.tsx` symbol `snapshotEntry`

### pagePluginOverrides lists desktop and web so the web-host scan keeps the page contributions

In src/test/unit/features/plugins/lifecycle.test.tsx, pagePluginOverrides sets platforms to desktop and web. The harness scan runs on the web host and contributions filter by the host platform, so a desktop-only list would have its page, Command, and sidebar entry filtered out before the lifecycle sees them. Including web keeps the fixture contributions registered in the web-host harness.

Governs: `src/test/unit/features/plugins/lifecycle.test.tsx` symbol `pagePluginOverrides`

### The lifecycle afterEach stops lifecycle timers before running timers to empty the shared toast store

In src/test/unit/features/plugins/lifecycle.test.tsx, the afterEach hook calls resetPluginEditorHostForTests and disposes each harness lifecycle before running all timers. Disposal stops the timers the Plugin state machine owns, and the timer run then lets toasts auto-dismiss from the shared store. Reversing or dropping a step leaves a toast or a lifecycle timer alive for the next test.

Governs: `src/test/unit/features/plugins/lifecycle.test.tsx` symbol `afterEach`

### launchAll waits until launch settles because a late persistent start schedules the next idle callback

In src/test/unit/features/plugins/lifecycle.test.tsx, launchAll awaits advanceUntilSettled on lifecycle.launch() instead of advancing a fixed number of timer passes. A persistent start waits for an idle callback, and a start that finishes late schedules the next Plugin idle callback, so stopping one pass short leaves launch unresolved and hangs the test. Driving the wait off launch() itself lets every persistent start run.

Governs: `src/test/unit/features/plugins/lifecycle.test.tsx` symbol `launchAll`

### Lifecycle test subscription ids stay well above frame call ids

In src/test/unit/features/plugins/lifecycle.test.tsx, the subscribe helper callers pass subscription ids such as 1001 and 1002, well above any FakePluginFrame call id. The fake frame settles a call by id, so a subscription reply inside the call id range could be mistaken for that call settling. Keeping the id ranges apart keeps recorded subscription events from resolving unrelated calls.

Governs: `src/test/unit/features/plugins/lifecycle.test.tsx` symbol `subscribe`

### IDLE_STOP_MS stays at five minutes under the #401 performance decision

In src/test/unit/features/plugins/lifecycle.test.tsx, the Plugin lifecycle constants describe guards the exported windows, including IDLE_STOP_MS at five minutes. The five-minute idle window comes from the #401 Plugin performance decision, alongside the heartbeat, startup, and intent windows asserted beside it. Editing the constant by accident changes when an idle Plugin stops and must fail this guard instead of passing silently.

Governs: `src/test/unit/features/plugins/lifecycle.test.tsx` symbol `IDLE_STOP_MS`

### FakeModuleWorker mirrors the real Worker protocol for module planning failures

In src/test/unit/features/plugins/modules-worker.test.ts, FakeModuleWorker receives a structured clone of the request as a real Worker does, runs the real computePluginModulePlan on it, and replies asynchronously. Each Behavior value then drives one failure path in modules.ts through the same clone and timing shape as production. A synchronous or non-cloning fake would miss the clone and async failure paths the worker tests exist to prove.

Governs: `src/test/unit/features/plugins/modules-worker.test.ts`

### The modules.worker entry test pins the fake Worker protocol to the real entry

In src/test/unit/features/plugins/modules-worker.test.ts, the modules.worker.ts entry describe loads the real Worker entry with a stubbed self global. The FakeModuleWorker above speaks a protocol by hand, so this block pins that protocol to what modules.worker.ts actually posts for plan and unknown requests. Without the pin, a protocol change in the real entry could leave the fake-driven modules.ts tests passing against a stale protocol.

Governs: `src/test/unit/features/plugins/modules-worker.test.ts`

### dripStream yields one piece per read so streaming tests keep reads separate

In src/test/unit/features/plugins/network.test.ts, dripStream enqueues one piece per ReadableStream pull, so each read hands out its own piece. The pluginFetch streaming tests rely on reads staying separate to prove chunking, cap accounting, and live in-order delivery per read. A stream that coalesced pieces per read would pass those tests without proving the per-read behavior.

Governs: `src/test/unit/features/plugins/network.test.ts`

### The volume-key test helper mirrors MainActivity's CustomEvent dispatch

press in src/test/unit/features/plugins/volume-keys.test.ts dispatches window CustomEvent VOLUME_KEY_EVENT with a direction detail. MainActivity in src-tauri/gen/android/app/src/main/java/com/massick/maibuk/MainActivity.kt dispatches that same event for a claimed volume key, so the helper stands in for the Android side of the contract. Inventing a different event name or detail shape in the test would pass in jsdom while proving nothing about the dispatch Android actually makes, and the two sides must change together.

Governs: `src/test/unit/features/plugins/volume-keys.test.ts`

### A targeted Plugin Command stays disabled until its Worker is ready

In e2e/specs/plugins-fixture-everything.spec.ts, waitForPluginReady opens the Plugin page and waits for its Remote UI text, because a targeted Command is enabled only once the Plugin is ready and the sandbox frame appears before the readiness handshake. pluginCommandBindings in src/features/plugins/commands.ts gates a command with targets on `reachable`, so a spec that acts from the frame alone presses a disabled command and nothing happens.

Governs: `e2e/specs/plugins-fixture-everything.spec.ts`, `src/features/plugins/commands.ts` symbol `waitForPluginReady`

### Plugin Command specs leave the Plugin page by keyboard instead of reloading

In e2e/specs/plugins-fixture-everything.spec.ts, openChapterA leaves the Plugin page through the sidebar rather than with page.goto, because a full load restarts the Plugin Worker and a targeted Command stays disabled until the restarted Worker is ready. A goto before the next key press or palette Enter races that restart and the Command silently does nothing (#446).

Governs: `e2e/specs/plugins-fixture-everything.spec.ts` symbol `openChapterA`

### A Plugin approval is saved after its permission dialog closes

In e2e/specs/plugins-fixture-everything.spec.ts, the approval test waits for the enable switch to report checked before reloading, because the permission dialog closes first and the approval then reads and hashes the Plugin copy (approve in src/features/plugins/management.ts). Reloading when the dialog hides can land before the approval is written and drop it on WebKit (#479).

Governs: `e2e/specs/plugins-fixture-everything.spec.ts`, `src/features/plugins/management.ts`

### A navigating Plugin Command is enabled before its Worker is ready

In e2e/specs/plugins-fixture-everything.spec.ts, the palette test expects the navigating Command while the Plugin is not ready, because pluginCommandBindings in src/features/plugins/commands.ts enables a command with a pageId unconditionally and gates every other command on readiness or an intent warm start. A targeted Command such as `stamp` has no target on the Book list, so a spec that expected it there would test a Command the palette correctly withholds.

Governs: `e2e/specs/plugins-fixture-everything.spec.ts`, `src/features/plugins/commands.ts`

### A Frame's color-scheme must match the host's or the browser paints an opaque backdrop

In e2e/specs/plugins-frame.spec.ts, the theme test asserts that the Frame's `color-scheme` equals the host's, because the browser paints an opaque backdrop behind a Frame whose scheme differs from the page's (#674). docs/plugins/frame-ui.md tells Plugin authors to set `color-scheme` from `--maibuk-color-scheme`; a Frame with a transparent body and no scheme shows as a white box in the dark theme.

Governs: `e2e/specs/plugins-frame.spec.ts`, `docs/plugins/frame-ui.md`

### A Plugin route renders its tree only after the Worker handshake

In e2e/specs/plugins-hostile.spec.ts, waitForReady opens the Plugin page and waits for its text, because the route renders the Plugin's tree only once its Worker answers the handshake and a Command run before that would be refused or skipped. It seeds `lastPath` null first so the later return to Home is not redirected back to the Plugin page.

Governs: `e2e/specs/plugins-hostile.spec.ts` symbol `waitForReady`

### A Plugin Worker killed by memory pressure may report any of three stop reasons

In e2e/specs/plugins-hostile.spec.ts, the allocation test accepts an out-of-memory message, a plain crash, or an unanswered heartbeat, because the engine sometimes kills the Worker without a message and the host then reports a crash or a stop that did not respond. Tightening the assertion to the out-of-memory text alone makes the test fail on those engines.

Governs: `e2e/specs/plugins-hostile.spec.ts`

### library.availabilityChanged is not replayed to a Worker that subscribes later

In e2e/specs/plugins-library-lifecycle.spec.ts, the Tutorial test treats receiving the availability change as proof that the Worker never restarted, because the event carries no `replays` flag in src/features/plugins/api-table.ts and the broker in src/features/plugins/broker.ts sends a snapshot only for rows that set it. A Worker that restarted subscribes after the change and never sees it.

Governs: `e2e/specs/plugins-library-lifecycle.spec.ts`, `src/features/plugins/api-table.ts`, `src/features/plugins/broker.ts`

### The tracer spec records attempted Worker fetches so an empty log proves the CSP refused before a request existed

In e2e/specs/plugins-tracer.spec.ts, the route on LEAK_URL records every direct fetch attempt from the tracer Worker and the test asserts the requests list is empty beside the refusal toast. The sandbox CSP sets connect-src 'none', so the refusal happens inside the Worker before any request reaches the network. Dropping the route or the empty-log assertion leaves only the toast, which cannot tell a CSP refusal from a request the hermetic network aborted.

Governs: `e2e/specs/plugins-tracer.spec.ts`

### The no-Plugin launch test counts iframes because a hidden sandbox frame has no accessible name

In e2e/specs/plugins-tracer.spec.ts, the launch test asserts page.locator("iframe").count() is 0 after waitForIdleWork instead of locating a sandbox frame by role or name. The host mounts each Plugin in a hidden host-owned iframe that exposes no accessible name, so a name or role locator cannot prove absence. Replacing the count with such a locator would pass whether or not a frame mounted, and the test stops proving that no Plugin Worker exists.

Governs: `e2e/specs/plugins-tracer.spec.ts`

### The Plugin editor target is announced at a passive commit after layout registration

`registerPluginEditor` in src/features/plugins/editor-host.ts only records the registration, inherits focus for a same-id re-registration, and marks the target announcement pending; `commitPluginEditorTarget` announces it once when the target key changed (#1206). The Editor in src/components/editor/Editor.tsx registers its Plugin editor in a layout effect and commits from the passive effect that follows it, because a commit's layout phase (all cleanups and registrations) completes before its passive phase, so a dispose followed by a register inside one commit coalesces into at most the final announcement and never an intermediate none. The passive cleanup coalesces its commit into a microtask instead of announcing at once: StrictMode (the whole app, src/main.tsx) disconnects and reconnects passive effects on mount, and a synchronous commit in that gap announces a spurious none to every running Plugin, while the microtask runs only after the synchronous reconnect, and a real unmount still announces none before the next task. Announcing from registration or from the layout cleanup reintroduces the intermediate none the commit point exists to remove.

Governs: `src/features/plugins/editor-host.ts`, `src/components/editor/Editor.tsx`
