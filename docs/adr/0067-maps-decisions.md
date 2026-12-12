---
status: accepted
---


# Maps decisions

Decisions in the Maps Built-in Plugin (plugins/maibuk-maps/), recovered from code comments under ADR 0045. Built-in Plugin decisions live in docs/adr/ with the other area decision ADRs (0046 to 0063), not beside the Plugin: GLOSSARY.md beside a Plugin holds its vocabulary, while these records govern code that reviewers must find from the repo-wide ADR index. This placement also governs the Reader (#1197) and Clock, MCP, and Echoes (#1198) sweeps. They refine ADR 0039, which records why Maps is a Built-in Plugin, and ADR 0044, which sanctions the host copies of the Map modules for the Cover Designer.

## Decisions

### The Maps asset Library writes pictures and their index through one serial queue and removes the picture when the index write fails

In plugins/maibuk-maps/assets.ts, createAssetStore serializes every Library write through one queue so overlapping uploads cannot act on a stale assets index. saveAsset writes the asset:<id> picture before its assets index row and deletes the picture again when the index write fails, so a listed asset is always loadable. The assets index holds picker rows without picture bytes and malformed rows are dropped on read, so the Library loads bytes only when an Element draws a picture.

Governs: `plugins/maibuk-maps/assets.ts`

### Library picture names are trimmed and cut to MAX_NAME_LENGTH because that is the bound a Map name already has

In plugins/maibuk-maps/assets.ts, assetName trims an uploaded file name and cuts it to MAX_NAME_LENGTH, the same bound a Map name has. A picker can draw the name whole and the host does not refuse the asset row or option label for an overlong name. Removing or lengthening the cut brings back the host refusal the cut exists to prevent.

Governs: `plugins/maibuk-maps/assets.ts`

### The Maps Frame declares its label fonts in a linked stylesheet with relative URLs

The Map Label faces in plugins/maibuk-maps/assets/ui/fonts.css are declared in a linked stylesheet, not an inline style, because the Frame shim rewrites a relative url() inside a stylesheet it can read and in [style] attributes, but not in an inline style's url(). Inlining the @font-face rules leaves the faces unloaded in the Frame, so labels draw in a fallback face instead of the family the scene names. The declarations use relative URLs and font-display: block, and they omit the PDF Font, which the Worker sends over the Frame port and map.js registers, so a pdf label draws in the author's installed face or falls back to a serif when none is installed.

Governs: `plugins/maibuk-maps/assets/ui/fonts.css`

### The Map Frame in plugins/maibuk-maps/assets/ui/map.js runs as a classic script and exchanges page millimetres over window.maibuk.port

plugins/maibuk-maps/assets/ui/map.js is a classic script, not a module, because a relative import cannot resolve in the Frame opaque origin and Preact and htm arrive as window.htmPreact from the vendored library beside it. Only the Frame document has a canvas and a DOM, so the Worker sends the scene and asset bytes over window.maibuk.port and asks the Frame to rasterize exports and ingest uploaded pictures. Points cross the port in page millimetres and the Frame converts pointer screen pixels through the svg getScreenCTM, using the surface pixel size so handles keep their screen size at every zoom. Turning the file into a module or crossing screen pixels breaks import resolution in the opaque origin and makes pointer positions drift with zoom and pan. The header note ties the surface to issues #745, #746, #748, #749, #750, #766, #751, #756, #777, and #795. Tests inject a point converter, a screen scale, and a cleanup seam through `globalThis.__mapTestHooks`; production never defines it. The wire shapes mirror frame-protocol.ts.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### Scene supplied definitions ids in plugins/maibuk-maps/assets/ui/map.js match FILTER_ID only

The FILTER_ID pattern in plugins/maibuk-maps/assets/ui/map.js admits only letters, digits, underscore, and hyphen for definitions ids read from a scene. A scene id is interpolated into SVG references and attributes, so any other character would let scene data write an attribute of its own. Relaxing the pattern reopens that injection path into the drawn markup.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### The page clip in plugins/maibuk-maps/assets/ui/map.js clips scene art to the page while overlays stay outside it

PAGE_CLIP_ID in plugins/maibuk-maps/assets/ui/map.js names the clip path that keeps scene drawing inside the page rectangle, as an export crops it. The view pans and zooms past the page edge, so unclipped art would show in the Frame yet never reach the exported picture. Overlays, handles, and the live stroke stay outside the clip so the author still sees the gesture in progress.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### A pan in plugins/maibuk-maps/assets/ui/map.js slides the local view and reports to the Worker once on release

The panDrag state in plugins/maibuk-maps/assets/ui/map.js slides the Frame view locally during the gesture and sends the accumulated pan to the Worker on release. Sending each pointermove to the Worker forces a whole scene rebuild and redraw per move, about sixty times a second, which a large Map cannot keep up with. Reporting per move or dropping the local slide brings back that round trip and the lag it causes.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### Uploaded picture bytes in plugins/maibuk-maps/assets/ui/map.js are drawn live as blob URLs and in raster exports as data URIs

assetSources in plugins/maibuk-maps/assets/ui/map.js stores each uploaded picture under both a blob URL for the live canvas and a data URI for rasterize requests, keyed by asset id. A browser loads no subresource, blob included, into an SVG drawn as an image, so raster pictures and export fonts must travel inside the SVG as data URIs. Using the blob URL in raster markup leaves export pictures missing, and resending bytes in every scene repeats work the id keying avoids.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### Clip Paths in plugins/maibuk-maps/assets/ui/map.js clippedArt sit on the grouping element rather than on each shape

clippedArt in plugins/maibuk-maps/assets/ui/map.js puts a shared Clip Path on a group element with no transform, never on the shape itself. SVG applies a clip path in the user space of the referencing element, so a scattered Stamp transform would carry the clip away from page millimetres and the Stamp would vanish outside the page. Moving the clip onto the shape breaks that placement and can make clipped art disappear.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### Text on a path in plugins/maibuk-maps/assets/ui/map.js textNodes writes x and y only for text drawn at a point

In textNodes in plugins/maibuk-maps/assets/ui/map.js, a text element on a baseline writes no x or y, while a point text writes both. Chromium drops the textPath and paints nothing when the same text element also carries x, laying the run out at the origin instead. Adding x and y to a path text makes curved Map Labels vanish in Chromium.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### Screen scale in plugins/maibuk-maps/assets/ui/map.js screenScale derives from the surface size and page view rather than a screen matrix

screenScale in plugins/maibuk-maps/assets/ui/map.js computes screen pixels per page millimetre as the tighter of the surface and view ratios, because the svg fills the surface and fits the page with meet. It answers before the first draw puts an svg in the document, which a screen matrix cannot do. Replacing it with a matrix lookup leaves handles unsized before the first draw and in documents with no layout.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### The readout chip in plugins/maibuk-maps/assets/ui/map.js transformReadout sizes its background from a fixed glyph advance

transformReadout in plugins/maibuk-maps/assets/ui/map.js sizes the chip background as text length times a fixed CHIP_ADVANCE fraction of the font size, because the Frame cannot measure a glyph. The Frame body font is a system sans, so the fixed advance keeps the background behind the drawn text. Dropping the fixed advance or changing the body font lets chip text spill past its background.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### A Select drag in plugins/maibuk-maps/assets/ui/map.js followDrag accumulates pointer steps converted through the screen matrix of the moment

followDrag in plugins/maibuk-maps/assets/ui/map.js adds each pointer step converted at that moment and never converts the press start against the current point. Selecting an Element can change host panel heights and move the Frame under a still pointer mid drag, so the start and current points can sit in two different screen matrices. Measuring start to current in two matrices jumps the Element by the layout shift.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### Opening the label text box in plugins/maibuk-maps/assets/ui/map.js openLabelEditor focuses the Frame window during the press user activation

openLabelEditor in plugins/maibuk-maps/assets/ui/map.js focuses the Frame window during the press user activation before focusing the new textarea. Firefox leaves the Frame window unfocused after a press the Frame cancels, so the field would otherwise fail to take focus and the box would close at once. A Frame the host holds focus away from stays unfocused and shows no box.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### An empty label text box in plugins/maibuk-maps/assets/ui/map.js promptWidth measures its prompt by writing the placeholder into the field for one read

promptWidth in plugins/maibuk-maps/assets/ui/map.js writes the placeholder into the textarea in italic for the single scroll width read, then clears it. A placeholder contributes nothing to a textarea scroll width, so reading the empty field measures zero and the prompt is clipped. The quarter em added to the read holds the slant the last italic letter leans past its advance.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### Tab in plugins/maibuk-maps/assets/ui/map.js onLabelEditorKey commits the label text box explicitly while still allowing focus to move

onLabelEditorKey in plugins/maibuk-maps/assets/ui/map.js commits on Tab without preventing the default focus move. Firefox sends the text box no blur when focus leaves the Frame for the host, so waiting for blur would leave the editor open and its keys captured after focus moved. Committing on Tab preserves both the text and the focus move.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### A double click in plugins/maibuk-maps/assets/ui/map.js onDoubleClick resolves its target from the point under the pointer rather than the captured event target

onDoubleClick in plugins/maibuk-maps/assets/ui/map.js resolves the hit with document.elementFromPoint before falling back to the event target. Pointer capture from the press retargets the double click to the svg, so the event target no longer names the Element or bend handle under the pointer. Trusting the target alone misses the label a straight bend handle stands for.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### A Shape drag in plugins/maibuk-maps/assets/ui/map.js endShape uses the Shift state recorded during the drag rather than the pointerup Shift state

endShape in plugins/maibuk-maps/assets/ui/map.js takes constrain from the stored shapeDraft, which pointerdown and pointermove recorded. Releasing Shift just before lifting the button changes the pointerup state without changing the preview the author saw. Reading Shift from pointerup sends an unsquared Shape after a preview that squared it.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### A refused Map Label face in the Frame falls back to a serif

registerFont in plugins/maibuk-maps/assets/ui/map.js adds a FontFace inside a try whose catch is empty. A face the engine will not take leaves the Map Label text in the fallback serif instead of failing the scene. Surfacing the refusal would break label drawing for a face the platform rejected.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### Window pointer endings in plugins/maibuk-maps/assets/ui/map.js forgetPointer clear pointer tracking for presses that never took capture on the surface

forgetPointer in plugins/maibuk-maps/assets/ui/map.js deletes the pointer from pointerClients on window pointerup and pointercancel, and ends a pinch whose finger lifted off the surface. Bucket, Insert, Text, and Pen presses take no capture, so a finger that slid off the drawing and lifted would otherwise stay counted in pointerClients. A stale counted finger turns the next single finger press into a pan.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### The wheel listener in plugins/maibuk-maps/assets/ui/map.js is not passive so a Ctrl wheel pinch is not also a page zoom

The wheel listener registration in plugins/maibuk-maps/assets/ui/map.js passes passive false when adding onWheel to the surface. A trackpad pinch arrives as a Ctrl wheel event, and preventing its default zoom requires a non passive listener. A passive listener leaves the page zooming alongside the Map zoom.

Governs: `plugins/maibuk-maps/assets/ui/map.js`

### Uploaded SVG cleaning runs in the Frame and only the cleaned markup is kept

In plugins/maibuk-maps/assets/ui/svg-ingest.js, sanitizeSvg cleans an uploaded picture in the Frame as a classic script loaded before map.js, because the Worker that keeps its bytes has no DOM. DOMPurify strips forbidden content, every surviving reference and paint is checked in scrubAttributes, and the Library keeps the sanitized markup, never the uploaded bytes. Cleaning in the Worker, loading the rules with the page script, or storing the original bytes would let scripts, handlers, HTML islands, or network references into a Custom Stamp and would make the rules untestable on their own.

Governs: `plugins/maibuk-maps/assets/ui/svg-ingest.js`

### An unparsable url reference fails closed in SVG ingest

In plugins/maibuk-maps/assets/ui/svg-ingest.js, hasOnlyLocalUrls returns false when a value contains url( but URL_REFERENCE matches nothing. scrubAttributes then drops the attribute, so a reference this regex cannot read never survives. Returning true for an unreadable reference would let an unparsable fetch or import through into the stored picture.

Governs: `plugins/maibuk-maps/assets/ui/svg-ingest.js`

### SVG ingest drops every attribute that points outside the picture

In plugins/maibuk-maps/assets/ui/svg-ingest.js, scrubAttributes removes event handlers, non-fragment href and src attributes, and any attribute whose url references fail hasOnlyLocalUrls. DOMPurify alone leaves picture references that can reach the network. Keeping them would tell an unchosen host which Map was open and would store a picture that fetches beyond the Library.

Governs: `plugins/maibuk-maps/assets/ui/svg-ingest.js`

### A shape with no fill counts as one black paint in SVG ingest

In plugins/maibuk-maps/assets/ui/svg-ingest.js, paintsOf gives a shape with no fill attribute the SVG default paint, black, and gives a line no fill because a line encloses no area. isRecolorable therefore sees a colourless drawing as one paint and a second explicit colour beside an unfilled shape as two. Defaulting every missing fill to none would hide the black paint, mark shaded pictures recolorable, and let a Custom Stamp tint away their shading. sanitizeSvg in plugins/maibuk-maps/assets/ui/svg-ingest.js treats a shape that writes no fill as painted black, matching the SVG default fill. A drawing with no written colour therefore counts as a single-paint picture and stays recolorable. Treating an unpainted shape as transparent misclassifies one-colour Custom Stamp pictures as not recolorable.

Governs: `plugins/maibuk-maps/assets/ui/svg-ingest.js`, `plugins/maibuk-maps/svg-ingest.test.ts`

### A Custom Stamp tints only a picture drawn in a single paint

In plugins/maibuk-maps/assets/ui/svg-ingest.js, isRecolorable returns true only when paintsOf finds one named paint across the picture. A two-colour picture keeps its own colours because tinting it would lose its shading, so the properties panel offers no colour for it. Counting two paints as recolorable would flatten shaded Custom Stamps into the Stamp colour.

Governs: `plugins/maibuk-maps/assets/ui/svg-ingest.js`

### SVG ingest refuses a non-SVG file and stores only sanitized markup

In plugins/maibuk-maps/assets/ui/svg-ingest.js, sanitizeSvg returns null when the cleaned text is not an SVG document, so a file that is not a picture is refused rather than stored. It returns XMLSerializer output for the cleaned root, and that sanitized markup is what the Library keeps. Returning the uploaded text would store the scripts, handlers, and external references that cleaning removed.

Governs: `plugins/maibuk-maps/assets/ui/svg-ingest.js`

### Cleaned SVG markup is parsed as XML, not HTML

In plugins/maibuk-maps/assets/ui/svg-ingest.js, sanitizeSvg parses cleaned markup with DOMParser as image/svg+xml. An HTML parse would accept a fragment and lose the SVG namespace the file declared, so later checks and serialization would work on the wrong document. Parsing as XML preserves the declared namespace for scrubAttributes, isRecolorable and serialization.

Governs: `plugins/maibuk-maps/assets/ui/svg-ingest.js`

### SVG ingest is exposed as a Frame global, not a module export

In plugins/maibuk-maps/assets/ui/svg-ingest.js, the classic script assigns sanitizeSvg and FORBID_TAGS to globalThis.maibukSvgIngest because the Frame loads the file before map.js with no module system to export it. Converting the assignment to a module export would leave the Frame with nothing to read. The global is the loading contract between this file and the Frame page.

Governs: `plugins/maibuk-maps/assets/ui/svg-ingest.js`

### Maps autosave serializes writes and keeps a failed document pending for retry

In plugins/maibuk-maps/autosave.ts, createAutosave schedules only the latest Map document after a quiet period and runs saves through one queue. Closing the editor flushes the pending document before the page goes away. A failed save stays pending, so the next flush or edit retries it instead of losing the edit.

Governs: `plugins/maibuk-maps/autosave.ts`

### A failed Maps autosave drain does not overwrite a newer pending document

In plugins/maibuk-maps/autosave.ts, the drain function inside createAutosave restores a failed document only when no newer document is pending. A newer edit that arrived during the failed save stays pending. Restoring unconditionally overwrites that newer edit with stale content.

Governs: `plugins/maibuk-maps/autosave.ts`

### The editor chrome keyboard tests render Tooltip children directly instead of the real Tooltip

In plugins/maibuk-maps/editor-chrome.test.tsx, the Tooltip mock renders only its children. A focused button opens its Tooltip and Floating UI then reads computed style up the whole ancestor chain, which in jsdom took 38% of a keyboard test's time (#850). No test in the file asserts a Tooltip, so restoring the real Tooltip brings back that cost and risks the keyboard tests timing out.

Governs: `plugins/maibuk-maps/editor-chrome.test.tsx`

### Each editor chrome keyboard path stays in its own test

In plugins/maibuk-maps/editor-chrome.test.tsx, each keyboard path through the floating editor chrome runs in its own test, with the editor opened per test. Walking them in one test took most of its timeout on a loaded CI shard. Merging them back risks timeouts on loaded shards even where the assertions pass quickly on an idle machine.

Governs: `plugins/maibuk-maps/editor-chrome.test.tsx`

### The Maps editor export tests stub the global Blob with Node's Blob

In plugins/maibuk-maps/editor-export.test.tsx, the Export panel and narrow editor suites stub the global Blob with Node's Blob from node:buffer in a beforeEach. jsdom's Blob is a stand-in class that the in-process MessageChannel turns into a plain object, while Node's Blob crosses the port the way a browser's does. Removing the stub breaks the host save flow under test, because the saved picture would arrive as a plain object instead of as Blob bytes.

Governs: `plugins/maibuk-maps/editor-export.test.tsx`

### The chrome keyboard paths stay one test each

The chrome keyboard-path tests in plugins/maibuk-maps/editor-layers.test.tsx stay split one path per test. Walked in one test they took most of its timeout on a loaded CI shard, so merging them breaks the suite under load.

Governs: `plugins/maibuk-maps/editor-layers.test.tsx`

### A refused Element drag in the Map editor still sends a Frame scene

In plugins/maibuk-maps/editor.ts, handleFrameMessage answers a refused move with a scene. The Frame in plugins/maibuk-maps/assets/ui/map.js keeps its drag preview until the next scene arrives, so sending no scene would leave the Element displaced on screen after the editor refused the drag. Sending the scene puts the Element back where it was.

Governs: `plugins/maibuk-maps/assets/ui/map.js`, `plugins/maibuk-maps/editor.test.ts`, `plugins/maibuk-maps/editor.ts`

### The zoom tests' viewRect helper mirrors viewRect in the Frame script

In plugins/maibuk-maps/editor.test.ts, the viewRect helper computes the page rectangle the way viewRect in plugins/maibuk-maps/assets/ui/map.js computes it: zoom crops around the page centre and pan slides the crop. The Frame script is hand-written and is not imported by the test, so the helper must move with it. Simplifying the crop or the slide in the helper makes the zoom and pan tests measure a view the Frame never draws.

Governs: `plugins/maibuk-maps/assets/ui/map.js`, `plugins/maibuk-maps/editor.test.ts`

### The Map editor keeps view state out of history and persistence and keeps labelFont outside undo

In plugins/maibuk-maps/editor.ts, createMapEditor keeps zoom, pan, tool, selection, current line style, current Fill colour, current Stamp size, and Roughen strength as unsaved view state outside the undo history, while labelFont rides in the saved MapDocument but outside the history state. Every edit commits through history.commit and schedules autosave through MapStore.save, and the module imports only plugin files. Putting view state in history makes undo restore view changes, and putting labelFont in history makes undo revert the font a new label takes.

Governs: `plugins/maibuk-maps/editor.ts`

### Only a Place-button Map Label asks the host to take the caret

In plugins/maibuk-maps/editor.ts, labelTextFocus counts only Place Map Label requests for the host panels, while a label placed or double clicked in the Frame opens the Frame text box and the host never takes the caret for it. Counting Frame placements too steals focus in the host panel from the Frame text box the author is typing in. In plugins/maibuk-maps/editor.ts, insertLabel raises labelTextFocus only when no point is given and sets pendingLabelEdit when the Frame click gave a point. Raising the counter for a Frame click moves the host caret while the Frame text box is open.

Governs: `plugins/maibuk-maps/editor.ts`

### A pending Map Label edit rides on exactly one scene

In plugins/maibuk-maps/editor.ts, pendingLabelEdit and sendScene carry a Frame text box request on one scene only and then clear it. Carrying it on later scenes or on a reconnected Frame reopens a text box the author already left. In plugins/maibuk-maps/editor.ts, sendScene reads pendingLabelEdit, clears it, and puts it on that one scene. Leaving it set reopens the Frame text box on every later scene and on reconnect.

Governs: `plugins/maibuk-maps/editor.ts`

### Only the newest attached Frame receives scenes

In plugins/maibuk-maps/editor.ts, attachFrame replaces the single frame port on a remount so a detached Frame stops receiving scenes. Keeping the old port makes a page that no longer shows the Map keep drawing it.

Governs: `plugins/maibuk-maps/editor.ts`

### Each picture's bytes cross to the Frame once per attachment

In plugins/maibuk-maps/editor.ts, sentAssets and loadingAssets in createMapEditor track ids already sent to the attached Frame and ids being read, while scene messages carry ids alone and never picture bytes. Sending bytes per scene repeats large port traffic for every scene that names the same picture. In plugins/maibuk-maps/editor.ts, sendAssets sends only ids the attached Frame has not been sent and retries a failed or missing read on the next scene, while scenes carry ids alone. Sending in every scene repeats the bytes, and treating a failed read as sent leaves the Element undrawn until the Map reopens.

Governs: `plugins/maibuk-maps/editor.ts`

### The Worker sends both Pen draft plural forms because the Frame counts its draft

In plugins/maibuk-maps/editor.ts, penDraftLabel sends singular and plural forms translated for counts 1 and 2 because the Frame counts its own Pen draft points and picks the form. Sending one form gives the wrong plural in languages that distinguish the count.

Governs: `plugins/maibuk-maps/editor.ts`

### A late asset read never posts to a replaced Frame

In plugins/maibuk-maps/editor.ts, sendAssets compares the captured port with the current frame after each load resolves. Posting to the captured port after a remount sends picture bytes to a dead port and never reaches the Frame now attached, which loads its own copies on attach.

Governs: `plugins/maibuk-maps/editor.ts`

### Every committed edit reconciles live Fills in the same undo step and undo never reconciles

In plugins/maibuk-maps/editor.ts, edit passes every new Elements list through reconcileFills before history.commit, and a Map Line move passes its offset so a Fill follows a face that moved whole. Undo and redo restore history states as they are and never reconcile. Reconciling at undo or skipping the offset rewrites Fills the author did not touch in that step or strands a Fill on a face that moved.

Governs: `plugins/maibuk-maps/editor.ts`

### A colour pick equal to a Style colour stores the role name so it follows a Style switch

In plugins/maibuk-maps/editor.ts, storedColor stores the preferred Style role name when a picked hex equals a colour of the current Map Style, and stores the hex itself otherwise. Storing the hex leaves the Element fixed when the Style changes, and ignoring preferred stores an arbitrary shared role when two roles carry the same colour. In plugins/maibuk-maps/editor.ts, setFillColor stores a Bucket colour through storedColor so a Style colour keeps its role name in currentFillColor. Storing the hex makes new Fills ignore a later Style switch. In plugins/maibuk-maps/editor.ts, setLineColor stores a Map Line colour through storedColor with the line's own role preferred, so a river picking up the river ink stores the role. Storing the hex stops the river following the Map Style.

Governs: `plugins/maibuk-maps/editor.ts`

### Keyboard placements land at the page-clamped view centre

In plugins/maibuk-maps/editor.ts, viewCentre clamps the view centre onto the page before keyboard placement uses it. The view can pan past the page edge, so an unclamped centre places Elements outside the page that an export crops away.

Governs: `plugins/maibuk-maps/editor.ts`

### An exact Shape line stores the outline its numbers draw as its points

In plugins/maibuk-maps/editor.ts, newShapeLine stores shapeOutline points and curves on the Map Line alongside its MapShape numbers. The Frame, the preview, the Eraser, and Fill handling read the line points, so storing numbers alone makes those readers draw and cut a different outline than the Shape numbers draw.

Governs: `plugins/maibuk-maps/editor.ts`

### The scale bar Stamp ignores the Insert card size

In plugins/maibuk-maps/editor.ts, insertStamp passes size undefined for SCALE_BAR_STAMP_REF and the card size for every other Stamp. Applying the card size sizes the scale bar by hand and breaks the reading its page width carries.

Governs: `plugins/maibuk-maps/editor.ts`

### A new Map Label falls back to the default font without discarding the Map's picked font

In plugins/maibuk-maps/editor.ts, nextLabelFont returns undefined when doc.labelFont has no face in this build or is the PDF Font with none installed, without rewriting doc.labelFont. Clearing the pick loses the author's font on a device that later gains the face, while using it draws the browser fallback face.

Governs: `plugins/maibuk-maps/editor.ts`

### A refused Select drag still answers with a scene so the Frame preview reverts

In plugins/maibuk-maps/editor.ts, moveDragged sends a scene when the Worker refuses a drag for a locked, hidden, missing, or unmovable Element or a zero offset. The Frame keeps its drag preview until a scene arrives, so not answering leaves the Element drawn where the refused drag dropped it.

Governs: `plugins/maibuk-maps/editor.ts`

### A label text commit answers with a scene even when nothing changes

In plugins/maibuk-maps/editor.ts, applyMessage sends a scene after a labelText commit that wrote nothing. The Frame hides the label ink until a scene answers, so staying silent leaves the label invisible after an unchanged or refused commit.

Governs: `plugins/maibuk-maps/editor.ts`

### A refused bend drag still answers with a scene so the Frame preview reverts

In plugins/maibuk-maps/editor.ts, bendDragged sends a scene when the Worker refuses a bend for a locked, hidden, or missing label or the bend it already has. The Frame keeps its bend preview until a scene arrives, so not answering leaves the label drawn with a curve the Map does not hold.

Governs: `plugins/maibuk-maps/editor.ts`

### A refused transform drag still answers with a scene so the Frame preview reverts

In plugins/maibuk-maps/editor.ts, transformDragged sends a scene when the Worker refuses a transform drag and otherwise commits through the same setters the panel numbers use. The Frame keeps its preview until a scene arrives, so not answering leaves the Element drawn in the rejected box.

Governs: `plugins/maibuk-maps/editor.ts`

### A label transform handle scales cap size and sets a fixed width only for a side

In plugins/maibuk-maps/editor.ts, transformDragged uses the named cap size for a corner, turn, or pinch and scales the box with it, taking the new width for a fixed box and letting an auto box follow its text, while a side handle sets only a fixed width. Treating a side like a corner grows the type, and giving an auto box the dragged width freezes a width its text no longer owns.

Governs: `plugins/maibuk-maps/editor.ts`

### Zoom keeps the page point under the pointer in place by mirroring the Frame view crop

In plugins/maibuk-maps/editor.ts, zoomAt matches the Frame viewRect in assets/ui/map.js, which crops about the page centre and slides by panX and panY, so the pointed page point keeps its screen place as the zoom ratio shrinks its distance from the centre. Zooming about the centre instead makes the content drift away from the pointer on every gesture.

Governs: `plugins/maibuk-maps/editor.ts`

### Replacing the Frame rejects its pending requests instead of leaving them hanging

In plugins/maibuk-maps/editor.ts, attachFrame rejects rasterRequests and ingestRequests pending on the old Frame when a different port attaches. The old Frame will never answer, so leaving the promises pending hangs exports and ingests.

Governs: `plugins/maibuk-maps/editor.ts`

### A newly connected Frame is sent every picture the Map names again

In plugins/maibuk-maps/editor.ts, attachFrame clears sentAssets for a fresh Frame and sendAssets sends each named picture once. Keeping the old sent set leaves every Custom Stamp, Custom Fill, and Map Image undrawn in a Frame that holds no bytes yet.

Governs: `plugins/maibuk-maps/editor.ts`

### Clearing a Fill colour override leaves the land role instead of no colour

In plugins/maibuk-maps/editor.ts, clearElementColor sets a Fill cleared of its override to the land role. A Fill always covers something, so deleting the colour leaves it covering nothing instead of following the Map Style as land.

Governs: `plugins/maibuk-maps/editor.ts`

### Clearing a line, Stamp, or label colour override drops the field so the Map Style supplies it

In plugins/maibuk-maps/editor.ts, clearElementColor deletes the colour field from a Map Line, Stamp, or Map Label whose colour is an override, and leaves a role colour untouched because the Style already supplies it. Writing a replacement colour pins a value the Style switch should move.

Governs: `plugins/maibuk-maps/editor.ts`

### Picking a label font updates the document pick outside undo history

In plugins/maibuk-maps/editor.ts, setLabelFont writes doc.labelFont so autosave stores the pick for the next Map Label, while updateElement commits only the Element edit to history. History restores Elements and Map Style only, so putting labelFont in history makes undo revert the font a new label takes, and leaving it out of the document loses the pick on reopen.

Governs: `plugins/maibuk-maps/editor.ts`

### A new asset Library resets which pictures the Frame holds

In plugins/maibuk-maps/editor.ts, setAssetLibrary clears sentAssets when the Library source changes. A different Library can name different pictures under the same ids, so keeping the sent set leaves the Frame drawing bytes from the last Library or drawing nothing for ids it never received.

Governs: `plugins/maibuk-maps/editor.ts`

### plugins/maibuk-maps/export.ts keeps fitUnderCap canvas free by taking its encoder from the caller

`fitUnderCap` in `plugins/maibuk-maps/export.ts` takes an `EncodeImage` encoder instead of touching a canvas, and the module imports only its own files and the SDK protocol constants. The Worker supplies the encoder that rasterizes the scene, so this core runs without a DOM canvas. Calling a canvas directly here breaks that Worker path.

Governs: `plugins/maibuk-maps/export.ts`

### Canvas rasters stay within the largest side Chromium and Firefox encode

`MAX_CANVAS_SIDE_PX` in `plugins/maibuk-maps/export.ts` caps a raster side at the largest side Chromium and Firefox encode. A wider or taller raster is not drawn at all by those browsers. Raising this cap makes large print exports silently blank instead of larger.

Governs: `plugins/maibuk-maps/export.ts`

### Canvas rasters stay within the largest area Chromium and Firefox encode

`MAX_CANVAS_AREA_PX` in `plugins/maibuk-maps/export.ts` caps raster area at the largest area Chromium and Firefox encode. A larger raster is not drawn at all by those browsers. Raising this cap breaks drawing on those browsers rather than enlarging the export.

Governs: `plugins/maibuk-maps/export.ts`

### Place alt text is capped so its escaped form stays inside the insert envelope margin

`ALT_TEXT_MAX_CHARS` in `plugins/maibuk-maps/export.ts` bounds alt text so its escaped form stays far inside `INSERT_ENVELOPE_MARGIN_BYTES`. That leaves the insert message cap measuring the picture data URI instead of author typed text. Raising this bound without raising the margin lets alt text crowd out the picture allowance.

Governs: `plugins/maibuk-maps/export.ts`

### The insert envelope margin reserves room below the 4 MB Plugin message cap for wrapper, alt text, and envelope

`INSERT_ENVELOPE_MARGIN_BYTES` in `plugins/maibuk-maps/export.ts` reserves space below Maibuk's 4 MB message cap for the HTML wrapper, escaped alt text, and message envelope, so only the data URI must fit under the rest. `ALT_TEXT_MAX_CHARS` bounds the alt text inside this margin whatever the author types. Shrinking the margin lets a Place message exceed the host cap even when the picture fits its own allowance.

Governs: `plugins/maibuk-maps/export.ts`

### maxDpiForPrint caps DPI by both canvas side and area limits and returns a whole DPI

`maxDpiForPrint` in `plugins/maibuk-maps/export.ts` bounds DPI by `MAX_CANVAS_SIDE_PX` on each side and by `MAX_CANVAS_AREA_PX`, so a rectangular page is bounded by its long side. It returns a whole DPI so the field, size text, and log line name the same value, and reads the width at the panel minimum so a stray zero still answers a real DPI. Removing these bounds lets a wide print size at high DPI produce a raster no canvas encodes.

Governs: `plugins/maibuk-maps/export.ts`

### Binary string building stays within a per call byte chunk so argument spreading stays within stack limits

`BINARY_STRING_CHUNK_BYTES` in `plugins/maibuk-maps/export.ts` limits one `String.fromCharCode` call, and `binaryString` builds a multi-megabyte picture in slices of this size. Spreading a whole picture as arguments exceeds what the stack holds. Removing the chunking breaks data URI building for large exports.

Governs: `plugins/maibuk-maps/export.ts`

### exportFileName handles only a blank Map name because the host cleans the rest of the save name

`exportFileName` in `plugins/maibuk-maps/export.ts` trims the Map name and falls back to `map` for a spaces only name, relying on the host `cleanSaveName` to drop path separators, characters Windows refuses, control characters, and leading dots. Duplicating that cleaning in the Plugin drifts from the host rules. Dropping the blank fallback leaves an empty base name for the host to save.

Governs: `plugins/maibuk-maps/export.ts`

### Maps faces node Map Lines and treat polygonize rings as faces with direct inside rings as holes

In plugins/maibuk-maps/faces.ts, findFaces nodes Map Lines that enclose Fills, snaps near ends, splits segments at crossings and touches, and passes the segments to @turf/polygonize. Each returned ring bounds the face inside it, with rings directly inside it as holes, and rings stay closed with the first point repeated at the end. Reversing this hands a nested closed line one face with no hole or an open ring, so a Fill covers the wrong area.

Governs: `plugins/maibuk-maps/faces.ts`

### Maps faces drop rings at the smallest face area noise threshold

In plugins/maibuk-maps/faces.ts, SMALLEST_FACE_AREA_MM2 in facesFromRings discards faces whose area is the floating point residue of subtracting a tiled ring children from the ring itself. The forcing case is an island ring beside the province rings that tile it, where the two sums share vertices. Keeping such a face gives a Fill an empty face that competes with the real province face beside it.

Governs: `plugins/maibuk-maps/faces.ts`

### Maps flattenLine samples the one linePath outline a Frame draws

In plugins/maibuk-maps/faces.ts, flattenLine samples the path written by linePath rather than evaluating a second Catmull-Rom spline for Fills. linePath is the one place a curved Map Line segment becomes geometry. A separate spline can diverge from the drawn Frame outline, so a Fill follows ground the author does not see.

Governs: `plugins/maibuk-maps/faces.ts`

### Maps nodeLines snaps dangling ends within tolerance and splits segments at every touch

In plugins/maibuk-maps/faces.ts, nodeLines snaps an open Map Line end that dangles within toleranceMm of another line, or of its own other end, onto the nearest point, and leaves wider gaps open. An end already touching another line stays put, so Template shared borders keep their junctions. Every segment is then cut at crossings and touches, and repeats and zero length segments are dropped. Removing the snap or the touching exemption loses hand drawn closures or moves exact junctions.

Governs: `plugins/maibuk-maps/faces.ts`

### Maps nodeLines reads dangling ends before snapping any end

In plugins/maibuk-maps/faces.ts, nodeLines computes the dangling ends of every Map Line before it moves any end. A snap therefore never decides whether another end counts as touching. Reading the ends after earlier snaps lets one moved end create or remove another line junction, changing which gaps close.

Governs: `plugins/maibuk-maps/faces.ts`

### Maps nodeLines precomputes segment bounds for the pair loops

In plugins/maibuk-maps/faces.ts, nodeLines builds a widened Bounds range for every segment before its crossing and touch pair loops. reconcileFills runs the noding on every edit, so the cheap range reject runs before segment geometry. Removing the bounds makes every edit pay full geometry for segment pairs whose ranges cannot meet.

Governs: `plugins/maibuk-maps/faces.ts`

### Maps facesFromRings derives faces from Turf rings because Turf 7.4 returns nested rings as polygons

In plugins/maibuk-maps/faces.ts, facesFromRings takes each @turf/polygonize ring as the boundary of the face inside it and the rings directly inside it as holes. Turf 7.4 returns a ring nested inside another as a polygon of its own instead of as a hole. A ring whose holes already cover it bounds no face and is dropped, because keeping it hands a Fill an empty face that fights the province beside it.

Governs: `plugins/maibuk-maps/faces.ts`

### Maps bundled fonts load as inlined data URIs and decode only on first export use

In plugins/maibuk-maps/font-bytes.ts, the four faces under assets/ui/fonts/ import as ?inline because the Worker cannot fetch a file the way the Frame fonts.css does. Vite turns each import into a base64 data URI in the Worker bundle, matching plugins/maibuk-reader/loaders.ts. Data URIs stay strings until an export asks, because decoding every face costs about half a megabyte of heap in sessions that never export.

Governs: `plugins/maibuk-maps/font-bytes.ts`

### Maps inlined font files build lazily because family names are undefined during module load

In plugins/maibuk-maps/font-bytes.ts, inlinedFontFiles builds its record on first use instead of at module load. maps.ts reaches this module through label layout, so MAP_LABEL_FONT_FAMILIES is not yet defined while the module loads. Building the record eagerly reads undefined family keys.

Governs: `plugins/maibuk-maps/font-bytes.ts`

### Maps bundledFontBytes decodes one face without decoding the other three

In plugins/maibuk-maps/font-bytes.ts, bundledFontBytes decodes only the family a Map Label names, or returns null for a family the Plugin does not ship. Label layout reads one face metrics once through it. Routing layout through bundledFonts decodes every face and costs about half a megabyte of heap.

Governs: `plugins/maibuk-maps/font-bytes.ts`

### The Maps Frame script mirrors the frame protocol typedefs because a classic script in an opaque origin cannot import the protocol module

In plugins/maibuk-maps/frame-protocol.ts, the Worker and the drawing Frame agree on messages only through this module, and the Frame script mirrors its shapes as JSDoc typedefs. The Frame script is a classic script in an opaque origin, so a relative import fails closed and a mirrored shape that drifts breaks the agreement. The Worker routes canvas and DOM work such as rasterizing exports and ingesting uploads to the Frame because the Worker has no DOM, and it sends each picture's bytes once per asset instead of in every scene.

Governs: `plugins/maibuk-maps/frame-protocol.ts`

### The Worker sends localized transform readout templates to the Maps Frame because the Frame cannot read Plugin catalogs

In plugins/maibuk-maps/frame-protocol.ts, TransformReadout carries the app-language chip templates with {{value}}, {{width}}, {{height}} and {{size}} placeholders. The Frame cannot read the Plugin catalogs, so the Worker sends all four templates and the Frame only substitutes numbers. Sending rendered numbers instead would leave the chip in the wrong language or missing the placeholder a given drag needs.

Governs: `plugins/maibuk-maps/frame-protocol.ts`

### The Worker sends both Pen draft label plural forms because the Frame cannot read Plugin catalogs and counts its own draft

In plugins/maibuk-maps/frame-protocol.ts, PenDraftLabel carries one and other forms with {{count}} for the in-progress Pen line surface name. The Frame cannot read the Plugin catalogs and counts its own draft points, so it picks the form by count in the categories the shipped languages use. Sending a single pre-rendered string would give the wrong plural form for every count except the one it was rendered for.

Governs: `plugins/maibuk-maps/frame-protocol.ts`

### A Maps Select drag sends one move message on release so the whole drag is one undo step

In plugins/maibuk-maps/frame-protocol.ts, FrameMoveMessage carries one Element's dx and dy in page millimetres after a Select drag. The Frame previews the drag itself and sends this message once on release, so the whole drag commits as one undo step and a press below the drag threshold or cancelled with Escape sends none. Sending intermediate positions would turn one drag into many undo steps.

Governs: `plugins/maibuk-maps/frame-protocol.ts`

### Map Label faces load from the linked fonts.css stylesheet

The Map Label @font-face rules live in the linked stylesheet plugins/maibuk-maps/assets/ui/fonts.css, which plugins/maibuk-maps/assets/ui/map.html links, not in an inline style element. The Frame shim rewrites a relative url() inside a stylesheet it can read to the file's blob URL, while an inline style element's url() is not rewritten that way. Moving the faces into an inline style leaves their url() pointing at a file that never loads, so Map Labels silently draw in a fallback font.

Governs: `plugins/maibuk-maps/assets/ui/fonts.css`, `plugins/maibuk-maps/assets/ui/map.html`, `plugins/maibuk-maps/frame.test.ts`

### Export raster SVGs carry picture bytes as data URIs

In plugins/maibuk-maps/assets/ui/map.js, withAssetHrefs replaces each asset: picture placeholder with a data URI carrying the picture bytes, or drops it when no bytes arrived, before the SVG is drawn as an image for a rasterize request. A browser loads no subresource into an SVG it draws as an image, a blob: URL included. Sending blob: URLs instead leaves the pictures blank in the rasterized export.

Governs: `plugins/maibuk-maps/assets/ui/map.js`, `plugins/maibuk-maps/frame.test.ts`

### Maps undo history holds whole Elements snapshots because every edit already produces a new array

In plugins/maibuk-maps/history.ts, createHistory stores whole Elements snapshots and judges changed by array reference rather than copying content. That works only while every edit produces a new array and never mutates the current one in place, and the history never touches storage so a reload starts fresh. An in-place edit silently rewrites the snapshots undo would restore.

Governs: `plugins/maibuk-maps/history.ts`

### Maps runtime catalogs live outside the host locale files and ship only one and other plural forms

In plugins/maibuk-maps/i18n.ts, the en and es catalogs live in locales/runtime/ because host locales files refuse unknown keys. The host supplies the app language at mount and on every change. A count string ships _one and _other forms, the only categories both shipped languages use.

Governs: `plugins/maibuk-maps/i18n.ts`

### The Maps Worker entry imports the Remote DOM polyfill before the Plugin SDK

plugins/maibuk-maps/index.tsx imports @/plugin-sdk/worker-ui before @/plugin-sdk because evaluating @/plugin-sdk touches HTMLElement before the Remote DOM polyfill installs the DOM globals in the Worker. Reversing the order crashes the Worker at startup with "HTMLElement is not defined". The import boundary test in plugins/maibuk-maps/import-boundary.test.ts guards this order. In plugins/maibuk-maps/index.tsx, the servePluginUi import from @/plugin-sdk/worker-ui stays first among the SDK imports. The code in @/plugin-sdk touches HTMLElement when it is evaluated, so evaluating it before the polyfill installs throws in the Worker. Reordering the imports breaks Worker startup.

Governs: `plugins/maibuk-maps/import-boundary.test.ts`, `plugins/maibuk-maps/index.tsx`

### Maps label layout measures once in the Worker so scene, export, and Place draw the same lines

In plugins/maibuk-maps/label-layout.ts, the Worker lays out every Map Label from bundled face hmtx advances plus letter spacing after every character, and nowhere else. Drawn text turns kerning and ligatures off, so what the browser paints is what was measured. Whitespace collapses as SVG default does. Measuring in the DOM or with kerning on makes the Frame, SVG export, and a Place break lines in different places.

Governs: `plugins/maibuk-maps/label-layout.ts`

### Maps labels in the author PDF Font measure with an estimated book-face advance

In plugins/maibuk-maps/label-layout.ts, PDF_FONT_ADVANCE_EM, PDF_FONT_ASCENT_EM, and PDF_FONT_DESCENT_EM estimate lines for the pdf font. The Frame receives the author PDF Font file from the host and the Worker layout never does, so no real advances exist there. The estimate keeps an auto label near its words and a fixed label wrapping near the real face.

Governs: `plugins/maibuk-maps/label-layout.ts`

### The Maps editor CSS reaches host Views through document structure because the Views expose no nameable class or attribute

In plugins/maibuk-maps/map-page.tsx, MAP_EDITOR_CSS lays out the Maps editor over host ui.View elements, which carry no nameable class or attribute, so the stylesheet reaches each control through the shape of the page it draws. The suite in plugins/maibuk-maps/layout-css.test.tsx holds every selector to the element it is meant for, found through what that element holds rather than through its place, except the one selector that sizes a whole row of controls. A host refactor that moves the Frame or a card then fails this suite instead of silently leaving the page rendering with its layout gone.

Governs: `plugins/maibuk-maps/layout-css.test.tsx`, `plugins/maibuk-maps/map-page.tsx`

### Stamp tiles in MAP_EDITOR_CSS take the column width because WebKitGTK shrinks aspect-ratio grid items to their picture

In plugins/maibuk-maps/map-page.tsx, the MAP_EDITOR_CSS rule for a Stamp tile sets width 100 percent and aspect-ratio 1. WebKitGTK, the Linux desktop app engine, resolves a grid item with an aspect ratio and normal alignment to start, so a tile with no width of its own shrinks to its picture natural size inside its column. Removing the column width shrinks the tiles on the Linux desktop app.

Governs: `plugins/maibuk-maps/layout-css.test.tsx`, `plugins/maibuk-maps/map-page.tsx`

### The Map page holds no Map state

In plugins/maibuk-maps/map-page.tsx, MapEditorView and createMapPage render from the runtime MapEditor snapshot and send every action through that editor. The editor owns history commits and autosave scheduling. A page that mounts after a Worker restart with no open Map therefore shows EmptyState instead of stale page state.

Governs: `plugins/maibuk-maps/map-page.tsx`

### The drawing Frame path keeps the assets prefix

In plugins/maibuk-maps/map-page.tsx, MAP_FRAME_SRC is assets/ui/map.html. The Plugin build copies assets verbatim and the host Frame loader looks up the copied path, as a page frame contribution does. Removing the assets prefix makes the host fail to load the drawing Frame.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Saving a Map writes one picture and logs one line

In plugins/maibuk-maps/map-page.tsx, saveMapImage saves an SVG with fonts embedded and pictures inlined, or a PNG rasterized in the Frame after the Frame swaps picture ids for held bytes. A cancelled files.save writes and logs nothing, and a saved picture logs one line with format, pixel size, and bytes. Logging a cancelled save or sending picture bytes in the rasterize message breaks the save contract.

Governs: `plugins/maibuk-maps/map-page.tsx`

### A saved SVG inlines its pictures

In plugins/maibuk-maps/map-page.tsx, saveMapImage resolves each picture id in the exported SVG to a data URI before calling files.save. A saved SVG then reads in Inkscape or a browser with no Library beside it. Leaving Library ids in the file makes the picture missing outside Maibuk.

Governs: `plugins/maibuk-maps/map-page.tsx`

### The rasterize message carries picture ids, never picture bytes

In plugins/maibuk-maps/map-page.tsx, saveMapImage sends svgAtPixelSize output to editor.rasterize with picture ids alone. The Frame already holds picture bytes and draws them into the raster. Adding bytes to the message duplicates large picture data across the Worker boundary for every export.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Place labels stay within the host UI string cap

In plugins/maibuk-maps/map-page.tsx, PLACE_LABEL_MAX is 512 UTF-16 code units for maibuk-select label and selectedKey values. The host refuses a longer UI string and stops the Plugin, so labels built from Library data are cut to the cap. Sending a longer author supplied label stops Maps.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Option lists fit the host cap without losing the selection

In plugins/maibuk-maps/map-page.tsx, fitOptions truncates options to PLUGIN_UI_LIMITS.maxOptions and clamps every label. The selected value keeps its place by replacing the last kept option. Sending an unclamped Library name or the full list makes the host refuse the page or stop the Plugin.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Place rasterizes PNG first and fails before navigation when oversize

In plugins/maibuk-maps/map-page.tsx, preparePlace rasterizes at placePixelSize, tries PNG then JPEG at falling quality under the insert cap, and escapes alt text into imageHtml. The SVG names pictures by id and the Frame draws held bytes, so no picture rides in the rasterize message. It throws ExportTooLargeError before navigation when even lowest quality JPEG exceeds the cap.

Governs: `plugins/maibuk-maps/map-page.tsx`

### The tool belt order is fixed

In plugins/maibuk-maps/map-page.tsx, TOOL_BELT lists select and hand first, then pencil, pen, bucket, and area, then ellipse, rectangle, and polygon, then insert, text, and eraser. Issue 775 Decision 3 fixes this order, with Hand beside Select because both pick or look rather than draw. Reordering the belt breaks the fixed editor layout.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Stamp tile pictures stay inside the host message budget

In plugins/maibuk-maps/map-page.tsx, STAMP_TILE_PICTURE_MAX_CHARS, STAMP_TILE_PICTURES_MAX, and STAMP_TILE_PICTURES_MAX_CHARS bound Custom Stamp pictures drawn in Insert grid tiles. A picture travels as a data URI in the page UI tree inside one host message, so oversize, excess, or over budget pictures draw the dashed frame under the picture name instead. Removing the bounds can make one host message carry unbounded Library data.

Governs: `plugins/maibuk-maps/map-page.tsx`

### The floating editor CSS keys on the Surface root and eight slots

In plugins/maibuk-maps/map-page.tsx, MAP_EDITOR_CSS targets the nested ui.Surface root because a host ui.View carries no nameable class or attribute and every engine marks the Surface with data-plugin-ui. Its eight children keep their slots in tab order, a shut card empties its slot, and the narrow block uses a container query on root width. Collapsing empty slots or keying on viewport width moves the Frame box or gives a narrow editor in a wide window the wrong chrome.

Governs: `plugins/maibuk-maps/map-page.tsx`

### A short grant read means the picked file shrank

In plugins/maibuk-maps/map-page.tsx, readAllBytes treats a zero or short files.read result as end of file. The picked file can shrink between picking and reading, so a short read is a normal stop. Retrying a short read as an error fails an upload whose file changed after picking.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Oversize uploads are refused before Base64 encoding

In plugins/maibuk-maps/map-page.tsx, pickAndSaveAsset refuses a picked file when picked.size multiplied by 4/3 exceeds ASSET_MAX_BYTES. Base64 grows stored bytes by one third before the Library index adds anything. Reading and encoding an already refused file wastes the upload path and can exceed the cap before the check runs.

Governs: `plugins/maibuk-maps/map-page.tsx`

### A Properties request remounts the Name field to move focus

In plugins/maibuk-maps/map-page.tsx, MapEditorView increments propertiesFocus so the Name field remounts with autoFocus on each Properties request. This lands focus visibly on the panel even when the Element row already is the selection. Dropping the remount leaves keyboard focus where the row menu left it and the Properties request appears to do nothing.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Only the open row menu sends its buttons

In plugins/maibuk-maps/map-page.tsx, MapEditorView stores rowMenuFor and only that Elements row renders menu buttons. A long Map otherwise sends seven hidden buttons per row in the host UI tree. Rendering every row menu grows every page message with the Map length.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Label text focus is answered once per request

In plugins/maibuk-maps/map-page.tsx, MapEditorView compares snapshot.labelTextFocus with answeredLabelFocus before applying autoFocus to the label text field. A Place button request remounts the field once, and a later remount for another label leaves focus in place. Refocusing on every remount steals focus from the author, and labels placed or double clicked in the Frame use the Frame text box instead.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Library backed lists are fitted to host caps

In plugins/maibuk-maps/map-page.tsx, MapEditorView fits Insert grid tiles to maxOptions and Custom Stamp rows to the same list cap with fitOptions. Every uploaded Library picture grows these lists, and Custom Stamp rows are one host node each. Unfitted lists let Library growth exceed the host interface limits.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Pictureless Custom Stamps share one dashed preview

In plugins/maibuk-maps/map-page.tsx, stampTileSrc uses the empty key for every Custom Stamp without a loaded picture. All of those tiles draw the same dashed frame, so a Library of thousands draws that preview once. Keying each pictureless Custom Stamp separately recomputes the same frame per asset.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Leaving the Map page flushes pending autosave

In plugins/maibuk-maps/map-page.tsx, MapEditorView flushes the editor in its unmount effect. Leaving by a path other than Back writes whatever the editor quiet period still holds, and the Back button path has already flushed. Removing the cleanup loses the last edits when the page closes without Back.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Name focus waits for the row menu popover to shut

In plugins/maibuk-maps/map-page.tsx, menuAction sets propertiesFocusPending for the Properties item. The host popover returns focus to its trigger as it shuts, so the pending request increments propertiesFocus only after rowMenuFor clears. Focusing the Name field immediately loses the race to the popover shut.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Elements rows reverse the document array

In plugins/maibuk-maps/map-page.tsx, MapEditorView reverses snapshot.elements into rows. The document array grows upward, so the top row is the topmost Element. Rendering the array in order puts the bottom Element at the top of the Layers list.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Narrow and desktop pills share the same controls state

In plugins/maibuk-maps/map-page.tsx, the narrow overflow draws mapStylePicker, placeButton, and exportPanel a second time. The stylesheet makes only one set reachable at each width, and both sets read and write the same page state. Removing the duplicate set or splitting its state makes a pick in the reachable set at one width inert or inconsistent at the other.

Governs: `plugins/maibuk-maps/map-page.tsx`

### The editor root Surface holds eight stable slots

In plugins/maibuk-maps/map-page.tsx, MapEditorView wraps its chrome in its own ui.Surface inside the styled root Surface. A host ui.View carries no attribute the stylesheet can reach, while the Surface carries the marker the stylesheet and its guard find. Its eight children keep their slots when cards shut, so the Frame box stays the same however chrome opens or closes.

Governs: `plugins/maibuk-maps/map-page.tsx`

### The picked Stamp tile is marked by a second child

In plugins/maibuk-maps/map-page.tsx, a Stamp tile button adds a check Icon only when its value is currentStampId. A host Button carries no pressed state, so the stylesheet uses that second child as its only picked tile signal. Removing the marker makes the picked tile indistinguishable in the grid.

Governs: `plugins/maibuk-maps/map-page.tsx`

### The drawing slot renders even where the host draws no Frame

In plugins/maibuk-maps/map-page.tsx, the drawing sits in its own ui.View as slot five. The slot exists even on a kit mount or a platform with Frames off, which is what the stylesheet slot rules and their guard rely on. Rendering the Frame directly in the root shifts every following slot when the host draws no Frame.

Governs: `plugins/maibuk-maps/map-page.tsx`

### The Soft Edge amount stays mounted across selections

In plugins/maibuk-maps/map-page.tsx, the Soft Edge amount Slider stays mounted while a Line or Fill Element is selected. The host keeps the value a control mounted with when a control is replaced at its slot, so a selection change updates the mounted slider in place. Moving the amount also turns Soft Edge on for the selected Element.

Governs: `plugins/maibuk-maps/map-page.tsx`

### Place alt text is bounded for the insert envelope

In plugins/maibuk-maps/map-page.tsx, the Place dialog keeps placeAlt within ALT_TEXT_MAX_CHARS through altText. The bounded escaped alt text always fits the insert message envelope margin beside the placed picture. An unbounded alt text can push the insert message over its envelope even when the picture fits.

Governs: `plugins/maibuk-maps/map-page.tsx`

### The Maps page reads only the Map index and shares its Book filter through the runtime

In plugins/maibuk-maps/maps-page.tsx, the page lists Maps from MapStore.list and never loads a whole Map for the grid. The Book filter lives on the runtime, so the Book Item Menu entry sets it before the page opens. Loading whole Maps for previews and keeping the filter in page state break both the grid cost and the menu handoff.

Governs: `plugins/maibuk-maps/maps-page.tsx`

### The Maps page dialog submit stays enabled while a write runs

In plugins/maibuk-maps/maps-page.tsx, the writing ref guards the dialog submit in createMapsPage while a write runs, and the focused button stays enabled. Disabling the focused button drops focus out of the dialog. Guarding with the ref keeps keyboard focus inside the dialog during the write.

Governs: `plugins/maibuk-maps/maps-page.tsx`

### The Maps page Book filter resets to All when the page closes

In plugins/maibuk-maps/maps-page.tsx, createMapsPage resets the runtime Book filter to ALL_BOOKS on unmount. A Book Item Menu entry sets the filter for one visit, and the next sidebar visit starts at All again. Keeping the filter leaves the next visit narrowed to a Book the author did not pick there.

Governs: `plugins/maibuk-maps/maps-page.tsx`

### A stale Maps Book filter shows every Map instead of none

In plugins/maibuk-maps/maps-page.tsx, createMapsPage falls back to ALL_BOOKS when the loaded Book list no longer contains the filtered Book. Until the Library read lands, or if it fails, the filter holds. Showing none strands the author on an empty grid for a Book that no longer exists.

Governs: `plugins/maibuk-maps/maps-page.tsx`

### Maps writes order the Map and index keys so a partial failure never lists a Map that cannot be loaded

In `plugins/maibuk-maps/maps.ts`, `createMapStore` runs every write through one queue and orders its two storage keys per operation: create writes the Map then the index and removes the Map if the index write fails, rename and save write the Map then the index and restore the old Map on failure, and delete removes the index entry first. A failure between the delete writes leaves an unlisted key rather than a listed Map with no data. Reversing these orders can list a Map that cannot be loaded.

Governs: `plugins/maibuk-maps/maps.ts`

### A shaped Map Line keeps points and curves as the recomputed outline of its exact shape

`MapLineElement.shape` in `plugins/maibuk-maps/maps.ts` is the exact shape, and `points` and `curves` hold the outline its numbers draw so render, erase, and fills read them unchanged. The outline is always recomputed from the shape and never edited directly. Editing the outline as the source of truth loses the exact shape on resize and turn.

Governs: `plugins/maibuk-maps/maps.ts`

### LINE_STROKE lives in maps.ts so the model never creates an import cycle through scene.ts

`LINE_STROKE` in `plugins/maibuk-maps/maps.ts` holds the legacy Atlas ink beside the Elements that carry it, because `scene.ts` imports this module and a cycle back would leave the legacy value undefined on the way in. Production reads it only as the legacy Stamp colour `normalizeStamp` drops when reading an old document, and current ink comes from the Map Style. Moving it into `scene.ts` reintroduces that cycle.

Governs: `plugins/maibuk-maps/maps.ts`

### Map Label fonts are bundled SIL OFL faces shipped by the Plugin

`MAP_LABEL_FONTS` in `plugins/maibuk-maps/maps.ts` lists bundled SIL OFL faces the Plugin ships, so the Frame and an export draw the same letterforms with nothing loaded from the network. Replacing them with network or system fonts makes Frame and export letterforms diverge and breaks offline use. Shipping the faces also carries their licence with the Plugin.

Governs: `plugins/maibuk-maps/maps.ts`

### MapShape stores exact numbers so resize and turn never lose the shape to rounding

`MapShape` in `plugins/maibuk-maps/maps.ts` draws its outline from its numbers alone, with points in page millimetres and the angle in degrees clockwise about `cx` and `cy`. A resize or a turn recomputes from these numbers instead of rounding the outline points. Deriving the shape from rounded outline points loses the exact geometry.

Governs: `plugins/maibuk-maps/maps.ts`

### MapDocument.labelFont is kept as stored even when this build or device cannot draw it

`MapDocument.labelFont` in `plugins/maibuk-maps/maps.ts` records the last font picked for a new Map Label on that Map and stays absent until the first pick. It is kept as stored even when this build or device cannot draw it, and the editor falls back at insert time. Normalizing it away on load loses a newer build's pick when an older build opens the Map.

Governs: `plugins/maibuk-maps/maps.ts`

### randomMapId uses getRandomValues because a sandboxed Worker may lack randomUUID

`randomMapId` in `plugins/maibuk-maps/maps.ts` builds a random id from the Worker's `getRandomValues`, because a sandboxed Worker may lack `randomUUID`. Calling `randomUUID` directly breaks Map creation where that API is absent. The byte based id keeps the same generation path in the Worker.

Governs: `plugins/maibuk-maps/maps.ts`

### isLabelFields accepts a font id this build does not know so newer documents still open

`isLabelFields` in `plugins/maibuk-maps/maps.ts` treats a font id as well formed when it is any string, because an unknown id reads back as IM Fell English through the label font fallback. Rejecting unknown font ids makes a Map written by a build with more fonts fail validation and not open. Keeping the string check preserves the document while the fallback supplies a drawable font.

Governs: `plugins/maibuk-maps/maps.ts`

### labelBaselinePath doubles the bend for the quadratic control point so the apex lands at the bend

`labelBaselinePath` in `plugins/maibuk-maps/maps.ts` draws the label baseline as one quadratic path with its control point twice the bend off the chord, because a quadratic reaches only halfway to its control point. A bend of 0 keeps the control on the chord middle, so straight and curved labels take the same path. Using the bend itself as the control offset bows the name by only half the author's bend.

Governs: `plugins/maibuk-maps/maps.ts`

### bendFromPoint inverts labelBaselinePath and the Frame mirrors its arithmetic because a Frame script cannot import maps.ts

`bendFromPoint` in `plugins/maibuk-maps/maps.ts` is the inverse of `labelBaselinePath`: the pointer distance from the chord line toward the label top is the bend, rounded to a tenth of a millimetre and snapped under half a millimetre to straight. Dragging the handle back to the chord gives a bend of 0 and straightens the name. The Frame mirrors this arithmetic since a Frame script cannot import this module, so changing one copy without the other makes the drag disagree with the drawn baseline.

Governs: `plugins/maibuk-maps/maps.ts`

### normalizeLabel keeps a pre sizing label at its fixed drawn width so nothing on an old Map moves

`normalizeLabel` in `plugins/maibuk-maps/maps.ts` reads an unknown font id as the default font and a label written before sizing existed as `fixed`, keeping the width it was drawn at. Defaulting old labels to `auto` rewraps their text and moves names on existing Maps. Keeping `fixed` preserves the old layout while new labels use the current sizing model.

Governs: `plugins/maibuk-maps/maps.ts`

### migrateMapsData throws for an unknown data version so activation is refused with stored data untouched

`migrateMapsData` in `plugins/maibuk-maps/maps.ts` answers the host `migrateData` request by rewriting data written by the given version into the current `DATA_VERSION`, which is version 1 and needs no rewrite yet. A version this build does not know throws, leaving the data untouched and refusing activation. Treating an unknown version as migrated would activate the Plugin over data this build cannot read.

Governs: `plugins/maibuk-maps/maps.ts`

### Maps runtime state lives in memory per activation apart from the Worker bootstrap

In plugins/maibuk-maps/runtime.tsx, startMaps keeps the Maps page, Map editor page, Commands, Frame handoff, and host requests apart from index.tsx so tests drive the same logic over the polyfill-free Remote UI entry. The open Map lives in runtime memory, so it survives a page render but not a Worker restart. Moving the logic into the bootstrap or persisting the open Map changes what tests and restarts can do.

Governs: `plugins/maibuk-maps/runtime.tsx`

### A remounted Maps Frame replaces the stored port

In plugins/maibuk-maps/runtime.tsx, startMaps stores one Frame port in framePort and handoff replaces it on remount. The page draws one Frame at a time, and the detached port stops receiving scenes. Keeping both ports routes scenes to a Frame that is gone.

Governs: `plugins/maibuk-maps/runtime.tsx`

### Maps backToMaps stays on the Map after a failed save

In plugins/maibuk-maps/runtime.tsx, backToMaps returns without disposing the editor when hasPendingSave reports a failed flush. The page shows its saveFailed status, and the next Back retries the write. Leaving anyway silently loses the last edit.

Governs: `plugins/maibuk-maps/runtime.tsx`

### Maps exports the author PDF Font as font/ttf

In plugins/maibuk-maps/runtime.tsx, exportFonts inside startMaps sets mime font/ttf for the PDF Font bytes. fonts.read gives file bytes alone with no MIME type, and TrueType and OpenType faces both open from this type. Inventing a per-file type from bytes the Plugin does not have embeds nothing or the wrong type.

Governs: `plugins/maibuk-maps/runtime.tsx`

### Maps sendPdfFont sends the first installed PDF Font or nothing

In plugins/maibuk-maps/runtime.tsx, sendPdfFont sends the first installed PDF Font to the Frame so a pdf label draws in the face an export embeds. The catalog puts Noto Serif first. With no installed font or a refused call it sends nothing, and the label keeps its serif fallback while the Map still draws.

Governs: `plugins/maibuk-maps/runtime.tsx`

### Maps loadPdfFont reads the installed PDF Font at activation

In plugins/maibuk-maps/runtime.tsx, loadPdfFont reads the installed PDF Font once when startMaps starts and keeps its family. Reading at activation lets the Font select name the installed face before any Frame connects. Reading on first Frame use leaves the select unnamed until then.

Governs: `plugins/maibuk-maps/runtime.tsx`

### Maps readPdfFont copies font bytes into a buffer of its own

In plugins/maibuk-maps/runtime.tsx, readPdfFont copies the bytes from fonts.read into a new Uint8Array and returns its buffer. A view into the SDK array does not give every mounted Frame the whole file. Returning the view truncates or empties the font for later Frames.

Governs: `plugins/maibuk-maps/runtime.tsx`

### Maps readPdfFont falls back to no PDF Font on failure

In plugins/maibuk-maps/runtime.tsx, readPdfFont returns null when no PDF Font exists, the Plugin API is absent, or the bytes never arrive. Labels then fall back to a serif and the Map still draws. Letting the failure escape breaks Map drawing on devices with no installed font.

Governs: `plugins/maibuk-maps/runtime.tsx`

### Maps referenceRows takes listed entries so a resolve reads the store once

In plugins/maibuk-maps/runtime.tsx, referenceRows in startMaps reads the store itself only when handed no entries. The Canvas Reference resolve path passes the entries it already listed, so one resolve lists Maps once. Listing again in the resolve repeats the store read for the same resolve.

Governs: `plugins/maibuk-maps/runtime.tsx`

### Scatter sampling uses page space and one seed for every Fill area

scatterPoints in plugins/maibuk-maps/scatter.ts samples points in page space from the same seed for each area of a Fill. A spot covered by both the old and the new area therefore keeps the same page point when an author edits the area. Sampling in area-local space makes shared spots slide when the area changes. `scatterPoints` in `plugins/maibuk-maps/scatter.ts` samples `poisson-disk-sampling` over the whole page at the Fill spacing and keeps only points inside an odd number of the area rings, leaving face holes empty. Sampling in page space rather than over the area box keeps a point where it is when a Map Line moves the face under it, and the seeded PRNG makes one seed always give one set of points. Sampling over the moving area box reshuffles every Stamp whenever the face moves.

Governs: `plugins/maibuk-maps/scatter.test.ts`, `plugins/maibuk-maps/scatter.ts`

### One scatter spacing control sets both Stamp spacing and Stamp size in a Fill

`DEFAULT_SCATTER_SPACING_MM`, `MIN_SCATTER_SPACING_MM`, and `MAX_SCATTER_SPACING_MM` in `plugins/maibuk-maps/scatter.ts` give the spacing a Fill scatter starts with and the range the panel offers. A scattered Stamp draws one spacing wide, so this one value sets how far apart Stamps sit and how big each one is. Separating size from spacing adds a second panel control and changes the scatter layout the panel promises.

Governs: `plugins/maibuk-maps/scatter.ts`

### newScatterSeed builds four bytes individually because the Android engine fills a Uint32 with only 256 seeds

`newScatterSeed` in `plugins/maibuk-maps/scatter.ts` fills a `Uint8Array` of four bytes from `crypto.getRandomValues` instead of one `Uint32`, because the Android engine fills each element with a byte and would leave a `Uint32` with only 256 seeds. Using one `Uint32` on Android makes unrelated Fills collide on the same scatter seed. Building the value from four bytes keeps the full seed range on that engine.

Governs: `plugins/maibuk-maps/scatter.ts`

### Map Label baseline text carries no x or y because Chromium drops the textPath otherwise

In plugins/maibuk-maps/scene.ts, sceneToSvg writes a Map Label by following its baseline path and leaves x and y off both the halo copy and the ink copy. Chromium drops the textPath when the same text element also carries an x, so the run lays out at the origin and paints nothing. The baseline startOffset places the label instead. `shapeText` in `plugins/maibuk-maps/scene.ts` writes `x` and `y` only for text drawn at a point, never for text on a path. Chromium drops a textPath outright when the same text element also carries `x`, laying the run out at the origin and painting nothing. Adding `x` or `y` to a path text makes curved Map Label text disappear in Chromium.

Governs: `plugins/maibuk-maps/scene.test.ts`, `plugins/maibuk-maps/scene.ts`

### Scattered Fill Stamps are clipped by a wrapping group in page space rather than on the transformed path

In plugins/maibuk-maps/scene.ts, sceneToSvg wraps scattered Stamp art in a group carrying the clip-path and leaves the transformed path itself unclipped. A clip-path on the transformed path is read in the Stamp own coordinates and cuts the wrong area. The wrapping group keeps the clip in page space over the Fill area.

Governs: `plugins/maibuk-maps/scene.test.ts`, `plugins/maibuk-maps/scene.ts`

### MapLibrary in plugins/maibuk-maps/scene.ts carries picture indexes without picture bytes

`MapLibrary` in `plugins/maibuk-maps/scene.ts` holds picture metadata and Custom Fills but no picture bytes. A scene render needs only size and appearance metadata, and the Frame is sent bytes only for the asset ids the Map names, so carrying bytes in this value bloats every render and port message. Putting bytes into `MapLibrary` breaks that size boundary even though drawing still works.

Governs: `plugins/maibuk-maps/scene.ts`

### The Pencil simplifier in plugins/maibuk-maps/scene.ts uses a segment stack instead of recursion in simplify

`simplify` in `plugins/maibuk-maps/scene.ts` runs Ramer-Douglas-Peucker with an explicit segment stack, not recursion. A long Pencil stroke can hold many points, so a recursive form risks overflowing the call stack on the longest strokes. Replacing the stack with recursion breaks long strokes even though short ones still simplify correctly.

Governs: `plugins/maibuk-maps/scene.ts`

### Drawn Map text in plugins/maibuk-maps/scene.ts uses one system sans stack for the Frame and for exported SVG

`TEXT_FONT_FAMILY` in `plugins/maibuk-maps/scene.ts` is a system sans stack shared by the Frame script and by SVG export. An exported SVG has no host theme to inherit, so a host-only font draws differently there than in the Frame. Giving the Frame and exports different stacks lets the same Map text change face between screen and export.

Governs: `plugins/maibuk-maps/scene.ts`

### ImageShape in plugins/maibuk-maps/scene.ts refers to a Library picture by asset id instead of carrying its bytes

`ImageShape` in `plugins/maibuk-maps/scene.ts` stores an `assetId`, and serialization writes that picture as an `asset:<id>` placeholder. The Frame swaps in the bytes it holds and an export resolves the placeholder to a data URI, so picture bytes stay out of every scene value. Embedding bytes in `ImageShape` bloats scene values and breaks the placeholder swap both consumers expect.

Governs: `plugins/maibuk-maps/scene.ts`

### The shared rough.js generator in plugins/maibuk-maps/scene.ts needs no DOM and keeps no state between calls

`roughGenerator` in `plugins/maibuk-maps/scene.ts` is one RoughGenerator instance used for roughened strokes and outlines. The generator path needs no DOM and each call passes its own seed and options, so the pure scene module runs outside a document and repeated renders stay deterministic. Switching to a DOM-bound rough.js entry point breaks scene rendering in contexts with no document.

Governs: `plugins/maibuk-maps/scene.ts`

### Roughened closed outlines in plugins/maibuk-maps/scene.ts return to their first point after rough.js offsets the stroke ends

`roughenShape` in `plugins/maibuk-maps/scene.ts` uses the same seed for the same Element so its wobble stays the same between renders, and appends the first drawn point to the last path of a closed roughened stroke. Rough.js offsets both ends of a stroke, so the drawn outline otherwise stops short of its start and the ink loop stays open. Removing the closing point reopens every roughened closed outline.

Governs: `plugins/maibuk-maps/scene.ts`

### ROUGH_FILL_PLACEHOLDER in plugins/maibuk-maps/scene.ts supplies paint rough.js needs to draw a filled outline that the Fill then paints itself

`ROUGH_FILL_PLACEHOLDER` in `plugins/maibuk-maps/scene.ts` is the paint passed to rough.js only so it returns a filled outline. `roughenedFillPath` takes that outline geometry and the Area Fill applies its own paint inside it, so the placeholder colour never reaches the SVG. Dropping the placeholder paint changes the rough.js shape the Fill relies on.

Governs: `plugins/maibuk-maps/scene.ts`

### Roughened Fill outlines in plugins/maibuk-maps/scene.ts take one unstroked shape from rough.js and apply the Fill paint themselves

`roughenedFillPath` in `plugins/maibuk-maps/scene.ts` asks rough.js for a filled path with no stroke and keeps only the returned path geometry. Rough.js answers a filled path with a single shape that has no stroke, so the Area Fill stays unstroked and the placeholder paint is never written. Writing the placeholder paint or adding a stroke changes the outline the Fill paints inside.

Governs: `plugins/maibuk-maps/scene.ts`

### Area Fill scatter in plugins/maibuk-maps/scene.ts samples the outline points and lets the clip cut what curves or wobble draw past them

`outlineArea` in `plugins/maibuk-maps/scene.ts` sets the Fill area rings to the outline's own points, while the painted area may be curved or roughened. Scatter samples those rings and the clip path cuts Stamps at the drawn edge, so no Stamp lands outside the area. Sampling the drawn outline instead can place Stamps outside the Fill area the clip enforces.

Governs: `plugins/maibuk-maps/scene.ts`

### Custom Fill scatter clips in plugins/maibuk-maps/scene.ts take their own clip ids distinct from a Fill scatter clip

`customFillClipId` in `plugins/maibuk-maps/scene.ts` derives clip ids with its own prefix, separate from `scatterClipId`. One Fill can carry both a scatter and a Custom Fill, and two clipPaths sharing one id leave one of them undefined in the SVG. Reusing the scatter clip id for Custom Fill scatter breaks one of the two clipped layers.

Governs: `plugins/maibuk-maps/scene.ts`

### Multi-line Map Label clearance in plugins/maibuk-maps/scene.ts is sized against the Frame selection stroke

`LABEL_BOX_CLEARANCE_MM` in `plugins/maibuk-maps/scene.ts` stands the multi-line label outline 2 mm off its ink. That distance is half the Frame's 2.4 mm selection stroke plus air, so the stroke drawn on the outline never crosses a letter. Shrinking the clearance lets the selection stroke overlap label text.

Governs: `plugins/maibuk-maps/scene.ts`

### A multi-line Map Label is picked and stroked by its closed box outline

labelBoxPath in plugins/maibuk-maps/scene.ts returns the closed outline of a multi-line Map Label box in page millimetres. That outline is both the hit target the Frame picks by and the path its selection is stroked along, because no one baseline runs under all lines of a multi-line label.

Governs: `plugins/maibuk-maps/scene.ts`

### Soft Edge filters in plugins/maibuk-maps/scene.ts use explicit page-space regions and sRGB blending so browsers and Inkscape agree

`softEdgeFilter` in `plugins/maibuk-maps/scene.ts` widens the filter region beyond the blur and sets explicit page-space bounds with sRGB interpolation. Browsers and Inkscape can otherwise clip the blur at default filter regions and blend it in different spaces. Narrowing the region or changing the colour space makes the same export fade differently across renderers.

Governs: `plugins/maibuk-maps/scene.ts`

### referencedAssetIds in plugins/maibuk-maps/scene.ts returns asset ids without picture bytes for the Frame port and SVG export

`referencedAssetIds` in `plugins/maibuk-maps/scene.ts` collects each drawn asset id once, in Element order. The Worker sends the Frame the bytes for these ids and an SVG export embeds them, so nothing bigger crosses the port. Returning picture bytes instead of ids bloats the port boundary the Frame placeholder swap relies on.

Governs: `plugins/maibuk-maps/scene.ts`

### Clipped paths in plugins/maibuk-maps/scene.ts carry their clip on a page-space group instead of on the transformed path

`shapePath` in `plugins/maibuk-maps/scene.ts` wraps a clipped path in a page-space group with `clip-path`, as the Frame does. A clip on the path itself is read in the path's transformed coordinates, so it moves or turns with the shape instead of holding the Element area. Putting the clip on the path breaks clipping for placed or turned shapes.

Governs: `plugins/maibuk-maps/scene.ts`

### Text halos in plugins/maibuk-maps/scene.ts are a separate stroked copy drawn before the filled text

The halo branch in `shapeText` in `plugins/maibuk-maps/scene.ts` writes the same text twice, first stroked alone and then filled on top. Stroking the filled text itself paints stroke over the ink edge and thins the letterforms. Merging the halo into the main text element changes the glyphs the halo was meant to frame.

Governs: `plugins/maibuk-maps/scene.ts`

### shapeImage in plugins/maibuk-maps/scene.ts writes an asset placeholder instead of picture bytes

`shapeImage` in `plugins/maibuk-maps/scene.ts` writes each picture as an `asset:<id>` placeholder. The Frame swaps in the blob URL it holds and an export replaces the placeholder with a data URI, so scene SVG carries picture names instead of picture bytes. Embedding bytes in `shapeImage` breaks both placeholder consumers and bloats every scene SVG.

Governs: `plugins/maibuk-maps/scene.ts`

### Clipped pictures in plugins/maibuk-maps/scene.ts carry their clip on a page-space group instead of on the turned picture

`shapeImage` in `plugins/maibuk-maps/scene.ts` wraps a clipped picture in a page-space group with `clip-path`, as the Frame does. A clip on the picture itself is read in its turned coordinates, so a turned picture clips against the wrong area. Putting the clip on the image breaks clipping for rotated pictures.

Governs: `plugins/maibuk-maps/scene.ts`

### ElementTransform minSize in plugins/maibuk-maps/scene.ts mirrors the smallest width the Worker stores

The `minSize` field of `ElementTransform` in `plugins/maibuk-maps/scene.ts` is the smallest width the Worker keeps for the Element. Stamps and Map Images store a width alone, so a drag stops at this size and the Frame preview shows the size that will be stored. Letting the Frame keep a smaller preview size makes the released Element jump from the preview.

Governs: `plugins/maibuk-maps/scene.ts`

### Maps Stamp art bakes paint inheritance and transforms into its parts

In plugins/maibuk-maps/stamp-art.ts, STAMP_ART bakes every transform into coordinates, so no part carries one. Burg and relief parts keep explicit fills and outlines and never take the Stamp colour, only null-fill parts recolour with the Element, and the compass rose takes the halo role for its body and the Stamp colour for its shaded halves and outline. Each viewBox is the art bounding box padded 4 percent a side, so Stamp size is art width. Leaving transforms or inherited paint in the data recolours icons that must stay fixed in every Map Style.

Governs: `plugins/maibuk-maps/stamp-art.ts`

### Maps stampArt resolves built in Stamp refs with unknown refs drawing nothing

In plugins/maibuk-maps/stamps.ts, stampArt and baseStampRef resolve base:<id> refs against stamp-art.ts plus the scale bar, and a ref this build does not know resolves to undefined and draws nothing. A Stamp part with null fill takes the Stamp colour, so one colour art recolours with its Element. The module stays pure beside stamp-art.ts so the model, the scene, and the Frame protocol can read it without importing the editor.

Governs: `plugins/maibuk-maps/stamps.ts`

### Maps StampPart fill uses null for Stamp colour and none for no fill

In plugins/maibuk-maps/stamps.ts, StampPart.fill uses null for the Stamp colour, "none" for a stroke only part with no fill, and otherwise a hex colour or a Map Style colour role such as "halo". The three values paint differently in the Map Style. Treating null as transparent or as "none" stops one colour Stamp art from recolouring with its Element.

Governs: `plugins/maibuk-maps/stamps.ts`

### Maps StampPart stroke uses null for Stamp colour and absence for no stroke

In plugins/maibuk-maps/stamps.ts, StampPart.stroke is absent when a part has no stroke and null when a detail stroke takes the Stamp colour, and strokes scale with the art viewBox. Painting an absent stroke or treating null as no stroke changes the built in Stamp art the scene draws.

Governs: `plugins/maibuk-maps/stamps.ts`

### Maps stampNameKey accepts only a BaseStampId

In plugins/maibuk-maps/stamps.ts, stampNameKey takes only a BaseStampId so every built in Stamp name key has a string in both shipped languages. An unknown Stamp id is a type error at the call site. Accepting a plain string lets an unknown ref name a catalog key that draws empty in the Insert picker.

Governs: `plugins/maibuk-maps/stamps.ts`

### Atlas textured Fills keep their original pattern id and ink

sceneToSvg in plugins/maibuk-maps/scene.ts keeps the texture-<name> pattern id and the texture's own ink for a textured Fill in the Atlas Map Style, while other Styles use a Style-suffixed id and the Style ink. Existing Atlas Maps already reference the original id in their markup. Renaming the Atlas pattern or recolouring its texture changes markup that existing Maps depend on so they render differently.

Governs: `plugins/maibuk-maps/scene.ts`, `plugins/maibuk-maps/styles.test.ts`

### Maps colours resolve through roles unless a hex override holds

In plugins/maibuk-maps/styles.ts, an Element colour is absent, a role name, or a #rrggbb override. Rendering resolves each colour through resolveColor, so switching a Map Style recolours role followers and leaves overrides alone. Treating a role as a fixed colour stops Style switches from reaching that Element.

Governs: `plugins/maibuk-maps/styles.ts`

### The Maps atlas palette stays the original palette

In plugins/maibuk-maps/styles.ts, MAP_STYLES keeps atlas as the original Maps palette with every colour as #rrggbb. An existing Map renders unchanged in atlas. Changing atlas colours recolours every existing Map that follows its roles.

Governs: `plugins/maibuk-maps/styles.ts`

### Maps roleForColor stores the preferred role when Style roles share a colour

In plugins/maibuk-maps/styles.ts, roleForColor returns the preferred role first when its colour matches the pick. Storing that role name makes the pick follow a Style switch. In a Style where two roles share a colour, returning the first matching role stores a role with the wrong meaning for the Element kind.

Governs: `plugins/maibuk-maps/styles.ts`

### Maps templates keep the maps and templates module cycle to function calls only

In plugins/maibuk-maps/templates.ts, templateElements and templateStyle are imported by maps.ts while templates.ts imports Element types and factories from maps.ts. Each side reads the other only when a function runs, never while a module evaluates, so the cycle of bindings never becomes a cycle of values. Reading a maps.ts value during module evaluation can observe an uninitialized binding and breaks Template creation. A Map made from a Template also mints fresh Element ids, so editing the copy never touches the Template or another Map.

Governs: `plugins/maibuk-maps/templates.ts`

### Maps cartouche dimensions mirror the cartouche art in stamp-art.ts

In plugins/maibuk-maps/templates.ts, CARTOUCHE_ART_WIDTH, CARTOUCHE_PLAQUE_WIDTH, and CARTOUCHE_PLAQUE_HEIGHT mirror the cartouche art in stamp-art.ts, whose viewBox is 10.6 wide and whose plaque spans x -3.2 to 3.2 by y -5.2 to -3.2. templateElements sizes the title Label from these values so the title sits in the plaque. Changing the art without these values puts the title outside the plaque it must wrap inside.

Governs: `plugins/maibuk-maps/templates.ts`

### Maps template title Labels cap at half the cartouche plaque height

In plugins/maibuk-maps/templates.ts, TITLE_SIZE_RATIO caps the title Label in templateElements at half the cartouche plaque height. The share leaves room for ascenders inside the plaque. Raising it toward the full plaque height lets ascenders overflow the plaque the title must sit in.

Governs: `plugins/maibuk-maps/templates.ts`

### Maps province Labels use the largest cap share that keeps Cuba province Labels apart

In plugins/maibuk-maps/templates.ts, PROVINCE_LABEL_SIZE_RATIO sizes province Labels in templateElements as a share of the fitted geography width. Cuba provinces sit close together, and the next larger tested size puts two Labels on each other on a landscape A4 page. Raising the share overlaps province names on the Template Map.

Governs: `plugins/maibuk-maps/templates.ts`

### Maps real geography Templates are neither smoothed nor roughened

In plugins/maibuk-maps/templates.ts, TemplateSpec.realGeography marks shapes whose coasts and borders meet at shared vertices exactly. templateElements draws them without smoothing or roughening and fits their own bounding box to the page, so the shapes take the page shape rather than a unit square. Smoothing or roughening pulls a border off the coast it meets and breaks the shared junction.

Governs: `plugins/maibuk-maps/templates.ts`

### Maps templateElements fits hand drawn Templates by shorter side and real geography by bounding box

In plugins/maibuk-maps/templates.ts, templateElements scales hand drawn Template shapes from a unit square by the shorter inner page side, which keeps their aspect and stays inside the page border. Real geography instead fits its own bounding box to the inner page area, so a long island takes the full width of a landscape page. Fitting real geography by the shorter side leaves the island narrow on a landscape page, and fitting hand drawn shapes by width and height separately distorts them.

Governs: `plugins/maibuk-maps/templates.ts`

### Maps templateElements draws real geography exactly as surveyed

In plugins/maibuk-maps/templates.ts, templateElements sets smooth and roughened from realGeography for coast lines. Real geography borders meet the coast at shared vertices, and smoothing or roughening a coast pulls those borders off the coast they meet. Applying either to a surveyed coast breaks the Template junctions.

Governs: `plugins/maibuk-maps/templates.ts`

### Maps templateElements gives the largest Template face the border role

In plugins/maibuk-maps/templates.ts, templateElements sorts Template faces by area and gives the largest face spec.borderRole and every inner face spec.interiorRole. The largest face is just inside the world border, the sea or, with no sea, the outer land. Using findFaces order instead of the largest face swaps the sea and land roles.

Governs: `plugins/maibuk-maps/templates.ts`

### Maps test-support registers cleanups on import and splits fixtures for shard slots

In plugins/maibuk-maps/test-support.tsx, the shared fixtures for Maps page and Map editor tests live apart from any one test file so each file runs in its own shard slot. Importing the module registers its afterEach cleanups in the importing file, using the real broker, in memory Plugin storage and Library, and the host Remote UI renderer. Moving the cleanups behind explicit calls leaks hosts and pages from timed out tests into the next test.

Governs: `plugins/maibuk-maps/test-support.tsx`

### Maps tests set user event delay to null

In plugins/maibuk-maps/test-support.tsx, tests set up user-event with delay null through the User setup. The default waits a macrotask between key presses, which measured 40 percent of a keyboard test time with none of its coverage, while events still dispatch in order. Restoring the default delay slows every Maps keyboard test without covering more behavior.

Governs: `plugins/maibuk-maps/test-support.tsx`

### Maps tests restore host Uint8Array and ArrayBuffer intrinsics

In plugins/maibuk-maps/test-support.tsx, hostBytes and globalsWithBytes put the host realm Uint8Array and ArrayBuffer back on the global in every importing file. Vitest jsdom installs its own realm intrinsics while the host TextEncoder produces host ones, so Plugin bytes fail the SDK instanceof Uint8Array check on files.save and a rasterizer ArrayBuffer fails the editor parse. Leaving the jsdom intrinsics in place breaks export tests across realms.

Governs: `plugins/maibuk-maps/test-support.tsx`

### Maps tests stop every opened host in afterEach

In plugins/maibuk-maps/test-support.tsx, openHosts tracks every host a test opens and the afterEach stops each one. A test that times out stops awaiting while its body keeps running and its pages stay in the document, where the next test screen queries find them. Cleanup that depends on reaching host.stop in the test body leaks timed out test pages into later tests, and stopping a host twice is a no op.

Governs: `plugins/maibuk-maps/test-support.tsx`

### Maps loadMapFrame adds the Frame surface to the document body

In plugins/maibuk-maps/test-support.tsx, loadMapFrame appends the real Map Frame surface to document.body rather than replacing the body. The keyboard test drives the real assets/ui/map.js crosshair through two MessageChannel port stand ins. Replacing the body removes the page its surrounding test queries hold.

Governs: `plugins/maibuk-maps/test-support.tsx`

### Maps export tests stub Blob so saved pictures cross the jsdom MessageChannel

In plugins/maibuk-maps/test-support.tsx, exportHostFor hosts the Export and Place tests against the real host calls while the suites stub Blob for Node Blob. A saved picture then crosses the jsdom MessageChannel and lands in host.files.saves, and host.files.queueSaveCancel stands for the dialog the author closed. Without the Node Blob stub the saved picture does not cross in the form the host assertions read.

Governs: `plugins/maibuk-maps/test-support.tsx`

### Maps place tests answer editor.insert at the SDK seam

In plugins/maibuk-maps/test-support.tsx, placeHostFor serves Place tests from a real host Library with a Chapter and a Note for the Map Book and a Chapter of the other Book. The Plugin test kit serves no editor because editor.insert is not one of its rows, and the Maps page is its own route, so the one insert call a Place makes is mocked at the SDK seam. Faking the Library or navigation instead loses the real host behavior those tests cover.

Governs: `plugins/maibuk-maps/test-support.tsx`

### Maps tabTo tabs the shorter way round

In plugins/maibuk-maps/test-support.tsx, tabTo reads the DOM Tab order and presses Shift+Tab when the target is a few stops backward rather than dozens forward. Each press crosses the Plugin thread, so the shorter direction removes most presses from keyboard tests. Tabbing only forward makes late controls cost dozens of cross thread presses in every helper that uses tabTo.

Governs: `plugins/maibuk-maps/test-support.tsx`

### Maps pickTool picks tools by Shortcut from a plain button

In plugins/maibuk-maps/test-support.tsx, pickTool presses the tool Command Shortcut from a plain host button instead of Tabbing to the tool belt. Tabbing to the belt costs a dozen or more cross thread presses per call, which a loaded Release runner turned into most of a test budget, and separate tests prove the belt Tab path. The letter never comes from a text field or the Elements list, which take letters for their own editing.

Governs: `plugins/maibuk-maps/test-support.tsx`

### Maps openLayers takes the Layers label in the page language

In plugins/maibuk-maps/test-support.tsx, openLayers takes a label parameter defaulting to the English Layers label. A page rendered in another language shows the English label only until its first render in that language lands, so non English suites pass their own label. Finding the toggle by the English label after that render times out in the other language.

Governs: `plugins/maibuk-maps/test-support.tsx`

### Maps pickMapStyle counts arrow steps instead of sampling checked

In plugins/maibuk-maps/test-support.tsx, pickMapStyle presses ArrowDown a counted number of times and waits for each radio to be checked. Each arrow pick comes back one host batch later, so sampling checked between presses overshoots the target Style. Polling checked lets the helper pass the requested radio and select the wrong Map Style.

Governs: `plugins/maibuk-maps/test-support.tsx`

### Maps pickOption waits for controls published one host batch later

In plugins/maibuk-maps/test-support.tsx, pickOption uses findByLabelText and findByRole for the select trigger and listbox a previous press opened. The page draws what the editor last published, so that control can arrive one host batch later. Sampling the DOM synchronously races the publication and misses the control the last press opened.

Governs: `plugins/maibuk-maps/test-support.tsx`

### Texture ink follows the Map Style except in Atlas

In plugins/maibuk-maps/textures.ts, TEXTURES marks take the texture own ink in Atlas and the current Map Style ink role in every other style. A Fill colour paints under the pattern, and sceneToSvg writes the plain string patterns into the SVG defs with an id shared by Fills of one texture in one Style. Using style ink in Atlas changes existing Atlas Fills, and giving each Fill its own pattern id duplicates defs in exported SVG.

Governs: `plugins/maibuk-maps/textures.ts`

### Atlas texture pattern ids keep their legacy form

In plugins/maibuk-maps/textures.ts, texturePatternId returns texture-<id> for atlas and texture-<id>-<style> for other styles. Atlas keeps the id every texture had before Map Styles existed, so an Atlas Map markup is unchanged. Always adding the style suffix rewrites Atlas pattern references in existing Maps and exports.

Governs: `plugins/maibuk-maps/textures.ts`

### Maps tests resolve font bytes from __dirname, not import.meta.url

loadFont in plugins/maibuk-maps/ttf-metrics.test.ts resolves bundled face bytes with __dirname like the other Maps tests. Under this vitest environment new URL(rel, import.meta.url) resolves against http://localhost:3000, so the import.meta.url form finds no font file.

Governs: `plugins/maibuk-maps/ttf-metrics.test.ts`

### Maps ttf-metrics reads advances in the Worker with no DOM and no kerning

In plugins/maibuk-maps/ttf-metrics.ts, readFontMetrics reads only head, hhea, hmtx, and cmap formats 4 and 12, applying no kerning so each glyph advances by its own width. It runs in the Worker and touches no DOM. It builds its DataView at bytes.byteOffset, so a Uint8Array slice of a larger buffer reads the right bytes. Frame, SVG export, and Place share this layout, so a line breaks in the same place in each.

Governs: `plugins/maibuk-maps/ttf-metrics.ts`

### Maps format 4 glyph offsets are relative to their idRangeOffset entry

In plugins/maibuk-maps/ttf-metrics.ts, glyphFormat4 computes glyphAddress from idRangeOffsetBase plus the segment entry offset. The TrueType format 4 offset is relative to the idRangeOffset entry that holds it, not to the subtable start. Basing it on the subtable reads the wrong glyph ids.

Governs: `plugins/maibuk-maps/ttf-metrics.ts`

### Maps glyphs past numberOfHMetrics share the last hmtx advance

In plugins/maibuk-maps/ttf-metrics.ts, advanceOfGlyph in readFontMetrics clamps the glyph id to the last hmtx record. The TrueType hmtx table stores one advance for the remaining glyphs when a glyph id passes numberOfHMetrics. Reading past the last record reads the next table bytes as a width.

Governs: `plugins/maibuk-maps/ttf-metrics.ts`

### The default Map page is the landscape preset, so its centre is 114.3 by 76.2 mm

In e2e/specs/plugins-maps-labels.spec.ts, PAGE_CENTRE_MM holds the centre of the default landscape page from PAGE_SIZES in plugins/maibuk-maps/maps.ts. The Text tool's Place button and the default view both land on that point, so the label baseline and glyph assertions compare against it. Changing the default page preset without this constant makes every Place assertion measure the wrong point.

Governs: `e2e/specs/plugins-maps-labels.spec.ts`, `plugins/maibuk-maps/maps.ts` symbol `PAGE_CENTRE_MM`

### Accept a glyph overhang past an auto-width label's baseline up to a fifth of the letters' height

In e2e/specs/plugins-maps-labels.spec.ts, expectInkOnBaseline allows a glyph's overhang past the label baseline by up to 20 percent of the letters' height. An auto-width label's baseline is exactly its letters' advances, so the italic placeholder's slant reaches past the last advance even when the label is drawn correctly. Tightening the bound to the baseline makes every italic placeholder assertion fail.

Governs: `e2e/specs/plugins-maps-labels.spec.ts` symbol `expectInkOnBaseline`

### The 44px touch minimum follows a coarse pointer rather than a narrow width

In e2e/specs/plugins-maps-layout.spec.ts, the narrow-chrome test expects a desktop pointer to keep the host's controls below 44px even when the editor shows the narrow layout. The 44px minimum is a pointer: coarse rule, so width alone does not enlarge a target. Treating narrow width as touch makes the test demand sizes the desktop chrome never takes.

Governs: `e2e/specs/plugins-maps-layout.spec.ts`

### A phone run reports a coarse pointer so the 44px target rule applies

In e2e/specs/plugins-maps-layout.spec.ts, the narrowed-to-phone describe sets hasTouch so the run reports a coarse pointer. The 44px targets are a pointer rule, not a viewport rule, and a touch-less context keeps the fine-pointer sizes. Dropping hasTouch removes the condition whose 44px assertion the test exists to prove.

Governs: `e2e/specs/plugins-maps-layout.spec.ts`

### The Maps editor tests stub Tooltip once, in test-support, with a render-time opt-out

In plugins/maibuk-maps/test-support.tsx, `tooltipStub` replaces only the `Tooltip` export of `@/components/ui/Tooltip` (the module's other exports stay real) with a component that renders only its child, because a focused button opens its Tooltip and Floating UI then reads computed styles up the whole ancestor chain, which under jsdom took 38% of a keyboard test's time (#850). The twelve per-file mocks that carried this stub are gone; importing test-support installs it. A test that needs the real Tooltip sets `tooltipStub.useRealTooltip = true` before rendering; the stub component reads the flag per render, so the opt-out works even though the host's remote-ui components import Tooltip during test-support's own import chain. The opt-out is documented in CODING_STANDARDS.md "Testing" and proved in plugins/maibuk-maps/tooltip-stub.test.tsx. The Tooltip unit tests never import the Maps test-support and keep the real component. The rationale lives here, not in a source comment, per ADR 0045.

Governs: `plugins/maibuk-maps/test-support.tsx` symbol `tooltipStub`, `plugins/maibuk-maps/tooltip-stub.test.tsx`
