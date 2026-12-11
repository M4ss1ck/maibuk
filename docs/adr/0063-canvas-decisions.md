---
status: accepted
---

# Canvas decisions

Decisions in Canvas (src/features/canvas/), recovered from code comments under ADR 0045. They refine ADRs 0006, 0041, and 0043.

## Decisions

### The Book reference source loads Books once before answering

loadOnce in src/features/canvas/bookReferenceSource.ts caches the first loadBooks promise and clears the cache on failure. Loading again from resolve would loop through store re resolution, and a store error fails the ask instead of marking every Book missing.

Governs: `src/features/canvas/bookReferenceSource.ts`

### Each dropped Canvas Image offsets the next by the cascade step

CANVAS_DROP_CASCADE in src/features/canvas/canvasDrop.ts is 24 Canvas units. droppedImageNodes offsets each placed image by nodes.length times the step so a stack of drops stays visible.

Governs: `src/features/canvas/canvasDrop.ts`

### A Tauri drop path becomes a File through its image MIME type

imageMimeFromPath in src/features/canvas/canvasDrop.ts maps a path extension to a MIME type. The Canvas drop handler in src/pages/Canvas.tsx uses it to build a File from Tauri drop path bytes.

Governs: `src/features/canvas/canvasDrop.ts`

### A blank alt field keeps the existing alt text on replace

CanvasImageInsertDialog in src/features/canvas/CanvasImageDialog.tsx passes undefined for a blank alt. updateImageNode in src/features/canvas/store.ts treats undefined as keep the stored alt, while a direct trimmed empty string clears it.

Governs: `src/features/canvas/CanvasImageDialog.tsx`

### Editable fields and dialogs own their paste on the Canvas

In src/features/canvas/canvasPaste.ts, isOwnedElement treats inputs, textareas, selects, contenteditable elements, and dialogs as paste owners. The Canvas claims a paste only when neither the target nor the focused element is one of those owners, so claiming every paste would steal text from fields and editors.

Governs: `src/features/canvas/canvasPaste.ts`

### The Canvas owns a paste only from bare-page or in-surface focus

In src/features/canvas/canvasPaste.ts, isCanvasFocus accepts a null focus or the document body, which a pane click leaves focused, and any element inside the Canvas surface. Focus elsewhere keeps the paste for that other owner.

Governs: `src/features/canvas/canvasPaste.ts`

### A slow Canvas Reference source times out instead of leaving its tab blank

CANVAS_REFERENCE_LIST_TIMEOUT_MS in src/features/canvas/CanvasReferencePicker.tsx sets the 5000 ms limit. The picker settles as failed when the timer wins, so a Plugin backed source does not leave its tab blank.

Governs: `src/features/canvas/CanvasReferencePicker.tsx`

### A stale Canvas Reference answer never replaces the current tab answer

The listing effect in CanvasReferencePicker in src/features/canvas/CanvasReferencePicker.tsx uses a live flag per tab and query. settle drops answers after the tab or query moves on and after CANVAS_REFERENCE_LIST_TIMEOUT_MS.

Governs: `src/features/canvas/CanvasReferencePicker.tsx`

### The Canvas reference source loads Canvases once before answering

loadOnce in src/features/canvas/canvasReferenceSource.ts caches the first loadCanvases promise and clears the cache on failure. Loading again from resolve would loop through store re resolution, and a gallery error fails the ask instead of marking every Canvas missing.

Governs: `src/features/canvas/canvasReferenceSource.ts`

### Canvas snap distance is measured in screen pixels

In src/features/canvas/canvasSnap.ts, SNAP_THRESHOLD_PX is a screen-pixel distance rather than a Canvas flow distance. Callers pass the current zoom so the same screen distance snaps at every zoom level.

Governs: `src/features/canvas/canvasSnap.ts`

### Canvas Label turn comes from the Canvas node because React Flow measures the unturned box

In src/features/canvas/canvasSnap.ts, flowNodeRotation reads rotation from the Canvas Label node data because React Flow measures the unturned box. Snap targets and snapped moves therefore turn the measured box about its centre before comparing it with guides.

Governs: `src/features/canvas/canvasSnap.ts`

### Keyboard nudges on the Canvas do not snap in a way that halts or reverses the move

In src/features/canvas/canvasSnap.ts, snapMovePosition drops a snap on an axis when the keyboard move from the origin is zero or opposite in sign to the snap delta. A pointer drag without an origin keeps the snap and its guide.

Governs: `src/features/canvas/canvasSnap.ts`

### Only toggle tools carry aria-pressed in the Canvas tool panel

ToolbarButton in src/features/canvas/CanvasToolPanel.tsx renders aria-pressed from its active prop. Toggle tools and the lock button pass active, while plain actions such as zoom and fit view omit it, so screen readers do not announce plain actions as toggles.

Governs: `src/features/canvas/CanvasToolPanel.tsx`

### The Label tool icon is a hand drawn capital A on the lucide grid

CapitalAIcon in src/features/canvas/CanvasToolPanel.tsx draws the A with lucide viewBox and stroke settings. Lucide offers no single letter A icon, so the custom path keeps the tool icons visually aligned.

Governs: `src/features/canvas/CanvasToolPanel.tsx`

### A keyboard second Enter places the armed Canvas tool at the viewport center

handlePlacementToolClick in src/features/canvas/CanvasToolPanel.tsx treats a click with detail 0 as keyboard activation. It calls onPlaceAtCenter instead of cancelling the placement tool.

Governs: `src/features/canvas/CanvasToolPanel.tsx`

### The Chapter reference source loads Books once before answering

loadOnce in src/features/canvas/chapterReferenceSource.ts caches the first loadBooks promise and clears the cache on failure. Loading again from resolve would loop through store re resolution, and a store error fails the ask instead of marking every Book missing.

Governs: `src/features/canvas/chapterReferenceSource.ts`

### The Drawing layer paints from a 1px SVG with visible overflow

CanvasDrawingLayer in src/features/canvas/drawing/CanvasDrawingLayer.tsx renders its outer svg at 1 by 1 with overflow visible. A zero size svg disables rendering in SVG engines and hid every saved Drawing.

Governs: `src/features/canvas/drawing/CanvasDrawingLayer.tsx`

### Connection eraser tolerance includes half the drawn line width

In src/features/canvas/drawing/DrawingCaptureOverlay.tsx, connectionEraseTolerance adds the eraser threshold, 4 screen pixels divided by zoom, and width divided by 2. The width term makes touching the visible edge of a thick Connection erase it.

Governs: `src/features/canvas/drawing/DrawingCaptureOverlay.tsx`

### The Connection inspector lands focus on its close control

EdgeInspectorCard in src/features/canvas/EdgeInspectorCard.tsx focuses closeRef on mount. Keyboard users can dismiss the inspector without tabbing through the whole card.

Governs: `src/features/canvas/EdgeInspectorCard.tsx`

### The Connection label commits on Enter without blurring

The label Input onKeyDown in EdgeInspectorCard in src/features/canvas/EdgeInspectorCard.tsx commits on Enter. WebKit resets Tab order to the page top after blur, so in place commit keeps the next Tab on the directed switch.

Governs: `src/features/canvas/EdgeInspectorCard.tsx`

### Canvas Image decoding uses an img element for SVG support

decodeImage in src/features/canvas/encodeCanvasImage.ts loads a Blob through an Image element. Chromium createImageBitmap rejects SVG, so the img path keeps SVG inputs decodable.

Governs: `src/features/canvas/encodeCanvasImage.ts`

### A Canvas Image is embedded once and never hotlinked

encodeCanvasImage in src/features/canvas/encodeCanvasImage.ts fetches or accepts a Blob once and returns a data URL. planImageEncoding in src/features/canvas/imageEncoding.ts passes GIF and SVG through under the byte cap and rasterizes the rest at the size cap.

Governs: `src/features/canvas/encodeCanvasImage.ts`

### Canvas Image transparency is detected after drawing before choosing the format

encodeCanvasImage in src/features/canvas/encodeCanvasImage.ts draws the image, calls hasTransparentPixel, then plans the encoding again. Transparency is known only from drawn pixels, so the first plan cannot choose JPEG or PNG.

Governs: `src/features/canvas/encodeCanvasImage.ts`

### The bend field steps by one place in every webview and in jsdom

The bend Input onKeyDown in LabelInspectorCard in src/features/canvas/LabelInspectorCard.tsx calls stepUp or stepDown in one handler. Native arrow stepping varies by webview, so handling it centrally keeps steps consistent.

Governs: `src/features/canvas/LabelInspectorCard.tsx`

### Connection ports sit outside the node away from resize grips

SIDE_OFFSET in src/features/canvas/nodes/CanvasNodeHandles.tsx pushes each handle outside its node edge. The offset keeps ports from overlapping the resize grips on the edges.

Governs: `src/features/canvas/nodes/CanvasNodeHandles.tsx`

### A selected Canvas node always shows its Connection ports on touch screens

The selected prop in CanvasNodeHandles in src/features/canvas/nodes/CanvasNodeHandles.tsx adds pointer-coarse opacity to each Handle. Without it, touch users would never see the ports of a selected node because there is no hover to trigger group-hover.

Governs: `src/features/canvas/nodes/CanvasNodeHandles.tsx`

### An invisible halo keeps node hover alive over outside ports

The hover halo div in CanvasNodeHandles in src/features/canvas/nodes/CanvasNodeHandles.tsx extends the hover region past the node edge at -z-10. Reaching outside ports keeps group hover without making the node body undraggable.

Governs: `src/features/canvas/nodes/CanvasNodeHandles.tsx`

### A disabled Canvas node keeps its Link entries available

In src/features/canvas/nodes/CanvasNodeMenu.tsx, CanvasNodeMenuOptions.isDisabled removes nodeActions while linkActions still contribute entries. A read-only Text Box therefore still offers its Links from the Item Menu.

Governs: `src/features/canvas/nodes/CanvasNodeMenu.tsx`

### The menu reads the context Link only for a pointer open

In src/features/canvas/nodes/CanvasNodeMenu.tsx, CanvasNodeMenuOptions.contextLinkRef is set by the node before opening and useCanvasNodeMenu reads it only for a pointer open. Keyboard and long-press opens pass null so a Link the gesture never targeted cannot be acted on.

Governs: `src/features/canvas/nodes/CanvasNodeMenu.tsx`

### Canvas nodes open their Item Menu from gestures instead of a per-node button

In src/features/canvas/nodes/CanvasNodeMenu.tsx, useCanvasNodeMenu wires long-press, right click and keyboard opens through useItemContextMenu with Text Box Links listed for pointerless routes. The design avoids a button on every node while keeping Links reachable by keyboard and touch.

Governs: `src/features/canvas/nodes/CanvasNodeMenu.tsx`

### The menu resolves keyboard focus to the React Flow node wrapper

In src/features/canvas/nodes/CanvasNodeMenu.tsx, commandFocusRef in useCanvasNodeMenu resolves anchorRef to the closest .react-flow__node because React Flow places focus on that wrapper. Without the wrapper resolution the focused node commands would not fire from the keyboard.

Governs: `src/features/canvas/nodes/CanvasNodeMenu.tsx`

### Stacking actions yield their key to a node action that owns it

In src/features/canvas/nodes/CanvasNodeMenu.tsx, useCanvasNodeMenu reads CommandDef.yieldsTo from COMMANDS for each stacking action in stackingDefaults. When extraActions carries the winning Command the stacking entry stays but loses its commandId so the menu does not hard code the winner.

Governs: `src/features/canvas/nodes/CanvasNodeMenu.tsx`

### An actionless node swallows the browser menu without opening its own

In src/features/canvas/nodes/CanvasNodeMenu.tsx, useCanvasNodeMenu passes a disabled flag based on actions.length to useItemContextMenu. A read-only Text Box with no Links thus suppresses the browser menu while showing no Item Menu.

Governs: `src/features/canvas/nodes/CanvasNodeMenu.tsx`

### openAt opens the menu for gestures the node cannot see

In src/features/canvas/nodes/CanvasNodeMenu.tsx, openAt in useCanvasNodeMenu opens the Item Menu at a point supplied by an outside gesture. A right click inside a Widget frame is the cited case where the node itself never sees the gesture.

Governs: `src/features/canvas/nodes/CanvasNodeMenu.tsx`

### The Canvas rich content menu reports overlays so the editor stays mounted

CanvasRichContentMenu in src/features/canvas/nodes/CanvasRichContentMenu.tsx renders through a document body portal and reports menu and dialog state through onOverlayOpenChange. The active Text Box editor does not commit or unmount while an overlay is open.

Governs: `src/features/canvas/nodes/CanvasRichContentMenu.tsx`

### The portal rich content menu clamps inside the viewport

The layout effect in CanvasRichContentMenu in src/features/canvas/nodes/CanvasRichContentMenu.tsx clamps menuPosition against VIEWPORT_PADDING. Flooring maximums at the padding keeps an oversized menu at the top edge instead of negative coordinates.

Governs: `src/features/canvas/nodes/CanvasRichContentMenu.tsx`

### Escape in the rich content menu returns focus to its trigger

The keydown handler in CanvasRichContentMenu in src/features/canvas/nodes/CanvasRichContentMenu.tsx stops propagation, closes the menu, and focuses buttonRef. Stopping propagation keeps the Canvas clear selection Escape from firing while the menu is open.

Governs: `src/features/canvas/nodes/CanvasRichContentMenu.tsx`

### An undecodable Canvas Image keeps its box and says the image is unavailable

failedSrc in ImageNode in src/features/canvas/nodes/ImageNode.tsx records the src that failed to decode from corrupt sync data. The node keeps its box and Connections, and a replacement src clears the failed state.

Governs: `src/features/canvas/nodes/ImageNode.tsx`

### The Canvas Image node menu hook runs before the kind guard

ImageNode in src/features/canvas/nodes/ImageNode.tsx calls useCanvasNodeMenu before the node.kind guard return. Hooks must run unconditionally, and a Canvas Image lists its extra actions between Connect and Delete.

Governs: `src/features/canvas/nodes/ImageNode.tsx`

### The Canvas Label node menu is set up before the label guard narrows the node

In src/features/canvas/nodes/LabelNode.tsx, LabelNode builds extraActions and calls useCanvasNodeMenu before returning null for a non-label node because the menu setup is a hook. The turn actions share a submenu between Connect and Delete, and useItemCommands in the menu binding also binds their Commands.

Governs: `src/features/canvas/nodes/LabelNode.tsx`

### A CSS turn on a Canvas Label triggers a React Flow remeasure

In src/features/canvas/nodes/LabelNode.tsx, the effect on label rotation and layout size calls updateNodeInternals because a CSS turn does not change the box React Flow measures. Remeasuring after a turn or size change keeps Connections anchored to the drawn edges.

Governs: `src/features/canvas/nodes/LabelNode.tsx`

### Enter and F2 listen on the React Flow node wrapper for a focused Canvas Label

In src/features/canvas/nodes/LabelNode.tsx, the keydown effect listens on the closest react-flow node wrapper because React Flow places keyboard focus there, on an ancestor of the label div. Listening only on the inner div would miss Enter and F2 for a keyboard-focused Label.

Governs: `src/features/canvas/nodes/LabelNode.tsx`

### A Canvas Label edit opens from stored text with focus and caret in the same frame

In src/features/canvas/nodes/LabelNode.tsx, the layout effect resets the draft from the stored label text on each edit opening and focuses the textarea with the caret at the end in the same frame. Starting from stale draft state or focusing a frame later would send the first keystroke to the Canvas.

Governs: `src/features/canvas/nodes/LabelNode.tsx`

### A Canvas Label arc spans the laid-out line inside its box

In src/features/canvas/nodes/LabelNode.tsx, lineLeft and bendX place the arc on the single laid-out line that alignment positions inside the box. Only one line has a single chord to bend, so a multi-line Label gets no bend centre.

Governs: `src/features/canvas/nodes/LabelNode.tsx`

### A Canvas Label escape tolerates an unmounted wrapper

In src/features/canvas/nodes/LabelNode.tsx, onEscape focuses the closest react-flow node wrapper through optional chaining. The wrapper may already have unmounted when a blank pristine Label was removed during the commit.

Governs: `src/features/canvas/nodes/LabelNode.tsx`

### A Canvas Label textarea exposes its placeholder to assistive tech while drawing it muted

In src/features/canvas/nodes/LabelNode.tsx, the editing textarea carries the same placeholder text for assistive technology and keeps its own text transparent. Only the muted placeholder drawing is visible, so the author sees one placeholder in the label layout.

Governs: `src/features/canvas/nodes/LabelNode.tsx`

### Keys aimed at Canvas Label text never trigger Canvas shortcuts

In src/features/canvas/nodes/LabelNode.tsx, the textarea keydown handler stops propagation before handling Escape. A Canvas shortcut therefore cannot act on a key that is meant for the label text being edited.

Governs: `src/features/canvas/nodes/LabelNode.tsx`

### A Canvas Label textarea is a hair wider than its text and one line per laid-out line

In src/features/canvas/nodes/LabelNode.tsx, the textarea style uses layout width plus two and one full line height per laid-out line. The extra width keeps the caret after the longest line visible and the full line heights keep the last line descenders from clipping.

Governs: `src/features/canvas/nodes/LabelNode.tsx`

### Only a one-line Canvas Label bends and a multi-line Label keeps its bend undrawn

In src/features/canvas/nodes/LabelNode.tsx, the bent rendering branch runs only when layout has one line and bend is nonzero. Several lines draw straight and keep the stored bend, with the arc spanning the line itself at the alignment the box gives it.

Governs: `src/features/canvas/nodes/LabelNode.tsx`

### Label transform gestures scale from the size at the press

In src/features/canvas/nodes/LabelTransformHandles.tsx, Gesture stores the label size, width, and sizing at pointerdown. Reading those press values on every move keeps corner scaling steady instead of compounding against the live label.

Governs: `src/features/canvas/nodes/LabelTransformHandles.tsx`

### The Canvas Label turn handle uses a drawn clockwise arrow cursor

In src/features/canvas/nodes/LabelTransformHandles.tsx, TURN_CURSOR builds an SVG data URL cursor from TURN_ARROW because CSS has no turn cursor. The arrow is drawn dark with a light outline so it reads on both themes, with grab as the fallback when a browser refuses the image.

Governs: `src/features/canvas/nodes/LabelTransformHandles.tsx`

### The Canvas Label bend handle uses a drawn up and down arrow cursor

In src/features/canvas/nodes/LabelTransformHandles.tsx, BEND_CURSOR builds an SVG data URL cursor from BEND_ARROWS because CSS has no bend cursor. The stacked arrowheads are dark with a light outline for both themes, with the native vertical resize cursor as fallback where the image is refused.

Governs: `src/features/canvas/nodes/LabelTransformHandles.tsx`

### Canvas Label handles widen their hit area with padding around the drawn mark

In src/features/canvas/nodes/LabelTransformHandles.tsx, HANDLE_CLASS draws only the content box with bg-clip-content and adds padding around it. The padding widens the hit area, most on coarse pointers, without covering the label text.

Governs: `src/features/canvas/nodes/LabelTransformHandles.tsx`

### A Canvas Label bend chord runs through the drawn line middle, not the box middle

In src/features/canvas/nodes/LabelTransformHandles.tsx, onPointerMove for the bend handle offsets the chord point by bendX from the box centre and turns that offset with the label angle. The drawn line is one line height tall and wider than the cap size box, and it turns about its own centre where the chord runs.

Governs: `src/features/canvas/nodes/LabelTransformHandles.tsx`

### Canvas Label transform handles are pointer focusable only so touch stays on the handle

In src/features/canvas/nodes/LabelTransformHandles.tsx, handleProps sets tabIndex to minus one on every transform handle. Chrome would otherwise move a touch to the nearest element it thinks takes taps, which beside a handle is the Connection handle.

Governs: `src/features/canvas/nodes/LabelTransformHandles.tsx`

### Coarse pointers get a short Canvas Label side grip outside the side handle area

In src/features/canvas/nodes/LabelTransformHandles.tsx, SIDE_CLASS gives a fine pointer a thin bar along the whole side and a coarse pointer a short pill outside the side. On a coarse pointer a finger sized corner and the Connection handle already cover the side between them.

Governs: `src/features/canvas/nodes/LabelTransformHandles.tsx`

### The Canvas Label bend handle sits one bend above the drawn line middle

In src/features/canvas/nodes/LabelTransformHandles.tsx, the bend handle top is lineMiddle minus label.bend. The chord runs through the middle of the drawn line and the handle apex is one bend above that chord.

Governs: `src/features/canvas/nodes/LabelTransformHandles.tsx`

### The shared surface overlay state is read through a ref in ActiveNodeEditor

In src/features/canvas/nodes/LightweightNode.tsx, ActiveNodeEditor reads surfaceOverlayOpen through a ref. The blur that moves focus into the Find bar arrives in the same tick that opens it, and reading state instead makes that blur miss the open overlay and commit the Text Box.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### A pristine Text Box stays uncommitted while its editor saves only blank HTML

In src/features/canvas/nodes/LightweightNode.tsx, the save function in ActiveNodeEditor applies the pristine rule. A node that has never had text stays out of history and the save session until text exists, and saving blank HTML unconditionally enters an unwritten node into history.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Opening a Text Box editor does not name its headings

In src/features/canvas/nodes/LightweightNode.tsx, ActiveNodeEditor passes nameHeadingsOnOpen false to createRichTextExtensions. Leaving the node writes its HTML back, so heading naming on open changes the stored HTML even when the author makes no edit.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Editor updates save while a surface overlay owns focus in ActiveNodeEditor

In src/features/canvas/nodes/LightweightNode.tsx, the onUpdate handler in ActiveNodeEditor saves editor HTML when surfaceOverlayOpen is true. Replace in the Find bar edits the document while focus stays in the bar, so this save is the path that persists the replacement.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### The Text Box editor disables TipTap autofocus and places the caret itself

In src/features/canvas/nodes/LightweightNode.tsx, ActiveNodeEditor sets autofocus false in useEditor. TipTap runs autofocus from a timeout after mount and resets any selection the author makes since then, so the layout effect places the caret instead.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Caret placement for the Text Box editor runs in a layout effect

In src/features/canvas/nodes/LightweightNode.tsx, the useLayoutEffect in ActiveNodeEditor places the caret at the end and focuses the editor during the opening commit. A keyboard keystroke can arrive before a passive effect or requestAnimationFrame in WebKit, and TipTap focus focuses in a later frame, so deferring the caret move undoes that selection.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### The opening focus keeps a later Home keystroke from returning to the end

In src/features/canvas/nodes/LightweightNode.tsx, ActiveNodeEditor calls keepCaretAfterFocus after its own caret placement. That call stops focus repair from moving a later Home or Control+Home selection back to the end.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### The Canvas Find bar renders in the viewport slot instead of inside the node

In src/features/canvas/nodes/LightweightNode.tsx, ActiveNodeEditor queries the data-canvas-find-slot element for findContainer. The node sits under the Canvas zoom transform, so an absolute bar inside the node scales and moves with it, and the Canvas page owns the slot with an in-place fallback only without one.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### An outside click commits Text Box text that a menu close leaves open

In src/features/canvas/nodes/LightweightNode.tsx, commitAfterMenu in ActiveNodeEditor keeps the node open for a menu action or Escape that refocuses the text a frame after the menu closes. An outside click clears the selection and unmounts the editor, so committing in that frame is the save that keeps the text.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Focus on the body or a hidden menu trigger does not commit the Text Box

In src/features/canvas/nodes/LightweightNode.tsx, commitAfterMenu in ActiveNodeEditor ignores an active element that is the body or sits in menusRef or a data-editor-context-menu-trigger. The trigger portals to the body because a Canvas node transform offsets a fixed anchor, so it sits outside menusRef and the marker match is the path that recognizes it.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Closing a surface overlay without focus restoration commits and leaves the Text Box

In src/features/canvas/nodes/LightweightNode.tsx, the wasOverlayOpen effect in ActiveNodeEditor calls commitAfterMenu when isOverlayOpen falls. The Find bar Escape and dialogs restore focus to the editor, so a close without that restoration signals that the author leaves the node.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Right click inside the Text Box editor marks its menu during the capture phase

In src/features/canvas/nodes/LightweightNode.tsx, onContextMenuCapture in ActiveNodeEditor sets menuOpen during the capture phase. EditorContextMenu and ImageContextMenu take focus out of the text and the following blur arrives before either menu reports opening, so marking the gesture there keeps that blur from committing the node.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Blur into the editor hidden paste field does not leave the Text Box

In src/features/canvas/nodes/LightweightNode.tsx, the onBlur handler in ActiveNodeEditor returns when the related target stays inside the editor. ProseMirror capturePaste focuses a hidden field beside the text while WebKitGTK pastes a copied picture into it, and treating that focus as leaving commits the node before the image insertion completes.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Focus into a portaled combobox list does not leave the Text Box editor

In src/features/canvas/nodes/LightweightNode.tsx, the onBlur handler in ActiveNodeEditor returns when the related target closest matches a listbox role. A combobox list portals out of the bubble and pressing an item there still acts on the Text Box selection, so treating it as leaving unmounts the editor.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Escape is the keyboard commit path out of the Text Box editor

In src/features/canvas/nodes/LightweightNode.tsx, the onKeyDown handler in ActiveNodeEditor commits through onExit on Escape when the Find bar is closed. Tab indents inside the editor and a pointer is the only blur path, so without this commit path a keyboard only author never saves the text.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Leaving the format bubble for the Canvas commits the Text Box immediately

In src/features/canvas/nodes/LightweightNode.tsx, the onToolbarLeave prop passed to NodeFormatBubble in ActiveNodeEditor commits the node. Focus leaving the bubble for the Canvas ends the edit and the unmount drops unsaved text, so the text goes in at that moment.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### The format bubble reports a toolbar leave only with no overlay of its own open

In src/features/canvas/nodes/LightweightNode.tsx, ActiveNodeEditor relies on NodeFormatBubble reporting onToolbarLeave only when no dialog or menu of its own is open, alongside its own menuOpen and pendingMarkdownPaste checks. A report during the bubble's own overlay commits out of turn.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Only the node menu keys stop propagating from the Find bar and dialogs container

In src/features/canvas/nodes/LightweightNode.tsx, the surface container div in ActiveNodeEditor stops propagation only for ContextMenu and Shift+F10. React portal bubbling otherwise lets a ContextMenu key typed in the bar or dialogs open the node menu, and a blanket stopPropagation swallows the window level Escape that closes a dialog.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Only a pointer right click sets the context Link for a Text Box

In src/features/canvas/nodes/LightweightNode.tsx, contextLinkRef in LightweightNode carries the Link under the pointer at a right click. A keyboard or long press menu open never lands on a Link, so only the pointer gesture reads and sets it.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Stored Text Box HTML keeps one static content object per stored value

In src/features/canvas/nodes/LightweightNode.tsx, staticContent in LightweightNode memoizes one object per stored HTML value. React 19 rewrites innerHTML whenever that prop is a new object, which replaces the content and drops focus inside it on rerenders such as the focus move into the node.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Removing a resting Text Box Link follows the sanitizer filtered anchor order

In src/features/canvas/nodes/LightweightNode.tsx, removeOpenLink indexes canvasLinkAnchors(node.html) with the shown Link index. The same sanitizer order maps that index back to the stored anchor, so an href the policy rejects is skipped rather than unwrapped by mistake.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### A press in a pristine Text Box padding keeps its editor focused

In src/features/canvas/nodes/LightweightNode.tsx, LightweightNode prevents the default on mouse down while pristineTextBox matches the node. The padding below a new node first line reads as part of its text box, and a normal blur there drops the node.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### A resting Text Box identifies its context Link by drawn anchor position

In src/features/canvas/nodes/LightweightNode.tsx, the onContextMenu handler in LightweightNode computes the anchor index among the rendered anchors. Position among the drawn anchors carries identity, so two Links with the same href and text stay apart.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### Escape from the Text Box editor unmounts it before refocusing the node

In src/features/canvas/nodes/LightweightNode.tsx, the onExit handler in LightweightNode runs flushSync(endNodeEdit) before focusing the node anchor. That order leaves the keyboard author on the node rather than on the document body when the editor unmounts.

Governs: `src/features/canvas/nodes/LightweightNode.tsx`

### A Text Box node distinguishes its format bubble focus from focus leaving it

In src/features/canvas/nodes/NodeFormatBubble.tsx, the bubbleRef prop gives the node the bubble positioned element. The node uses that element to tell its own bubble focus from focus leaving the bubble.

Governs: `src/features/canvas/nodes/NodeFormatBubble.tsx`

### A Text Box commits its text when bubble focus leaves for the Canvas

In src/features/canvas/nodes/NodeFormatBubble.tsx, onToolbarLeave is the commit point when focus leaves the bubble for something else. A press on the Canvas clears the selection and unmounts the editor, so text still uncommitted at that point would be lost.

Governs: `src/features/canvas/nodes/NodeFormatBubble.tsx`

### A Text Box format bubble stays for its own toolbar focus and steps aside for a picture toolbar

In src/features/canvas/nodes/NodeFormatBubble.tsx, visible stays true while the bubble toolbar itself holds focus because a keyboard Command moves focus out of the text. When a picture is selected the bubble steps aside for the picture own toolbar, as the Chapter selection toolbar does.

Governs: `src/features/canvas/nodes/NodeFormatBubble.tsx`

### A Text Box bubble reads its overlay state from a ref during blur

In src/features/canvas/nodes/NodeFormatBubble.tsx, overlayOpenRef is assigned during render and read in the blur path of useSelectionToolbarKeyboard. Reading the ref during a blur sees the latest open state before React has rendered it.

Governs: `src/features/canvas/nodes/NodeFormatBubble.tsx`

### A dialog or menu from a Text Box bubble still counts as the node edit

In src/features/canvas/nodes/NodeFormatBubble.tsx, the onLeave callback calls onToolbarLeave only when overlayOpenRef is false. A dialog or menu opened from the bubble is still this node edit, so the node must not commit and clear the selection under it.

Governs: `src/features/canvas/nodes/NodeFormatBubble.tsx`

### A Text Box bubble ignores a queued position frame after its editor is destroyed

In src/features/canvas/nodes/NodeFormatBubble.tsx, updatePosition returns early when editor.isDestroyed. A queued animation frame can land after the node unmounts and destroys its editor.

Governs: `src/features/canvas/nodes/NodeFormatBubble.tsx`

### A Text Box bubble stays anchored while its overlay or toolbar holds focus

In src/features/canvas/nodes/NodeFormatBubble.tsx, updatePosition keeps the toolbar anchored while a child overlay is open or while the toolbar itself holds focus. Clearing the position on blur would not let its dialogs and controls survive, so the anchor is kept until focus truly leaves.

Governs: `src/features/canvas/nodes/NodeFormatBubble.tsx`

### A Text Box format bubble is capped at the Canvas bounds and scrolls inside the cap

In src/features/canvas/nodes/NodeFormatBubble.tsx, updatePosition sets maxWidth from the canvas bounds minus gaps, separate from the left and top clamps. The cap keeps the bubble inside a narrow viewport while the toolbar with overflow-x-auto scrolls horizontally inside it, so using the full toolbar width without the cap would spill past the Canvas bounds on a narrow screen.

Governs: `src/features/canvas/nodes/NodeFormatBubble.tsx`

### A Text Box bubble starts from the editor real focus state at mount

In src/features/canvas/nodes/NodeFormatBubble.tsx, the focus effect initializes editorFocused from editor.isFocused before subscribing to focus and blur events. A Text Box focuses its view during the commit that mounts the bubble, before that subscription exists, so waiting for the next focus event would miss the current focus.

Governs: `src/features/canvas/nodes/NodeFormatBubble.tsx`

### A right click or touch long press on a Text Box Link edits the whole Link

In src/features/canvas/nodes/NodeFormatBubble.tsx, the contextmenu listener selects the whole link mark range and opens the link dialog. A right click on a Link, or the long press a touch screen reports the same way, edits the whole Link as it does in Chapters and Notes.

Governs: `src/features/canvas/nodes/NodeFormatBubble.tsx`

### A press on a Text Box bubble field reaches the field and other presses keep editor focus

In src/features/canvas/nodes/NodeFormatBubble.tsx, the bubble pointerdown handler calls preventDefault only when the target is not a text field. A press on a field must reach it so the caret can go there, and any other press keeps focus in the text the bubble acts on.

Governs: `src/features/canvas/nodes/NodeFormatBubble.tsx`

### Reference cards keep one image box with or without a picture

In src/features/canvas/nodes/ReferenceNode.tsx, PreviewImage draws the source picture edge to edge or a muted placeholder with the source icon. Keeping one box avoids card size changes between present and unavailable previews.

Governs: `src/features/canvas/nodes/ReferenceNode.tsx`

### ReferenceNode delegates so card hooks run unconditionally

In src/features/canvas/nodes/ReferenceNode.tsx, ReferenceNode returns early for non-reference nodes before rendering CanvasReferenceCard which holds the card hooks. React Flow routes only references here so the split keeps hooks unconditional.

Governs: `src/features/canvas/nodes/ReferenceNode.tsx`

### ReferenceNode shows opening progress while navigation completes

In src/features/canvas/nodes/ReferenceNode.tsx, CanvasReferenceCard sets isOpening when openCanvasReference starts and shows a spinner on its open Button. The Router keeps the current Canvas mounted until the target renders, which a dense Canvas delays.

Governs: `src/features/canvas/nodes/ReferenceNode.tsx`

### The reference registry retains sources after plugin unregistration

In src/features/canvas/nodes/ReferenceNode.tsx, CanvasReferenceCard falls back to getKnownCanvasReferenceSource from the contributions registry when useCanvasReferenceSource has no live source. Retaining the known source lets an unavailable preview card hold its declared preview box.

Governs: `src/features/canvas/nodes/ReferenceNode.tsx`

### Text reference cards grow with their text instead of a fixed height

In src/features/canvas/nodes/ReferenceNode.tsx, CanvasReferenceCard uses minHeight for growsWithText cards and fixed height only for preview, Book and Canvas faces. A fixed height squeezed line-clamped titles and previews to nothing in the flex column.

Governs: `src/features/canvas/nodes/ReferenceNode.tsx`

### An unknown element counts as visible content in a Text Box

isBlankTextBoxHtml in src/features/canvas/nodes/staticRichText.ts treats any element outside BLANK_TEXT_TAGS as content. The fail safe list keeps an image, rule, or table from making a node look empty by mistake.

Governs: `src/features/canvas/nodes/staticRichText.ts`

### A Canvas Link anchor keeps the stored anchor for surgical edits

CanvasLinkAnchor in src/features/canvas/nodes/staticRichText.ts carries the anchor from stored HTML beside href and text. Edits that remove one Link keep the rest of the stored HTML as it was.

Governs: `src/features/canvas/nodes/staticRichText.ts`

### Canvas Link listing uses the same sanitizer as resting rendering

canvasLinkAnchors in src/features/canvas/nodes/staticRichText.ts reads anchors through sanitizedAnchor in document order. An href the canvas policy rejects is neither listed nor opened, so removal by listed order removes the Link the author saw.

Governs: `src/features/canvas/nodes/staticRichText.ts`

### Resting Text Box HTML is a display transform of stored TipTap output

prepareStaticCanvasHtml in src/features/canvas/nodes/staticRichText.ts sanitizes and reshapes stored HTML for idle rendering only. Footnote definitions go through textContent, never HTML interpolation, and stored HTML stays canonical TipTap output.

Governs: `src/features/canvas/nodes/staticRichText.ts`

### A resting Canvas Link leaves Tab order for the Item Menu

prepareStaticCanvasHtml in src/features/canvas/nodes/staticRichText.ts sets tabindex -1 on resting anchors. The keyboard route to a Link is the node Item Menu on Shift F10, which lists the node Links.

Governs: `src/features/canvas/nodes/staticRichText.ts`

### A resting Canvas Image keeps the editor image box size

The figure handling in prepareStaticCanvasHtml in src/features/canvas/nodes/staticRichText.ts applies imageFigureBox classes, width, and caption. Matching the editor ImageView box keeps the image size when the node stops editing.

Governs: `src/features/canvas/nodes/staticRichText.ts`

### A relayed Canvas Widget wheel is accepted only with finite numeric fields

In src/features/canvas/nodes/WidgetNode.tsx, parseWidgetWheel returns null unless delta, mode, and client coordinates are finite numbers and ctrlKey is boolean. The Widget document is untrusted, so a malformed wheel relay is dropped rather than replayed.

Governs: `src/features/canvas/nodes/WidgetNode.tsx`

### A not Live Canvas Widget stays inert until activated and returns focus on exit

In src/features/canvas/nodes/WidgetNode.tsx, WidgetNode documents a sandboxed opaque origin frame that receives its theme through one init handshake over the Widget port. A not Live Widget starts inert until double click, touch tap, or its Activate Command moves focus into the frame, and Escape, an outside pointerdown, or a port relayed Escape gives focus back, while a Live Widget is always active.

Governs: `src/features/canvas/nodes/WidgetNode.tsx`

### An armed Canvas placement tool keeps Enter and leaves a Widget inert

In src/features/canvas/nodes/WidgetNode.tsx, activate sets the Widget active only when the store toolMode is select. An armed placement tool keeps Enter for placing, so activating the Widget stays inert under that tool.

Governs: `src/features/canvas/nodes/WidgetNode.tsx`

### A Canvas Widget frame reloads only for markup or CSP changes, not theme flips

In src/features/canvas/nodes/WidgetNode.tsx, the srcDoc memo is built once per author markup or CSP change and reads theme tokens through tokensRef. A theme flip travels over the port, so it never reloads the frame and loses its state.

Governs: `src/features/canvas/nodes/WidgetNode.tsx`

### A Canvas Widget localStorage bag is buffered in the host and written in batches

In src/features/canvas/nodes/WidgetNode.tsx, pendingStorageRef holds the frame localStorage bag and flushStorage writes it through saveWidgetStorage. The bag is never written per Widget message, so frequent storage posts do not each become a store write.

Governs: `src/features/canvas/nodes/WidgetNode.tsx`

### A Canvas Widget wheel is replayed on its frame at its screen place

In src/features/canvas/nodes/WidgetNode.tsx, relayWheel maps the relayed wheel coordinates through the frame rect scale and dispatches a wheel event on the frame element. The Widget document wheel is untrusted DOM input, and replaying it lets it bubble into the React Flow zoom pane at the frame place on screen.

Governs: `src/features/canvas/nodes/WidgetNode.tsx`

### A Canvas Widget right click maps frame coordinates to the node Item Menu

In src/features/canvas/nodes/WidgetNode.tsx, openMenuAt validates finite client coordinates and maps them through the frame rect scale like the wheel relay. The right click in the Widget frame is untrusted DOM input, and the node Item Menu opens at the mapped screen point.

Governs: `src/features/canvas/nodes/WidgetNode.tsx`

### A Canvas Widget frame reads only its own HTML preview draft

In src/features/canvas/nodes/WidgetNode.tsx, the widgetHtmlPreview selector returns html only when the preview nodeId is this node id. Another Widget preview therefore cannot re-render this frame.

Governs: `src/features/canvas/nodes/WidgetNode.tsx`

### Culling remount rebuilds a Canvas Widget document to pick up flushed storage

In src/features/canvas/nodes/WidgetNode.tsx, frameMounted is a dependency of the srcDoc memo even though the builder does not read it directly. Rebuilding the document on that remount signal picks up storage flushed by a cull through pendingStorageRef or storageRef.

Governs: `src/features/canvas/nodes/WidgetNode.tsx`

### A Canvas Widget Escape or Alt port message counts only while its frame holds focus

In src/features/canvas/nodes/WidgetNode.tsx, the port message handler checks document.activeElement against the frame before acting on Escape or Alt messages. The Widget document is untrusted and can post at will, and its keys count only while the frame holds focus, which is when a real key reaches it.

Governs: `src/features/canvas/nodes/WidgetNode.tsx`

### Canvas Alt state over a Widget ends by pointer event when focus leaves the frame

In src/features/canvas/nodes/WidgetNode.tsx, the altHeld effect listens to pointermove and pointerup and clears Alt when event.altKey is false. Alt can go down in the frame and come up elsewhere because focus leaves the frame on the Alt drag itself, so the pointer, not the keys, says when it is over.

Governs: `src/features/canvas/nodes/WidgetNode.tsx`

### A culled Canvas Widget flushes storage and drops its channel before passive effects run

In src/features/canvas/nodes/WidgetNode.tsx, the layout effect on frameMounted flushes storage, closes the channel, and deactivates when the frame is culled. Doing that in layout cleanup writes the bag and drops the channel before passive effects can flush or post to it.

Governs: `src/features/canvas/nodes/WidgetNode.tsx`

### A Canvas Widget storage bag lands in the document before the session Flush on leave

In src/features/canvas/nodes/WidgetNode.tsx, the unmount layout cleanup calls flushStorage. Layout cleanup runs before the passive session Flush in src/pages/Canvas.tsx, so the bag lands in the Canvas document first.

Governs: `src/features/canvas/nodes/WidgetNode.tsx`

### A Canvas Widget drag strip overlays the card top edge inside its border

In src/features/canvas/nodes/WidgetNode.tsx, the drag strip has no nodrag class so React Flow drags the node from the strip. It overlays the card top edge inside the border so the node box is the visible card and snapping lines up with what the author sees, and a locked Canvas hides it because its nodes cannot drag.

Governs: `src/features/canvas/nodes/WidgetNode.tsx`

### The Note reference source loads Notes once before answering

loadOnce in src/features/canvas/noteReferenceSource.ts caches the first loadNotes promise and clears the cache on failure. Loading again from resolve would loop through store re resolution, and a store error fails the ask instead of marking every Note missing.

Governs: `src/features/canvas/noteReferenceSource.ts`

### A Text Box drag sets only width and keeps its top at the press point

textBoxDragPlacement in src/features/canvas/PlacementCaptureOverlay.tsx sets y from start and width from horizontal travel. A right to left drag anchors the right edge at start even when CANVAS_TEXT_NODE_MIN_WIDTH pushes the left edge past the pointer.

Governs: `src/features/canvas/PlacementCaptureOverlay.tsx`

### Only sideways travel within the drag window turns a press into a drag

pressAfterMove in src/features/canvas/PlacementCaptureOverlay.tsx ignores vertical travel because a Text Box drag sets only width. A press still after CANVAS_PLACEMENT_DRAG_WINDOW_MS stays a click, matching tldraw Pointing state.

Governs: `src/features/canvas/PlacementCaptureOverlay.tsx`

### A second finger does not restart placement or pinch while a tool is armed

onPointerDown in PlacementCaptureOverlay in src/features/canvas/PlacementCaptureOverlay.tsx returns when a gesture is already active. The armed overlay therefore receives no second gesture and does not pan.

Governs: `src/features/canvas/PlacementCaptureOverlay.tsx`

### Cancelling a placement press suppresses its compatibility mouse events

onPointerDown in PlacementCaptureOverlay in src/features/canvas/PlacementCaptureOverlay.tsx prevents the default press. Without suppression a tap mousedown lands on the pane after the overlay unmounts and moves focus out of a just placed Label.

Governs: `src/features/canvas/PlacementCaptureOverlay.tsx`

### The placement overlay disables browser touch gestures

PlacementCaptureOverlay in src/features/canvas/PlacementCaptureOverlay.tsx sets touchAction none on its surface. A finger drag therefore does not scroll the page or get cancelled by the browser.

Governs: `src/features/canvas/PlacementCaptureOverlay.tsx`

### Plugin reference sources omit subscribe and answer through the broker

In src/features/canvas/pluginReferenceSource.ts, pluginReferenceSource shapes a Plugin contribution like a host CanvasReferenceSource so the registry, picker, and cards treat both alike. It leaves subscribe unset because only host sources stay live by subscription, while Plugin answers come through the running broker per request.

Governs: `src/features/canvas/pluginReferenceSource.ts`

### Plugin reference lifecycle is read on every call

In src/features/canvas/pluginReferenceSource.ts, the pluginReferenceSource factory calls getPluginLifecycle inside list, resolve, and open. Reading it per call lets a restarted Plugin answer the next request instead of a stale lifecycle.

Governs: `src/features/canvas/pluginReferenceSource.ts`

### React Flow nodes are seeded with dimensions before it measures them

In src/features/canvas/reactFlowAdapter.ts, initialNodeSize seeds a Text Box and a Canvas Image with dimensions before React Flow measures the node. A Text Box editor cannot take focus while the node is hidden and a Canvas Image has no content to measure.

Governs: `src/features/canvas/reactFlowAdapter.ts`

### A Canvas Label is seeded visible so its textarea can take focus on open

In src/features/canvas/reactFlowAdapter.ts, initialNodeSize seeds a label with at least its font size for width and one line height for height. The textarea must be visible to take focus when the Label opens.

Governs: `src/features/canvas/reactFlowAdapter.ts`

### Seeded React Flow dimensions keep a new Text Box editor focusable at mount

In src/features/canvas/reactFlowAdapter.ts, toFlowNodes spreads initialNodeSize onto every flow node because React Flow keeps a node hidden until it has dimensions. A brand new Text Box editor mounts inside the node and a hidden element cannot take focus, so without seeding its keystrokes would hit the Canvas, while React Flow refines the Text Box height after measuring.

Governs: `src/features/canvas/reactFlowAdapter.ts`

### An unstyled Canvas Connection leaves its stroke to the theme CSS

In src/features/canvas/reactFlowAdapter.ts, connectionStyle returns undefined when a Connection sets no style keys of its own. Only the style keys a Connection actually sets reach React Flow, so the theme CSS keeps control of an unstyled stroke.

Governs: `src/features/canvas/reactFlowAdapter.ts`

### Canvas Connection arrowheads grow with the square root of stroke width

In src/features/canvas/reactFlowAdapter.ts, connectionMarker divides the marker size by the square root of a non-default width. React Flow markers scale with stroke width under markerUnits strokeWidth, so shrinking by sqrt(width) keeps the drawn arrow growing with the square root of the width instead of linearly.

Governs: `src/features/canvas/reactFlowAdapter.ts`

### Each Canvas Reference card kind uses one declared box in every state

In src/features/canvas/references.ts, CanvasReferenceCardKind and CANVAS_REFERENCE_CARD_SIZES give each kind one width and height used in present, missing and unresolved states. The fixed per-kind box keeps Canvas node size from changing when a resolution arrives or a target disappears. Giving a state its own box would resize the node and shift neighbouring Canvas items.

Governs: `src/features/canvas/references.ts`

### A Canvas Reference resolution separates the universal title from kind-specific value data

In src/features/canvas/references.ts, CanvasReferenceResolution carries title as the live text any surface can show and value as opaque data only the matching card kind interprets. That split lets host, generic and Plugin cards draw different shapes without the registry knowing each value type. Treating value as a title string would break card kinds whose value is an image or structured data.

Governs: `src/features/canvas/references.ts`

### Only Plugin Canvas Reference sources set the preview shape

In src/features/canvas/references.ts, preview on CanvasReferenceSourceBase is set only by Plugin sources through pluginReferenceSource, while host sources use their card-kind boxes. The restriction keeps Note, Book, Chapter and Canvas cards on their declared kind sizes instead of switching to a preview image box. Setting preview on a host source would override its kind box in ReferenceNode sizing.

Governs: `src/features/canvas/references.ts`

### A source omission leaves a Canvas Reference unresolved

In src/features/canvas/references.ts, CanvasReferenceSourceBase.resolve must answer every id asked, and an omitted id counts as unresolved rather than missing. The resolver therefore keeps asking for unanswered ids and does not mark the target gone. Treating omission as missing would turn a partial Plugin answer into a false Missing card.

Governs: `src/features/canvas/references.ts`

### Host Canvas Reference sources stay live through subscribe

In src/features/canvas/references.ts, CanvasReferenceSourceBase.subscribe is the host source contract where firing the listener makes the consumer resolve again. Plugin sources omit subscribe and are re-asked only when their source object changes. Reversing the direction would require sources to push answers into the registry and would couple them to Canvas state.

Governs: `src/features/canvas/references.ts`

### The host Canvas Reference source list stays host-only

In src/features/canvas/references.ts, CANVAS_REFERENCE_SOURCES lists only the four host sources, and Plugin sources join through getCanvasReferenceSources, which spreads this list before the Plugin sources. Keeping the exported constant host-only lets the merged registry stay the live, toggle-aware list without a static list that freezes Plugin sources at module load or shows disabled ones. Folding Plugin sources into the constant would break that live merge.

Governs: `src/features/canvas/references.ts`

### The merged Canvas Reference registry is cached until Plugin definitions change

In src/features/canvas/references.ts, getCanvasReferenceSources rebuilds cachedMergedSources only when the Plugin definitions array identity changes. The stable snapshot lets useCanvasReferenceSources serve useSyncExternalStore without a fresh array on every read. Returning a new merged array per call would make React treat the snapshot as changed on every render.

Governs: `src/features/canvas/references.ts`

### One Canvas Reference source object is kept per Plugin contribution

In src/features/canvas/references.ts, pluginSourceFor stores one CanvasReferenceSource per Plugin definition in the pluginSources WeakMap while that definition stays registered. A returning Plugin brings a new definition and therefore a new source object, which the resolver reads as a reason to ask again. Creating a fresh source per call would defeat identity checks and cause repeat resolution, while caching forever would keep stale Plugin answers.

Governs: `src/features/canvas/references.ts`

### Host Canvas Reference sources precede Plugin sources in name order

In src/features/canvas/references.ts, getCanvasReferenceSources returns CANVAS_REFERENCE_SOURCES first, then Plugin sources in Plugin name order from getPluginCanvasReferenceSources. The fixed ordering keeps picker tabs and grouped resolution deterministic as Plugins register and unregister. Registration order or Plugin-first ordering would make the picker layout depend on startup timing.

Governs: `src/features/canvas/references.ts`

### The merged Canvas Reference registry stays live for Plugin changes

In src/features/canvas/references.ts, useCanvasReferenceSources subscribes through onPluginContributionsChange so a Plugin turning on or off re-renders its readers. Without that live subscription the picker and cards would keep a registry snapshot from before the Plugin change. A static read would need manual invalidation at every call site.

Governs: `src/features/canvas/references.ts`

### Canvas Reference answers are keyed by source and target together

In src/features/canvas/references.ts, canvasReferenceKey files an answer under source plus targetId because a target id only has meaning inside its source. Namespacing prevents the same target id from two sources overwriting one resolution in the store. Keying by target alone would let a Plugin answer replace a Note answer or the reverse.

Governs: `src/features/canvas/references.ts`

### Grouped Canvas References are keyed by one serialized string

In src/features/canvas/references.ts, referenceGroupsKey serializes grouped source and target ids into one string for the resolve effect dependency. A new groups array is built on every render, so the string value is what prevents repeat resolution when the grouped ids are unchanged. Depending on the array itself would re-run resolution on every render.

Governs: `src/features/canvas/references.ts`

### Canvas Reference resolution drops late answers after the Canvas closes

In src/features/canvas/references.ts, useResolveCanvasReferences asks each source once for unanswered ids, re-asks all ids on a source change, drops answers arriving after cleanup, and clears the resolutions store on unmount. Those bounds keep one Canvas answers from leaking into the next Canvas through the shared in-memory store. Removing the live guard or the clear would let late Plugin answers populate a closed or different Canvas.

Governs: `src/features/canvas/references.ts`

### A returning Plugin source is asked again for every Canvas Reference id

In src/features/canvas/references.ts, useResolveCanvasReferences compares the source object last asked through askedThrough with the current source for each source id. A different object means the Plugin came back and its earlier answers may be stale, so every id is asked again instead of only unanswered ids. Reusing cached answers across that identity change would keep titles and images from before the Plugin went away.

Governs: `src/features/canvas/references.ts`

### A new Canvas Reference sources array forces regrouping and re-asking

In src/features/canvas/references.ts, useResolveCanvasReferences depends on both groupsKey and sources, so a new sources array regroups references even when grouped ids still match. That dependency is what makes a returning Plugin source reach the ask-again identity check. Removing sources from the dependency would leave the effect dormant while the registry returned.

Governs: `src/features/canvas/references.ts`

### A throwing Canvas Reference source leaves the card unchanged for retry

In src/features/canvas/references.ts, openCanvasReference catches a source open failure as result failed and only calls markCanvasReferenceMissing when the result is missing. Swallowing the throw therefore leaves the card resolution untouched instead of marking the target gone, so the author can try opening it again. Propagating the throw or marking missing would turn a transient source failure into a lost or crashing open.

Governs: `src/features/canvas/references.ts`

### A Widget storage bag keeps its string entries when loaded

normalizedWidgetStorage in src/features/canvas/serialization.ts keeps only string entries from a loaded Widget storage bag and drops the bag only when it exceeds WIDGET_STORAGE_LIMIT_BYTES. Rejecting the bag for one non-string entry would lose the remaining Widget storage.

Governs: `src/features/canvas/serialization.ts`

### Widget and Label nodes survive loading with only sound identity

isValidCanvasNode in src/features/canvas/serialization.ts keeps a widget when id and position are sound and a label when text is a string. normalizeNode in the same file repairs every other field of those nodes.

Governs: `src/features/canvas/serialization.ts`

### Canvas document and metadata writes share one queue in the canvas store

In src/features/canvas/store.ts, canvasWriteQueue is the single async queue for document and metadata writes. Both writes rewrite the same row and never overlap, and the Canvas page hands this queue to its Edit Session so session saves join the same ordering.

Governs: `src/features/canvas/store.ts`

### A legacy Canvas viewport is seeded into Reading Position on first read

In src/features/canvas/store.ts, viewportForCanvas returns the stored device local viewport when one exists, otherwise seeds a nondefault legacy doc viewport into Reading Position and returns it, otherwise returns the default.

Governs: `src/features/canvas/store.ts`

### Canvas reads carry tickets that reject rows older than the newest applied read

In src/features/canvas/store.ts, readTicket, appliedReadTicket, writeEpoch, and openTicket guard readCanvases results. An older read resolving after a newer read or a local write replaces fresher state and shows a Canvas out of order in the gallery until it remounts.

Governs: `src/features/canvas/store.ts`

### A canvas read retries once after a concurrent write and then applies anyway

In src/features/canvas/store.ts, readFreshCanvases retries one fresh read when a store write lands mid read. A second stale write outcome still applies its rows so the store never sits without data instead of retrying without bound.

Governs: `src/features/canvas/store.ts`

### A Canvas Image size is usable only at or above the minimum short edge

In src/features/canvas/store.ts, isUsableImageSize requires finite edges and a short edge at or above CANVAS_IMAGE_MIN_EDGE. The picture is never cropped, so a smaller edge stretches or squashes the image instead of cropping it.

Governs: `src/features/canvas/store.ts`

### Discarding a pristine Text Box follows the save session only when a commit carries it there

In src/features/canvas/store.ts, discardPristineTextBox drops the node without a revision change when its revision still matches pristineTextBox. Placing never enters history or the save session, and a revision mismatch means a commit carries the node to the session meanwhile, so the removal follows with a dirty revision bump.

Governs: `src/features/canvas/store.ts`

### Placing a Text Box or Label stays out of history until its first text

In src/features/canvas/store.ts, placePristineNode adds the node and sets pristineTextBox without a commit. The node enters history only when its first text commits, so an unwritten placement leaves nothing behind.

Governs: `src/features/canvas/store.ts`

### Widget console output stays session only in the canvas store

In src/features/canvas/store.ts, the widgetConsole field in CanvasStoreState holds console output per Widget node id. It stays session only and never writes to the Canvas doc, so console output stays out of the synced document.

Governs: `src/features/canvas/store.ts`

### pristineTextBox marks the just placed node until it first has text

In src/features/canvas/store.ts, the pristineTextBox field in CanvasStoreState holds the just placed Text Box or Label while it is open and has never had text. Treating that node as stored enters an unwritten node into history and the save session.

Governs: `src/features/canvas/store.ts`

### The last Label font stays session only in the canvas store

In src/features/canvas/store.ts, the lastLabelFont field in CanvasStoreState holds the font last used for a Label. It stays session only and never writes to the Canvas doc.

Governs: `src/features/canvas/store.ts`

### externalDocNonce marks a remote replacement as outside content for the Edit Session

In src/features/canvas/store.ts, externalDocNonce in CanvasStoreState bumps when a remote Change replaces the open doc. The Edit Session adopts that bump as outside content, and treating it as a local edit resaves the remote doc as an own edit.

Governs: `src/features/canvas/store.ts`

### Only the preview Widget frame feeds console output while its code view is open

In src/features/canvas/store.ts, logWidgetConsole in the canvas store drops node frame entries while widgetCodeNodeId matches. The node frame and the code view preview frame run the same code then, and accepting both duplicates every console entry.

Governs: `src/features/canvas/store.ts`

### refreshCanvases reloads the gallery list without flipping its loading flags

In src/features/canvas/store.ts, refreshCanvases re-reads the list after an outside change such as a sync pull and never flips galleryLoading or galleryLoaded. Routing that refresh through loadCanvases flashes the gallery loading state in the background.

Governs: `src/features/canvas/store.ts`

### refreshOpenCanvas adopts a remote doc and bumps externalDocNonce in the canvas store

In src/features/canvas/store.ts, refreshOpenCanvas adopts the stored doc with this device viewport and increments externalDocNonce. That bump makes the Edit Session take the doc as outside content instead of a local edit.

Governs: `src/features/canvas/store.ts`

### commit excludes a pristine node from the history base in the canvas store

In src/features/canvas/store.ts, commit in the canvas store strips the pristineTextBox node from the base doc before pushing it onto past. Including that node lets undo resurrect a node the author never writes in.

Governs: `src/features/canvas/store.ts`

### updateTextBox makes a pristine node real on its first editor commit

In src/features/canvas/store.ts, updateTextBox commits the html patch and clears pristineTextBox on the first editor commit. Seeing text makes the node real even if it is blank again, and that commit enters it into history and the save session.

Governs: `src/features/canvas/store.ts`

### updateImageNode holds only resized Canvas Images to the minimum edge

In src/features/canvas/store.ts, updateImageNode gates isUsableImageSize behind the resized flag. A small image at its natural size below the floor must still take alt text or a replacement, and applying the floor to every patch rejects those edits.

Governs: `src/features/canvas/store.ts`

### Arming a Canvas tool clears the selected Connection in setToolMode

In src/features/canvas/store.ts, setToolMode clears selectedEdgeId when a placement tool arms. The Edge inspector holds focus and handles its own Escape while an armed tool answers Enter and Escape first, so a kept edge selection competes with the tool keyboard handling.

Governs: `src/features/canvas/store.ts`

### saveDoc bypasses the shared canvas write queue inside the Edit Session queue

In src/features/canvas/store.ts, saveDoc calls updateCanvasDocRow directly instead of canvasWriteQueue.enqueue. The save runs inside the Edit Session own queue, so re-entering the shared queue self-deadlocks, while metadata saves stay on the shared queue where the session save never runs.

Governs: `src/features/canvas/store.ts`

### Locked Canvas nodes store the locked flag only when true

In src/features/canvas/types.ts, BaseCanvasNode.locked is typed as true only so serialization omits it for unlocked nodes. Locked nodes refuse moves, resizes, turns, deletes and edits across the Canvas store.

Governs: `src/features/canvas/types.ts`

### Canvas Images embed data URLs instead of hotlinks

In src/features/canvas/types.ts, ImageCanvasNode.src holds a data:image/ URL and Canvas serialization accepts only that form. Embedding keeps the image inside the Canvas document for storage and sync instead of referencing a remote URL.

Governs: `src/features/canvas/types.ts`

### Widget console entries stay session only outside the Canvas document

In src/features/canvas/types.ts, WidgetConsoleEntry carries forwarded console lines with an id, level and text but no Canvas node persists them. Keeping them session only prevents transient Widget output from entering the synced Canvas document.

Governs: `src/features/canvas/types.ts`

### Canvas Label fonts use the Cover Designer font names

In src/features/canvas/types.ts, LabelCanvasNode.font uses the same family names as Cover Labels through the shared FONT_FAMILIES list in src/lib/fonts.ts. Sharing the names lets one font list serve Cover Designer and Canvas Labels.

Governs: `src/features/canvas/types.ts`

### Placement tools return to Select after placing one item

In src/features/canvas/types.ts, isPlacementTool groups textBox, label, reference, image and widget as one-shot placement modes. The grouping exists so placing an item returns the tool to Select rather than repeating placements.

Governs: `src/features/canvas/types.ts`

### A non-finite Canvas Widget edge value takes the minimum limit

In src/features/canvas/widget.ts, clampWidgetEdge returns the minimum when the value is not finite and otherwise clamps it between the limits. A measured or stored Widget size therefore stays inside its limits instead of carrying NaN into a node size.

Governs: `src/features/canvas/widget.ts`

### A Canvas Widget storage bag is capped at a fixed serialized size

In src/features/canvas/widget.ts, WIDGET_STORAGE_LIMIT_BYTES is the largest serialized Widget storage bag kept on load. parseWidgetStorage refuses a bag whose JSON length exceeds that limit.

Governs: `src/features/canvas/widget.ts`

### An untrusted Canvas Widget storage bag is copied only when valid

In src/features/canvas/widget.ts, parseWidgetStorage returns a copy of the bag or null when it is not a valid string bag within the size limit. The Widget storage bag comes from the untrusted Widget document, so a malformed bag is refused.

Governs: `src/features/canvas/widget.ts`

### A malformed live Canvas Widget storage write is refused whole

In src/features/canvas/widget.ts, parseWidgetStorage refuses a bag with any non-string value. A live write replaces the whole pending bag, so a malformed one is refused instead of trimmed into a partial bag.

Governs: `src/features/canvas/widget.ts`

### Canvas Widget Permissions are listed in code view order

In src/features/canvas/widget.ts, WIDGET_PERMISSION_KEYS lists the Widget Permissions in the order the code view lists them. samePermissions and the permission UI iterate that order rather than defining their own.

Governs: `src/features/canvas/widget.ts`

### Mod Enter belongs to the Widget code editor on the Canvas route

The useShortcuts registration in CodeView in src/features/canvas/WidgetCodePanel.tsx binds canvas.runWidgetCode in the code panel. editor.followLink owns Mod Enter in the editor context that the Canvas route activates, so code editor key handling stays separate.

Governs: `src/features/canvas/WidgetCodePanel.tsx`

### Escapes already used by CodeMirror or a nested dialog stay with them

The section onKeyDown in CodeView in src/features/canvas/WidgetCodePanel.tsx returns when event.defaultPrevented is set. An Escape CodeMirror or a nested dialog already used therefore does not close the panel.

Governs: `src/features/canvas/WidgetCodePanel.tsx`

### A portalled dialog keeps its own Escape inside the Widget code panel

The section onKeyDown in CodeView in src/features/canvas/WidgetCodePanel.tsx returns when the event target is outside the section. A portalled network notice bubbles through React, and its Escape stays its own.

Governs: `src/features/canvas/WidgetCodePanel.tsx`

### The Widget code preview uses the Canvas node init handshake

onLoad in WidgetPreview in src/features/canvas/WidgetCodePanel.tsx posts WIDGET_INIT_MESSAGE with port1 and keeps port2. The Canvas node uses the same handshake so the shim receives its theme port.

Governs: `src/features/canvas/WidgetCodePanel.tsx`

### The Widget preview takes pointer input without taking Tab focus

The preview iframe in WidgetPreview in src/features/canvas/WidgetCodePanel.tsx sets tabIndex -1. Pointer interaction works in the preview while Tab stays in the code window, as on the Canvas node.

Governs: `src/features/canvas/WidgetCodePanel.tsx`

### Widget documents copy author HTML verbatim around the injection

In src/features/canvas/widgetDocument.ts, buildWidgetDocument slices the author HTML around the shim and CSP injection without rewriting author bytes. insertionIndex places the injection after the first usable head, html, or doctype opening, or at the start for a fragment, so it lands before author content.

Governs: `src/features/canvas/widgetDocument.ts`

### Escaped widget JSON cannot close the inline script early

In src/features/canvas/widgetDocument.ts, buildWidgetDocument replaces every < with the JSON unicode escape in token and storage JSON. The HTML parser keeps that escape inert while JSON reading restores <, so a token or stored value cannot terminate the inline script.

Governs: `src/features/canvas/widgetDocument.ts`

### Widget measurement reuses the WidgetPreview init handshake

The load handler in measureWidget in src/features/canvas/widgetMeasure.ts sends port1 to the shim and keeps port2 for the reply. WidgetPreview in src/features/canvas/WidgetCodePanel.tsx uses the same handshake so the shim gets its theme port.

Governs: `src/features/canvas/widgetMeasure.ts`

### Widget CSP replaces 'none' when network sources are added

In src/features/canvas/widgetSandbox.ts, withNetwork returns https alone for a 'none' directive and appends https to other sources. Replacing 'none' avoids a directive that forbids the source the network permission intends to allow.

Governs: `src/features/canvas/widgetSandbox.ts`

### Widget settings re-read the stored node after a write

storedWidget in src/features/canvas/WidgetSettingsTab.tsx re-reads the Widget node from the Canvas store. applyEdge and applyLimit return values from storedWidget after writing, so number fields show the stored or clamped value instead of the stale prop node.

Governs: `src/features/canvas/WidgetSettingsTab.tsx`

### A Widget dimension never keeps a minimum above its maximum

applyLimit in WidgetSettingsTab in src/features/canvas/WidgetSettingsTab.tsx raises a smaller maximum for a new minimum and lowers a larger minimum for a new maximum. The clamp keeps minWidth at or below maxWidth and minHeight at or below maxHeight.

Governs: `src/features/canvas/WidgetSettingsTab.tsx`

### The Widget shim serializes literals that must match its exported constants

In src/features/canvas/widgetShim.ts, widgetShim is serialized with Function.prototype.toString and injected before author markup so theme tokens land at first paint. Because the serialized function cannot import module constants its message kind literals must match the exported WIDGET_ constants used by the host.

Governs: `src/features/canvas/widgetShim.ts`

### Widget storage bags use null prototypes so __proto__ stores safely

In src/features/canvas/widgetShim.ts, widgetShim builds localBag and sessionBag with Object.create(null). A null prototype keeps a key such as __proto__ as ordinary stored data instead of mutating a prototype.

Governs: `src/features/canvas/widgetShim.ts`

### Widget storage bags cap at 64 KB of JSON like a browser quota

In src/features/canvas/widgetShim.ts, makeStorage setItem rejects a write when the JSON bag exceeds 65536 and restores the previous value. Mirroring a browser quota gives sandboxed Widgets the storage failure mode their code expects.

Governs: `src/features/canvas/widgetShim.ts`

### The shim flushes buffered author storage once at the init handshake

In src/features/canvas/widgetShim.ts, widgetShim buffers storageDirty writes that author scripts make at parse time before the MessagePort handshake. On widget-init it sends the resulting localBag once and then keeps live forwarding.

Governs: `src/features/canvas/widgetShim.ts`

### The Widget frame reports its own blur so the host flushes storage

In src/features/canvas/widgetShim.ts, widgetShim posts widget-blur on the frame blur event. The host cannot see focus leave frame content, so the report is what triggers writing the buffered localStorage bag.

Governs: `src/features/canvas/widgetShim.ts`

### The shim captures contextmenu before author handlers so the host owns the menu

In src/features/canvas/widgetShim.ts, widgetShim registers its contextmenu listener with capture and stopImmediatePropagation. Capturing before the author document keeps a Widget right click from reaching author handlers while the host opens the Item Menu.

Governs: `src/features/canvas/widgetShim.ts`

### Canvas writes do not hold a transaction across database calls

In src/features/canvas/write.ts, the header states each execute call auto-commits because the Tauri pool cannot hold BEGIN and COMMIT across calls. Multi-statement writes therefore use one executeAtomic call instead of opening a transaction in one call and closing it in another. Assuming a cross-call transaction would leave partial Canvas writes durable when a later call fails.

Governs: `src/features/canvas/write.ts`

### Corrupt stored Canvas docs read as the default doc

In src/features/canvas/write.ts, parseStoredDoc returns createDefaultCanvasDoc for empty, non-object or unparseable stored docs and merges defaults over parsed partial docs. Reading a corrupt row as a default doc keeps the Canvas row listable and deletable instead of failing every read of that row. Throwing on corrupt JSON would make one damaged Canvas unopenable and block cleanup of its row.

Governs: `src/features/canvas/write.ts`

### A durable Canvas create emits its Change after a failed read-back

In src/features/canvas/write.ts, createCanvasRow emits the content Change after fetchStoredCanvas even when the read-back returns no stored Canvas. The INSERT has already committed, so sync and views must still learn about the durable row. Suppressing the emission on a read-back failure would leave other devices and views unaware of a Canvas that exists.

Governs: `src/features/canvas/write.ts`

### A durable Canvas doc save emits its Change after a failed read-back

In src/features/canvas/write.ts, updateCanvasDocRow emits the content Change after fetchStoredCanvas even when the read-back returns no stored Canvas. The UPDATE and its search rows have already committed through executeAtomic, so the durable save must still be announced. Suppressing that emission would leave sync and views on the previous Canvas doc.

Governs: `src/features/canvas/write.ts`

### A durable Canvas metadata save emits its Change after a failed read-back

In src/features/canvas/write.ts, updateCanvasRow emits its Change after fetchStoredCanvas even when the read-back returns no stored Canvas. The metadata UPDATE has already committed, including the updated_at sync clock bump, so consumers must still learn about it. Suppressing the emission would leave sync and views with the pre-save title, pin or order.

Governs: `src/features/canvas/write.ts`

### Remote Canvas removal records no tombstone

In src/features/canvas/write.ts, removeCanvasRow deletes a Canvas deleted on another device without recording a tombstone. The server already carries the deletion, and a local tombstone would block pulling the same Canvas back if another device restores it. Recording a tombstone here would turn a remote deletion into a local deletion that survives a later restore.

Governs: `src/features/canvas/write.ts`

### A synced Canvas snapshot result is captured before Change emission

In src/features/canvas/write.ts, applyCanvasSnapshotData captures stored from fetchStoredCanvas before awaiting emitChange. Emission listeners can trigger a later save, so returning a value read after emission could replace this apply result with a newer save. Capturing first also preserves the rule that a read-back failure after the durable write still emits the Change.

Governs: `src/features/canvas/write.ts`

### Checksum comparison parses the stored Canvas doc without validation

In src/features/canvas/write.ts, parseStoredRaw parses JSON without merging defaults or validating it, for docContentKey comparison in applyCanvasSnapshotData. A raw parse keeps newer or corrupt stored docs comparable to the incoming snapshot instead of normalized equivalents. Using parseStoredDoc there would mask real doc differences and misclassify the Change kind.

Governs: `src/features/canvas/write.ts`

### The fake clock drains two jsdom frames before each Item Menu test

In src/test/unit/features/canvas/canvas-nodes.test.tsx, TWO_FRAMES_MS is 32 and the node Item Menu afterEach advances the fake clock by it when fake timers are on. jsdom runs requestAnimationFrame from a setInterval it caches for the window and clears that interval only inside the tick, so a tick left on the fake clock leaves a handle real timers cannot clear. Without the drain the window never animates again and React Aria deferred focus never lands in later tests.

Governs: `src/test/unit/features/canvas/canvas-nodes.test.tsx`

### A held Canvas read is released only after it captures its rows

holdFirstCanvasRead in src/test/unit/features/canvas/canvas-store.test.ts holds the first matching canvases SELECT open after the original read captures its rows, defaulting to the gallery list read. The capture point is the ordering the race tests rely on. Releasing the gate before capture would let the held read finish before the newer read lands, so the test would no longer prove the newer read wins.

Governs: `src/test/unit/features/canvas/canvas-store.test.ts`

### The Plugin reference test sink mirrors a real Plugin open request

pluginOpensItsPage in src/test/unit/features/canvas/plugin-reference-source.test.ts makes the mocked Plugin open request open its page as a real Plugin request does. The host source under test calls that request and expects the navigation and return target a real Plugin produces. A sink that only resolved would hide a broken page open behind a passing result.

Governs: `src/test/unit/features/canvas/plugin-reference-source.test.ts`

### The Canvas link test wrapper mirrors the focusable React Flow node wrapper

inFlowNode in src/test/unit/features/canvas/text-box-links.test.tsx renders the node the way React Flow renders it, in a focusable wrapper around it. React Flow puts keyboard focus on that wrapper, so the keyboard gesture only reaches the node through it. Rendering the bare node would send Shift+F10 somewhere a real Canvas never puts it.

Governs: `src/test/unit/features/canvas/text-box-links.test.tsx`

### The open Text Box test render mirrors the F2 opening path

renderOpenTextBox in src/test/unit/features/canvas/text-box-open-selection.test.tsx renders a Text Box already open for editing the way F2 opens it. The deferred TipTap opening path the suite guards only exists on that real opening path. Rendering a resting node instead would not exercise opening at all.

Governs: `src/test/unit/features/canvas/text-box-open-selection.test.tsx`

### The Canvas Widget document test helper mirrors the exact bytes buildWidgetDocument injects

injection in src/test/unit/features/canvas/widget-document.test.ts builds the same meta CSP and script bytes that buildWidgetDocument in src/features/canvas/widgetDocument.ts places in author HTML, with token and storage JSON escaped for <. Mirroring the exact bytes makes the string tests assert production output rather than a reworded copy. Letting the helper drift from buildWidgetDocument would pass tests against bytes no Widget document contains.

Governs: `src/test/unit/features/canvas/widget-document.test.ts`

### The Canvas Widget keyboard helper opens the Item Menu as a keyboard author does

openItemMenu in src/test/unit/features/canvas/widget-node-keyboard.test.tsx opens the focused node Item Menu with Shift+F10 the way a keyboard author does. That gesture is the keyboard route the Widget node tests exist to prove. Opening the menu through a direct call would pass while the Shift+F10 route stayed broken.

Governs: `src/test/unit/features/canvas/widget-node-keyboard.test.tsx`

### Canvas readiness in e2e/specs/canvas.spec.ts is synchronized on the Tools toolbar because shortcuts bind only when the Canvas is ready

In e2e/specs/canvas.spec.ts, expectCanvasReady waits for the Tools toolbar rather than treating the changed URL as ready. The Canvas URL changes while the Canvas still loads and its shortcuts bind only once it is ready, at the same moment the toolbar renders, so a key pressed earlier is dropped in WebKit. Waiting only for the URL makes the following keyboard steps flaky.

Governs: `e2e/specs/canvas.spec.ts`

### The Canvas Image test PNG in e2e/specs/canvas.spec.ts is an inline data URL above the 48 unit minimum edge

In e2e/specs/canvas.spec.ts, IMAGE_PNG is a 96x64 opaque PNG supplied inline as a data URL so the image dialog needs no network and embeds the picture like any fetched URL. Both edges sit well over the 48 unit minimum, so the 10 percent size steps stay observable. Shrinking it below the minimum or replacing it with a network URL makes the resize evidence invisible or nondeterministic.

Governs: `e2e/specs/canvas.spec.ts`
### The marker color resolves per theme through React Flow.

THEME_MARKER_COLOR in src/pages/Canvas.tsx holds var(--xy-edge-stroke-default), which React Flow stylesheet resolves per theme. A hardcoded color stops Connection markers following the theme line color.

Governs: `src/pages/Canvas.tsx`

### The figlet watermark tiles in Canvas coordinates.

FIGLET_LINES in src/pages/Canvas.tsx feeds a watermark tiled in Canvas coordinates, so the figlet pans and zooms with the surface and reads at scale like graph paper. A screen-fixed background would not move with the Canvas and would give no scale sense.

Governs: `src/pages/Canvas.tsx`

### MONO_ASPECT is the monospace glyph advance divided by the font size in the watermark geometry

MONO_ASPECT in src/pages/Canvas.tsx is 0.6 because a monospace glyph advance is six tenths of its font size. canvasTileGeometry uses the ratio to tile the watermark figlet in canvas coordinates; changing the ratio without changing the font would misplace every tile and break the graph paper scale the figlet gives the surface.

Governs: `src/pages/Canvas.tsx`

### Enter places only from the Canvas surface.

enterCanPlaceFrom in src/pages/Canvas.tsx returns true only for body focus or a non-control Canvas node, so a focused control keeps Enter and the armed tool button places through click. Placing from any focus steals Enter from buttons and links on the Canvas.

Governs: `src/pages/Canvas.tsx`

### Tile geometry depends only on zoom.

canvasTileGeometry in src/pages/Canvas.tsx derives tile size from zoom alone for a single figlet page, so CanvasBackground memoizes and re-renders only when zoom changes. Making geometry depend on pan or pane content forces SVG re-renders during pans.

Governs: `src/pages/Canvas.tsx`

### Tiles hug the figlet vertically instead of using square tiles.

canvasTileGeometry in src/pages/Canvas.tsx sets tileHeight from figlet block height plus even padding, so stacked tiles leave no tall empty gap. A square tile wastes a tall blank band between figlet rows.

Governs: `src/pages/Canvas.tsx`

### The tile grid adds a spare tile beyond the pane.

canvasTileGrid in src/pages/Canvas.tsx adds one whole tile to the pane coverage in each axis, so the offset background layer always covers the pane during a pan. Removing the spare tile exposes an uncovered edge when the layer shifts.

Governs: `src/pages/Canvas.tsx`

### The background offset stays in [-tile, 0) under signed modulo.

canvasBackgroundOffset in src/pages/Canvas.tsx normalizes JavaScript signed % into [-tile, 0), so negative translations pin tiles to Canvas space without moving the layer right or below its origin. A raw % offset shifts the tiled layer off the pane for negative translations.

Governs: `src/pages/Canvas.tsx`

### CanvasBackground re-renders only when zoom changes.

CanvasBackground in src/pages/Canvas.tsx subscribes to zoom and pane size separately and writes pan translation straight to the DOM, so a pan never touches the SVG. Re-rendering on transform changes re-renders every figlet tile per pan frame.

Governs: `src/pages/Canvas.tsx`

### Pans move a cached raster through a CSS transform.

The CanvasBackground layout effect in src/pages/Canvas.tsx writes translate3d to the layer, so the compositor moves the rasterized figlet on WebKit within the refresh interval. Re-rasterizing the figlet per pan frame misses the refresh interval on WebKit.

Governs: `src/pages/Canvas.tsx`

### The background wrapper is the composited layer.

The wrapper div in CanvasBackground in src/pages/Canvas.tsx carries will-change and contain because WebKit does not promote the inner svg, so pane repaints do not re-rasterize figlet text. Applying promotion to the svg alone lets WebKit repaint the whole watermark.

Governs: `src/pages/Canvas.tsx`

### The background layer extends one tile past the pane.

The CanvasBackground layer style in src/pages/Canvas.tsx sizes width and height one tile larger than the pane, so a pan offset that shifts by up to a whole tile never exposes an uncovered edge. A pane-sized layer shows a blank edge at extreme offsets.

Governs: `src/pages/Canvas.tsx`

### Explicit figlet tiles replace an SVG pattern fill.

CanvasBackground in src/pages/Canvas.tsx renders explicit use tiles instead of an SVG pattern because WebKit re-evaluates pattern fills on every paint. A pattern fill re-rasterizes the whole watermark on every pan.

Governs: `src/pages/Canvas.tsx`

### The previous Canvas reads as loading until its Flush settles.

loadState in CanvasEditor in src/pages/Canvas.tsx overrides the store state while current.id differs from canvasId, because the store still holds the Canvas being left until its Flush settles. Showing ready would present the previous Canvas content under the new Canvas route.

Governs: `src/pages/Canvas.tsx`

### Node dragging keeps Live Widget frames from taking the pointer.

nodeDragging in CanvasEditor in src/pages/Canvas.tsx marks an active node drag so Widget frames do not take the pointer mid-drag. A pointer that runs ahead of the card onto a Live frame freezes the drag until it leaves the frame.

Governs: `src/pages/Canvas.tsx`

### The Edit Session owns Canvas doc saving with a pinned content prop.

CanvasEditor in src/pages/Canvas.tsx captures the session content prop once per session because useEditSession forwards every prop change as outside content while the store doc changes on each commit. Updating the prop per render treats local typing as an outside Change and stringifies multi-megabyte docs every render, and viewport moves never reach the session because content and viewport share no key.

Governs: `src/pages/Canvas.tsx`

### A refused saveDoc leaves the session content unchanged.

saveSessionDoc in src/pages/Canvas.tsx returns the session content when saveDoc refuses for read-only, write-blocked, recovering, or closed Canvas states, so the Edit Session keeps its content instead of failing. Propagating the refusal fails saves that have nowhere to write.

Governs: `src/pages/Canvas.tsx`

### A fresh Edit Session starts at the current revision.

sentRevisionRef in src/pages/Canvas.tsx initializes to the store revision for each sessionKey, so a pulled or just-loaded doc never re-enters the session as a local edit. Seeding it at zero re-saves the loaded doc as the author's typing.

Governs: `src/pages/Canvas.tsx`

### Local content commits enter the session as typing.

The revision effect in src/pages/Canvas.tsx forwards store commits through sessionRef.update only when revision moves, and only content edits bump revision. Treating commits as outside content conflicts with the author's own typing.

Governs: `src/pages/Canvas.tsx`

### The next Canvas loads only after the leaving Flush settles.

leavingRef in src/pages/Canvas.tsx chains the next loadCanvas behind the leaving session Flush because the editor does not remount between Canvases and saves write to the store open Canvas. Loading early writes the leaving save into the next Canvas or drops it.

Governs: `src/pages/Canvas.tsx`

### A failed leaving Flush still lets the next Canvas load.

The load effect in src/pages/Canvas.tsx runs loadCanvas on both Flush outcomes through leavingRef.then(load, load), and a failed Flush stays registered for the next Flush. Blocking the load on a failed Flush strands the author on a Canvas they already left.

Governs: `src/pages/Canvas.tsx`

### Leaving a Canvas always Flushes the Edit Session.

The CanvasEditor cleanup in src/pages/Canvas.tsx flushes the session on leave and keeps it registered until the save settles, so unsaved content lands before close and a failed close save retries on the next Flush. Closing without flushing loses the last edits.

Governs: `src/pages/Canvas.tsx`

### A Canvas Reference return target lives for one visit.

returnState in src/pages/Canvas.tsx reads returnTo from navigation state, so the return target lasts exactly one visit including Back and Forward, and the focusCardId replace carries none. Storing it in the store or URL leaks a stale return target into later visits.

Governs: `src/pages/Canvas.tsx`

### A Library Search focus card selects and centers once.

The focusCardId effect in src/pages/Canvas.tsx replaces the history entry after selecting and centering the card, and a card gone since indexing still opens the Canvas unselected. Keeping the entry replays the focus jump on Back and Forward.

Governs: `src/pages/Canvas.tsx`

### Canvas paste routes images and HTML documents and leaves other paste alone.

The paste effect in src/pages/Canvas.tsx places pasted images and full HTML documents through routeCanvasPaste, leaves other clipboard content to its own handler, and keeps inline paste in an editing Text Box. Claiming every paste breaks normal text paste into Text Boxes.

Governs: `src/pages/Canvas.tsx`

### One paste addNode is one history step.

The paste handler in src/pages/Canvas.tsx places the image with a single addNode call, so one Undo step removes it. Splitting placement into multiple store additions makes Undo remove only part of the paste.

Governs: `src/pages/Canvas.tsx`

### Canvas paste runs in capture phase before editors.

The paste listener in src/pages/Canvas.tsx registers with capture because WebKitGTK ProseMirror capturePaste moves focus while dispatching, so a bubbling listener sees the Text Box already blurred. A bubble-phase listener mistakes inline Text Box paste for Canvas paste.

Governs: `src/pages/Canvas.tsx`

### Canvas drops split between web capture and Tauri OS reporting.

The drop effect in src/pages/Canvas.tsx captures web drops before a Text Box editor can inline files, while Tauri drops arrive from the webview with paths because the OS drop never enters the DOM. One DOM-only path misses Tauri drops and loses web drops into Text Boxes.

Governs: `src/pages/Canvas.tsx`

### One drop addNodes call is one history step.

The drop place function in src/pages/Canvas.tsx adds all dropped image nodes with one addNodes call, so a single Undo takes the whole drop back. Adding nodes one by one makes Undo remove only the last file.

Governs: `src/pages/Canvas.tsx`

### Web drops are claimed in capture phase before Text Box editors.

The web drop handler in src/pages/Canvas.tsx listens in capture phase, so the Canvas claims files before a Text Box editor inlines them into its content. A bubble-phase drop handler lets the editor swallow files meant for the Canvas.

Governs: `src/pages/Canvas.tsx`

### Tauri drops read paths reported by the webview.

The Tauri branch in src/pages/Canvas.tsx reads webview-reported paths into Files because the OS drop never reaches the DOM, and a path that fails to read counts as skipped. Listening only for DOM drops misses every Tauri file drop.

Governs: `src/pages/Canvas.tsx`

### Non-image Tauri paths skip reading entirely.

The Tauri drop loop in src/pages/Canvas.tsx checks imageMimeFromPath before readFile, so a path naming no image skips unread whatever its size. Reading every dropped path first loads arbitrarily large non-image files into the Canvas handler.

Governs: `src/pages/Canvas.tsx`

### Text Box placement flushes synchronously before the shortcut returns.

placeTextBoxAt in src/pages/Canvas.tsx wraps placeTextBox in flushSync because the store lives outside React events and the T shortcut is a native listener, so the editor mounts and focuses before the next WebKit keystroke arrives. Without the flush, the next keystroke hits the Canvas instead of the new Text Box.

Governs: `src/pages/Canvas.tsx`

### A new Text Box opens in its editor for following keystrokes.

placeTextBoxAt in src/pages/Canvas.tsx opens the new node directly into editing, so letters after the T shortcut type text instead of switching tools. Placing the node without opening its editor sends following letters to Canvas shortcuts.

Governs: `src/pages/Canvas.tsx`

### Label placement flushes synchronously before the shortcut returns.

placeLabelAt in src/pages/Canvas.tsx wraps placeLabel in flushSync for the same native-listener reason as Text Boxes, so the next keystroke reaches the Label editor. Without the flush, the next keystroke hits the Canvas instead of the Label.

Governs: `src/pages/Canvas.tsx`

### Reference placement ends the armed tool in Select.

handlePlace in src/pages/Canvas.tsx sets toolMode to select when opening the reference picker because every way out of the picker ends in Select. Leaving the reference tool armed after picking places again on the next click.

Governs: `src/pages/Canvas.tsx`

### Keyboard selection mirrors into the Canvas store.

handleNodeChanges in src/pages/Canvas.tsx mirrors React Flow select changes for Space selection into selectNode and clearSelection because the store is the selection source of truth. Ignoring select changes leaves keyboard selection out of synced store state.

Governs: `src/pages/Canvas.tsx`

### A keyboard nudge records one history step.

handleNodeChanges in src/pages/Canvas.tsx wraps a lone position change in beginLiveChange and endLiveChange, so arrow key nudges move, persist, and undo as one step like pointer drags. Recording no live change drops keyboard nudges from history and persistence.

Governs: `src/pages/Canvas.tsx`

### Keyboard edge selection mirrors into the Canvas store.

handleEdgeChanges in src/pages/Canvas.tsx mirrors React Flow select changes into selectEdge and clearSelection because the store holds the selected edge. Ignoring edge select changes leaves keyboard selection out of store state.

Governs: `src/pages/Canvas.tsx`

### Enter keeps its meaning on focused controls.

The canvas.placeArmedTool shortcut in src/pages/Canvas.tsx sets preventDefault false and relies on enterCanPlaceFrom, so the armed tool button places through click and other controls just activate. Preventing default on every Enter breaks focused controls on the Canvas.

Governs: `src/pages/Canvas.tsx`

### Editing a Text Box flushes focus synchronously.

The canvas.editTextNode shortcut in src/pages/Canvas.tsx wraps beginNodeEdit in flushSync, so the editor mounts and takes focus before the native key handler returns. Without the flush, following keystrokes arrive before the editor exists.

Governs: `src/pages/Canvas.tsx`

### A newer-format Canvas stays read-only without replacement.

The docLoadError branch in CanvasEditor in src/pages/Canvas.tsx hides replaceCorruptDocWithDefault for unsupported-version docs, because replacing a Canvas synced from a newer Maibuk overwrites another device work and pushes it. Offering replacement on newer devices destroys work this device cannot read.

Governs: `src/pages/Canvas.tsx`

### A CSS variable keeps marker color on the theme line color.

defaultMarkerColor in src/pages/Canvas.tsx passes THEME_MARKER_COLOR because React Flow writes an unset arrowhead color inline as #b1b1b7, which beats theme CSS. A plain CSS color loses to the inline value and markers ignore the theme.

Governs: `src/pages/Canvas.tsx`

### An Unavailable Canvas Reference names its Plugin only when the registry knows it

In src/features/canvas/nodes/ReferenceNode.tsx, unavailableDetail calls canvasReferencePluginName, which reads the known Plugin name from src/features/plugins/contributions-registry.ts. That registry is filled when a Plugin starts, so a Canvas loaded while the Plugin is off has no entry and the card shows the unnamed Not available here line. Reading the name from the Plugin Directory instead would make an Unavailable card depend on a directory scan it does not run, and inventing a name would misstate a Plugin the app has not seen.

Governs: `src/features/canvas/nodes/ReferenceNode.tsx`, `src/features/canvas/nodes/ReferenceNode.ts`, `src/features/plugins/contributions-registry.ts` symbol `unavailableDetail`

### A Canvas Reference picker option's name includes its subtitle

In src/features/canvas/CanvasReferencePicker.tsx, each ListBoxItem renders the row's title and subtitle, so React Aria builds the option's accessible name from both. e2e/specs/plugins-canvas-references.spec.ts matches the title as a substring and asserts a single match; an exact name query would fail for a row that carries a subtitle. Adding an aria-label with only the title would change which queries match.

Governs: `src/features/canvas/CanvasReferencePicker.ts`, `e2e/specs/plugins-canvas-references.spec.ts`
