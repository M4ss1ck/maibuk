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

`NETWORK_HOST_PATTERN` in src/features/plugins/manifest-validate.ts accepts `*.example.com` but refuses `*.com`: a leading `*.` must be followed by at least two host labels. A one-label wildcard would let a single `network:` Permission reach every host under a top-level domain. Loosening the pattern turns a narrow host grant into a near-open network grant that the author approves without seeing it.

Governs: `src/features/plugins/manifest-validate.ts`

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

startPlugin in src/features/plugins/runtime.ts posts PLUGIN_INIT_MESSAGE, carrying startReason when there is one, on the Plugin's MessagePort before runStartup sends the health check or any other host message. A Plugin reads the reason it was started (a Restore or a Reset as opposed to a plain launch, #400, #445) from it, and the SDK exposes it as client.activation; a raw-wire Plugin ignores it. Posting it after the health check lets a Plugin's setup run before it knows why it started.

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
