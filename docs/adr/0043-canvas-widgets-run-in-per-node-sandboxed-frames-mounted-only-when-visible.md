---
status: accepted
---

# Canvas Widgets run in per-node sandboxed frames, mounted only when visible

A Canvas Widget holds a whole HTML document in a Canvas node. Each runs in its own `<iframe sandbox="allow-scripts" srcdoc>`, never with `allow-same-origin`. A `srcdoc` frame given that token runs as Maibuk itself: its code could restyle or crash the app, call Tauri IPC, and share `localStorage` across widgets. Leaving it off is a stability rule, not a trust rule. Maibuk does not treat the author's code as hostile; it keeps one widget from breaking the app or its neighbours.

The base CSP is the shared sandbox base in `src/lib/sandbox/csp.ts` (the Frame CSP) plus `'unsafe-eval'` and `'wasm-unsafe-eval'` in `script-src`, so code that compiles at run time works; `connect-src` stays `'none'`. Widget Permissions add sandbox tokens: Forms `allow-forms`, Dialogs `allow-modals`, Popups `allow-popups` and `allow-popups-to-escape-sandbox`, Downloads `allow-downloads`. Network adds `https:` to `connect-src`, `script-src`, `style-src`, `img-src`, `font-src`, `media-src` and `form-action`, so CDN scripts, fonts and `fetch` work. One pure builder derives the tokens and CSP from the permission set; Plugin Frames keep their current output.

ADR 0041 rejected a sandbox render per card on a dense Canvas. That does not apply here: a widget is an opt-in node the author places, not a view of a source attached to many references. Widgets are culled by viewport, mounting only when the node intersects the visible area plus a margin, with about 500 ms of hysteresis before unmount so a pan does not thrash frames, and a placeholder below a readable zoom. Live frames stay tied to what the author can see, under a measured frame budget. Culling ships in a later slice of [#1051](https://github.com/M4ss1ck/maibuk/issues/1051); this decision fixes the constraint now.

The trust stance is inform once, do not restrict. A notice on the first widget created on a device, and again when Network is turned on, says the code can harm the device and should come from a trusted source, each with "Don't show again". A (?) icon keeps the text one click away. Maibuk never limits what the author's code does inside the sandbox.

Widgets live in `canvases.doc` at Canvas schema v6. They sync whole-document like every other node (ADR 0006), land in SQL Backups, and restore passes the kind through untouched.

## Consequences

- `allow-same-origin` is never an option for a widget.
- With Dialogs off, `alert()` silently does nothing, as browsers do; the (?) help says so.
- A device that knows only an older Canvas schema stores a v6 doc read-only and never Pushes it (ADR 0006).

## Amendment: Plugins read and write Widgets (2026-12-17)

Decided in the #1457 grilling. A Plugin holding `library:write` creates and edits Widgets through the Canvas DTO (ADR 0022 amendment), HTML included. Widget Network turns `connect-src` to `https:`, so a Plugin could otherwise reach the network through a Widget without any `network:` Permission. A Plugin therefore sets Network on a Widget only while it holds at least one `network:` Permission; otherwise the write is refused with `permission-denied`. Forms, Dialogs, Popups, and Downloads stay writable. The inform-once notice is unchanged: the author's notice covers widgets they create, and a Plugin's widget is the Plugin's code.
