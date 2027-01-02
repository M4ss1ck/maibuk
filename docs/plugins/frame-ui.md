# Frame UI

A Frame is a Plugin's own sandboxed document: your HTML, CSS, and JS running in an iframe the host creates (ADR 0021, the second UI path). The first path is [host-rendered UI](host-rendered-ui.md). Choose a Frame only when host-rendered UI cannot do the job, because a Frame sits outside Maibuk's components and Maibuk does not verify its accessibility.

## When to choose it

Use host-rendered UI unless you need something the [component table](ui-reference.md) cannot express, such as a canvas, a chart the [`Chart`](ui-reference.md#maibuk-chart) component cannot express, or a rich widget you already have as plain web code. A Frame gives you a full document. It does not give you Maibuk's focus and keyboard behavior, and the host never parses what travels through it.

## Declaring it

Set `customUi: true` in the manifest. A whole-page Frame declares `frame: "<relative path>.html"` on a page contribution:

```json
{ "id": "report", "title": "Report", "command": "openReport", "frame": "ui/report.html" }
```

A whole-page Frame fills the page below its title and scrolls inside itself; the page around it never scrolls. Add `"hideTitle": true` when the Frame draws its own toolbar, so the title stays for screen readers only. Add `"hideBack": true` when another place opened the page and the Frame draws its own Back from `navigation.returnTargetChanged`, calling `navigation.return`; Maibuk then draws no Back button, though the stopped panel still does. For full screen, post `{ kind: "frame-fullscreen", on: true }` (or `false`) to `parent`: Maibuk fills the window with the Frame, puts the desktop window in full screen, and answers every change, its own Escape included, with `{ kind: "frame-fullscreen-state", on }` from `parent`. The Frame's own Fullscreen API is refused in WebKit.

An embedded Frame uses the kit's `Frame` component inside a host-rendered tree, which is the `maibuk-frame` element in [ui-reference.md](ui-reference.md#maibuk-frame):

```ts
<ui.Frame src="ui/report.html" title="Report" />
```

An embedded Frame keeps a fixed 16rem box unless `fill` is set. With `fill`, it grows to fill the remaining height of the Plugin page, never below 16rem, so host-rendered panels can sit around a full-height drawing surface. The page must be able to give the Frame that height: the Plugin's root `View` fills the page, and the Frame takes what its sibling panels leave. A `fill` Frame inside a `row` View needs that row to `grow` too, so the row takes the remaining page height: the Frame then takes the remaining width, and the sibling panels keep their content width.

The page's `frame` and the component's `src` both name a relative path to an .html file inside your Plugin folder. The page `frame` field carries no length cap of its own; the manifest as a whole is capped at 64 KB (src/features/plugins/manifest-validate.ts, `MAX_MANIFEST_BYTES`). The kit `Frame` component is stricter: its `src` prop is capped at 1024 characters, and its `title` prop, the iframe's accessible name, is required and capped at 512 characters (src/plugin-sdk/ui-table.ts).

## Bundling a TypeScript Frame script

A Frame's script can be TypeScript that the build bundles for you. Declare the optional top-level `frameEntry`:

```json
{ "frameEntry": { "source": "frame/entry.tsx", "bundle": "assets/frame.js" } }
```

The build compiles `source` into one self-contained classic script at `bundle`, which the Frame's HTML loads with a plain `<script src="assets/frame.js"></script>` (never `type="module"`). The output is an IIFE with nothing external and no code splitting, because the Frame's opaque origin cannot resolve relative ES module imports. JSX uses Preact's automatic runtime, so a Preact Frame bundles Preact into that one file.

Heavy vendored runtimes such as pdf.js stay vendored: keep their files in the Plugin folder and load them from the Frame's HTML as separate classic `<script>` tags. The build never bundles them into the Frame script.

## Theme tokens

The host writes its semantic theme tokens onto the Frame's `<html>` as public `--maibuk-*` properties on load and again whenever the theme, accent, or font changes (src/lib/sandbox/theme-tokens.ts). Use them instead of hard-coded colors so the Frame follows a light/dark flip. The names are a stable Plugin-facing contract:

```text
--maibuk-color-primary            --maibuk-color-card
--maibuk-color-primary-hover      --maibuk-color-card-foreground
--maibuk-color-primary-foreground --maibuk-color-destructive
--maibuk-color-secondary          --maibuk-color-destructive-hover
--maibuk-color-background         --maibuk-color-success
--maibuk-color-foreground         --maibuk-color-info-bg
--maibuk-color-muted              --maibuk-color-info-text
--maibuk-color-muted-foreground   --maibuk-color-warning-bg
--maibuk-color-border             --maibuk-color-warning-text
--maibuk-color-error-bg           --maibuk-color-success-bg
--maibuk-color-error-text         --maibuk-color-success-text
--maibuk-color-primary-text       --maibuk-color-destructive-text
--maibuk-color-scheme             --maibuk-font-sans
--maibuk-font-serif               --maibuk-font-mono
--maibuk-font-size                --maibuk-spacing-editor-max
--maibuk-motion
```

For example:

```css
:root {
  color-scheme: var(--maibuk-color-scheme, light dark);
}

body {
  background: var(--maibuk-color-background);
  color: var(--maibuk-color-foreground);
}
```

Set `color-scheme` from `--maibuk-color-scheme` on every Frame, as above. The host page sets its own `color-scheme` to match the theme, and when a Frame's scheme differs from the host's, the browser paints an opaque backdrop behind the Frame in the Frame's scheme: a Frame with a transparent body and no `color-scheme` shows as a white box in the dark theme. The same property makes the Frame's native scrollbars and form controls follow the theme. The `light dark` fallback covers the moment before the host writes the tokens.

`--maibuk-motion` is `reduce` while Maibuk reduces motion (today, the OS preference) and `no-preference` otherwise, updated live. A Frame that animates should stop when it reads `reduce`. Read it in JavaScript rather than a media query, so the Frame follows the app's resolved preference:

```js
const reduceMotion =
  getComputedStyle(document.documentElement).getPropertyValue("--maibuk-motion").trim() === "reduce";
```

## Focus when the author leaves the Frame

When focus leaves the Frame for another Maibuk control, the Frame drops its focused element, so the next Tab in starts at the Frame's first control rather than where the author left. Firefox would otherwise restore the old element, and from there Shift+Tab cannot get back out of the Frame. Switching to another app is not leaving the Frame: a field keeps its focus. A Frame that wants to come back to a control should focus it again itself.

## Keyboard Commands

A key pressed in a Frame that the Frame's own code does not handle reaches the host's Commands as if it had been pressed on a host control: undo, zoom, pan, arrow moves, custom Shortcuts, two-key sequences, and global Commands all run. A key typed into a Frame field counts as typing, so bare keys do not run page Commands there. A Frame keeps a key for itself by calling `event.preventDefault()` in its own `keydown` handler; the host never sees that key. The Frame shim forwards keys on its own; a Frame needs no code for this.

## The custom-UI notice

When the author reviews or manages a Plugin that uses a Frame, Maibuk shows this notice: `Custom UI: accessibility not verified by Maibuk. Keyboard and screen-reader support may vary.` A Plugin that declares a `frame` without `customUi: true` cannot use custom UI, and the message then reads `This Plugin cannot use custom UI.`

## Messaging with the host

A Frame's only message channel is `window.maibuk.port`, the MessagePort that connects it to your Plugin's Worker. The host hands the Frame's port to the Plugin through `client.onFrame`, once per mounted Frame; the Plugin and the Frame then exchange raw messages over that port, and the host never parses them. Raw messages are the supported path: the Frame's port speaks to your Worker, not to the host broker, so the SDK client is not available inside a Frame.

On the Plugin side, keep each port and answer what the Frame sends:

```ts
client.onFrame((frame) => {
  frame.port.onmessage = (event) => {
    const data = event.data as { kind?: unknown } | null;
    if (data && data.kind === "ping") frame.port.postMessage({ kind: "pong" });
  };
  frame.port.start();
});
```

Inside the Frame, use the port the shim exposes with plain MessagePort calls:

```ts
const port = window.maibuk.port;
port.onmessage = (event) => {
  const data = event.data as { kind?: unknown } | null;
  if (data && data.kind === "pong") console.log("pong");
};
port.start();
port.postMessage({ kind: "ping" });
```

The test kit mounts a Frame for the same `client.onFrame` path, with a port a test drives from both sides: see [Mounting a Frame](testing.md#mounting-a-frame).

## Restrictions

- The Frame is an iframe with `sandbox="allow-scripts"` only. Its origin is opaque, and it is never given `allow-same-origin`.
- The Frame's document is fixed host code, never Plugin bytes. The host posts one load message with your verified files, and a shim makes them `blob:` URLs inside the Frame.
- The Frame's content security policy allows only its own verified files as `blob:` and `data:` resources plus inline style. `connect-src`, `frame-src`, and `worker-src` are `'none'`, so a Frame reaches no network, nests no frame, and starts no Worker; `form-action`, `base-uri`, and `object-src` are `'none'` too.
- A Frame may compile WebAssembly from bytes it already holds. `eval` and `new Function` stay blocked. Because `connect-src` is `'none'`, the Frame cannot fetch a `.wasm` file: inline the bytes in the Frame script or send them over the port.
- Every file a Frame loads comes from your verified hashed folder. Keep the HTML, CSS, JS, images, and fonts inside it and reference them with relative paths. The manifest is never loadable.
- A relative import inside a module script is not supported and fails closed, because a `blob:` module cannot resolve relative specifiers in an opaque origin.
