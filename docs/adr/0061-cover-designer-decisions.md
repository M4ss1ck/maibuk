---
status: accepted
---

# Cover Designer decisions

Decisions in the Cover Designer's host side (src/components/cover-designer/), which ports the Maps editor per ADR 0044. They were recovered from code comments under ADR 0045.

## Decisions

### CoverChrome always renders its eight slots in a fixed order and a shut card empties its slot

COVER_CHROME_CSS in src/components/cover-designer/CoverChrome.tsx positions the Cover editor's chrome by nth-child over eight slots in the order Maps' MAP_EDITOR_CSS uses (ADR 0044 records the port). A shut card keeps its slot and renders it empty, so no card's place depends on another card's state and the stage's box never changes when a card opens or closes. Rendering a slot conditionally shifts every later nth-child rule onto the wrong element. The narrow layout is a @container query on the root, so a narrow editor in a wide window still gets the narrow chrome.

Governs: `src/components/cover-designer/CoverChrome.tsx`

### CoverStage hands the drawing surface its string templates uninterpolated

CoverStage in src/components/cover-designer/CoverStage.tsx passes t() templates such as penLabel with their {{count}} and {{value}} placeholders intact. The surface fills them itself on each draft point and drag frame, so passing a count from the host freezes the Pen's accessible name at that number.

Governs: `src/components/cover-designer/CoverStage.tsx`

### CoverStage creates a fresh surface element on every mount and makes it the focusable application

The mount effect in src/components/cover-designer/CoverStage.tsx creates a new div with role application and tabindex 0 on each run instead of reusing a ref'd node. The surface clears and owns whatever element it is handed, so reusing a node across a StrictMode remount loses the first root. That element, as #surface is in the Maps map.html, takes focus, carries the name, and receives the arrows, Enter, Escape, and Space the surface handles, so the host div must not be the focus target.

Governs: `src/components/cover-designer/CoverStage.tsx`

### Enter on the Cover stage with the Text tool inserts a Label at the view centre

The onKeyDown listener in src/components/cover-designer/CoverStage.tsx places a Label at the view centre when the Text tool is active and an unmodified Enter hits the surface element, as the Maps page's insertLabel does. The surface keeps Enter for the crosshair tools (Pen, Bucket), so without this handler keyboard users have no way to add text to a Cover.

Governs: `src/components/cover-designer/CoverStage.tsx`

### CoverStage pushes the surface's first scene in a microtask

The mount effect in src/components/cover-designer/CoverStage.tsx queues the first push with queueMicrotask because the surface mounts its own root after it is handed the element. Pushing synchronously sends the scene before the surface can receive it, and the stage stays blank until the next change.

Governs: `src/components/cover-designer/CoverStage.tsx`
