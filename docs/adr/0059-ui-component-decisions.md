---
status: accepted
---

# UI component decisions

Decisions in the shared UI components (src/components/ui/) and the live-region pattern the dialogs share, mostly forced by React Aria's defaults and allowlists. They were recovered from code comments under ADR 0045 and refine ADR 0050.

## Decisions

### A live-region announcement is cleared and re-set in a microtask so a repeated message is spoken again

The announce helpers in src/components/shortcuts/ShortcutEditorDialog.tsx and src/components/shortcuts/VoiceCommandsDialog.tsx set the live region to an empty string, then set the message in a queueMicrotask. Screen readers announce a live region only when its text changes, so setting the same message twice is silent. Setting it directly drops the second identical confirmation.

Governs: `src/components/shortcuts/ShortcutEditorDialog.tsx`

### Button defaults its type to button, not the HTML default submit

Button in src/components/ui/Button.tsx sets type to button unless the caller passes one. The HTML default is submit, which makes every Button inside a form pressable by Enter in any field of that form. Dropping the default makes Enter in a field trigger unrelated Buttons.

Governs: `src/components/ui/Button.tsx`

### ColorPickerControl selects no preset swatch while the stored color is empty

ColorPickerControl in src/components/ui/ColorPickerControl.tsx passes NO_SWATCH as the swatch value when the stored value is empty (automatic) and the draft still shows the fallback. Otherwise the swatch matching the fallback reads as selected, and pressing it would not change the value, so it could never commit an explicit color.

Governs: `src/components/ui/ColorPickerControl.tsx`

### Combobox explicitCommitOnly keeps the held value out of onChange

The explicitCommitOnly prop of Combobox in src/components/ui/Combobox.tsx, used by the editor's Size, Font, and Line Height fields, never passes the held value to onChange and opens the list only on typing or its own triggers. React Aria re-commits the held value on Enter, Escape, or blur, and writing it back to a document field would change the document. Removing the mode lets a blur rewrite the selection's formatting.

Governs: `src/components/ui/Combobox.tsx`

### Combobox stops an IME-committing Enter in the capture phase

Combobox in src/components/ui/Combobox.tsx stops propagation of an Enter that isIgnoredKeyEvent flags in onKeyDownCapture. React Aria's ComboBox commit runs in the bubble phase and skips only isComposing, so Safari's keyCode 229 composition commit would commit the held value and wipe the typed text (issue 914). Moving the check to the bubble phase or dropping it brings that bug back.

Governs: `src/components/ui/Combobox.tsx`

### Input detaches an object ref only if it still points at its own node

setInputRef in src/components/ui/Input.tsx clears a shared object ref on unmount only when the ref still holds this Input's node. A tab panel swap mounts the replacement Input before the old one detaches, so an unconditional clear would null the new field's ref.

Governs: `src/components/ui/Input.tsx`

### Input mirrors autoFocus as a data attribute

Input in src/components/ui/Input.tsx renders a data attribute when autoFocus is set. React handles autoFocus itself and strips the attribute from the DOM, so overlays could not tell which field asked for focus; dialogs read the data attribute to re-focus it after React Aria's dialog autofocus or a closing overlay moved focus. Dropping it leaves dialogs focusing the wrong control.

Governs: `src/components/ui/Input.tsx`

### Item Menus close through useInteractOutside that also covers their portaled submenus

useItemMenuDismissal in src/components/ui/ItemActionsMenu.tsx closes a non-modal Item Menu from useInteractOutside, treating portaled submenus as part of the menu through belongsToItemMenu. Non-modal Popovers close only on blur, and clicking an unfocusable surface need not move focus, so the menu would stay open. Without the submenu check, using a submenu closes its parent.

Governs: `src/components/ui/ItemActionsMenu.tsx`

### Item Menus close on a secondary-button pointerdown in the capture phase

useItemMenuDismissal in src/components/ui/ItemActionsMenu.tsx adds a capture-phase pointerdown listener for button 2 outside the menu. React Aria's useInteractOutside deliberately ignores secondary buttons, and capture closes this menu before the next item's contextmenu handler opens its own. Without it, right-clicking another item leaves two menus open.

Governs: `src/components/ui/ItemActionsMenu.tsx`

### MultiSelectFilter's listbox sets escapeKeyBehavior none so Escape closes the popover instead of clearing the filter

In src/components/ui/MultiSelectFilter.tsx, the ListBox inside the filter popover passes escapeKeyBehavior="none". React Aria's listbox otherwise consumes Escape to clear its selection, so the popover stays open and the author's filter is silently emptied. Dropping the prop makes Escape wipe the filter.

Governs: `src/components/ui/MultiSelectFilter.tsx`

### ReorderHandle wraps React Aria's drag button in a data-drag-handle element so touch drags start on the grip

In src/components/ui/ReorderHandle.tsx, ReorderHandle wraps the GridList slot="drag" button in an element carrying data-drag-handle. React Aria gives the drag button pointer-events: none so pointer drags start on the row, so a touch on the grip lands on the wrapper; useTouchDragFromHandle (src/hooks/useItemContextMenu.ts, DRAG_HANDLE_SELECTOR) lets a touch drag through only when it starts on that marker. Removing the wrapper or the attribute breaks touch reordering.

Governs: `src/components/ui/ReorderHandle.tsx`

### A ResizeHandle pointer drag writes the width onto the DOM and commits through onResize only on release

In src/components/ui/ResizeHandle.tsx, handlePointerDown writes each pointer move's width directly onto the panel (the handle's parent element) and the handle's value attributes, and calls onResize once on pointer release. Committing on every move re-rendered the whole screen around the panel, about 67 ms per move at 4x CPU throttling beside a long Chapter, while the layout cost of the width change is about 3 ms. Committing per move brings the drag jank back, and the handle must stay a direct child of the panel for the DOM write to land.

Governs: `src/components/ui/ResizeHandle.tsx`

### A sectioned GridList with drag-and-drop supplies its own drop indicators and drop-target delegate

src/components/ui/SectionedGridListDnd.tsx provides SectionDropIndicators and SectionedDropTargetDelegate for GridLists split into GridListSections. react-aria-components (1.19 through 1.21) assumes a flat list: it hands drop indicators only to the root's rows, so rows inside sections get none and a keyboard drag has nowhere to land, and its default drop-target delegate walks top-level nodes, finds sections, and sends every pointer drop to the root. Removing either piece breaks keyboard or pointer reordering in sectioned lists.

Governs: `src/components/ui/SectionedGridListDnd.tsx`

### SectionDropIndicators wraps the CollectionRenderer already in context instead of replacing it

In src/components/ui/SectionedGridListDnd.tsx, SectionDropIndicators builds its section-aware renderer (sectionAwareRendererOver) on top of the CollectionRendererContext value it finds. That lets it sit between a Virtualizer and its GridList; a fresh renderer would discard the Virtualizer's own renderer and lose virtualization. It must be placed inside the Virtualizer, not around it.

Governs: `src/components/ui/SectionedGridListDnd.tsx`

### SectionedDropTargetDelegate orders mounted rows by their on-screen position, not DOM order

In src/components/ui/SectionedGridListDnd.tsx, SectionedDropTargetDelegate.getDropTargetFromPoint collects only this grid's keyed rows and sorts them by getBoundingClientRect().top. A Virtualizer appends rows in an order unrelated to their visual order and mounts only rows near the viewport, so DOM order would pick the wrong drop gap for a pointer drop.

Governs: `src/components/ui/SectionedGridListDnd.tsx`

### Select sets aria-invalid on its trigger button by hand

In src/components/ui/Select.tsx, an effect sets or removes aria-invalid on the trigger button from isInvalid. React Aria's Select drops aria-invalid from the trigger because its labelable prop allowlist excludes it, so passing it as a prop never reaches the DOM and an invalid select is not announced.

Governs: `src/components/ui/Select.tsx`

### The toast viewport sits at z-60 in React Aria's top layer and passes pointer events through

In src/components/ui/Toast.tsx, ToastViewport uses z-60 to clear the Modal's z-50 backdrop, which is portaled after the viewport, and carries data-react-aria-top-layer so an open Modal does not hide toasts from assistive technology, as React Aria's own toast region does. The region is pointer-events-none and only toasts with an action or close button take clicks. Lowering the z-index or dropping the attribute hides toasts behind or from a dialog; dropping pointer-events-none blocks clicks on the page beneath.

Governs: `src/components/ui/Toast.tsx`

### TOOLTIP_Z_INDEX is 100001 to sit above React Aria Popovers

In src/components/ui/Tooltip.tsx, TOOLTIP_Z_INDEX is 100001 because React Aria's useOverlayPosition gives every Popover an inline z-index of 100000. A lower value paints a Tooltip behind the Popover it explains.

Governs: `src/components/ui/Tooltip.tsx`

### The Switch track stays a 24px pill and grows its touch target with an inset pseudo-element

Switch in src/components/ui/Switch.tsx keeps its track at h-6 w-11 and uses pointer-coarse:after:-inset-3 to grow the touch target on coarse pointers. A min-height or height on the track itself turned Plugin switches into tall circles on phones. Growing the track instead of the pseudo-element reintroduces that shape on touch devices.

Governs: `src/components/ui/Switch.tsx`
