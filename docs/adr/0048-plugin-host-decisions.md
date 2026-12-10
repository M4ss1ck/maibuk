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
