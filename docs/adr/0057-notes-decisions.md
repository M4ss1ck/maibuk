---
status: accepted
---

# Notes decisions

Decisions in the Notes screens (src/components/notes/ and the Quick Note in src/components/book/): the virtualized Notes list and tree, its drag-and-drop, the Filter, and the Note editor, plus the Ephemeral buffer in src/features/ephemeral/. They were recovered from code comments under ADR 0045.

## Decisions

### Escape is the keyboard exit from the Quick Note editor and never reaches the enclosing panel

QuickNoteEditor in src/components/book/QuickNoteEditor.tsx keeps Tab for indentation, so its onEscape prop is the keyboard path out to the Add note button (BookNotesView's handleEditorEscape). The editor's Escape handler first closes an open Find bar, otherwise stops propagation and calls onEscape, which is why BookSidePanel treats any Escape that reaches it as its own dismissal. Dropping onEscape traps keyboard users in the editor; dropping the stopPropagation makes one Escape both leave the editor and close the panel.

Governs: `src/components/book/QuickNoteEditor.tsx`

### NoteCard is memoized

NoteCard in src/components/notes/NoteCard.tsx is wrapped in React.memo because the virtualized Gallery re-renders its mounted rows on every arrow move (#562). Without memo every card re-reads its tags and layout on each key press, which makes keyboard navigation through the Gallery lag.

Governs: `src/components/notes/NoteCard.tsx`

### NoteEditor routes content saves and tag or language saves through one queue

NoteEditor in src/components/notes/NoteEditor.tsx creates one createAsyncQueue and passes it both to useEditSession and to saveNoteFields. The Note store rewrites the whole row on each update, so two overlapping writes to the same Note could let the older one land last and drop the other's change.

Governs: `src/components/notes/NoteEditor.tsx`

### The Note editor's wikilink suggestions read the stores at query time

The Wikilink extension in src/components/notes/NoteEditor.tsx reads useNoteStore.getState() and useBookStore.getState() inside its items callback instead of closing over component state. TipTap keeps the extensions the editor was created with, so a closure would freeze the [[ list on the Notes and Books of the first render.

Governs: `src/components/notes/NoteEditor.tsx`

### The Filter calendar stops Escape from reaching its Popover

The date field in src/components/notes/NoteFilterFields.tsx stops propagation of Escape while its calendar is open and closes only the calendar. In the sidebar the calendar nests inside the Filter Popover, and letting Escape bubble would close the whole Popover along with the calendar.

Governs: `src/components/notes/NoteFilterFields.tsx`

### Opening the Filter Popover focuses the include-Tags combobox

NoteFilterPopover in src/components/notes/NoteFilterPopover.tsx focuses tagInputRef in an effect when it opens. React Aria would otherwise focus the first focusable element, which is the remove control of the first Tag chip, so removing the effect lands keyboard users on a destructive control.

Governs: `src/components/notes/NoteFilterPopover.tsx`

### The Note rename field stops its key events from reaching the list

handleEditKeyDown in src/components/notes/NoteListItem.tsx calls stopPropagation on every key. The surrounding GridList's typeahead would otherwise consume a space typed after a letter, so the author could not type multi-word titles.

Governs: `src/components/notes/NoteListItem.tsx`

### A Note row ignores clicks whose target is outside its own DOM

The row's onClick in src/components/notes/NoteListItem.tsx returns when the click target is not inside the row element. Item Menu items render in a portal but their clicks still bubble through the React tree, so without the check picking a menu entry would also select the Note.

Governs: `src/components/notes/NoteListItem.tsx`

### The Note rename field stops focus events from reaching the GridList

The rename input in src/components/notes/NoteListItem.tsx stops propagation of focus. The React Aria collection treats focus inside it as a move to its focused row and refocuses that row, which would blur and commit the field as it mounts.

Governs: `src/components/notes/NoteListItem.tsx`

### describeRow sets aria-describedby on the GridList row directly

describeRow in src/components/notes/NoteTagsRow.tsx writes the date description's id into the row's aria-describedby attribute on mount. React Aria drops aria-describedby from GridListItem and folds its description slot into the row's name, so passing the prop or using the slot would lose the description or bloat the accessible name.

Governs: `src/components/notes/NoteTagsRow.tsx`

### File drops on the web are left to React Aria while the Notes list can reorder

NotesList in src/components/notes/NotesList.tsx passes disableWeb: canReorder to useTextFileDrop. React Aria owns web drops over a reorderable GridList and stops dragover, so the native file-drop handlers would never see the drop and would fight React Aria's drop handling.

Governs: `src/components/notes/NotesList.tsx`

### Notes list drag-and-drop hooks are always passed and toggled with isDisabled

NotesList in src/components/notes/NotesList.tsx always passes dragAndDropHooks to the GridList and disables them while a search or Filter hides Notes or a title is being renamed. Swapping the hooks in and out of a mounted GridList breaks React's hook order, and leaving drag on during a rename makes a mouse drag move the row instead of selecting the title text.

Governs: `src/components/notes/NotesList.tsx`

### The Notes list reorders through onMove, not onReorder

useDragAndDrop in src/components/notes/NotesList.tsx handles drops with onMove. React Aria limits onReorder to the dragged row's own section, and dropping across the Pinned and other sections is how a drag pins or unpins a Note.

Governs: `src/components/notes/NotesList.tsx`

### After a confirmed delete the neighbour Note is revealed and focused on the next frame

confirmDelete in src/components/notes/NotesList.tsx defers revealNoteRow to onNextFrame. The delete dialog restores focus when it closes, and the neighbour row may not be mounted by the Virtualizer yet, so focusing synchronously would be overridden by the dialog's restoration or miss an unmounted row.

Governs: `src/components/notes/NotesList.tsx`

### Notes tree group keys are namespaced by grouping mode

groupKey in src/components/notes/NotesList.tsx prefixes group ids with treeGroupMode. Book, Tag, and date groups can share an id (a Tag named today and the today date bucket), so unprefixed keys would share collapsed and expanded state across modes.

Governs: `src/components/notes/NotesList.tsx`

### Notes tree row keys carry their group

treeNoteKey in src/components/notes/NotesList.tsx builds row keys from the group key and the Note id. A Note can sit in several Tag groups at once, and keying rows by Note id alone would give the GridList duplicate keys.

Governs: `src/components/notes/NotesList.tsx`

### Native Note drops in the tree view are handled on a wrapper around the GridList

The tree view in src/components/notes/NotesList.tsx puts its onDragOver, onDragLeave, and onDrop handlers on a wrapper div and resolves the Book group from data-group-id under the pointer. React Aria's GridList filters the DOM props it forwards, so the handlers would not attach on the GridList itself, and the file-drop handlers stay on the outer container.

Governs: `src/components/notes/NotesList.tsx`

### Note previews are cut to NOTE_PREVIEW_LENGTH while walking the HTML

notePreviewText in src/components/notes/notes-list-model.ts stops walking a Note's HTML once it has NOTE_PREVIEW_LENGTH characters. A CSS line-clamped preview still lays out all the text it holds, so passing a whole long Note freezes the screen.

Governs: `src/components/notes/notes-list-model.ts`

### afterNextPaint runs after a paint or by timer when frames do not run.

In src/pages/Notes.tsx, afterNextPaint schedules run after a requestAnimationFrame plus a zero timeout, with PAINT_WAIT_LIMIT_MS as a timer fallback. A frame callback runs before its paint and a hidden window gets no frames, so either path alone misses paints.

Governs: `src/pages/Notes.tsx`

### The Notes Editor mounts only for the routed Note that has been read.

In src/pages/Notes.tsx, openedNoteId gates openNote so the store currentNote from an earlier visit does not mount its Editor. Mounting it would show or edit the wrong Note while the routed Note loads.

Governs: `src/pages/Notes.tsx`

### The routed Note read waits for the loading paint before the Editor mounts.

In src/pages/Notes.tsx, the route effect wraps loadNote in afterNextPaint. Editor mounting blocks the thread for long Notes, so starting the read immediately would prevent the loading state from reaching the screen.

Governs: `src/pages/Notes.tsx`

### A failed Note read falls back to the gallery instead of opening the previous Note.

In src/pages/Notes.tsx, the loadNote completion check compares the useNoteStore currentNote id with the routed noteId. A failed read leaves the previous Note in the store, so opening it would show the wrong Note under this route.

Governs: `src/pages/Notes.tsx`

### A Plugin reveal for a Note lands after its editor loads content.

In src/pages/Notes.tsx, the reveal effect waits for openNote to match noteId before calling requestEditorReveal. The host queues the range for the Notes editor, so revealing earlier targets content that has not loaded yet.

Governs: `src/pages/Notes.tsx`

### Notes sets shared search switches before applying a handoff and clears only that key.

In src/pages/Notes.tsx, the handoff effect writes the switches to useSearchSwitchesStore, sets findHandoff, and navigates with searchHandoff removed while other location state keys remain. Clearing all keys would drop returnTo, and leaving the handoff key would reopen Find and Replace on Back or Forward.

Governs: `src/pages/Notes.tsx`

### The Note toolbar clears an applied handoff only after its panel has the query.

In src/pages/Notes.tsx, handleHandoffApplied clears findHandoff, and the match effect clears only a handoff for a different Note. Clearing on Note match would drop a handoff that arrives before the NoteEditor toolbar mounts.

Governs: `src/pages/Notes.tsx`

### Imported Notes splice into the existing pinned first order at the drop position.

In src/pages/Notes.tsx, handleImportFiles builds reorder items from existing store Notes, excludes the created Notes, and splices their unpinned ids at the target. The store notes are already pinned first and order sorted, and its sort clamps an inside pinned target below the pinned block.

Governs: `src/pages/Notes.tsx`

### The Notes title bar portals into a top level slot spanning the app width.

In src/pages/Notes.tsx, titleBarSlot is a top level div passed to NoteEditor as titleBarContainer. Placing the slot inside the sidebar or main column would constrain the portalled title bar to that column width.

Governs: `src/pages/Notes.tsx`

### GALLERY_CARD_ESTIMATE mirrors the card height until the Virtualizer measures it.

In src/pages/NotesGallery.tsx, GALLERY_CARD_ESTIMATE is 176 for the h-44 card height. The Virtualizer needs an estimate before measuring, so changing the card height without this constant gives the grid a wrong initial row height.

Governs: `src/pages/NotesGallery.tsx`

### GALLERY_GAP mirrors the gap-4 card spacing.

In src/pages/NotesGallery.tsx, GALLERY_GAP is 16 and feeds the GridLayout minSpace. Keeping it equal to the gap-4 card spacing prevents the virtualized layout from drifting from the rendered card gaps.

Governs: `src/pages/NotesGallery.tsx`

### Small Note cards have their own height, gap and column constants.

In src/pages/NotesGallery.tsx, GALLERY_SMALL_CARD_ESTIMATE is 96 for the h-24 Small card and GALLERY_SMALL_GAP is 14. smallColumnSpace feeds the GridLayout minSpace width, because GridLayout shares the space of n columns over n + 1 gaps: passing 14 draws a 9px gap with two columns. The grid gives back its outer gap with -mx-3.5 and -mt-3.5, so changing the gap without those margins moves the cards off the header's edge.

Governs: `src/pages/NotesGallery.tsx`

### Gallery column minimums mirror the former container query breakpoints.

In src/pages/NotesGallery.tsx, GALLERY_THREE_COLUMNS_MIN and GALLERY_FOUR_COLUMNS_MIN carry the 48rem and 64rem widths where the CSS grid used to add a column. GridLayout cannot express at least two columns, so galleryColumnsForWidth caps the columns at these widths.

Governs: `src/pages/NotesGallery.tsx`

### useGalleryColumns caps columns from the content box the grid lays out in.

In src/pages/NotesGallery.tsx, useGalleryColumns measures the areaRef clientWidth and returns galleryColumnsForWidth for the GridLayout maxColumns. Measuring the window or the GridList instead would desynchronize the column cap from the box the layout actually uses.

Governs: `src/pages/NotesGallery.tsx`

### The grid area box decides how many virtualized columns the Gallery draws.

In src/pages/NotesGallery.tsx, gridAreaRef wraps the Virtualizer and supplies the measured content box. It replaces what the container queries measured before, so measuring elsewhere would let GridLayout draw columns for the wrong width.

Governs: `src/pages/NotesGallery.tsx`

### A Gallery remembers the neighbour before a delete.

In src/components/gallery/useGalleryFocus.ts, rememberItem stores the row from which deletion starts and its next or previous neighbour, and rememberedTarget gives the first one still on the page. Capturing them before the store removes the item preserves a focus target after the row unmounts, for every Gallery and layout.

Governs: `src/components/gallery/useGalleryFocus.ts`

### Gallery columns remeasure when the filtered result set changes.

In src/pages/NotesGallery.tsx, useGalleryColumns receives filteredNotes.length as its refresh key. The grid area mounts only with cards, so remeasuring as results change catches the empty state giving way to cards.

Governs: `src/pages/NotesGallery.tsx`

### Gallery cards carry an Item Menu for phone browsing.

In src/pages/NotesGallery.tsx, noteActions builds the per card Item Menu passed to NoteCard. The Gallery is where phones browse Notes, so removing the menu from cards removes Note actions on the primary touch surface.

Governs: `src/pages/NotesGallery.tsx`

### requestDelete remembers the deleted row and its neighbour first.

In src/pages/NotesGallery.tsx, requestDelete calls rememberItem before opening the delete dialog. Remembering the row and its neighbour before the row goes keeps focus restoration possible after the Note leaves the store.

Governs: `src/pages/NotesGallery.tsx`

### Gallery deletion runs before the pending delete id clears.

In src/pages/NotesGallery.tsx, confirmDelete awaits deleteNote before clearing pendingDeleteId. The dialog closes when the Note leaves the store, so deleting first lets focus restoration already see the row gone.

Governs: `src/pages/NotesGallery.tsx`

### Gallery search switch Commands flip the shared Library Search device state.

In src/pages/NotesGallery.tsx, useShortcuts registers the match case, whole word, and regex Commands against useSearchSwitchesStore. The Gallery keeps its own search text, but those switches are the same device state Library Search reads.

Governs: `src/pages/NotesGallery.tsx`

### Gallery card props stay stable for memoized virtualized cards.

In src/pages/NotesGallery.tsx, cardOpen and cardActions memoize per Note callbacks and actions by note id. The virtualized grid rerenders mounted rows on each arrow move, so unstable props would make memoized cards redo their work.

Governs: `src/pages/NotesGallery.tsx`

### The Gallery header scrolls on short viewports while the grid scrolls its cards.

In src/pages/NotesGallery.tsx, the outer column scrolls and the grid area keeps a min-h-64 height with its own overflow. The header can exceed a phone viewport with advanced filters open, so clipping it would hide the filters.

Governs: `src/pages/NotesGallery.tsx`

### The narrow Gallery filter button keeps its name in the aria-label.

In src/pages/NotesGallery.tsx, the advanced filters Button carries an aria-label while its text span hides below the small container breakpoint. Removing the aria-label would leave the icon only narrow button without the name the hidden text gives up.

Governs: `src/pages/NotesGallery.tsx`

### One Gallery GridList owns scrolling for the Virtualizer.

In src/pages/NotesGallery.tsx, the Virtualizer wraps a single GridList that owns the overflow scrolling. The Virtualizer then mounts cards near the viewport instead of every Note in the Library.

Governs: `src/pages/NotesGallery.tsx`

### Unset language falls back to the app language

src/features/ephemeral/store.ts EphemeralState.language holds the picked Spell Check language and falls back to the app language while unset.

Governs: `src/features/ephemeral/store.ts`

### Ephemeral buffer stays unpersisted

src/features/ephemeral/store.ts useEphemeralStore remains unpersisted so the buffer lives only in memory for the current session.

Governs: `src/features/ephemeral/store.ts`

### Reset keeps the language

src/features/ephemeral/store.ts EphemeralState.reset clears text and word count and keeps the language.

Governs: `src/features/ephemeral/store.ts`

### readTicket drops older note reads

readTicket in src/features/notes/store.ts tickets each note read so an older read never replaces fresher rows with a stale Newest order.

Governs: `src/features/notes/store.ts`

### writeEpoch invalidates reads issued before a write

writeEpoch in src/features/notes/store.ts bumps on store writes that set notes so an earlier read knows its rows predate the write.

Governs: `src/features/notes/store.ts`

### readFreshNotes applies a second stale-write read anyway

readFreshNotes in src/features/notes/store.ts retries once after a stale write and applies the second result anyway so the store never sits without data.

Governs: `src/features/notes/store.ts`

### loadNotes flushes editors before reading

loadNotes in src/features/notes/store.ts flushes pending editor edits before reading notes and logs a failed flush without blocking the read because editors hold keystrokes for about a second.

Governs: `src/features/notes/store.ts`

### saveCollapsedHeadings emits no Change

saveCollapsedHeadings in src/features/notes/store.ts saves collapsed headings as editor view state and emits no Change.

Governs: `src/features/notes/store.ts`

### normalizeNoteTags mirrors Tag Editor and Plugin API rules

normalizeNoteTags in src/features/notes/tags.ts trims tags, drops empty and exact duplicate tags in given order, and mirrors the Tag Editor rule in the Plugin API.

Governs: `src/features/notes/tags.ts`

### Multi-statement note writes emit Changes for persisted rows before rethrowing partial failures.

In src/features/notes/write.ts, the write-path header records that the Tauri pool cannot hold BEGIN/COMMIT across calls, so each statement auto-commits. Multi-write paths therefore emit Changes for rows already persisted before a partial failure is rethrown. Reversing this either loses notifications for durable writes or claims Changes for writes that never persisted.

Governs: `src/features/notes/write.ts`

### Legacy note rows without content_updated_at fall back to updated_at.

In src/features/notes/write.ts, toNote falls back to updated_at when content_updated_at is null. Rows created before the column existed carry no content timestamp, so the fallback keeps Last Edited meaningful. Removing the fallback leaves those rows with no contentUpdatedAt value.

Governs: `src/features/notes/write.ts`

### updateNoteRow maps title and content edits to content Changes and bumps updated_at on every write

In src/features/notes/write.ts, updateNoteRow tags title and content edits as content Changes and tagging, pinning, filing, language, and reordering as metadata Changes, and it bumps updated_at on every write. The kind decides whether Last Edited moves, and updated_at is the sync conflict clock compared against Sync Base on every device. Tagging metadata edits as content would move Last Edited on reorganizing edits, and skipping the bump would stop the conflict clock advancing so a later edit can lose as unchanged.

Governs: `src/features/notes/write.ts`

### Note search indexes body text only and leaves title matching to the palette.

In src/features/notes/write.ts, updateNoteRow passes only content to noteSearchStatements. Body text belongs in the Library Search index, while title matches remain the palette's own job. Indexing titles here duplicates palette matching and changes which results the index returns.

Governs: `src/features/notes/write.ts`

### Each note save captures its stored result before later awaits.

In src/features/notes/write.ts, updateNoteRow captures the read-back result before reindexSource and emitChange await. A later save can otherwise replace the result with newer content before the first save returns. A read-back failure still emits the Change because the durable write already persisted.

Governs: `src/features/notes/write.ts`

### A failed note link reindex does not fail a persisted save.

In src/features/notes/write.ts, updateNoteRow treats reindexSource as derived data and logs its failure. The note row is already durable, so turning a link-index failure into a save failure misreports the outcome. Reversing this makes callers retry or discard saves that actually persisted.

Governs: `src/features/notes/write.ts`

### Remote note removal records no tombstone.

In src/features/notes/write.ts, removeNoteRow deletes the local row without recordTombstone. The server already carries the deletion, and a new tombstone blocks pulling the note back if another device restores it. Recording one breaks that restore path.

Governs: `src/features/notes/write.ts`

### Note reorder announces only rows that actually persisted.

In src/features/notes/write.ts, reorderNoteRows collects ids with rowsAffected greater than zero before emitChange runs. Zero durable writes earn zero Changes, and unpersisted ids are never announced. Announcing every requested id signals changes that sync and views cannot find.

Governs: `src/features/notes/write.ts`

### Collapsed heading saves emit no Change.

In src/features/notes/write.ts, saveCollapsedHeadingsRow writes collapsedHeadings without emitChange. Collapsed headings are editor view state that the sync checksum normalizes out, so they never travel as content. Emitting a Change turns local view toggling into spurious sync traffic.

Governs: `src/features/notes/write.ts`

### Snapshot applies preserve device view state and metadata-only timestamps.

In src/features/notes/write.ts, applyNoteSnapshotData keeps the existing row's collapsedHeadings over the snapshot's. A metadata-only snapshot preserves the existing contentUpdatedAt instead of adopting the snapshot clock, and content changes alone use updatedAt for legacy snapshots without contentUpdatedAt. Reversing any part overwrites view state, moves Last Edited on metadata edits, or misdates legacy content changes.

Governs: `src/features/notes/write.ts`

### Snapshot applies classify Changes against the current local row.

In src/features/notes/write.ts, applyNoteSnapshotData compares title and content with the existing row for non-local origins. That comparison keeps a metadata-only Pull metadata and preserves its Last Edited timestamp. A fresh row or local restore always counts as a content edit.

Governs: `src/features/notes/write.ts`

### Each snapshot apply captures its stored result before emission awaits.

In src/features/notes/write.ts, applyNoteSnapshotData captures the read-back result before emitChange awaits, so a later save cannot replace it. A read-back failure still emits because the durable write already persisted. Removing the capture returns another save's content to this caller.

Governs: `src/features/notes/write.ts`
