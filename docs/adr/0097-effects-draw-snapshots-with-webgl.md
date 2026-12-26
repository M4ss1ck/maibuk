---
status: accepted
---

# Effects draw snapshots with WebGL

An Effect does not animate the Slide's SVG. It takes a picture of what leaves and what arrives, draws those pictures on a canvas over the Slide with a small handwritten WebGL shader, and removes the canvas when it ends. The live SVG below already shows the result, so Next, Back and Reduce Motion only have to remove the canvas.

One engine serves Slides, entrances and exits. A shader answers two questions: where a point of the picture goes, and what color it has, when it is some fraction gone. An entrance is the same shader run backwards. Adding an Effect means adding a catalogue entry and a shader; if it needs more than that, the engine should change instead.

## Considered Options

- CSS or SVG animation: rejected, because Effects such as Shatter and Burn need the picture cut into pieces or changed per pixel.
- three.js or another library: rejected. It would add hundreds of kilobytes for flat meshes and one draw call.
- WebGL 2: not needed, and WebGL 1 reaches older Android WebViews.

## Consequences

- A video freezes on its current frame while an Effect runs on it, then plays on. A GIF shows its first frame during a Slide transition.
- The old position stays on screen while the pictures are prepared. If that takes over two seconds, or fails, the change is instant.
- Without WebGL, every bold Effect becomes a fade.
- Speaker View and exports show the result only, never an Effect.
- Nothing lowers quality by itself on a slow device.

Governs: `src/features/presentations/effects/`, `src/components/presentations/useEffectRun.tsx`
