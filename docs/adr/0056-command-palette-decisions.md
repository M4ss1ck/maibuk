---
status: accepted
---

# Command Palette decisions

Decisions in the Command Palette and Library Search dialog (src/components/command-palette/): its virtualized list, announcements, Recent list, and keyboard handling, mostly forced by React Aria and WebKit's per-keystroke budget (#552). They were recovered from code comments under ADR 0045 and refine ADR 0049.

## Decisions

### restoreOpenerFocus does nothing while a Command Palette is open

restoreOpenerFocus in src/components/command-palette/CommandPalette.tsx returns early when useCommandPaletteStore reports the palette open, and only then focuses the opener if it is still connected. A chosen Command runs after the palette closes, and the author can reopen the palette in between; focusing the old opener then pulls focus out of the new dialog. It reports whether it focused, so choose in the same file knows whether a focus-gated binding can still appear.

Governs: `src/components/command-palette/CommandPalette.tsx`

### A chosen Command Palette Command waits on the modal-closed and binding signals, not timers

choose and openResult in src/components/command-palette/CommandPalette.tsx await waitForModalClosed(id) from src/components/ui/modal-store.ts for the palette's own Modal (the topmost registered id when the choice is made), instead of a setTimeout(0) and bounded retries: the Modal unmounts and unregisters there, which lifts the shortcuts gate, and waiting on that id rather than on zero Modals cannot hang on an unrelated dialog. openResult then flushes pending edits and navigates. choose restores the opener's focus and, only when restoreOpenerFocus actually landed focus on the opener, awaits waitForCommandBindingOrSettle(id) from src/lib/command-runner.ts: it resolves once the Command's live state is not hidden, or when bindings next change and settle with the Command still hidden, so a Command whose binding is gone falls through to runCommand's unavailable outcome instead of hanging. When focus could not be restored (the opener left the document, is disabled, or the palette reopened), the wait is skipped and runCommand decides on whatever binding lives then. A palette reopened during the waits also stops the choice before runCommand. useShortcuts in src/lib/shortcuts.ts and the editor command source in src/components/editor/editor-command-source.ts call notifyCommandBindingsChanged() after their effective bindings change (registering and unregistering a source notify too), which is the signal the wait listens to; a source that mutates its bindings without notifying leaves the wait pending, so the notify is the obligation that comes with registering a source.

Governs: `src/components/command-palette/CommandPalette.tsx`

### Command Palette rows have a fixed 32px size on fine pointers and an estimated 44px size on coarse pointers

FINE_POINTER_LAYOUT in src/components/command-palette/CommandPalette.tsx gives the virtualizer an exact rowSize of 32, matching the single-line min-h-8 row, while COARSE_POINTER_LAYOUT only estimates 44px because touch rows can grow with text scaling. The virtualizer measures estimated rows with a forced layout on every mount, which WebKit cannot afford per keystroke (#552). Turning the fine-pointer size into an estimate brings that per-keystroke layout back; the padding keeps the last row's focus ring inside the scroll box.

Governs: `src/components/command-palette/CommandPalette.tsx`

### The Command Palette prunes Recent only after the Library entities have loaded

OpenCommandPalette in src/components/command-palette/CommandPalette.tsx calls pruneRecent with liveRecentKeys only once entities is non-null. Before the Library answers, the index holds only Commands, Pages, and Settings rows, so pruning then would silently delete every Recent Book, Chapter, Note, and Canvas from the device-local Recent list.

Governs: `src/components/command-palette/CommandPalette.tsx`

### Command Palette results rank from a deferred query so each keystroke frame only echoes the input

OpenCommandPalette in src/components/command-palette/CommandPalette.tsx ranks results from useDeferredValue(query), while the field and the mode switch read the raw query. Ranking the list in the keystroke's own frame made typing lag on WebKit (#552). The results are one frame late, and a key pressed in that window acts on the row the author still sees.

Governs: `src/components/command-palette/CommandPalette.tsx`

### The Command Palette writes its announcements straight into one live region

OpenCommandPalette in src/components/command-palette/CommandPalette.tsx announces the result count, removals, pages, and mode changes through announce(), which sets announcementRef's textContent directly. Holding the message in React state re-rendered the whole result list once more per keystroke, measured on the WebKit palette probe (#552). A removal sets removalRef so its confirmation wins over the count change it causes, and it announces itself because a Suggested row can fill the place and leave the count unchanged.

Governs: `src/components/command-palette/CommandPalette.tsx`

### Command Palette announcement effects run count, then page, then mode

In src/components/command-palette/CommandPalette.tsx the count effect is declared before the nested page effect, which is before the mode effect, because React runs effects in source order and each write replaces the live region's text. The author must hear the page entered or the mode switched over the count change it caused; reordering the effects leaves only the count announced. The first mode is silent because the Command that opened the palette already said it.

Governs: `src/components/command-palette/CommandPalette.tsx`

### The Command Palette tracks the active row through a MutationObserver and keeps only whether it is Recent in state

OpenCommandPalette in src/components/command-palette/CommandPalette.tsx reads React Aria's virtual focus off the input's aria-activedescendant with a MutationObserver, stores the key in activeKeyRef, and keeps only activeKeyIsRecent (which binds Shift+Delete) in state. Holding the active key in state re-rendered the whole list on every arrow press though nothing visible changed.

Governs: `src/components/command-palette/CommandPalette.tsx`

### The Command Palette field runs Shift+Delete and the search switch Shortcuts itself while useBoundShortcutIds still declares them

useShortcuts pauses while a Modal is open, so handleSearchKeyDown in src/components/command-palette/CommandPalette.tsx matches commandPalette.removeRecent and the Match case, Whole word, and Regex Shortcuts itself with pressRunsCommand on the native event, Custom Shortcuts included. useBoundShortcutIds still declares those ids so the Shortcut help and the command coverage gate see them. Removing the field handler makes the keys dead in the palette; removing the declaration hides them from the help and fails the gate.

Governs: `src/components/command-palette/CommandPalette.tsx`

### One Escape always closes the Command Palette, even with text in the field

handleSearchKeyDown and handleSearchEscapeCapture in src/components/command-palette/CommandPalette.tsx both close the palette on Escape, the latter on the input before the SearchField wrapper's bubble handler sees the key. React Aria's SearchField otherwise clears a non-empty query on the first Escape and needs a second press to close the dialog.

Governs: `src/components/command-palette/CommandPalette.tsx`

### A chosen Text row records its title row's key in Recent

openResult in src/components/command-palette/CommandPalette.tsx strips the text: prefix before recordRecent. Text row keys are not in the palette index, so a recorded text key would be pruned as dead on the next open and the choice would never show in Recent.

Governs: `src/components/command-palette/CommandPalette.tsx`

### Highlighted Command Palette labels leave unmatched text as bare text nodes

The highlight renderer in src/components/command-palette/CommandPalette.tsx pushes unmatched slices of the label as plain strings and wraps only matches in mark. Wrapping the unmatched text in elements makes browsers compute an accessible name without the spaces at the element edges, so the screen reader reads words run together.

Governs: `src/components/command-palette/CommandPalette.tsx`

### Disabled Commands stay ordinary palette options that carry aria-disabled themselves

PaletteRow in src/components/command-palette/CommandPalette.tsx sets aria-disabled through the markUnavailable ref callback instead of React Aria's disabledKeys, and choose ignores items whose state is disabled. React Aria either skips disabled items in arrow navigation or never marks them, and the palette needs a disabled Command reachable by arrow keys and announced as disabled. Moving to disabledKeys hides unavailable Commands from keyboard users.

Governs: `src/components/command-palette/CommandPalette.tsx`

### Palette SELECT recording resets at each read and keeps issue order

selects in src/test/unit/features/command-palette/load-entities.test.ts records the Command Palette own SELECTs since the last read in the order it issued them. The reset and order are what let readPalette attribute each SQL statement to one palette read. Keeping stale SELECTs or reordering them would make the issued SQL assertions describe the wrong read.

Governs: `src/test/unit/features/command-palette/load-entities.test.ts`

### List view snapshots are taken before the Command Palette is first opened

viewBooks, viewNotes and viewCanvases in src/test/unit/features/command-palette/load-entities.test.ts hold what each list view holds before the palette is ever opened. That precondition is the baseline the palette read is compared against. Taking the snapshot after opening would let palette loading change the baseline and hide the SELECTs it issues.

Governs: `src/test/unit/features/command-palette/load-entities.test.ts`

### Declared settings rows are widened so platform filtering can read optional fields

allRows in src/test/unit/features/command-palette/settings-items.test.ts returns every declared settings row widened so optional fields are readable. Platform filtering in the settings item tests reads those optional fields on rows from every section. Keeping the narrow declared row shape would make the off-platform rows unreadable to the test.

Governs: `src/test/unit/features/command-palette/settings-items.test.ts`
