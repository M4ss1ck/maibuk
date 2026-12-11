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

Decisions recovered from src/features/covers/ under issue 1192 follow. The surface.tsx decisions below also govern src/test/unit/features/covers/stage/surface.test.tsx, which mirrors surface.tsx and is swept in #1200, so its test comments are classified against this ADR.


### A Cover drawing draft id marks preview layers that cards skip

In src/features/covers/editor/cover-editor.ts, COVER_DRAFT_ID is the id a drawing draft carries while it is only a preview. The Layers card skips that id and every piece an Eraser preview cuts starts with it, so preview pieces never appear as real layers.

Governs: `src/features/covers/editor/cover-editor.ts`

### A Cover Shape keeps sides in the Map range and radius within its shorter side

In src/features/covers/editor/cover-editor.ts, MIN_SHAPE_SIDES and MAX_SHAPE_SIDES bound a Cover Shape to the Map range and clampedShape caps cornerRadius at half the shorter side. A patched Shape therefore stays drawable as a Map shape after conversion through the bridge.

Governs: `src/features/covers/editor/cover-editor.ts`

### A new Cover Label mirrors a migrated label layout

In src/features/covers/editor/cover-editor.ts, newCoverLabel lays out a new empty Label like a migrated Cover Label, using the Fabric line height factor from migrate-v2. Its name is the localized base name the Layers card lists until the text names it, and its fill is the tool default its text starts in.

Governs: `src/features/covers/editor/cover-editor.ts`

### Moving a Cover Shape line also moves its stored shape centre

In src/features/covers/editor/cover-editor.ts, moved shifts a line shape cx and cy by the move delta along with its points. A Shape handle box is its stored centre, so moving only the outline would leave the box and grips at the old place.

Governs: `src/features/covers/editor/cover-editor.ts`

### Faces at floating point noise size are dropped

In src/features/covers/editor/faces.ts, SMALLEST_FACE_AREA_MM2 drops faces whose net area falls below 1e-3 square millimetres. A ring tiled exactly by its children returns the difference of two sums over the same vertices, which is floating point noise rather than ground. Dropping such faces keeps an island ring from handing a Fill an empty face that fights the province beside it.

Governs: `src/features/covers/editor/faces.ts`

### Ring containment uses a coarser pole than Fill anchors

In src/features/covers/editor/faces.ts, INTERIOR_PRECISION_MM sets polylabel precision to 0.5 mm when deciding which ring sits inside which, coarser than LABEL_PRECISION_MM for anchors. Containment only needs a point safely inside the ring, so the coarser pole is enough. Reversing it to anchor precision wastes time on every ring pair without changing the answer.

Governs: `src/features/covers/editor/faces.ts`

### Fills flatten lines through linePath instead of a second spline

In src/features/covers/editor/faces.ts, flattenLine samples the SVG path from linePath in src/features/covers/editor/geometry.ts instead of writing a second Catmull-Rom spline for fills. linePath is the one place a curved segment becomes geometry, so a Fill follows exactly what the Frame draws. A separate spline drifts from the drawn curve and fills stop matching their outlines.

Governs: `src/features/covers/editor/faces.ts`

### nodeLines snaps dangling ends and leaves touching ends untouched

In src/features/covers/editor/faces.ts, nodeLines snaps an open line end onto another line only when the end dangles within toleranceMm, and never moves an end that already touches another line. Snapping closes the hand drawn gap a Fill has to follow, while untouched ends keep exact junctions such as a Template shared border. Moving touching ends breaks those junctions and the faces around them.

Governs: `src/features/covers/editor/faces.ts`

### nodeLines tests dangling ends against other lines only

In src/features/covers/editor/faces.ts, touchesOther inside nodeLines excludes the end's own line segments when testing whether an end touches another line. An end always lies on its own line, so counting own segments would mark every end as touching and no dangling end would snap shut. Excluding own segments lets only a touch by another line stop the snap.

Governs: `src/features/covers/editor/faces.ts`

### Dangling ends are decided before any end moves

In src/features/covers/editor/faces.ts, nodeLines computes which ends dangle from the unmoved points before snapping any end. One snap therefore never decides whether another end counts as touching. Deciding during the snap loop lets an early move create or erase a touch and changes which gaps close.

Governs: `src/features/covers/editor/faces.ts`

### nodeLines precomputes segment bounds for the cheap reject

In src/features/covers/editor/faces.ts, nodeLines precomputes every segment range before the pair loops so rangesOverlap can reject most pairs before geometry. reconcileFills in src/features/covers/editor/fills.ts runs nodeLines on every edit, so the reject is the difference between a cheap bounds check and full segment geometry per pair. Removing it makes every edit pay the pair geometry.

Governs: `src/features/covers/editor/faces.ts`

### Faces are rebuilt from rings because Turf returns no holes

In src/features/covers/editor/faces.ts, facesFromRings treats each Turf 7.4 polygonize ring as the boundary of the face inside it and the rings directly inside it as holes. Turf 7.4 hands a nested ring back as a polygon of its own instead of as a hole, so trusting its polygons loses the hole structure. Dropping a ring whose holes already cover it keeps a Fill from an empty face that fights the province beside it.

Governs: `src/features/covers/editor/faces.ts`

### A Fill anchor sits at the face point farthest from its outline

In src/features/covers/editor/faces.ts, deepestPoint uses polylabel over the outer ring and holes to place a Fill anchor at the point farthest from the outline. That point stays inside the face and stable while the lines around it move, so the Fill keeps its colour. A centroid or an arbitrary interior point can leave a concave face or jump across a hole when lines move.

Governs: `src/features/covers/editor/faces.ts`

### New Fills stack above older Fills and below lines, stamps and labels

In src/features/covers/editor/fills.ts, fillInsertionIndex places a new Fill after existing Fills at or past the first kind in KINDS_DRAWN_OVER_A_FILL. Even a Fill stored above a Map Line takes the new Fill above it so Fills always stack over Fills.

Governs: `src/features/covers/editor/fills.ts`

### A pour recolours the existing face Fill or creates one at its deepest point

In src/features/covers/editor/fills.ts, pourFill reuses the Fill already anchoring the target face and otherwise inserts makeFill at deepestPoint(face). An Area Fill covers its own outline, so pourFill excludes Area Fills from recolouring.

Governs: `src/features/covers/editor/fills.ts`

### A locked Fill refuses the Bucket as it refuses the colour control

In src/features/covers/editor/fills.ts, pourFill returns elements unchanged when the existing Fill is locked. The colour control in src/components/cover-designer/PropertiesCard.tsx is disabled for a locked layer, so the Bucket must refuse the same edit instead of recolouring a locked Fill.

Governs: `src/features/covers/editor/fills.ts`

### Pouring the colour a Fill already has is no edit and no undo step

In src/features/covers/editor/fills.ts, pourFill returns the elements array itself when the colour is unchanged. pourCoverFill in src/features/covers/editor/map-bridge.ts returns the scene unchanged on that identity, so no undo step is recorded.

Governs: `src/features/covers/editor/fills.ts`

### RING_TOLERANCE_MM allows twice the hundredth millimetre path rounding

In src/features/covers/editor/fills.ts, RING_TOLERANCE_MM is 0.02 because linePath writes coordinates to a hundredth of a millimetre. Twice that covers curve sample drift while staying below any author drawn gap.

Governs: `src/features/covers/editor/fills.ts`

### sameRing compares ring corners as a set under shifted coordinates

In src/features/covers/editor/fills.ts, sameRing compares shifted corners as sets excluding the repeated closing corner. Polygonize may start a ring at any corner and run either way, so ordered comparison would miss moved faces.

Governs: `src/features/covers/editor/fills.ts`

### followMove carries a Fill with a wholly moved face or reseats it on a stayed face

In src/features/covers/editor/fills.ts, followMove shifts the anchor when the outer ring moved by the offset and reseats it at deepestPoint when the outer ring stayed but a hole moved. A long move can leave the old anchor outside its face, so the anchor alone cannot identify the destination.

Governs: `src/features/covers/editor/fills.ts`

### areaOf gives a Fill with no before face an area of minus one

In src/features/covers/editor/fills.ts, areaOf returns -1 for a null face used by the reconcileFills merge comparison. The sentinel makes a Fill with no before face lose every merge to a Fill that had a face.

Governs: `src/features/covers/editor/fills.ts`

### reconcileFills returns the edited array unchanged when no Fill moves

In src/features/covers/editor/fills.ts, reconcileFills follows each Fill to its after face deepest point, merges to the larger before face, copies on split and removes vanished fills. When nothing changes it returns edited itself with unchanged Fill objects kept, so history and autosave see no phantom edit. Its offset path uses followMove for single line moves.

Governs: `src/features/covers/editor/fills.ts`

### reconcileFills weighs merges by the face each Fill held before the edit

In src/features/covers/editor/fills.ts, reconcileFills builds beforeFaces by Fill id before anchors move. A moved anchor no longer points into its before face, and the merge rule compares before face areas.

Governs: `src/features/covers/editor/fills.ts`

### Split copies only Fills the edit kept

In src/features/covers/editor/fills.ts, reconcileFills checks usedIds from the result array before copying an original Fill in the split pass. A Fill the author just deleted therefore cannot return as a copy of itself.

Governs: `src/features/covers/editor/fills.ts`

### Roughen seeds are stable hashes of the element id

In src/features/covers/editor/geometry.ts, seedFor hashes an element id with FNV-1a so Roughen and the rough ink look derive the same seed for the same element. A stable seed draws the same wobble on every render. Replacing it with a random or positional seed makes the ink drift between renders.

Governs: `src/features/covers/editor/geometry.ts`

### An opened closed line starts just after its first cut

In src/features/covers/editor/geometry.ts, eraseLines starts a cut closed line just after its first cut instead of at its original first segment. A closed line has no natural start, and walking from the cut keeps the seam out of the middle of the one surviving piece. Starting at the old seam splits the piece or puts the join in the middle of the surviving line.

Governs: `src/features/covers/editor/geometry.ts`

### Roughen keeps original points, open ends and the closed seam fixed

In src/features/covers/editor/geometry.ts, roughen resamples a line and pushes points along the normal while every original point stays in place and in order, open ends do not move, and a closed line stays closed with a continuous seam. The same seed draws the same wobble, so the line does not shimmer between renders. Letting endpoints or the seam drift changes the line the author drew.

Governs: `src/features/covers/editor/geometry.ts`

### Closed line noise wraps around a circle of the line length

In src/features/covers/editor/geometry.ts, roughen samples closed line noise around a circle whose circumference is the line length. The wobble therefore meets itself at the seam instead of jumping there. Sampling noise linearly along a closed line breaks the seam with a visible jump.

Governs: `src/features/covers/editor/geometry.ts`

### Cover history keeps whole snapshots in memory only

In src/features/covers/editor/history.ts, createHistory stores whole snapshot values and commit ignores the identical reference, drops the redo branch, and caps past steps at HISTORY_LIMIT. Holding snapshots in memory matches edits that already produce a new scene value, and a reload starts fresh. The file mirrors plugins/maibuk-maps/history.ts, so a fix should be checked against that copy.

Governs: `src/features/covers/editor/history.ts`

### An open Map keeps at most HISTORY_LIMIT committed steps

In src/features/covers/editor/history.ts, HISTORY_LIMIT is 100 and createHistory shifts out the oldest past entry when past exceeds it in commit and redo. The cap bounds the in-memory past for the open Map in a long editing session, and the cover editor test keeps at most HISTORY_LIMIT steps.

Governs: `src/features/covers/editor/history.ts`

### Cover Pencil points closer than a fixed millimetre distance are one point

In src/features/covers/editor/map-bridge.ts, DUPLICATE_DISTANCE_MM is the millimetre distance below which a Pencil point is the same point as the previous one. dropNearDuplicates applies that threshold in millimetres after converting doc pixels at the scene dpi.

Governs: `src/features/covers/editor/map-bridge.ts`

### Cover Pencil smoothing uses a fixed millimetre tolerance

In src/features/covers/editor/map-bridge.ts, SMOOTH_TOLERANCE_MM is the Ramer-Douglas-Peucker tolerance for a Pencil stroke in millimetres. smoothCoverStroke applies it in page millimetres so dpi does not change the simplification.

Governs: `src/features/covers/editor/map-bridge.ts`

### Cover Pencil simplification runs without recursion

In src/features/covers/editor/map-bridge.ts, simplify implements Ramer-Douglas-Peucker with an explicit segment stack instead of recursion. A long stroke therefore cannot overflow the call stack during simplification.

Governs: `src/features/covers/editor/map-bridge.ts`

### Cover Pencil simplification is dpi independent and a click yields no line

In src/features/covers/editor/map-bridge.ts, smoothCoverStroke converts a raw Cover Pencil stroke to millimetres, dedupes and simplifies it there, and converts points back to doc pixels. The Map tolerance in millimetres means dpi never changes what the hand meant as a straight stretch, and a click without movement returns no points.

Governs: `src/features/covers/editor/map-bridge.ts`

### Cover layers without a Map counterpart stand in as Fill insertion placeholders and return untouched

In src/features/covers/editor/map-bridge.ts, otherToMap gives label, picture, and shape layers the Map kinds label, image, and stamp with zeroed geometry only to keep their place in the elements array. Those kinds are the ones fillInsertionIndex draws over, so a new Fill lands in the same spot it would in a Map document, and fromElements hands the original Cover layer back untouched. Arbitrary placeholder kinds would move new Fills and lose the original layers on the round trip.

Governs: `src/features/covers/editor/map-bridge.ts`

### Cover Fills follow whole moved line faces during reconciliation

In src/features/covers/editor/map-bridge.ts, reconcileCoverFills takes an optional line move offset in doc pixels as a pair or an object. The offset carries a Fill whose face moved whole so the after scene Fills stay on their faces, and an edit that changes no Fill returns the edited scene itself.

Governs: `src/features/covers/editor/map-bridge.ts`

### A Shape line keeps its parameters as the outline source of truth

In src/features/covers/editor/map-types.ts, MapLineElement.shape holds the exact Shape numbers while points and curves hold the outline those numbers draw. Render, erase and fills read the derived outline unchanged, and the outline is always recomputed from shape, never edited. Editing points as the truth loses the exact shape on the next recompute from a resize or a turn.

Governs: `src/features/covers/editor/map-types.ts`

### An Area Fill outline includes its closing segment flag

In src/features/covers/editor/map-types.ts, MapFillOutline carries one curve flag per segment including the closing segment, so curves.length equals points.length and the first point is not repeated. Readers index flags against points on that count. Dropping the closing flag or repeating the first point shifts every later segment flag.

Governs: `src/features/covers/editor/map-types.ts`

### A new label baseline is wide enough for its default prompt

In src/features/covers/editor/map-types.ts, DEFAULT_LABEL_WIDTH_MM starts a new Map Label baseline at 55 mm. That width lets the default prompt render without either end falling off the baseline. A shorter starting baseline clips the prompt a new label opens with.

Governs: `src/features/covers/editor/map-types.ts`

### A Shape outline is recomputed from its numbers alone

In src/features/covers/editor/map-types.ts, MapShape stores centre, size, rotation, sides and corner radius in page millimetres and degrees clockwise about the centre. Its outline is drawn from those numbers alone, so a resize or a turn never loses the shape to rounding. Storing rounded outline points as the truth accumulates rounding loss on every resize and turn.

Governs: `src/features/covers/editor/map-types.ts`

### A Pen draft stays immutable until it finishes

PenDraft in src/features/covers/editor/pen.ts holds doc px points and one curve flag per incoming segment. Immutable drafts let a click decide to close before appending and keep previews from mutating history.

Governs: `src/features/covers/editor/pen.ts`

### Cover export offers a DPI range independent of the canvas guard

MIN_EXPORT_DPI and MAX_EXPORT_DPI in src/features/covers/export-v2.ts bound the offered DPI range at 72 to 1200. maxCoverDpi narrows that range per Cover so the raster stays inside the canvas guards.

Governs: `src/features/covers/export-v2.ts`

### Cover export canvas guards match browser encoding limits

MAX_CANVAS_SIDE_PX and MAX_CANVAS_AREA_PX in src/features/covers/export-v2.ts cap raster side and area at browser encodable sizes. maxCoverDpi derives the largest whole DPI inside both caps.

Governs: `src/features/covers/export-v2.ts`

### A standalone Cover SVG embeds pictures and omits hidden Layers

coverExportSvg in src/features/covers/export-v2.ts delegates to coverSceneSvg in src/features/covers/scene/svg.ts. The exported SVG carries pictures as data URLs and hidden Layers write nothing.

Governs: `src/features/covers/export-v2.ts`

### Migrated v1 Cover Labels refit only when auto width lays out the same

fitLabelsToText in src/features/covers/scene/fit-labels.ts fits migrated fixed Labels to their text when fixed and auto layout match. The header records that migrated v1 text lands up to 80 percent of the page wide, so refitting stops the selection box spanning the page.

Governs: `src/features/covers/scene/fit-labels.ts`

### A turned or bent Cover Label keeps its stored box

fittedLabel in src/features/covers/scene/fit-labels.ts returns null for rotated or bent Labels. Their center and arc tie to the stored width and height, so refitting would move the text.

Governs: `src/features/covers/scene/fit-labels.ts`

### A refitted Cover Label keeps the drawn text position

fittedLabel in src/features/covers/scene/fit-labels.ts recomputes x from align and the width change. The Svg derives drawn x from align and box width, so the box shrinks around the text instead of moving it.

Governs: `src/features/covers/scene/fit-labels.ts`

### A v2 saved fixed Cover Label stays as the author chose

openCoverScene in src/features/covers/scene/fit-labels.ts refits only when isStoredV2 in src/features/covers/scene/migrate-v2.ts is false. A Cover saved as v2 may carry a fixed Label the author chose on purpose.

Governs: `src/features/covers/scene/fit-labels.ts`

### Cover rendering loads font variants before headless output

In src/features/covers/scene/fonts.ts, ensureFontsLoaded loads each family at normal, bold, and italic specs and awaits document fonts ready. Loading before rendering keeps headless output matching the editor, and the function returns without effect where FontFace loading is unavailable, such as jsdom.

Governs: `src/features/covers/scene/fonts.ts`

### Cover v2 centres every box pivot that v1 anchored at the top left

In src/features/covers/scene/migrate-v2.ts, the header states that v2 turns a box about its centre while v1 turned it about its top-left corner. sceneToV2 therefore gives every boxed Layer a new origin, and v2.ts in src/features/covers/scene/v2.ts owns the target types.

Governs: `src/features/covers/scene/migrate-v2.ts`

### Cover v1 line height keeps the Fabric drawing factor

In src/features/covers/scene/migrate-v2.ts, FABRIC_LINE_HEIGHT_FACTOR is the factor Fabric multiplies a v1 font lineHeight by when drawing text. labelFrom applies that factor so migrated label line heights match the v1 drawing.

Governs: `src/features/covers/scene/migrate-v2.ts`

### Cover migration fresh ids mirror the v1 helper

In src/features/covers/scene/migrate-v2.ts, genId returns a fresh crypto.randomUUID for layers created while migrating. It is the same fresh-id helper that v1 uses in src/features/covers/scene/migrate.ts for the layers it creates while migrating.

Governs: `src/features/covers/scene/migrate-v2.ts`

### A Cover data URL is stored once in the image pool

In src/features/covers/scene/migrate-v2.ts, internImage stores a data URL once and shares its id between every Layer and Background that uses it. Duplicate data URLs in a v1 scene therefore become one v2 image pool entry.

Governs: `src/features/covers/scene/migrate-v2.ts`

### Curved Cover text turns about the v1 box centre in migration

In src/features/covers/scene/migrate-v2.ts, labelFrom computes the curved box from the v1 box centre. Its v2 box narrows to the chord about that centre, and the bend is derived from the arc spread.

Governs: `src/features/covers/scene/migrate-v2.ts`

### Cover scene migration to v2 is pure

In src/features/covers/scene/migrate-v2.ts, sceneToV2 migrates a v1 Cover scene to v2 without changing the input scene. Callers can migrate a loaded scene while keeping the parsed v1 scene intact.

Governs: `src/features/covers/scene/migrate-v2.ts`

### A Cover saved by a newer Maibuk opens read-only

In src/features/covers/scene/migrate-v2.ts, isNewerSceneV2 is true when schemaVersion exceeds the version this build knows. Such a scene was saved by a newer Maibuk and must open read-only rather than be rewritten by this build.

Governs: `src/features/covers/scene/migrate-v2.ts`

### Cover layers paint bottom to top in array order

In src/features/covers/scene/schema.ts, CoverScene.layers is in bottom-to-top paint order. Rendering and migration therefore treat later layers as painted over earlier ones.

Governs: `src/features/covers/scene/schema.ts`

### The standalone Cover SVG mirrors Fabric geometry and paint

In src/features/covers/scene/svg.ts, coverSceneSvg builds standalone SVG and raster output from the v2 scene. Its stops, fills, strokes, filters, text baselines and box centre rotations mirror the Fabric designer so migrated covers render as they did.

Governs: `src/features/covers/scene/svg.ts`

### FABRIC_LINE_HEIGHT_FACTOR stays shared with the v1 migration

In src/features/covers/scene/svg.ts, FABRIC_LINE_HEIGHT_FACTOR is re-exported from migrate-v2 where the v1 migration sets it. Sharing one constant keeps v2 label heights aligned with migrated v1 covers.

Governs: `src/features/covers/scene/svg.ts`

### FABRIC_BASELINE_FACTOR matches Fabric first baseline placement

In src/features/covers/scene/svg.ts, FABRIC_BASELINE_FACTOR is 0.879 of the font size below a label box top. The value reproduces where Fabric puts the first baseline of a Cover Label.

Governs: `src/features/covers/scene/svg.ts`

### browserCoverMeasure measures missing fonts in their drawn fallback family

In src/features/covers/scene/svg.ts, browserCoverMeasure builds its canvas font with coverFontFallback(label.font) and the same fallback the SVG emits. A missing system font is therefore measured in the family actually drawn instead of a different default.

Governs: `src/features/covers/scene/svg.ts`

### A bent Cover Label never wraps onto a second line

In src/features/covers/scene/svg.ts, coverLabelLayout forces auto sizing for a bent label without explicit newlines because one arc must carry the text. Explicit newlines still start new lines.

Governs: `src/features/covers/scene/svg.ts`

### Layer definition ids stay unique to one Layer

In src/features/covers/scene/svg.ts, layerId builds per layer ids for paints, shadows, filters and paths. Per layer ids stop two Layers from sharing a definition when their SVG groups combine.

Governs: `src/features/covers/scene/svg.ts`

### Picture filters chain Fabric adjustments in one SVG filter

In src/features/covers/scene/svg.ts, filtersSvg chains brightness, contrast, saturation and blur primitives into one filter and scales blur by size. The chained primitives mirror the adjustments Fabric applies to a Cover Picture.

Governs: `src/features/covers/scene/svg.ts`

### Background gradients draw in document pixels as Fabric canvas backgrounds do

In src/features/covers/scene/svg.ts, backgroundGradient uses userSpaceOnUse coordinates scaled by scene width and height. That mirrors how Fabric draws canvas background gradients rather than object bounding box gradients.

Governs: `src/features/covers/scene/svg.ts`

### An image background without a source falls back to the Fabric default fill

In src/features/covers/scene/svg.ts, coverBackgroundSvg returns a dark rect when scene.images has no source for an image background. The fallback matches the Fabric default fill so the page background still draws.

Governs: `src/features/covers/scene/svg.ts`

### coverFontFamilies serves v2 scenes while collectFonts serves v1 scenes

In src/features/covers/scene/svg.ts, coverFontFamilies collects label fonts from CoverSceneV2 layers once each. collectFonts in fonts.ts takes the v1 CoverScene type, so v2 rasterization must not reuse it directly.

Governs: `src/features/covers/scene/svg.ts`

### Boxed v2 Layers turn about their box centre

In src/features/covers/scene/v2.ts, CoverSceneV2 coordinates are doc px at doc.dpi with a top-left origin. A boxed Layer rotates about its box centre, unlike v1 where Fabric turned about the top-left.

Governs: `src/features/covers/scene/v2.ts`

### CoverSceneV2 stores pictures once in a shared image pool

In src/features/covers/scene/v2.ts, CoverSceneV2.images maps image id to data URL and Layers reference a pool entry. Pooling keeps Layers from each holding a copy of the same picture URL in the scene document.

Governs: `src/features/covers/scene/v2.ts`

### CoverSceneV2 layers paint from bottom to top

In src/features/covers/scene/v2.ts, the CoverSceneV2.layers array order is bottom-to-top paint order. Reversing it would change which Layer covers which on the Cover.

Governs: `src/features/covers/scene/v2.ts`

### CoverPictureFilters mirror the Fabric picture adjustments

In src/features/covers/scene/v2.ts, CoverPictureFilters holds brightness, contrast, saturation and blur values that filtersSvg in svg.ts chains into one SVG filter. The fields mirror the adjustments Fabric applies to a picture.

Governs: `src/features/covers/scene/v2.ts`

### CoverLabel keeps its laid out height so its turn centre stays stable

In src/features/covers/scene/v2.ts, CoverLabel.height stores the last laid out height instead of measuring on every turn. Keeping it stabilizes the turn centre without measuring, while auto sizing follows text and fixed sizing wraps at width and bend is the signed one line sagitta.

Governs: `src/features/covers/scene/v2.ts`

### New Cover Layer names are read at each insert

In src/features/covers/stage/cover-controller.ts, CoverControllerOptions.layerNames is called inside insertLabel and line creation paths rather than captured when createCoverController runs. A language change therefore renames only newly inserted Layers and leaves existing names untouched. Capturing the names once would either freeze new Layers in the old language or require rebuilding the controller on language change.

Governs: `src/features/covers/stage/cover-controller.ts`

### The Cover controller view keeps one stable object until it changes

In src/features/covers/stage/cover-controller.ts, createCoverController keeps lastView as one CoverStageView object replaced only by refresh when a field changes. useSyncExternalStore reads view on every render and requires a stable snapshot between changes. Returning a fresh view object per read would make React re-render the stage continuously.

Governs: `src/features/covers/stage/cover-controller.ts`

### The Cover controller view is refreshed on every read

In src/features/covers/stage/cover-controller.ts, view calls refresh before returning lastView, so a selection made while no stage listener was subscribed is still current on the next read. Publishing only through subscribed listeners would leave the first read after an unlistened selection stale. Reading the cached object without refreshing would return the pre-selection view.

Governs: `src/features/covers/stage/cover-controller.ts`

### Taking a Cover Label text box request clears it

In src/features/covers/stage/cover-controller.ts, takeEditLabel clears editLabel before returning the pending id, so a later scene never repeats the request. The one-shot clearing stops the stage reopening a text box the author already closed. Leaving the request in place after taking it would reopen the box on the next scene.

Governs: `src/features/covers/stage/cover-controller.ts`

### The Cover controller listens to its editor only while listened to

In src/features/covers/stage/cover-controller.ts, subscribe lazily subscribes to the editor and unsubscribes when its last listener leaves, while publish still covers edits made elsewhere such as a Layers card selection or undo. A dropped controller from a new editor or a StrictMode remount therefore holds no editor subscription. Subscribing at creation would leak the dropped controller and keep publishing to nobody.

Governs: `src/features/covers/stage/cover-controller.ts`

### viewCentrePx pulls the view centre onto the Cover page

In src/features/covers/stage/cover-controller.ts, viewCentrePx clamps the centre derived from panX and panY to the page width and height in doc px. The view can pan past the page edge, and export crops to the page, so an unclamped centre would place a keyboard-inserted Label off the page. Clamping keeps Enter and keyboard placement on a visible, exported part of the Cover.

Governs: `src/features/covers/stage/cover-controller.ts`

### New Cover Lines are numbered per kind past the highest number in use

In src/features/covers/stage/cover-controller.ts, nextLineName scans existing names for the same kind and returns one past the highest number. Per-kind numbering means a second Rectangle is Rectangle 2 regardless of earlier Lines, and a deleted number is never handed out twice while a higher one survives. Counting all Layers or reusing the first free number would collide with names the author already knows.

Governs: `src/features/covers/stage/cover-controller.ts`

### A refused Cover zoom limit does not drift the zoom point

In src/features/covers/stage/cover-controller.ts, zoomAtPoint returns without changing pan when the clamped next zoom equals the current zoom, and otherwise uses the reached zoom ratio for pan. A refused limit therefore leaves the point being zoomed under the pointer instead of drifting it. Applying the requested factor after clamping would move the view even though zoom did not change.

Governs: `src/features/covers/stage/cover-controller.ts`

### Cover Label turns keep their box while resizes write the preview box

In src/features/covers/stage/cover-controller.ts, the transformElement handler for a label patches only rotation on a pure turn at the same size, and writes the full preview box on resize. A corner or pinch resize also scales cap size while a side resize keeps size and fixes wrap width, following the Maps label behaviour cited as issue 800 in the code. Writing the stored box on resize would make text jump away from the preview the author dragged.

Governs: `src/features/covers/stage/cover-controller.ts`

### Only the Cover Text tool inserts a Label from an insert message

In src/features/covers/stage/cover-controller.ts, the insert case returns unless tool is text, even though the surface sends insert for both Text and Insert. The Insert tool picture path is handled by its host card uploading a Picture, not by creating a Label. Removing the guard would create an empty Label whenever the Insert tool is used on the surface.

Governs: `src/features/covers/stage/cover-controller.ts`

### A Cover Label text box is closed before its text edit lands

In src/features/covers/stage/cover-controller.ts, the labelText case sets editLabel null before dispatching the text update. The editor notifies subscribers at once, and a scene published while editLabel still named the Label would reopen its text box. Clearing after dispatch would make the committed edit reopen the box the author just closed.

Governs: `src/features/covers/stage/cover-controller.ts`

### A default-named Cover Label takes its name from its first text line

In src/features/covers/stage/cover-controller.ts, the labelText case replaces the name only when the Layer still carries the localized birth name from layerNames and the first line is non-empty. A name the author gave stays, while an untouched Label is listed by its text as a Map Label is. Always renaming would overwrite author names, and never renaming would leave the Layers list with generic names.

Governs: `src/features/covers/stage/cover-controller.ts`

### A Cover pour with no face colours the page background

In src/features/covers/stage/cover-controller.ts, the pour case compares editor.scene before and after dispatch and calls setBackground when the scene object is untouched. A pour that found no enclosed face has nothing to fill as a Fill, so the chosen colour becomes the page background instead of doing nothing. Leaving the scene untouched would make a Bucket click outside every face silently ignore the colour the author picked.

Governs: `src/features/covers/stage/cover-controller.ts`

### Cover hit shapes pick filled Layers by area and Lines by stroke

In src/features/covers/stage/cover-frame-scene.ts, hitShape gives box Layers and Fills a transparent fill and leaves Lines with no fill, matching the surface cover-hit 12 px stroke band and data-fill area picking in surface.tsx. A filled shape can be grabbed anywhere inside it, while a thin Line is grabbed along a wide invisible band. Giving every hit shape only an outline would make filled Layers hard to pick inside, and giving Lines a fill would pick empty areas beside the stroke.

Governs: `src/features/covers/stage/cover-frame-scene.ts`

### Gradient Cover Label text colour uses the first stop by offset

In src/features/covers/stage/cover-frame-scene.ts, paintColor returns sortStops(paint.stops)[0] for a gradient paint, the first stop the export draws by offset. The frame label layout needs one solid colour for the editing text box even when the Label paint is a gradient. Choosing a later or unsorted stop would seat the text box in a colour the export does not draw first.

Governs: `src/features/covers/stage/cover-frame-scene.ts`

### A Cover Label picking box uses laid-out size, not stored width

In src/features/covers/stage/cover-frame-scene.ts, hitPath builds a Label box from labelLayout width and height, because stored width is only the wrap limit of a fixed Label. The laid-out box is the box the author sees and the same box selection outlines use. Using stored width would pick and outline a fixed Label at its wrap limit instead of its drawn text.

Governs: `src/features/covers/stage/cover-frame-scene.ts`

### A blank Cover Label keeps a placeholder box that can be picked

In src/features/covers/stage/cover-frame-scene.ts, labelLayout substitutes the placeholder text for a blank Label before calling coverLabelLayout, as Maps layoutLabel does with its placeholder. The resulting box fits the placeholder the surface draws instead of shrinking to nothing. Without the substitution a blank Label would have no area for the pointer to land on and could never be selected again.

Governs: `src/features/covers/stage/cover-frame-scene.ts`

### A Cover Label baseline x follows alignment and rotation

In src/features/covers/stage/cover-frame-scene.ts, frameLabelLayout computes the first baseline point from alignment, rotates it about the box centre, and centres a bent Label on its arc. Right and left aligned Labels keep text against the side the export draws, matching the export textPath anchored at 50 percent for bent text. Always using the box centre would seat left and right aligned text boxes on the wrong edge after rotation.

Governs: `src/features/covers/stage/cover-frame-scene.ts`

### Cover Label text box ratios use Fabric per-em metrics

In src/features/covers/stage/cover-frame-scene.ts, frameLabelLayout sends FABRIC_BASELINE_FACTOR and the derived descent as per-em ascent and descent, as Maps sends labelFontExtent. Fabric puts the first baseline at 0.879 em and the next line at 1.13 em, and the surface scales those fractions by size to seat the box on drawn text. Pixel sizes would not track Label size changes across the stage and export.

Governs: `src/features/covers/stage/cover-frame-scene.ts`

### Cover snap bounds use laid-out and centre-based boxes by Layer kind

In src/features/covers/stage/cover-frame-scene.ts, layerBoundsMm returns a flattened page-mm SnapBox per kind: laid-out box for a Label, centre-based handle box for a Shape Line, point bounds for a freehand or converted Line, and none for a Fill. The surface snaps Select drags to these lines, so they must match the boxes selection outlines draw. Using stored boxes for every kind would snap to wrap limits and top-left origins the author does not see.

Governs: `src/features/covers/stage/cover-frame-scene.ts`

### Cover Fill hit paths use the same faces as export

In src/features/covers/stage/cover-frame-scene.ts, coverFrameScene builds faces with coverFillFaces before mapping Layers, the same call the export path in src/features/covers/scene/svg.ts uses. A Fill hit path and its markup therefore cannot disagree about which face its anchor sits in. Computing faces separately for the stage would let picking and exported artwork diverge after a scene change.

Governs: `src/features/covers/stage/cover-frame-scene.ts`

### Box Cover Layer markup moves by offset without changing its string

In src/features/covers/stage/cover-frame-scene.ts, coverFrameScene draws a box Layer markup at the origin and sends layer x and y as MarkupShape offset inside the scale. The export writes every coordinate from x and y, so the result is pixel-identical while a move changes only the offset and never the markup string kept as inner HTML. Rewriting absolute markup on every move would make the surface recreate its image element during drags.

Governs: `src/features/covers/stage/cover-frame-scene.ts`

### Cover frame messages differ from Maps in the data layer only

In src/features/covers/stage/frame-protocol.ts, MarkupShape and FrameLabelLayout carry the Cover differences stated in the header: both ends run in one document so Maps-only fonts, rasterize and asset messages are gone, a shape may be markup painted exactly as the export writes it, and a label layout carries alignment because a Cover Label may sit left or right where a Map Label is centred. Those absences and additions keep the copied surface working on host data without importing a Plugin. Re-adding Maps-only messages or dropping markup and alignment would either send work with no host handler or lose exact export painting and Label alignment.

Governs: `src/features/covers/stage/frame-protocol.ts`

### Cover frame lengths stay in page millimetres

In src/features/covers/stage/frame-protocol.ts, FrameSceneMessage and the other frame types carry every length in page millimetres, as in Maps, while cover-frame-scene.ts converts doc px at the boundary. Surface constants such as drag threshold, eraser reach and crosshair step therefore mean the same thing on a Cover as on a Map. Switching the wire to doc px would silently rescale every surface constant copied from Maps.

Governs: `src/features/covers/stage/frame-protocol.ts`

### Cover markup shapes are set once per SVG change

In src/features/covers/stage/frame-protocol.ts, MarkupShape carries a Cover Layer SVG with its page-mm scale, and the surface sets it once per change of svg. A drag that only moves the Layer group changes transform or offset, not the markup, so the picture is not rebuilt during the drag. Sending new markup per move frame would rebuild the Layer picture on every pointer movement.

Governs: `src/features/covers/stage/frame-protocol.ts`

### Box Cover Layer offset moves markup without recreating its image

In src/features/covers/stage/frame-protocol.ts, MarkupShape.offset is the doc-px translation applied inside scale for a box Layer drawn at the origin. A move changes only this offset and never the markup string, which would otherwise make the surface recreate its image element, while Lines, Fills and the background send absolute markup with no offset. Putting absolute coordinates back into box Layer markup would reintroduce that rebuild on every move.

Governs: `src/features/covers/stage/frame-protocol.ts`

### A Cover transform box uses centre coordinates

In src/features/covers/stage/frame-protocol.ts, ElementTransformBox x and y are the box centre in page millimetres, with width, height and rotation. That centre convention is what grips resize and turn about, unlike a CoverBox top-left x and y. Reading x and y as top-left would offset every resize and rotation by half the box size.

Governs: `src/features/covers/stage/frame-protocol.ts`

### A Cover transform keeps a minimum width in page millimetres

In src/features/covers/stage/frame-protocol.ts, ElementTransform.minSize is the smallest width the controller keeps, in page millimetres. The surface drag uses it as a floor so a grip cannot collapse a Layer to zero or negative width. Dropping the floor would let resize gestures produce degenerate Layer boxes.

Governs: `src/features/covers/stage/frame-protocol.ts`

### A Cover Label baseline x follows its alignment

In src/features/covers/stage/frame-protocol.ts, FrameLabelLayout.x is the first baseline point at the box centre, or at its left or right edge as align says. The surface seats the text box on that point, so x cannot be read as a fixed origin for every alignment. Treating x as centre for left and right aligned Labels would place the editing box away from the drawn text.

Governs: `src/features/covers/stage/frame-protocol.ts`

### Cover snap bounds are flattened and omitted when nothing aligns

In src/features/covers/stage/frame-protocol.ts, FrameSceneElement.bounds is the axis-aligned page-mm box with turn already flattened, used as target and moving box for Select drag snapping. A Layer with nothing to align, such as a Fill or an empty Line, sends no bounds. Sending a rotated box or a bounds for those Layers would snap drags to outlines the surface cannot align to.

Governs: `src/features/covers/stage/frame-protocol.ts`

### A gradient Cover background is the first markup element

In src/features/covers/stage/frame-protocol.ts, FrameSceneMessage.background holds only the page solid colour, and a gradient or picture background is sent as the first markup element. The split lets a solid page use the background field while painted backgrounds keep their exact export markup under every Layer. Putting a gradient colour in background would lose the painted background and its Layer order.

Governs: `src/features/covers/stage/frame-protocol.ts`

### The Cover StagePort mimics the Maps Frame MessagePort shape

In src/features/covers/stage/frame-protocol.ts, StagePort stands in for the Frame MessagePort with postMessage and onmessage in one document. Keeping the same two members the Maps surface uses lets the copied surface code and its tests run with a fake of the same shape. Inventing a Cover-only channel shape would require rewriting the ported surface messaging and its test fakes.

Governs: `src/features/covers/stage/frame-protocol.ts`

### StageSurfaceHooks injects the conversion and scale jsdom cannot provide

In src/features/covers/stage/surface.tsx, StageSurfaceHooks lets tests inject pagePoint and pxPerMm because jsdom has no layout. Production passes no hooks. Removing the seam leaves pointer conversion, screen scale, and handle maths parity untestable through the surface.

Governs: `src/features/covers/stage/surface.tsx`

### Markup scale formatting uses six decimals to protect far edge placement

In src/features/covers/stage/surface.tsx, n6 formats markup scale at six decimals rather than three as n3 does. Three decimals round 25.4 / 300 to 0.085 and move the far edge of a 300 mm Cover by more than a millimetre. The controller and export positions stay aligned at the far edge.

Governs: `src/features/covers/stage/surface.tsx`

### MarkupArt memoizes its HTML object so drags do not rebuild Layer images

In src/features/covers/stage/surface.tsx, MarkupArt memoizes the dangerouslySetInnerHTML object on the markup string. React compares that prop by object identity, so a fresh object per draw reparses markup and rebuilds every image, which blinks pictures under a drag. A move writes only the group transform.

Governs: `src/features/covers/stage/surface.tsx`

### styleAttribute writes export style strings as attributes React cannot take as props

In src/features/covers/stage/surface.tsx, styleAttribute uses a ref callback to set the style attribute from the shape string. React takes a style object only, and the shape string is the export serializer output. Parsing it into an object in the surface would replace the export spelling with a local reconstruction.

Governs: `src/features/covers/stage/surface.tsx`

### Shape preview mirrors the geometry sampling and side counts

In src/features/covers/stage/surface.tsx, PREVIEW_ELLIPSE_SAMPLES and PREVIEW_POLYGON_SIDES mirror the 64 ellipse samples and DEFAULT_POLYGON_SIDES in the geometry module. The preview only shows where controller ink lands. Different counts make the live ellipse or polygon outline disagree with the built Shape.

Governs: `src/features/covers/stage/surface.tsx`

### Select drag threshold is measured in screen pixels regardless of zoom

In src/features/covers/stage/surface.tsx, DRAG_THRESHOLD_PX is measured in screen pixels so a press with a shaky hand only selects. Measuring on screen means neither zoom nor panel size changes how far a hand must travel. A page millimetre threshold tightens or loosens the gesture with view changes.

Governs: `src/features/covers/stage/surface.tsx`

### Snap threshold is measured in screen pixels like the Maps editor threshold

In src/features/covers/stage/surface.tsx, SNAP_THRESHOLD_PX matches the Maps editor threshold and is measured in screen pixels. A zoomed Cover feels the same distance to a guide line. Converting the limit into page millimetres makes snapping easier or harder as zoom changes.

Governs: `src/features/covers/stage/surface.tsx`

### Bend constants mirror the Maps bend snap value

In src/features/covers/stage/surface.tsx, BEND_HANDLE_RADIUS_MM and BEND_SNAP_MM mirror BEND_SNAP_MM in plugins/maibuk-maps/maps.ts. The smallest bend that is not snapped back to straight stays the same in preview and controller. A different snap makes the handle curve jump between preview and answer.

Governs: `src/features/covers/stage/surface.tsx`

### Transform handles use screen pixel sizes with larger coarse pointer targets

In src/features/covers/stage/surface.tsx, the HANDLE_PX, HANDLE_HIT_PX, COARSE_HANDLE_PX, and COARSE_HANDLE_HIT_PX constants size drawn grips and hit targets in screen pixels. A mouse uses a 9 px square in a 24 px target and a finger uses a larger square in a 44 px target. Page millimetre sizing shrinks or grows handles with zoom.

Governs: `src/features/covers/stage/surface.tsx`

### Turn constants mirror the geometry turn and minimum size rules

In src/features/covers/stage/surface.tsx, RIGHT_ANGLE_STICK_DEGREES, TURN_SNAP_DEGREES, and MIN_TRANSFORM_SIZE_MM mirror the geometry module rules. A turn within 2 degrees of a right angle sticks, Shift snaps to 15 degree steps, and a side never reaches zero. Different constants make the preview box differ from the controller box.

Governs: `src/features/covers/stage/surface.tsx`

### Resize cursor follows the box turn in 45 degree steps

In src/features/covers/stage/surface.tsx, RESIZE_CURSORS is indexed by direction in 45 degree steps from due east and resizeCursor adds the box turn. A turned Layer shows the cursor a drag along its own sides would follow. Fixed per corner cursors point the wrong way on a turned Layer.

Governs: `src/features/covers/stage/surface.tsx`

### Label side handles leave the middles to the bend handle

In src/features/covers/stage/surface.tsx, LABEL_SIDE_HANDLES holds only the left and right midpoints. The top and bottom middles stay empty so the bend handle at the label middle never shares its place with a transform grip. A top or bottom grip covers the bend handle press target.

Governs: `src/features/covers/stage/surface.tsx`

### Definitions and filter ids allow only safe characters

In src/features/covers/stage/surface.tsx, FILTER_ID restricts definitions, filter, clip, and text path ids to letters, digits, underscore, and hyphen. A scene therefore cannot write an attribute of its own through an id. Widening the pattern admits markup injection through scene supplied identifiers.

Governs: `src/features/covers/stage/surface.tsx`

### Page clip crops art like export while overlays stay outside it

In src/features/covers/stage/surface.tsx, PAGE_CLIP_ID clips drawing inside the page as an export crops it. Art beyond the page edge would show in the editor yet never reach the picture if unclipped. Overlays, handles, and the live stroke sit outside the clip so the author sees the hand past the edge.

Governs: `src/features/covers/stage/surface.tsx`

### Wheel zoom rate matches the command step and caps one event

In src/features/covers/stage/surface.tsx, WHEEL_ZOOM_RATE makes a 100 pixel notch multiply zoom by about 1.22, near the 1.25 a zoom Command steps by. MAX_WHEEL_FACTOR caps the most one event may zoom. An uncapped fling jumps the view on a large delta event.

Governs: `src/features/covers/stage/surface.tsx`

### Pinch zoom ignores finger spread changes under the jitter epsilon

In src/features/covers/stage/surface.tsx, PINCH_ZOOM_EPSILON is the smallest finger spread ratio change that zooms. Smaller changes are pan jitter from two fingers moving together. Zooming on them makes a plain two finger pan jump the view.

Governs: `src/features/covers/stage/surface.tsx`

### Finished move preview holds until the next scene arrives

In src/features/covers/stage/surface.tsx, pendingMove stores a finished Select drag offset until the controller next scene arrives. The controller answers every move with a scene, a refused one included. Clearing the preview on release draws the Layer back at its start for one round trip.

Governs: `src/features/covers/stage/surface.tsx`

### Finished bend preview holds until the next scene arrives

In src/features/covers/stage/surface.tsx, pendingBend stores a finished bend drag until the next scene arrives. The curve keeps the previewed bend between release and controller redraw. Clearing it on release snaps the label straight back for one round trip.

Governs: `src/features/covers/stage/surface.tsx`

### Finished transform preview holds until the next scene arrives

In src/features/covers/stage/surface.tsx, pendingTransform stores a finished handle or pinch drag until the next scene arrives. The Layer art stays in the previewed box between release and controller redraw. Clearing it on release snaps the Layer back to the scene box for one round trip.

Governs: `src/features/covers/stage/surface.tsx`

### Committed label ink stays hidden until the next scene draws it

In src/features/covers/stage/surface.tsx, pendingLabelText hides a label whose committed text the controller has not answered yet. The old ink never flashes back between commit and the scene that draws the new lines. Clearing the state on commit shows the old text for one round trip.

Governs: `src/features/covers/stage/surface.tsx`

### Pan slides the view locally and posts once on release

In src/features/covers/stage/surface.tsx, panDrag slides the surface view while the drag lasts and tells the controller once on release. A round trip per pointermove rebuilds and redraws the whole scene sixty times a second, which a large scene cannot keep up with. The pan holds no draft because it never draws or edits.

Governs: `src/features/covers/stage/surface.tsx`

### Unanswered pans stay applied until the controller settles the oldest

In src/features/covers/stage/surface.tsx, unansweredPans queues pans sent to the controller oldest first and localPan keeps showing them. Each scene whose pan moved settles the oldest queued pan. Dropping the queue on release snaps the view back for the controller round trip.

Governs: `src/features/covers/stage/surface.tsx`

### Pointer clients are keyed by pointer id across pointer types

In src/features/covers/stage/surface.tsx, pointerClients stores each down pointer by pointer id. A two finger pan follows the average of its two fingers, and a finger landing while a mouse or stylus is down is not mistaken for one of the pair. A single stored point mispairs mixed pointers.

Governs: `src/features/covers/stage/surface.tsx`

### Unknown sent tools fall back to Select instead of no tool

In src/features/covers/stage/surface.tsx, readTool returns select when the controller sends a tool the surface does not know. A surface drawn with a stale tool beats one drawn with none. Dropping the scene or tool leaves the author with no working surface.

Governs: `src/features/covers/stage/surface.tsx`

### Text path ids must pass the same safe character check

In src/features/covers/stage/surface.tsx, readTextPath rejects path ids that fail FILTER_ID and paths without a usable d. The text names the id in an href, so the id must be as safe as a definitions id. An unchecked id writes markup beyond the intended reference.

Governs: `src/features/covers/stage/surface.tsx`

### Malformed markup offsets fall back to the written position

In src/features/covers/stage/surface.tsx, readMarkupShape returns null only for missing markup or a missing positive scale. An offset counts only as a pair of finite numbers, and a malformed one leaves the markup where it was written. Dropping the whole shape on a bad offset makes the Layer vanish.

Governs: `src/features/covers/stage/surface.tsx`

### Unreadable Pen draft labels leave the stage name to the host

In src/features/covers/stage/surface.tsx, readLabel returns empty one and other forms for an unreadable label. The Pen draft name stays empty so the surface keeps the host name instead of falling back to English. A hardcoded English count names the draft in the wrong app language.

Governs: `src/features/covers/stage/surface.tsx`

### Unreadable readout templates suppress the drag chip

In src/features/covers/stage/surface.tsx, readReadout returns empty size, angle, shape, and label templates for unreadable input. A drag then draws no chip, and a label drag without a label template draws no chip rather than a wrong one. Falling back to English text mislabels sizes and angles.

Governs: `src/features/covers/stage/surface.tsx`

### Label baseline fields are required for a bend handle

In src/features/covers/stage/surface.tsx, readLabelLayout returns null when x, y, rotation, width, or bend are missing or malformed. A handle with no known curve to sit on grips nothing and shapes nothing. Defaulting those fields creates a bend handle over an invented baseline.

Governs: `src/features/covers/stage/surface.tsx`

### Missing label text type fields fall back to one plain centred line

In src/features/covers/stage/surface.tsx, readLabelLayout defaults missing size, lines, sizing, font, fill, spacing, and related text box fields. The fallback is one plain centred line, so the bend handle and the text box still work on a partial scene. Rejecting the layout for cosmetic fields disables label editing.

Governs: `src/features/covers/stage/surface.tsx`

### Unreadable label editor strings leave the text box unnamed

In src/features/covers/stage/surface.tsx, readLabelEditor returns empty label and placeholder strings for unreadable input. The text box goes unnamed rather than named in English. Hardcoded fallback copy names the editing field in the wrong app language.

Governs: `src/features/covers/stage/surface.tsx`

### Transform data rejects unknown handle sets and malformed boxes

In src/features/covers/stage/surface.tsx, readTransform returns null for a missing or malformed box or a handle set the surface does not know. A handle with no box grips nothing, and an unknown set draws the wrong grips. The scene minimum size applies when present, otherwise the handle maths floor applies.

Governs: `src/features/covers/stage/surface.tsx`

### Scene reading requires a positive page and defaults the rest

In src/features/covers/stage/surface.tsx, readScene drops only a non-object, non-scene, or non-positive page size message. Tool, zoom, pan, background, and labels fall back to usable defaults. A surface with no picture is worse than one drawn with the previous tool or view defaults.

Governs: `src/features/covers/stage/surface.tsx`

### Pen accessible name carries the only count a screen reader receives

In src/features/covers/stage/surface.tsx, updateLabel sets the localized plural Pen count on the stage while a line is in progress. The svg is aria-hidden, so this name is the only count a screen reader gets. A scene without a label leaves the host name rather than falling back to English.

Governs: `src/features/covers/stage/surface.tsx`

### Only the Pen tool names the stage during a draft

In src/features/covers/stage/surface.tsx, updateLabel names the surface only for an active Pen draft under the Pen tool. The Area tool adds points too, but its outline is not a Pen line. Naming it as a Pen line gives a wrong accessible name where the host name is correct.

Governs: `src/features/covers/stage/surface.tsx`

### Clip paths belong to the untransformed group not the shape

In src/features/covers/stage/surface.tsx, clippedArt puts each run clip-path on a group with no transform. SVG applies a clip path in the user space of the referencing element, so a scattered shape transform would carry the clip off the art it cuts. Index keys keep a redraw of the same shapes from remounting nodes.

Governs: `src/features/covers/stage/surface.tsx`

### Path text omits x and y because Chromium drops textPath with an x

In src/features/covers/stage/surface.tsx, textNodes writes x and y only for text drawn at a point. Chromium drops the textPath when the same text element also carries an x, lays the run out at the origin, and paints nothing. The textPath startOffset positions path text instead.

Governs: `src/features/covers/stage/surface.tsx`

### Selection outline stays outside the filter and markup uses its hit path

In src/features/covers/stage/surface.tsx, elementArt wraps Layer art in the scene filter while the selection outline draws outside it. The outline keeps its crisp edge while the art fades. Markup has no hit path of its own, so the controller hit-only path beside it is where the Layer is picked.

Governs: `src/features/covers/stage/surface.tsx`

### Bend handle draws above the transform box for press priority

In src/features/covers/stage/surface.tsx, bendOverlay draws a circle at the baseline apex after the transform overlay. A press where the handle meets a grip reaches the handle first and still bends. A drag previews the curve dashed before the whole drag reaches the controller as one message.

Governs: `src/features/covers/stage/surface.tsx`

### Screen scale derives from surface size and the meet fit

In src/features/covers/stage/surface.tsx, screenScale takes the tighter of the surface width and height ratios over the view because the svg fills the surface and fits the page with meet. It answers before the first draw puts an svg there, which a screen matrix cannot. A document with no layout provides neither source and returns null.

Governs: `src/features/covers/stage/surface.tsx`

### Transform overlay sits over Layers so grips take presses first

In src/features/covers/stage/surface.tsx, transformOverlay draws the selected box and grips sized from screen scale at every zoom. The overlay sits over the Layers, so a press on a grip reaches it before the Layer hit target under it. A locked Layer shows a dashed box and padlock badge with no grips because it cannot resize or turn.

Governs: `src/features/covers/stage/surface.tsx`

### Side grips paint before corners so corners win overlaps

In src/features/covers/stage/surface.tsx, transformOverlay lists side grips before corner grips. Corners paint later, so where a finger sized corner hit area overlaps a side hit area, a press on the drawn corner takes the corner. Reversed order gives corner presses to the side under them.

Governs: `src/features/covers/stage/surface.tsx`

### Label corner hit height is capped so side grips stay reachable

In src/features/covers/stage/surface.tsx, transformOverlay caps a label corner hit height at 60 percent of the box height. A short label box with two finger sized corners would bury its side grips. The side middle stays the side target a fixed width Label is dragged from.

Governs: `src/features/covers/stage/surface.tsx`

### Drawing stays aria-hidden behind the host Layers list

In src/features/covers/stage/surface.tsx, draw renders the scene svg with aria-hidden true. The host Layers list is the drawing accessible keyboard operated view. Exposing the svg gives screen readers raw drawing nodes instead of the operated Layer list.

Governs: `src/features/covers/stage/surface.tsx`

### Label side preview holds art while the box previews wrap width

In src/features/covers/stage/surface.tsx, transformPreview returns no art transform for a label side drag through holdsArt. The box previews the wrapped width and the text keeps its letters until the controller rewraps it. Stretching the group would distort glyphs instead of wrapping them.

Governs: `src/features/covers/stage/surface.tsx`

### Label side drags preview the box alone through holdsArt

In src/features/covers/stage/surface.tsx, holdsArt is true for a pending or active label side handle drag. A label side sets fixed width and wraps text instead of stretching it. Applying the group transform previews stretched letters the controller never writes.

Governs: `src/features/covers/stage/surface.tsx`

### Snap recomputes from whole pointer travel every step

In src/features/covers/stage/surface.tsx, snapDrag computes the offset from the drag whole travel each time and never adds it to the last snapped offset. Leaving a guide line gives the pointer its own place back. Alt held passes freely, and a Shift drag snaps only the axis it lets move.

Governs: `src/features/covers/stage/surface.tsx`

### Snap threshold converts through the current screen scale

In src/features/covers/stage/surface.tsx, snapDrag passes screenScale as the snapBox zoom argument. snapBox divides its pixel threshold by its zoom, and one page millimetre spans scale screen pixels, so scale is the factor to divide by. Passing page zoom misstates the millimetre threshold on screen.

Governs: `src/features/covers/stage/surface.tsx`

### Select drag accumulates steps through the screen matrix of the moment

In src/features/covers/stage/surface.tsx, followDrag adds each pointer step converted through the screen matrix at that step. The press selects the Layer, host panels change height, and the stage can move under a still pointer mid drag. Measuring start against end across two matrices jumps the Layer by the layout shift.

Governs: `src/features/covers/stage/surface.tsx`

### Hover grip redraws only when the grip changes

In src/features/covers/stage/surface.tsx, setHoverGrip returns early when id and handle match the current hover grip. A pointer crossing the surface otherwise repaints the scene at every sample. The guard keeps hover feedback cheap during ordinary pointer movement.

Governs: `src/features/covers/stage/surface.tsx`

### Transform preview respects the controller minimum size

In src/features/covers/stage/surface.tsx, startTransform stores the scene transform minSize or the maths floor in minSize. A preview never shows a box the controller would shrink. Ignoring the scene minimum previews sizes below the controller floor.

Governs: `src/features/covers/stage/surface.tsx`

### Handle set minimums map by stored width and height shapes

In src/features/covers/stage/surface.tsx, followTransform sends the width minimum alone for corners boxes, both minimums for Shapes, and both minimums for labels. A corners box stores width alone and aspect carries height, a Shape stores both, and a label height is cap size. Only a corner keeps aspect, and a side moves its one axis alone.

Governs: `src/features/covers/stage/surface.tsx`

### A finger on a selection grip may start a pinch on a Cover

In src/features/covers/stage/surface.tsx, pinchElement accepts a finger on the selection box grips, not the turn handle standing off the Layer. A short Cover Label coarse grips cover most of it on a phone, so otherwise it could never be twisted. The grip drag the finger began drops when the pinch starts.

Governs: `src/features/covers/stage/surface.tsx`

### Pinch preview respects the controller minimum size

In src/features/covers/stage/surface.tsx, startPinch stores the scene transform minSize or MIN_TRANSFORM_SIZE_MM in the pinch minSize. A preview never shows a box the controller would shrink. A scene without one lets the handle maths floor apply.

Governs: `src/features/covers/stage/surface.tsx`

### Pan slides only the svg viewBox until release

In src/features/covers/stage/surface.tsx, followPan converts each pointer or finger pair step through the screen matrix of the moment and calls showView. Only the svg viewBox changes while panDrag slides, so neither the controller nor a full redraw is needed until release. The drawing follows the gesture, so the view slides the other way.

Governs: `src/features/covers/stage/surface.tsx`

### Two finger spread zooms the Cover view off any Layer

In src/features/covers/stage/surface.tsx, followSpread zooms the view by finger spread about the midpoint once pinch starts. A phone has no wheel, and the Cover stage zooms this way where Maps two fingers only pan. It commits the pan so far first, so the zoom lands on the slid view as the wheel zoom does.

Governs: `src/features/covers/stage/surface.tsx`

### Pinch zoom latches only after spread strays past the start threshold

In src/features/covers/stage/surface.tsx, followSpread keeps panning while spread stays within PINCH_START of where it began. Two fingers panning together wobble apart a little with each event. From the latch onward every spread change zooms.

Governs: `src/features/covers/stage/surface.tsx`

### The Cover surface swallows pointer capture errors for ids the engine no longer knows

In src/features/covers/stage/surface.tsx, capturePointerId and releasePointerId wrap svg.setPointerCapture and svg.releasePointerCapture in an empty catch. The engine may no longer know a pointer id by the time a late pointerup or pointerdown names it, so the DOM call throws for an id that needs no capture. Letting that throw escape breaks the pointer handling it was catching up after, while swallowing it leaves the untracked pointer to its normal release path.

Governs: `src/features/covers/stage/surface.tsx`

### Area closing segment carries a straight curved flag

In src/features/covers/stage/surface.tsx, finishArea adds the closing segment as straight before posting. The outline then has one flag per segment including the closing segment. Omitting the flag misaligns every later segment curve flag.

Governs: `src/features/covers/stage/surface.tsx`

### Events inside the on-stage text box are not stage gestures

In src/features/covers/stage/surface.tsx, fromLabelEditor detects events starting inside labelEdit.field. The box sits inside the stage in the host document, where the map.js box sat outside the Frame surface. A press, wheel, or double click inside it is the box own event, not a stage gesture.

Governs: `src/features/covers/stage/surface.tsx`

### Empty text box prompt width is measured through the field

In src/features/covers/stage/surface.tsx, promptWidth writes the placeholder into the empty field in italic, reads scrollWidth, adds a quarter em for slant, and restores the box value and slant. A placeholder adds nothing to a textarea scroll width. Measuring the placeholder directly returns zero.

Governs: `src/features/covers/stage/surface.tsx`

### Textarea wrapping sets the wrap attribute for WebKit

In src/features/covers/stage/surface.tsx, positionLabelEditor sets field.wrap off or soft together with white-space pre or pre-wrap. The wrap attribute is what engines honour, while white-space alone is not enough on a textarea in WebKit. An auto box grows with its longest line and a fixed box wraps at the stored width.

Governs: `src/features/covers/stage/surface.tsx`

### Auto label box measures scroll width at zero width

In src/features/covers/stage/surface.tsx, positionLabelEditor sets an auto box width to 0px before reading scrollWidth. With no soft wrap the scroll width is the longest line own width at any box width. The code then fits the box around the measured width or the prompt width.

Governs: `src/features/covers/stage/surface.tsx`

### Bend handle presses are checked before transform grips

In src/features/covers/stage/surface.tsx, onPointerDown calls startBend before startTransform. A bend press shapes the curve and never picks or moves its label, so a press where a bend handle meets a grip still bends. Checking grips first transforms the label instead.

Governs: `src/features/covers/stage/surface.tsx`

### Wheel zoom mid-pan commits the slide first

In src/features/covers/stage/surface.tsx, onWheel calls commitPan before posting the zoom. A zoom mid-pan zooms around a point of the slid view, so the controller hears of the slide first. Posting zoom first applies it around a point the controller view has not slid to yet.

Governs: `src/features/covers/stage/surface.tsx`

### Double click hit testing recovers the owner under the pointer

In src/features/covers/stage/surface.tsx, onDoubleClick uses document.elementFromPoint to find the double click owner. The press pointer capture retargets the double click to the svg, so the point says what was under the pointer. A straight label bend handle at its midpoint stands for its label.

Governs: `src/features/covers/stage/surface.tsx`

### Shape drag release uses the Shift state recorded during preview

In src/features/covers/stage/surface.tsx, endShape reads constrain from the draft recorded on pointerdown and pointermove. The pointerup own Shift state is not what the author saw. A Shift released just before the button lifts still squares the stored Shape.

Governs: `src/features/covers/stage/surface.tsx`

### Handled keyboard tool keys stay with the stage not host Commands

In src/features/covers/stage/surface.tsx, onKeyDown preventDefaults every key it handles for the Pen, Bucket, and Area crosshair tools. The stage keeps those keys and host Commands never act on them. Every other key is the host as before.

Governs: `src/features/covers/stage/surface.tsx`

### Losing focus releases a held Space pan

In src/features/covers/stage/surface.tsx, releaseSpace ends a Space pan when focus leaves the stage or the window loses focus. The keys listen on the stage, so leaving focus takes the keyup elsewhere where the stage never hears it. Without the release the pan stays held after the modifier is gone.

Governs: `src/features/covers/stage/surface.tsx`

### A scene whose pan moved settles the oldest unanswered pan

In src/features/covers/stage/surface.tsx, onMessage shifts unansweredPans when the next scene pan differs from the previous scene pan. That scene is the controller answer to the oldest unanswered pan, which its own pan now carries. Without the shift the local view keeps double counting settled pans.

Governs: `src/features/covers/stage/surface.tsx`

### Lost pointer capture drops the gesture like a cancel

In src/features/covers/stage/surface.tsx, onLostPointerCapture ends move, bend, transform, pinch, and pan gestures without sending. The engine takes capture away with no pointerup, so the next press is not ignored as a second finger. After a pointerup the gesture is already over and the handler is a no-op.

Governs: `src/features/covers/stage/surface.tsx`

### Window pointer release forgets pointers the surface misses

In src/features/covers/stage/surface.tsx, forgetPointer deletes pointerClients entries on window pointerup and pointercancel. Bucket, Insert, Text, and Pen presses take no capture, so a finger that slid off before lifting stays counted and turns the next single finger press into a pan. Deleting twice is harmless.

Governs: `src/features/covers/stage/surface.tsx`

### A finger lifting off the stage ends its pinch at the window

In src/features/covers/stage/surface.tsx, forgetPointer ends pinchDrag on the window release for a pinch pointer. The surface never hears a release that happens off it, so the gesture otherwise never finishes. Ending it there posts the pinch the fingers asked for.

Governs: `src/features/covers/stage/surface.tsx`

### Wheel listener is not passive so pinch zoom prevents page zoom

In src/features/covers/stage/surface.tsx, createStageSurface registers onWheel with passive false. A pinch arrives as a Ctrl wheel, which the page must not also zoom with. A passive listener cannot preventDefault the browser page zoom.

Governs: `src/features/covers/stage/surface.tsx`

### The fills test maker names each Fill in turn as the editor does

In src/test/unit/features/covers/editor/fills.test.ts, fillMaker returns a MakeFill that names each Fill in turn, the way the editor does. Its sequential ids and names let tests assert editor made Fill identity, including the copy made when a face splits. Names chosen arbitrarily in the fixture would make those assertions describe the fixture rather than the editor.

Governs: `src/test/unit/features/covers/editor/fills.test.ts`

### The fills test shifted helper moves a Map Line as moveElement moves it

In src/test/unit/features/covers/editor/fills.test.ts, shifted moves one Map Line by dx and dy as moveElement in plugins/maibuk-maps/scene.ts moves it. Reconcile tests therefore start from the after shape a real drag produces. Moving points by a different rule would test reconcileFills against a move the editor never makes.

Governs: `src/test/unit/features/covers/editor/fills.test.ts`

### The export test PNG fixture is a valid 1x1 PNG that pdf-lib can embed

In src/test/unit/features/covers/export-v2.test.ts, pngDataUrl is a valid 1x1 PNG standing in for rasterizer output in exportCover tests. pdf-lib embeds that PNG when exportCover writes a PDF and rejects a data URL that is not a valid PNG. Replacing the fixture with a placeholder breaks the PDF test with an embed failure unrelated to the export code.

Governs: `src/test/unit/features/covers/export-v2.test.ts`

### The Cover surface test mirrors the Maps frame test and keeps its test order

In src/test/unit/features/covers/stage/surface.test.tsx, the header states the suite is ported from plugins/maibuk-maps/frame.test.ts (#1113) with the same behaviours, driven through createStageSurface with a fake StagePort and the hooks seam. Tests keep the Maps file order so the two files read side by side, which is how a reader checks each Cover behaviour against its Maps counterpart. Reordering the tests or rewriting them in host idiom would break that side-by-side comparison and let Cover-only drift pass unnoticed.

Governs: `src/test/unit/features/covers/stage/surface.test.tsx`

### The test surface mirrors the handle maths and is held to geometry.ts by a parity test

In src/test/unit/features/covers/stage/surface.test.tsx, Frame.transformBox exposes the surface copy of the handle maths registered through onTransformBox. The parity test in the same file holds that copy to the results from src/features/covers/editor/geometry.ts. Replacing the copy with geometry directly would stop testing the surface maths, and letting the copies drift would let preview boxes differ from controller boxes.

Governs: `src/test/unit/features/covers/stage/surface.test.tsx`

### Pointer helpers dispatch MouseEvent because jsdom has no PointerEvent

In src/test/unit/features/covers/stage/surface.test.tsx, pointer dispatches a MouseEvent with bubbles, client coordinates, and button 0. jsdom has no PointerEvent class, and the surface reads no pointer-only fields beyond what this event carries in these tests. Constructing a real PointerEvent would fail in jsdom, and adding fields the surface never reads would hide what the surface depends on.

Governs: `src/test/unit/features/covers/stage/surface.test.tsx`

### The bend arithmetic test replicates the Maps label model because the host may not import a Plugin

In src/test/unit/features/covers/stage/surface.test.tsx, baselineMidpoint and bendFromPoint replicate labelBaselinePath and bendFromPoint from plugins/maibuk-maps/maps.ts for the Layout type. The host may not import a Plugin, so the replicated model is the reference for where the surface handle sits and which bend a drag posts. Importing the Plugin model would break the host and Plugin boundary, and different maths would let a Cover bend drift from a Map bend.

Governs: `src/test/unit/features/covers/stage/surface.test.tsx`

### Wheel helpers dispatch events directly because jsdom neither scrolls nor throttles them

In src/test/unit/features/covers/stage/surface.test.tsx, wheel creates a WheelEvent, dispatches it on the drawing, and returns it for defaultPrevented assertions. jsdom neither scrolls nor throttles the event, so each dispatch reaches the surface handler synchronously in the test. Relying on native scrolling or throttle timing would make the zoom and pan assertions depend on layout and timing jsdom does not provide.

Governs: `src/test/unit/features/covers/stage/surface.test.tsx`

### Named pointer helpers define pointerId and pointerType on MouseEvent because jsdom has no class for them

In src/test/unit/features/covers/stage/surface.test.tsx, pointerOf defines pointerId and pointerType on a MouseEvent of a named pointer kind. jsdom has no class for such a pointer event, and the surface reads only those two added fields for mixed pointer tests. Using a real PointerEvent would fail in jsdom, and omitting the defined fields would make every named pointer look like the primary pointer.

Governs: `src/test/unit/features/covers/stage/surface.test.tsx`

### WebKit sizes a Cover Label box by line metrics rather than glyph ink

In e2e/specs/cover-pointer.spec.ts, the outline test allows FONT_BOX_SLACK of the ink height below the glyphs. WebKit sizes an SVG text element box from the whole font line metrics, and with a fallback font such as Noto Serif for Georgia the box reaches past the descenders by a fraction of the line. Asserting the outline ends exactly at the glyph ink fails in WebKit.

Governs: `e2e/specs/cover-pointer.spec.ts`

### A fixed Cover Label exactly as wide as its text stays one row in its text box

In e2e/specs/cover-pointer.spec.ts, the tight fixed Label describe opens a Label whose box is exactly as wide as its text. The desktop WebKitGTK engine shapes the text box text differently unless the box keeps the kerning the layout measured with, and a hairline difference wraps the last word onto a second row (#800). Changing the box width or dropping that kerning makes the one row assertions fail.

Governs: `e2e/specs/cover-pointer.spec.ts`

### The pan test in e2e/specs/cover-svg.spec.ts reads one pan step from the first Alt+Arrow press because PAN_STEP_MM uses page units

PAN_STEP_MM in src/pages/CoverDesigner.tsx is 20 page millimetres and the page rect sits inside the zoomed svg. The pan test in e2e/specs/cover-svg.spec.ts therefore reads one step size on screen from its first Alt+ArrowLeft press. Hardcoding that step in screen pixels breaks the remaining pan assertions at any zoom other than the one it assumes.

Governs: `e2e/specs/cover-svg.spec.ts`

### Layers rows in e2e/specs/cover-svg-templates.spec.ts are asserted after the Template picker closes because the open picker hides the Layers card

While the Template picker is open it hides the Layers card from assistive tech. The test in e2e/specs/cover-svg-templates.spec.ts therefore checks the Cover Label rows after Escape closes the picker. Checking them while the picker is open finds no rows even when the Layers are correct.

Governs: `e2e/specs/cover-svg-templates.spec.ts`
### The cover pan step mirrors the Maps step.

In src/pages/CoverDesigner.tsx PAN_STEP_MM holds the Maps keyboard pan step in page millimetres for controller panBy calls. The millimetre unit matches the page coordinate contract rather than doc pixels. Changing the unit or value breaks parity with the Maps editor the Cover Designer ports.

Governs: `src/pages/CoverDesigner.tsx`

### The route book guard rejects the previous book.

In src/pages/CoverDesigner.tsx currentBook accepts the store book only when its id equals the route bookId. The store can still hold the Book from the previous route until loadBook resolves for the new route. Dropping the id guard renders the wrong Book cover during navigation.

Governs: `src/pages/CoverDesigner.tsx`

### The cover controller outlives editor recreation through refs.

In src/pages/CoverDesigner.tsx the controller memo depends only on editor and reads defaults and localized Layer names through refs. The controller owns the view, so a new controller drops zoom, pan, and tool. Ref reads keep colour picks and language changes from rebuilding it.

Governs: `src/pages/CoverDesigner.tsx`

### Cover export loads lazily outside the editor chunk.

In src/pages/CoverDesigner.tsx handleExport dynamically imports exportCover from the covers export module. The lazy import keeps the export rasterizers out of the editor chunk. A static import downloads rasterizer code with every Cover Designer load.

Governs: `src/pages/CoverDesigner.tsx`

### Insert selection also opens the picture chooser.

In src/pages/CoverDesigner.tsx selectInsertTool sets the insert tool and immediately opens the insert picker. A keyboard author therefore adds a Picture without walking to the Insert card. Splitting the actions forces keyboard users through the card before choosing a file.

Governs: `src/pages/CoverDesigner.tsx`

### Picture insertion returns the tool to select.

In src/pages/CoverDesigner.tsx handleInsertFile switches to the select tool after dispatching addPicture. The inserted picture arrives in and selected, and Select is the tool that can place it. Staying on Insert leaves the new picture unplaceable until a manual tool switch.

Governs: `src/pages/CoverDesigner.tsx`

### Cover pill controls render once for pill and overflow.

In src/pages/CoverDesigner.tsx the same templatesButton, sizeSelect, exportButton, and saveButton elements render in the top-right pill and in the narrow overflow popover. CoverChrome stylesheet rules show one copy at a time by width. Forking the elements duplicates Cover only control behavior across the two copies.

Governs: `src/pages/CoverDesigner.tsx`

### The command palette button stays outside the overflow.

In src/pages/CoverDesigner.tsx CommandPaletteButton renders beside the pill overflow at every width. A touch only author therefore reaches the palette without opening the overflow popover. Moving the button inside the overflow hides command access behind an extra touch step.

Governs: `src/pages/CoverDesigner.tsx`
