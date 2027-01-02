---
status: accepted
---

# MCP decisions

Decisions in the MCP Built-in Plugin (plugins/maibuk-mcp/), recovered from code comments under ADR 0045.

## Decisions

### recordActivity replaces the activity array on every entry

recordActivity in plugins/maibuk-mcp/activity.ts replaces entries with a new array instead of pushing into it. The page render compares the array reference to tell a changed log from an unchanged one. Mutating the array in place leaves the page showing stale Activities.

Governs: `plugins/maibuk-mcp/activity.ts`

### isActivity validates every stored Activity field by field

isActivity in plugins/maibuk-mcp/activity.ts accepts a stored value only when every Activity field has the recorded type. Storage can hold anything an older Plugin copy or a hand-edited Database File left behind. Relaxing the check lets the page render a row it cannot read.

Governs: `plugins/maibuk-mcp/activity.ts`

### startActivityLog leaves storage alone after a failed read

startActivityLog in plugins/maibuk-mcp/activity.ts starts empty when the storage read fails in the Tutorial and writes nothing back. The stored log from a real Library stays intact for a later start. Writing the empty log back destroys Activities the later start should still find.

Governs: `plugins/maibuk-mcp/activity.ts`

### startActivityLog resets the write queue on a fresh start

startActivityLog in plugins/maibuk-mcp/activity.ts resets writes to a resolved promise at the start of a new Plugin run. A stopped Worker can leave a write pending that a fresh start must not queue behind. Keeping the old queue lets a stale pending write land after the new start has read storage.

Governs: `plugins/maibuk-mcp/activity.ts`

### The MCP Worker installs a randomUUID shim from getRandomValues

In plugins/maibuk-mcp/crypto-shim.ts, installRandomUuid fills crypto.randomUUID from getRandomValues only when the function is missing. The Plugin sandbox Worker has an opaque origin and is not a secure context, so it has getRandomValues but no randomUUID, while the MCP SDK transport calls crypto.randomUUID for the stream id of every request it handles. Without the shim the first initialize throws in the transport and the Agent sees a 400 Parse error. The shim leaves a native randomUUID untouched and does not shim crypto.subtle, whose only SDK caller is createRequestStateCodec, a helper this Plugin never uses.

Governs: `plugins/maibuk-mcp/crypto-shim.ts`

### Find text escapes only the characters the stored HTML serializer escapes

In plugins/maibuk-mcp/edits.ts, escapeAsStoredHtml escapes &, <, > and writes a non-breaking space as &nbsp;, mirroring the editor serializer because a Plugin imports no host code. Quotes stay literal in text nodes, so escaping them stops a find that contains a quote from matching stored HTML. The mirror must change with the host serializer or finds silently stop matching.

Governs: `plugins/maibuk-mcp/edits.ts`

### Appended text mirrors the host paragraph conversion

In plugins/maibuk-mcp/edits.ts, paragraphsOf mirrors plainTextToEditorHtml in src/components/editor/plain-text-html.ts because a Plugin imports no host code. Blank lines split paragraphs, a single newline becomes a <br>, and only &, < and > are escaped. Diverging from the host conversion makes appended text differ from text the author typed, and the two copies must change together.

Governs: `plugins/maibuk-mcp/edits.ts`

### Guarded edits checkpoint once after refusal checks and write under the read version

In plugins/maibuk-mcp/edits.ts, guardedEdit applies the edit, takes the Checkpoint once, then writes under expectedUpdatedAt and re-reads and re-applies on a conflict up to three times. A refused edit takes no Checkpoint and a failed Checkpoint leaves the content unchanged. Moving the Checkpoint before the refusal checks creates Versions for edits that never happen.

Governs: `plugins/maibuk-mcp/edits.ts`

### Guarded edits re-read the row to report the host stamped Last Edited

In plugins/maibuk-mcp/edits.ts, guardedEdit re-reads the row after write because the host stamps Last Edited itself. The Agent passes the reported value back as expectedLastEdited on its next write. Reporting the pre-write timestamp instead makes the next write refuse as changed since read.

Governs: `plugins/maibuk-mcp/edits.ts`

### Each Connection checkpoints a Book only on its first write to it

In plugins/maibuk-mcp/edits.ts, WriteGuard.ensureCheckpoint is bound per request by the Plugin entry in plugins/maibuk-mcp/server.ts and plugins/maibuk-mcp/plugin.ts, which remember the Books each Connection already checkpointed. The host therefore takes one Checkpoint per Book per Connection instead of one per write. Null means the write may proceed and a result refuses it.

Governs: `plugins/maibuk-mcp/edits.ts`

### Runtime UI strings live in Plugin owned catalogs outside the host locale files

In plugins/maibuk-mcp/i18n.ts, translate reads catalogs imported from locales/runtime/, not the locales/<lang>.json files the host manifest override contract serves. That contract refuses keys that name no localizable manifest field, so runtime keys placed there break validation. The host supplies only the app language and the page re-renders from it.

Governs: `plugins/maibuk-mcp/i18n.ts`

### The Remote DOM polyfill imports before the Plugin SDK in the Worker entry

In plugins/maibuk-mcp/index.tsx, the worker-ui import stays first among SDK imports before @/plugin-sdk. The SDK touches HTMLElement when evaluated, which the Remote DOM polyfill provides in the Worker. Reordering the imports makes SDK evaluation run before the polyfill installs.

Governs: `plugins/maibuk-mcp/index.tsx`

### Live connection state sits in a module that imports nothing

In plugins/maibuk-mcp/live.ts, publishConnections and subscribeConnections hold the snapshot both the runtime in plugin.ts and the page in connections-panel.tsx share. The module imports nothing, so neither side imports the other for this state. Moving the state into either side forces a cross import or a cycle.

Governs: `plugins/maibuk-mcp/live.ts`

### The connect snapshot marks a Key as unavailable instead of leaving the page loading

ConnectSnapshot in plugins/maibuk-mcp/page.tsx carries keyUnavailable apart from a null key. The Tutorial can leave storage unreadable at start, so no Key exists to show. Merging the two states leaves the page in its loading branch forever instead of showing the unavailable snippets message.

Governs: `plugins/maibuk-mcp/page.tsx`

### The page stores the first shown Plugin Endpoint address without a reconnect notice

The address effect in createConnectPage in plugins/maibuk-mcp/page.tsx compares the stored shown address with the current Plugin Endpoint address. An empty stored value means first show, so the effect stores silently and shows no notice. Treating a difference from empty as a move warns a fresh install about a reconnect it never had.

Governs: `plugins/maibuk-mcp/page.tsx`

### Connection and Activity storage writes throttle to one write per CONNECTION_WRITE_MS window

CONNECTION_WRITE_MS in plugins/maibuk-mcp/plugin.ts is the shared 60 second window for live Connection storage and the Activity log in plugins/maibuk-mcp/activity.ts. Starts and ends write at once because they change the list, while activity writes wait for the window to stay under the broker call rate. Writing storage on every request spends broker calls on timestamps the page does not need at request granularity.

Governs: `plugins/maibuk-mcp/plugin.ts`

### The entry stamps the resolved Connection name on an internal header for the MCP factory

CALLER_HEADER in plugins/maibuk-mcp/plugin.ts carries one request resolved Connection name from startMcp to the server factory. A legacy tools/call carries no client info itself, so handlers cannot read the Connection from the SDK request context on both eras, and the factory runs once per HTTP request on both legs. Binding the write tools guard in that per-request factory call keeps the binding correct even when createMcpHandler stays at module scope as one long-lived handler.

Governs: `plugins/maibuk-mcp/plugin.ts`

### storeFreshKey returns no Key while storage is unavailable instead of returning an unstored one

storeFreshKey in plugins/maibuk-mcp/plugin.ts returns the fresh Key only after storage accepts it, and returns null when the Library is unavailable during the Tutorial. The page therefore never shows a Key no Agent can use, and the next request retries storing one. Returning the unstored Key puts a dead credential in every setup snippet.

Governs: `plugins/maibuk-mcp/plugin.ts`

### The entry compares the Bearer Key in constant time

keysMatch in plugins/maibuk-mcp/plugin.ts checks length and then XORs every character code without an early exit on a mismatch. A refusal therefore reveals nothing about how much of the stored Key matched. Replacing the loop with an ordinary string comparison leaks the matching prefix length through response timing.

Governs: `plugins/maibuk-mcp/plugin.ts`

### toWebRequest drops any Agent supplied caller header before stamping its own

toWebRequest in plugins/maibuk-mcp/plugin.ts deletes CALLER_HEADER from the forwarded Agent headers and then sets the entry resolved Connection name. Only the entry resolution can reach the MCP server factory. Leaving an Agent supplied value in place lets an Agent impersonate another Connection for Checkpoint and Activity attribution.

Governs: `plugins/maibuk-mcp/plugin.ts`

### fromWebResponse streams the SDK body instead of buffering it

fromWebResponse in plugins/maibuk-mcp/plugin.ts forwards the MCP SDK response body chunk by chunk as the Plugin Endpoint streamed body. A subscriptions/listen answer is a long-lived server-sent event stream that never ends on its own, so buffering it with arrayBuffer hangs the request until the Agent hangs up. Bodyless answers stay bodyless and headers and status pass through unchanged.

Governs: `plugins/maibuk-mcp/plugin.ts`

### readCaller resolves the Agent name once from the body before the SDK sees it

readCaller in plugins/maibuk-mcp/plugin.ts parses each request body once and reads the self-reported name from params.clientInfo on the legacy era or from the client info under _meta on the modern era. Both eras therefore name their Connection the same way, and a batch or unparsable body names none. Reading the name later from the SDK request context misses the legacy requests that borrow the initialize name.

Governs: `plugins/maibuk-mcp/plugin.ts`

### Each Connection checkpoints a Book once and nameless requests keep a separate memory

createConnections in plugins/maibuk-mcp/plugin.ts tracks one live Connection per Agent name, publishes it in Plugin storage, and ends it after CONNECTION_IDLE_MS without a request. Each Connection remembers the Books it already checkpointed and forgets them when it ends, so a new Connection checkpoints again. Requests that name no Agent share a separate memory that never reaches the live list or storage and clears after the same idle window, so a nameless Agent does not fill Version history with one Checkpoint per write.

Governs: `plugins/maibuk-mcp/plugin.ts`

### Nameless Checkpoint memory stays in a private set rather than a named Connection

anonymousCheckpointed in createConnections in plugins/maibuk-mcp/plugin.ts is a private set keyed by no Agent name. An Agent cannot report this key as its name, so nameless memory never merges with a real Connection. Replacing it with a sentinel Connection name lets an Agent that reports that name inherit nameless Checkpoint state.

Governs: `plugins/maibuk-mcp/plugin.ts`

### Connection storage writes run in queue order so the latest list wins

The writes chain in createConnections in plugins/maibuk-mcp/plugin.ts runs each storage set behind the previous one. Storage therefore ends on the latest Connection list even when requests overlap. Firing the writes concurrently lets an older list land last and resurrect a Connection that already ended.

Governs: `plugins/maibuk-mcp/plugin.ts`

### createConnections writes the empty list at start so no prior Connection survives a restart

The initial write call in createConnections in plugins/maibuk-mcp/plugin.ts replaces any Connection list a previous Worker stored. No Connection survives a restart, and the page stops showing Agents from the old run. Skipping the first write leaves that stale list on screen until the first live Connection change.

Governs: `plugins/maibuk-mcp/plugin.ts`

### markCheckpointed forgets a Book for a Connection that ended during its Checkpoint call

markCheckpointed in createConnections in plugins/maibuk-mcp/plugin.ts returns without remembering when the named Connection is no longer live. The Connection can end while the Checkpoint call is in flight, and its memory goes with it. Remembering the Book anyway recreates orphaned Checkpoint state that a later Connection of the same name inherits.

Governs: `plugins/maibuk-mcp/plugin.ts`

### startMcp checks path, then Key, then Tutorial availability, and counts only passing requests

startMcp in plugins/maibuk-mcp/plugin.ts answers only MCP_PATH, then checks the stored Key, then applies the Tutorial refusal. A missing or old Key is a 401 even while the Library is available, and an unavailable Library answers the Tutorial refusal because the stored Key cannot be read. Only a request that passes both refusals counts toward a Connection or carries its Connection to the write tools.

Governs: `plugins/maibuk-mcp/plugin.ts`

### writeGuardFor refuses a write when its Checkpoint fails and maps a raced revoke to read-only

writeGuardFor in plugins/maibuk-mcp/plugin.ts checkpoints a Book before the first write of a Connection and skips later writes in that Connection. A failed Checkpoint refuses the write, including for nameless requests that share the anonymous memory. A library write permission denied from the Checkpoint call answers the read-only refusal instead of the generic Checkpoint failure, so the Agent stops retrying a write the host has revoked.

Governs: `plugins/maibuk-mcp/plugin.ts`

### writeGuardFor marks a Book checkpointed when the host reports it unchanged

The markCheckpointed call in writeGuardFor in plugins/maibuk-mcp/plugin.ts runs after the Checkpoint call succeeds, whether the host took a Version or returned null for a Book unchanged since its last one. A null result is not a failure to retry. Treating it as incomplete checkpoints the same Book before every later write in the Connection.

Governs: `plugins/maibuk-mcp/plugin.ts`

### startMcp serves the first request from a direct permission read until the replay delivery arrives

The canWrite state in startMcp in plugins/maibuk-mcp/plugin.ts stays null until the permissions.changed subscription replays the current list and delivers later changes. Each request server registers the write tools only while that state holds library write, and one factory builds the server for both eras so they cannot drift apart. In the settling window the request path reads the granted list directly, so the first request serves the right tool set.

Governs: `plugins/maibuk-mcp/plugin.ts`

### Revoking library write drops the write tools and signals modern Agents to re-list

The permissions.changed subscription in startMcp in plugins/maibuk-mcp/plugin.ts tracks the optional library write Plugin Permission from the manifest. Revoking it leaves the Plugin running with only the read tools and re-granting brings the write tools back, while post-replay changes publish notifications/tools/list_changed through the handler notifier. Without the signal a modern Agent keeps calling a tool that is gone or misses one that returns.

Governs: `plugins/maibuk-mcp/plugin.ts`

### A failed permissions subscription falls back to direct reads and the host write gate

The permissions.changed subscription failure path in startMcp in plugins/maibuk-mcp/plugin.ts leaves canWrite null, so each request reads the granted list directly in the request path. The host library write gate still refuses a write with the read-only text. Only the live list-changed signal is lost when no subscription runs.

Governs: `plugins/maibuk-mcp/plugin.ts`

### Requests wait for the Key and the Activity log before they are answered

startMcp in plugins/maibuk-mcp/plugin.ts builds the ready promise from ensureKey and startActivityLog, and the request path awaits ready before answering. A request answered earlier would run with no Key and an unloaded Activity log, racing startup and losing or misattributing connection activity. The promise also settles the page Key the start made or found.

Governs: `plugins/maibuk-mcp/plugin.ts`

### copyCurrentSnippet reads the address and Key live when the page store is still empty

copyCurrentSnippet in plugins/maibuk-mcp/plugin.ts falls back to client.endpoint.address and a storage read when the connect store holds no address or Key. A copy Command can run before the page ever opens, while the store only holds what the page shows. Trusting the store alone silently copies nothing for those early Commands.

Governs: `plugins/maibuk-mcp/plugin.ts`

### The first request after a missing Key mints one and still refuses that request

The missing stored Key branch in the endpoint handler in plugins/maibuk-mcp/plugin.ts makes a new Key through makeNewKey and answers keyRefusal for the request that found none. A request cannot carry a Key minted in that moment. Accepting it after minting lets an unauthenticated request bootstrap itself into the Plugin.

Governs: `plugins/maibuk-mcp/plugin.ts`

### A failed early permission read serves only the read tools until the replay arrives

The canWrite null branch in the endpoint handler in plugins/maibuk-mcp/plugin.ts reads client.permissions.granted directly while the permissions.changed replay is still settling. A failed read sets canWrite false until the replayed delivery arrives. Serving the write tools in that window lists tools a read-only Plugin must never advertise, even for one request.

Governs: `plugins/maibuk-mcp/plugin.ts`

### Canvas search hits name the node because read_canvas takes one

searchLine in plugins/maibuk-mcp/search.ts prints a Canvas hit with its Canvas reference, title, count, and snippet, and appends the node's short id when the hit carries a `cardId`. The short id is the one `nodeShortId` gives against every node id of that Canvas, which is the one `read_canvas` prints, so an Agent feeds the Canvas and node from a hit straight to `read_canvas`. A title hit has no `cardId` and prints no node reference. The earlier reason for leaving the reference out (no read tool took one) ended when `library.canvases.get` put Canvas nodes on the Plugin API (ADR 0022 amendment, #1457).

Governs: `plugins/maibuk-mcp/search.ts`

### read_canvas withholds Canvas Widget HTML unless includeWidgetHtml is true

readCanvas in plugins/maibuk-mcp/canvas.ts prints a Canvas Widget as its kind, id, position, size, `live`, and permissions. The stored HTML is raw and unsanitized, so it is code the author or another Agent wrote, and showing it by default hands that code to an Agent that only asked to read the Canvas. `includeWidgetHtml: true` returns it under a line that labels it untrusted code.

Governs: `plugins/maibuk-mcp/canvas.ts`

### read_canvas asks the host for Canvas Image src only when includeImageSrc is true

readCanvas in plugins/maibuk-mcp/canvas.ts passes `includeImageSrc: true` to `library.canvases.get` only when the caller sets it, and prints each Canvas Image's data URL then. A data URL is megabytes of base64 that fills the Agent's window with no readable content, so the default call does not ask the host for it.

Governs: `plugins/maibuk-mcp/canvas.ts`

### read_canvas prints one line per node and Connection with short ids unique within the Canvas

readCanvas in plugins/maibuk-mcp/canvas.ts prints each node as its glossary kind (Text Box, Canvas Label, Canvas Reference, Canvas Image, Canvas Widget), its short id, position, size where the node has one, and its content, then one line per Connection with both endpoint short ids, direction, caption, color, thickness, and line style. Short ids are disambiguated against the node ids of that Canvas alone, not the Library, so a node reference stays short and unambiguous in a Canvas of many nodes. The header carries Last Edited as an ISO date, which a Canvas write tool can take as its conflict token.

Governs: `plugins/maibuk-mcp/canvas.ts`

### buildMcpServer runs fresh for every request because the SDK stateless legs share no protocol state

The module in plugins/maibuk-mcp/server.ts builds a fresh MCP server for each Connection request through the startMcp factory. The SDK stateless legs share no protocol state, and both eras serve the same tools from that one factory. Reusing one server instance across requests carries protocol state between Agents and lets the eras drift apart.

Governs: `plugins/maibuk-mcp/server.ts`

### libraryItemOf keeps only the most specific item id for the Activity log

libraryItemOf in plugins/maibuk-mcp/server.ts returns a Note id in preference to a Chapter id in preference to a Book id in preference to a Canvas id, and nothing else from the tool arguments. No Chapter, Note, or Canvas text, title, HTML, find string, or tool output reaches the Activity log. Keeping the arguments themselves writes the author content into a log the page renders. A Plugin Tool records no item: its input belongs to another Plugin, and a field called `note` there can hold text the author wrote.

Governs: `plugins/maibuk-mcp/server.ts`

### buildMcpServer binds the write guard, recorder, and permission state to the current request

buildMcpServer in plugins/maibuk-mcp/server.ts creates a fresh server named maibuk with explicit ttlMs 0 and private cacheScope hints for tools/list and server/discover, repeating the SDK defaults as a stated choice. It advertises listChanged for a modern subscriptions/listen stream, the legacy era keeps the ttlMs 0 hint as its fallback, and writeGuard plus record stay bound to the current request Connection. The same three tools register every time; the permission state decides which tools they list, describe and run.

Governs: `plugins/maibuk-mcp/server.ts`

### Tools that write are hidden and refused unless the author grants library write

buildMcpServer in plugins/maibuk-mcp/server.ts always registers the same three MCP tools (ADR 0098), so `canWrite` is checked inside them: `list_tools` leaves out every tool that writes, and `get_tool` and `call_tool` refuse one with READ_ONLY_TEXT. This covers Plugin Tools that declare `writes`, as well as the Library tools. A `call_tool` that skipped the check would expose the write path to an Agent the author made read-only.

Governs: `plugins/maibuk-mcp/server.ts`

### CHAPTER_TYPES mirrors the host Chapter Types in the Plugin

CHAPTER_TYPES in plugins/maibuk-mcp/structure.ts copies CHAPTER_TYPES from src/features/chapters/types.ts because shipped Plugin source imports no host code. The equality test in plugins/maibuk-mcp/structure.test.ts fails if the two lists drift apart. Replacing the mirror with a host import crosses the Plugin import boundary and breaks the Built-in Plugin bundle.

Governs: `plugins/maibuk-mcp/structure.ts`

### CHAPTER_STATUSES mirrors the host Chapter Statuses in the Plugin

CHAPTER_STATUSES in plugins/maibuk-mcp/structure.ts copies CHAPTER_STATUSES from src/features/chapters/types.ts because shipped Plugin source imports no host code. The equality test in plugins/maibuk-mcp/structure.test.ts fails if the two lists drift apart. Replacing the mirror with a host import crosses the Plugin import boundary and breaks the Built-in Plugin bundle.

Governs: `plugins/maibuk-mcp/structure.ts`

### BOOK_STATUSES mirrors the host Book Statuses in the Plugin

BOOK_STATUSES in plugins/maibuk-mcp/structure.ts copies BOOK_STATUSES from src/features/books/types.ts because shipped Plugin source imports no host code. The equality test in plugins/maibuk-mcp/structure.test.ts fails if the two lists drift apart. Replacing the mirror with a host import crosses the Plugin import boundary and breaks the Built-in Plugin bundle.

Governs: `plugins/maibuk-mcp/structure.ts`

### manageChapter takes its Checkpoint between refusals and writes

manageChapter in plugins/maibuk-mcp/structure.ts calls writeGuard.ensureCheckpoint after every refusal and before the first Library write. The placement means a refused call takes no Checkpoint and a failed Checkpoint returns before any Chapter mutation. Moving the call before the refusals versions the Book on a refusal, and moving it after the writes mutates the Chapter without a successful Checkpoint.

Governs: `plugins/maibuk-mcp/structure.ts`

### MCP test helpers stay in test-support.ts outside the shipped Plugin

plugins/maibuk-mcp/test-support.ts holds the MCP suites shared fixtures and transport helpers and runtime code never imports it. The Built-in build bundles only the Plugin entry and its import graph, and the import boundary step treats test-support like a test file, so the helpers may use the test kit, host modules and Node builtins. Importing the file from shipped source pulls the test host into the bundle and fails the boundary check.

Governs: `plugins/maibuk-mcp/test-support.ts`

### startHost starts the MCP Plugin without waiting for its Key

startHost in plugins/maibuk-mcp/test-support.ts starts the Plugin on a test host and returns without waiting for the stored Key, unlike connect in the same file. A start with the Library unavailable stores no Key until a request asks for one, the way the Tutorial leaves the Library. Waiting in startHost makes those suites exhaust the Key poll and throw instead of driving the first request.

Governs: `plugins/maibuk-mcp/test-support.ts`

### edit_canvas refuses without a current expectedLastEdited and never retries

edit_canvas in plugins/maibuk-mcp/canvas-edit.ts requires `expectedLastEdited`, the millisecond ISO string `read_canvas` and every `edit_canvas` result print. A missing, malformed, or stale token, and a locked node, is refused with a message telling the Agent to call `read_canvas` again, and nothing is written. Unlike `edit_note`, it does not re-read and retry on a conflict: a Canvas is edited by dragging as much as by typing, so a silent retry could overwrite the author's move.

Governs: `plugins/maibuk-mcp/canvas-edit.ts`

### edit_canvas takes no Checkpoint

A Canvas has no Book, so edit_canvas takes no Checkpoint, as an Unfiled Note edit takes none. Canvas edits cannot be rolled back from Version history, and the tool description says so next to the permanence of `remove_node` and `remove_connection`. The Activity log records the tool, the Canvas reference, and the result, never text, HTML, or image bytes.

Governs: `plugins/maibuk-mcp/canvas-edit.ts`

### edit_canvas resolves a Canvas Reference target and never writes an unknown one

A Canvas Reference is added or changed with `targetKind` (note, book, chapter, or canvas) and a short `target` id. The tool resolves it against the Library lists to the full id and refuses an unknown or ambiguous target, so it never creates a Missing Canvas Reference. Plugin-offered targets are not writable.

Governs: `plugins/maibuk-mcp/canvas-edit.ts`

### edit_canvas exposes the Widget Network argument and explains the host refusal

The `permissions.network` argument is passed to the host like the other Widget permissions. While the MCP Plugin holds no `network:` Permission the host refuses it with `permission-denied`, and the tool answers that only the author can turn Network on, in the app. The manifest gains no `network:` Permission.

Governs: `plugins/maibuk-mcp/canvas-edit.ts`

### edit_canvas places a node without x or y below the lowest node

When `x` is omitted a new node takes the smallest x on the Canvas, and when `y` is omitted it takes the bottom of the lowest node plus 40, using the node's stored height or an estimate for Text Boxes, Canvas Labels, and Canvas References. An empty Canvas uses 0. A given position is used as given. The estimate keeps a new node from overlapping an existing one without a host layout call.

Governs: `plugins/maibuk-mcp/canvas-edit.ts`

### create_canvas, rename_canvas and delete_canvas are three tools, not one manage_canvas

`manage_chapter` takes no `action`, so a single `manage_canvas` would have invented a new shape. Each of `create_canvas`, `rename_canvas` and `delete_canvas` has a strict input schema of its own, sits behind the same `library:write` check as the other tools that write, and calls exactly one of `library.canvases.create`, `.update` and `.delete`. None carries its own MCP annotations: an Agent sees only `call_tool`, which says it may write and may be destructive.

Governs: `plugins/maibuk-mcp/canvas-edit.ts`, `plugins/maibuk-mcp/library-tools.ts`

### create_canvas takes an optional title and prints the Last Edited edit_canvas accepts

`create_canvas` takes an optional `title` and prints the new Canvas's full id, its title or untitled, and `Last Edited` in the millisecond ISO form `read_canvas` prints, so `edit_canvas` can follow in the same session. It takes no Checkpoint and its Activity log entry records no item, because the Canvas does not exist before the call.

Governs: `plugins/maibuk-mcp/canvas-edit.ts`

### rename_canvas refuses an empty title and a stale token before writing

`rename_canvas` requires `expectedLastEdited` and a `title` of at least one character after trimming. An empty or whitespace-only title is refused with a plain message and nothing is written. A missing, malformed or stale token, and a `conflict` from the host on the write, get the same plain message `edit_canvas` uses (call `read_canvas` again) and are never retried. It takes no Checkpoint.

Governs: `plugins/maibuk-mcp/canvas-edit.ts`

### delete_canvas is offered, returns the whole Canvas, and says it cannot be restored

`delete_canvas` refuses a missing, malformed or stale `expectedLastEdited` before deleting, then deletes with the token so the host's own conflict check closes the gap. It returns the Canvas as `read_canvas` prints it, in one result with no window, reusing `read_canvas`'s node and Connection lines; Widget HTML and Canvas Image `src` appear only with their flags. The result and the tool description say the delete used the normal Delete path (Deletion Review confirms a Synced Item), that Version history cannot restore a Canvas, that Drawings, the viewport and Widget storage are not output and cannot be rebuilt, and that `create_canvas` then `edit_canvas` rebuilds nodes and Connections. It takes no Checkpoint.

Governs: `plugins/maibuk-mcp/canvas-edit.ts`, `plugins/maibuk-mcp/canvas.ts`, `plugins/maibuk-mcp/server.ts`

### The Activity log records the Canvas reference for rename and delete, never the title

`rename_canvas` and `delete_canvas` record the existing `canvas` argument through `libraryItemOf`; `create_canvas` records no item. No title text, node text, HTML or image bytes reach the log.

Governs: `plugins/maibuk-mcp/server.ts`

### The MCP Plugin needs Plugin API 0.1.29

The three tools call `library.canvases.create`, `.update` and `.delete`, which Plugin API 0.1.27 added. `tools.list`, `tools.call` and `tools.changed` came with 0.1.29 (ADR 0098). The manifest `apiVersion` is `^0.1.29` so the Plugin does not load on a host that lacks those rows.

Governs: `plugins/maibuk-mcp/manifest.json`
