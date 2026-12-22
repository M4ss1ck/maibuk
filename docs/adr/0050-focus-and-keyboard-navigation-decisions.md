---
status: accepted
---

# Focus, keyboard navigation, dialog, and drag decisions

Decisions in arrow-key navigation, Pane focus, dialogs, and keyboard drags, mostly forced by React Aria and WebKit, recovered from code comments under ADR 0045. They refine ADR 0025.

## Decisions

### useDialogOverlay treats iOS as a page that can always move and keeps the scroll lock there

In `src/hooks/useDialogOverlay.ts`, `pageCanMove` returns true on iOS even when the document does not overflow, because iOS Safari still scrolls such a page and React Aria's `usePreventScroll` iOS branch also handles touch, not only the inline style write. Skipping the lock on iOS by checking overflow alone lets the page behind an open dialog move under the author's finger.

Governs: `src/hooks/useDialogOverlay.ts`

### useDialogOverlay hides the page with one aria-hidden per branch instead of useModalOverlay

`useDialogOverlay` in `src/hooks/useDialogOverlay.ts` replaces React Aria's `useModalOverlay` and its per-element `ariaHideOutside` walk with `hideOutsidePortal` (`src/lib/hide-outside.ts`, #552), which sets one `aria-hidden` per branch, and it takes the scroll lock only when the page can move, because writing an inline style on `<html>` makes WebKit restyle the whole document. Its hide-outside cleanup must run before `useRestoreFocus` restores the opener. Switching back to `useModalOverlay` or locking scroll unconditionally regresses dialog open cost on large documents.

Governs: `src/hooks/useDialogOverlay.ts`

### useFlipReorder subtracts a running glide's transform from each row's measured top

`glideOffset` in `src/hooks/useFlipReorder.ts` reads the current translate of a row that is still gliding, and `useFlipReorder` subtracts it from the row's bounding top. A re-sort that lands mid-glide then starts from where the row is actually drawn; measuring the raw top instead makes the row jump.

Governs: `src/hooks/useFlipReorder.ts`

### useFlipReorder can glide a wrapper element instead of the row when the caller measures rows

`useFlipReorder` in `src/hooks/useFlipReorder.ts` takes a `target` option so a caller whose layout measures the element around each row glides that element, not the measured row. A running transform on a measured subtree changes the size the measurement reads, so gliding the row itself in such a list corrupts the measured heights during a reorder.

Governs: `src/hooks/useFlipReorder.ts`

### useParkSelectionWhileDragging shields the editor synchronously and parks the selection a frame later

`useParkSelectionWhileDragging` in `src/hooks/useParkSelectionWhileDragging.ts` calls `inertEditorOutside` synchronously in `onDragStart`, because React Aria's `beginDragging` queues its first frame right after and must find the shield in place before it hides the page. `parkInertSelection` runs in a `requestAnimationFrame` queued from a microtask so it lands after React Aria's own frame callback applies inert. Reordering these steps leaves the editor selection inside inert content during a keyboard drag.

Governs: `src/hooks/useParkSelectionWhileDragging.ts`

### useRestoreFocus restores focus in a passive effect, after the modal's hide-outside cleanup

`useRestoreFocus` in `src/hooks/useRestoreFocus.ts` restores focus in a passive effect, and `useDialogOverlay` must be called before it, because a modal hides the rest of the page while open and lifts that in a passive-effect cleanup (`hideOutsidePortal`). A layout-effect restore runs first and lands focus on an element still hidden, or falls to body. jsdom has no `inert`, so `e2e/specs/books-create.spec.ts` proves the timing in real browsers.

Governs: `src/hooks/useRestoreFocus.ts`

### Restored focus uses preventScroll

`useRestoreFocus` in `src/hooks/useRestoreFocus.ts` calls `focus({ preventScroll: true })`, because the page did not move under the overlay and focusing a tall editor otherwise scrolls it to the top, after which ProseMirror scrolls the caret back in from below. Dropping the option makes the editor jump each time a dialog closes.

Governs: `src/hooks/useRestoreFocus.ts`

### The arrow timing sample stops when the focus target is decided, before focus moves

`handleArrowKey` in `src/lib/arrow-navigation/index.ts` and `tryFocus` in `src/lib/arrow-navigation/panes.ts` stop the `window.__maibukArrowLeaveMs` sample (read by the e2e/frames lane) through the `BeforeFocus` callback just before calling `focus()`, so the focus listeners and style recalculation the move triggers are excluded on purpose (issue #564). Moving the stop after `focus()` changes what the frame-rate budget measures.

Governs: `src/lib/arrow-navigation/index.ts`, `src/lib/arrow-navigation/panes.ts`

### A text field inside a collection row keeps every arrow key, modifiers included

`routeArrowKey` in `src/lib/arrow-navigation/index.ts` stops propagation of every arrow from a text entry inside `[role="row"]` before the modifier check, because React Aria's row capture handler takes Left and Right with any modifier and Up and Down to move between rows. Without it an inline rename cannot move the caret or extend a selection with Shift+Left.

Governs: `src/lib/arrow-navigation/index.ts`

### A grid-list row with nowhere to go keeps focus instead of wrapping

When `leave` finds no target, `routeArrowKey` in `src/lib/arrow-navigation/index.ts` stops propagation of Left and Right inside a `[role="row"]`, so React Aria does not wrap focus around the row's controls. Removing it makes an edge arrow cycle through row buttons instead of staying put.

Governs: `src/lib/arrow-navigation/index.ts`

### Only the innermost Panes are F6 stops, except Panes marked nested

`visiblePanes` in `src/lib/arrow-navigation/panes.ts` drops an outer Pane that contains another Pane, since both name the same region (the Book Editor's chapter wrapper and its Chapter list), but keeps both when the inner one has `data-focus-pane-nested` (the Footnotes inside the editor). `paneOf` relies on document order putting the outer Pane first, so its last match is the innermost. Changing either rule adds a duplicate F6 stop or skips the Footnotes.

Governs: `src/lib/arrow-navigation/panes.ts`

### A stale Pane memory is detected by whether focus() takes

`tryFocus` in `src/lib/arrow-navigation/panes.ts` calls `focus()` on the remembered control and checks `document.activeElement` afterward, because a remembered control may since have been removed, hidden, or disabled and `focus()` then silently does nothing. Pre-checking visibility instead misses some cases and costs layout reads.

Governs: `src/lib/arrow-navigation/panes.ts`

### Tab inside a small form in a collection row stays in the form until its edge

`keepTabInRowForm` in `src/lib/arrow-navigation/row-form.ts` stops Tab and Shift+Tab propagation between a row form's own controls, because React Aria treats a list as one Tab stop and sends any Tab pressed inside it out of the list. Without it an inline rename or delete confirm has unreachable fields.

Governs: `src/lib/arrow-navigation/row-form.ts`

### Row forms stop React Aria's focus-scope restore event from reaching the collection

`keepFocusRestoreInRowForm` in `src/lib/arrow-navigation/row-form.ts` stops propagation of `react-aria-focus-scope-restore` on the form, because FocusScope restores focus by dispatching that bubbling event and a collection intercepts it to move focus to the row. Without it, closing a popover the form opened (the Chapter Type pick list) moves focus to the row and strands the rest of the form.

Governs: `src/lib/arrow-navigation/row-form.ts`

### Buttons inside a collection row stop Enter and Space from bubbling to the row

`keepRowFromActing` in `src/lib/arrow-navigation/row-form.ts` stops Enter and Space at a native button inside a row, because with React Aria's "arrow" keyboard navigation the row's `onAction` fires for those keys when they bubble out of a button. Removing it makes pressing a row button also open or act on the row.

Governs: `src/lib/arrow-navigation/row-form.ts`

### Arrow edge rules mirror React Aria 3.54.0 and are pinned by tests on real widgets

`arrowOutcome` and its helpers in `src/lib/arrow-navigation/stops.ts` reproduce the arrow handling of React Aria 3.54.0 (`useGridListItem`, `useToolbar`) to decide when an arrow is at a widget's edge, and the arrow-navigation tests render real React Aria widgets. A React Aria upgrade that changes those keys must fail those tests rather than silently misroute arrows.

Governs: `src/lib/arrow-navigation/stops.ts`

### Right leaves a list row only from its last control because React Aria wraps inside the row

`arrowOutcome` in `src/lib/arrow-navigation/stops.ts` treats Left from the row and Right from the row's last child as the edge, because React Aria wraps Left and Right inside a grid-list row (Right past the last child returns to the row, Left from the row goes to the last child). Treating any Right as an edge skips the row's buttons.

Governs: `src/lib/arrow-navigation/stops.ts`

### A wrapping horizontal list box is navigated by the module, not React Aria

`isWrappedRow` and `wrappedRowOutcome` in `src/lib/arrow-navigation/stops.ts` move Left and Right in reading order and Up and Down by position for a horizontal `layout="grid"` list box whose items wrap (the Customize toolbar previews), because React Aria's grid delegate assumes equal columns, stops Left/Right at a row's end, and has no Up/Down for a horizontal grid. Handing it back to React Aria strands focus at row ends.

Governs: `src/lib/arrow-navigation/stops.ts`

### A vertical toolbar inside a grid-list row moves between its items itself

`nestedOutcome` in `src/lib/arrow-navigation/stops.ts` moves Up and Down between the items of a vertical toolbar inside a grid-list row (the Chapter outline), in DOM order, because React Aria's row capture handler sends Up/Down from anything in the row to the next row. Up from the first item returns to the row and Down from the last is left to the row.

Governs: `src/lib/arrow-navigation/stops.ts`

### A 2D card grid leaves at its side edges instead of wrapping

`gridOutcome` in `src/lib/arrow-navigation/stops.ts` moves Left and Right to the grid-order neighbor only when it shares the visual row, and treats the side edge as an edge where React Aria would wrap, because React Aria Components forces "tab" navigation in `layout="grid"` so a card's own buttons stay Tab stops. Each move costs two rect reads whatever the gallery's size.

Governs: `src/lib/arrow-navigation/stops.ts`

### Virtualized card grids order rows by aria-rowindex and detect unmounted neighbors

`gridRows`, `sharesVisualRow`, and `hasUnmountedNeighbor` in `src/lib/arrow-navigation/stops.ts` read React Aria's `aria-rowindex` and `aria-rowcount`, because a Virtualizer mounts only whole visual rows near the viewport and appends them in mount order, not index order. A missing mounted neighbor therefore does not mean there is none; a single-column grid keeps the arrow inside (#550). Using DOM order or mounted rows only sends arrows out of the grid early.

Governs: `src/lib/arrow-navigation/stops.ts`

### TABBABLE_CANDIDATE must stay a superset of React Aria's tabbable selector

`TABBABLE_CANDIDATE` in `src/lib/arrow-navigation/stops.ts` pre-filters the tree walk before `isTabbable` runs, so it must match every element React Aria's tabbable selector can match before its visibility and inert checks. Narrowing it drops valid arrow stops.

Governs: `src/lib/arrow-navigation/stops.ts`

### stopsIn never walks a widget past its first tabbable item

`stopsIn` in `src/lib/arrow-navigation/stops.ts` stops at each composite widget's first stop node, looks inside only for nested toolbars, and skips arrow owners whole, because a list of 500 Notes holds about 21,000 elements and 3,000 row buttons and running React Aria's `isTabbable` (which reads computed styles) on each cost 70 ms per arrow. Walking full subtrees blows the arrow time budget.

Governs: `src/lib/arrow-navigation/stops.ts`

### The editor's outermost non-list ancestor is made inert before a React Aria keyboard drag starts

inertEditorOutside in src/lib/drag-inert.ts sets inert on the editor's top-most ancestor that does not contain the dragged list before React Aria's drag session begins, and removes only that attribute afterwards. React Aria's ariaHideOutside re-runs on every inert change, a virtualized Chapter list mounts rows on scroll, and each flip makes WebKit restyle the long TipTap editor twice (#551); an ancestor already inert is skipped by React Aria and never flipped. Removing the shield brings back the scroll jank during keyboard drags.

Governs: `src/lib/drag-inert.ts`

### Keyboard drags are told apart from pointer drags by tracking the last input kind

src/lib/drag-inert.ts tracks the last input (keydown vs pointerdown, capture phase) in lastInputWasKeyboard and exposes it as dragStartedByKeyboard. Only a React Aria keyboard or screen-reader drag starts a session that hides the page; a native pointer drag starts none. React Aria's own modality tracking is not a public export, so the module keeps its own.

Governs: `src/lib/drag-inert.ts`

### Dialogs hide the page with aria-hidden on sibling roots instead of React Aria's per-element inert walk

hideOutsidePortal in src/lib/hide-outside.ts sets aria-hidden on the widest branches beside the dialog portal instead of using React Aria's ariaHideOutside, because setting inert on the long editor costs about 30 ms per open and close on WebKit (#552). The overlay's underlay blocks the pointer and FocusScope keeps Tab inside the dialog, so aria-hidden is enough. A ref count (claims, claimedByUs) keeps stacked overlays working and never removes an aria-hidden another author set; switching back to inert reintroduces the dialog lag.

Governs: `src/lib/hide-outside.ts`

### Selection in inert content is removed during a keyboard drag and a selection in an editor is never restored

src/lib/park-selection.ts parkInertSelection removes the document selection when it sits in inert content, because Chromium walks the whole document on every focus change looking for an editable position, about 1.5 ms per focus move in a long Chapter during a React Aria keyboard drag (#377). A selection that was inside an editor is never put back: setting it focuses the editor in Chromium and WebKit, pulling focus out of the list and paying the same walk; the editor restores its own selection on its next focus. Restoring editor selections breaks keyboard reordering focus and reintroduces the per-keystroke cost.

Governs: `src/lib/park-selection.ts`

### A collapsed selection outside an editor does not count as an author selection when restoring a parked selection

In src/lib/park-selection.ts the restore function returned by parkInertSelection treats only a non-collapsed selection, or a caret inside an editor, as something the author selected meanwhile. A focus change can leave a collapsed selection on the focused control (jsdom does this too), so counting it would skip every restore.

Governs: `src/lib/park-selection.ts`

### Focus the browser restores when the window returns is not treated as keyboard focus

installFocusReturn in src/lib/window/focusReturn.ts records the control that held focus when the window blurred and, when focus returns to that same control with no key or pointer press in between, calls setInteractionModality("pointer"). React Aria otherwise keeps the keyboard modality from before the window left, so the Pane frame and useFocusRing rings reappear after Alt+Tab until the next click.

Governs: `src/lib/window/focusReturn.ts`

### Private react-aria interaction imports are allowed only when a test guards them

src/lib/window/focusReturn.ts imports setInteractionModality from react-aria/private/interactions/useFocusVisible, as src/components/PaneFocusFrame.tsx imports isFocusVisible. The path is not public API, so src/test/unit/lib/window/focusReturn.test.tsx exercises it to catch a react-aria upgrade that moves or changes it.

Governs: `src/lib/window/focusReturn.ts`

### installFocusReturn listens to capture-phase focus and stays armed for repeated focus events on the same control

On the Linux desktop app WebKitGTK fires focus, not focusin, when the window returns, and fires it twice; React Aria reads the second as virtual focus and shows rings. installFocusReturn in src/lib/window/focusReturn.ts therefore listens to focus in the capture phase, is installed after React Aria's own listener, and keeps resetting the modality for every focus on the same control until a key, a pointer press, or focus elsewhere. Switching to focusin or disarming after the first event brings the rings back on Linux.

Governs: `src/lib/window/focusReturn.ts`

### Window-return detection ignores control blurs and treats a focused Plugin iframe as the control left

onWindowBlur in installFocusReturn (src/lib/window/focusReturn.ts) ignores blur events whose target is a Node, because control blurs also reach the window listener. When focus moved into a Plugin iframe the iframe is document.activeElement and may never fire a focus event in the host, so the iframe is recorded as left. Using lastFocused there would reset modality on an unrelated control the author moves to.

Governs: `src/lib/window/focusReturn.ts`

### PaneFocusFrame reads the live modality from React Aria's private isFocusVisible, not the useFocusVisible hook state

src/components/PaneFocusFrame.tsx imports isFocusVisible from react-aria/private/interactions/useFocusVisible to decide, inside its focusin handler, whether a Pane change came from the keyboard and the frame should slide. The public useFocusVisible hook's state can lag one render behind the keydown that moved focus, so using it slides the frame on pointer moves or skips a keyboard one. The private path is guarded by the PaneFocusFrame test, per ADR 0050's rule on private react-aria imports.

Governs: `src/components/PaneFocusFrame.tsx`

### PaneFocusFrame listens for keydown in the capture phase on window

src/components/PaneFocusFrame.tsx dismisses the Pane ring on any non-navigation key through a capture-phase keydown listener on window. React Aria stops Escape when a list clears its selection, and the editor stops the keys it binds, so a bubble-phase or document listener never sees those keys and the ring stays up after the author starts working.

Governs: `src/components/PaneFocusFrame.tsx`

### The Version panel pages on PageDown and PageUp in the capture phase

src/components/versions/VersionPanel.tsx listens for PageDown and PageUp on document in the capture phase and stops the event when it turns the page. Since React Aria 3.54 a list stops the arrow, Home, End, and page keys it handles, so a bubble-phase listener never sees them. On the first or last page the event goes on to the list, which moves focus by a page.

Governs: `src/components/versions/VersionPanel.tsx`

### The Pane focus ring is the sliding frame kept over the active Pane, not an outline on the Pane

src/components/PaneFocusFrame.tsx draws the keyboard ring for the active Pane with its own fixed frame element, positioned from the Pane's bounding rect and kept in place by one ResizeObserver on the active Pane only. An outline on the Pane itself is painted over by its children's backgrounds; a sticky header hid its top edge. Switching back to a CSS outline loses parts of the ring.

Governs: `src/components/PaneFocusFrame.tsx`

### App live regions carry data-live-announcer so an open dialog never hides them

src/lib/hide-outside.ts leaves elements marked data-live-announcer (the marker React Aria puts on its own announcer) visible when a dialog hides the rest of the page with aria-hidden. src/components/RouteAnnouncer.tsx and src/components/dictation/DictationLiveRegion.tsx carry that attribute so their announcements still reach screen readers while a Modal is open. Dropping the attribute makes them silent under any dialog.

Governs: `src/components/RouteAnnouncer.tsx`

### The inline Chapter rename field stops keydown propagation so the list's typeahead does not swallow a space

The rename input inside a Chapter row in src/components/editor/ChapterList.tsx calls stopPropagation on every keydown. React Aria's GridList typeahead otherwise treats a space typed after a letter as part of a type-to-select search and prevents it, so the author cannot type a space in the title.

Governs: `src/components/editor/ChapterList.tsx`

### Opening the Book side panel focuses its active tab from a ref callback, not an effect or FocusScope autoFocus

BookSidePanel in src/components/book/BookSidePanel.tsx flags a fresh open in an effect and focuses the active tab in the setActiveTabRef ref callback when that tab mounts. The trigger that opened the panel disables itself, and on a phone the More menu item that opened it unmounts in the same render (#479), so focus would otherwise fall to body. React Aria mounts collection items after the first commit, so FocusScope autoFocus or a focus call in an effect finds no tab yet; moving the focus into an effect drops keyboard focus to body.

Governs: `src/components/book/BookSidePanel.tsx`

### The Command Palette field continues Tab propagation so the Modal's FocusScope trap wraps it

handleSearchKeyDown in src/components/command-palette/CommandPalette.tsx calls continuePropagation on Tab. React Aria stops keydown propagation by default, which keeps Tab from reaching the Modal's FocusScope trap and lets focus escape the dialog; useAutocomplete itself intends FocusScope to handle Tab when one exists. Removing the call lets Tab leave the open palette.

Governs: `src/components/command-palette/CommandPalette.tsx`

### Modal re-focuses a data-autofocus field or the first tabbable control after the dialog content renders

In src/components/ui/Modal.tsx, FocusFirstIfOutside renders after the dialog content and focuses a [data-autofocus] element, else the first tabbable control when focus is outside the dialog. React Aria treats Enter on a native button as a virtual click, defers dialog autofocus until CSS transitions end, and drops it once the hidden page blurs the trigger, leaving focus on body; a dialog opened from a closing menu also loses its field's autofocus to the menu's focus restoration. Removing it strands keyboard and screen reader users on body when a dialog opens.

Governs: `src/components/ui/Modal.tsx`

### Focusing a GridList row right after the list mounts waits one animation frame

In src/components/versions/VersionPanel.tsx, focusRow looks the Version row up inside requestAnimationFrame, as ChapterList's focusChapterRow does in src/components/editor/ChapterList.tsx. React Aria renders a GridList's rows one commit after the list mounts, so a synchronous lookup finds no row and focus is lost.

Governs: `src/components/versions/VersionPanel.tsx`
