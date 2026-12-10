---
status: accepted
---

# Plugin SDK decisions

Decisions in the Plugin side of the Plugin boundary, the code in src/plugin-sdk/ that Plugins bundle into their Worker: the wire format, the Remote UI entries, the node budget, and the mutation observer. They were recovered from code comments under ADR 0045, and they refine ADRs 0019, 0021, 0027, and 0040. What a Plugin author needs to know lives in the Plugin docs (docs/plugins/), not here.

## Decisions

### src/plugin-sdk/ imports nothing from the host

`index.ts`, `protocol.ts`, `ui.tsx`, and every other file in src/plugin-sdk/ import only each other, Remote DOM, and React, because Plugins bundle them into their Worker. A host import pulls app code into every Plugin bundle, and with it globals the sandbox Worker does not have, so the Plugin fails to start.

Governs: `src/plugin-sdk/`

### Only a Plugin Worker bundle imports worker-ui.tsx

src/plugin-sdk/worker-ui.tsx installs the Remote DOM polyfill on its first imports, which replaces the DOM globals. Host code (src/features/plugins/), src/plugin-sdk/index.ts, and src/plugin-sdk/ui.tsx therefore never import or re-export it, and host-side tests use the polyfill-free src/plugin-sdk/ui-serve.tsx. Importing it into the app or jsdom clobbers the real DOM. The Worker entry differs from `ui-serve.tsx` only in how a page attaches: a `remote-root` whose polyfill hooks report each mutation as it happens.

Governs: `src/plugin-sdk/worker-ui.tsx`

### Plugin to host messages are JSON strings that lead with kind and id

`createPluginClient` in src/plugin-sdk/index.ts posts every call, subscribe, unsubscribe, reply, chunk, and end as a JSON string whose first fields are `kind`, `id`, then `method` or `event` (`PluginToHostMessage` in src/plugin-sdk/protocol.ts). The broker decodes on the main thread, so it measures the string against `PLUGIN_MESSAGE_MAX_BYTES` before parsing it and can still name the refused call from the head. Posting objects, or moving the head fields later, makes the broker clone or parse an oversized message before it can refuse it. The `blob` message of ADR 0040 is the one message that is not a string, and the broker never decodes its bytes.

Governs: `src/plugin-sdk/index.ts` `createPluginClient`, `src/plugin-sdk/protocol.ts` `PluginToHostMessage`

### bytesToBase64 emits its output in 32 K slices

`bytesToBase64` in src/plugin-sdk/protocol.ts fills one `Uint8Array` of ASCII codes and turns it into a string `BASE64_CHUNK_CODES` (0x8000) codes at a time through `String.fromCharCode.apply`. One `apply` over a multi-megabyte array passes the engine's argument limit and throws `RangeError`, and appending per group copies the growing string on every step. The encoder carries every Endpoint answer and every Android file save, so either simplification breaks large payloads.

Governs: `src/plugin-sdk/protocol.ts` `bytesToBase64`

### The Worker counts Remote UI nodes per mount and trips the limit before the host does

src/plugin-sdk/ui-node-budget.ts keeps one `MountBudget` per mount and counts what the host's `checkSerialization` (src/features/plugins/remote-ui/validate.ts) counts: each UI kit element, in the kit element constructor in src/plugin-sdk/ui.tsx, and each text node, through the `document.createTextNode` wrapper in src/plugin-sdk/worker-ui.tsx. Only a mount's first render, run inside `renderingWithin` under `flushSync`, is attributed, because React schedules later renders and the module cannot tell which mount they belong to; the host's own per-mount check still sees every update. A removal record releases the nodes it takes out (`createRemovalWatch`), and nodes made but never attached count until the mount is disposed. Counting something the host does not, or attributing re-renders by guess, stops Plugins the host would accept.

Governs: `src/plugin-sdk/ui-node-budget.ts`

### Passing the node limit reports through a callback, never a throw

`MountBudget.add` in src/plugin-sdk/ui-node-budget.ts calls the handler that `setRemoteElementLimitHandler` registered, and src/plugin-sdk/worker-ui.tsx posts `PLUGIN_UI_NODE_LIMIT_MARKER` as a `PLUGIN_ERROR_MESSAGE` from the Worker scope, which src/features/plugins/lifecycle.ts maps to `remote-ui-limit`. The count runs inside a custom element constructor, and the element machinery swallows a throw there, so a limit that throws never stops the Plugin.

Governs: `src/plugin-sdk/ui-node-budget.ts` `setRemoteElementLimitHandler`, `src/plugin-sdk/worker-ui.tsx`

### PluginUiMutationObserver replaces Remote DOM's RemoteMutationObserver on the real-DOM path

`PluginUiMutationObserver` in src/plugin-sdk/ui-observer.ts exists because Remote DOM's `RemoteMutationObserver` reads each record's index after the whole tick has run (Shopify/remote-dom#560; the fix, PR #561, is unmerged as of `@remote-dom/core` 1.12.0). A React commit that removes one child and inserts another above it then removes the wrong node on the host. This observer never trusts a record's position: it keeps the children it last sent for every node the host holds, and on each delivery reconciles every touched parent against its final children, all removals first so a moved node leaves its old parent before the new one inserts it. Only `observeContainer` in src/plugin-sdk/ui-serve.tsx and the Remote UI test harness use it; a Plugin Worker attaches through the polyfill's `remote-root`. Replace it with the upstream observer once a release ships the fix.

Governs: `src/plugin-sdk/ui-observer.ts` `PluginUiMutationObserver`

### A reorder removes only the children outside the longest in-order run

`#removeStale` in src/plugin-sdk/ui-observer.ts keeps the longest run of held children still in the same relative order (`longestInOrder`) and removes only the rest, so a reorder re-sends only the nodes that moved. Removing and inserting every child again unmounts the host's controls, which loses their focus and state.

Governs: `src/plugin-sdk/ui-observer.ts` `PluginUiMutationObserver`, `longestInOrder`

### PluginUiMutationObserver skips attribute records on custom elements

`#deliver` in src/plugin-sdk/ui-observer.ts drops `attributes` mutations whose target's tag contains a dash. A UI kit element is connected to the Remote connection and sends its own attribute and property changes, so forwarding them as well sends every kit prop change twice.

Governs: `src/plugin-sdk/ui-observer.ts` `PluginUiMutationObserver`

### servePluginUi starts each mount's port before wrapping it

`servePluginUi` in src/plugin-sdk/ui-serve.tsx calls `port.start()` before `new ThreadMessagePort(port)`, because @quilted/threads listens with `addEventListener`, and a MessagePort dispatches to those listeners only once started. Without it the host's calls on the mount never arrive and the page stays empty.

Governs: `src/plugin-sdk/ui-serve.tsx` `servePluginUi`

### A closed mount turns a late mutate or call into a no-op

Each mount in `servePluginUi` (src/plugin-sdk/ui-serve.tsx) keeps a `closed` flag that teardown sets before it closes the thread and the port. A `frameBatch` timer scheduled just before teardown can fire afterwards, and without the flag its `mutate` or `call` touches the closed thread and throws inside the Plugin.

Governs: `src/plugin-sdk/ui-serve.tsx` `servePluginUi`

### withOpenSeq keeps the overlay counter in React state, not a ref

`withOpenSeq` in src/plugin-sdk/ui.tsx bumps `openSeq` with `setState` on every delivered `onOpenChange`, which carries the reopen contract of ADR 0021. A batched Plugin update that nets to no change lets React bail out before it renders the children again, so a counter kept in a ref never reaches the element, and an `isOpen` that goes false then true leaves the overlay closed. The state update forces the render that carries the new count.

Governs: `src/plugin-sdk/ui.tsx` `withOpenSeq`
