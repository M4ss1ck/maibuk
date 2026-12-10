---
status: accepted
---

# Notes decisions

Decisions in the Notes screens (src/components/notes/ and the Quick Note in src/components/book/): the virtualized Notes list and tree, its drag-and-drop, the Note Filter, and the Note editor. They were recovered from code comments under ADR 0045.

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

### The Note Filter calendar stops Escape from reaching its Popover

The date field in src/components/notes/NoteFilterFields.tsx stops propagation of Escape while its calendar is open and closes only the calendar. In the sidebar the calendar nests inside the Note Filter Popover, and letting Escape bubble would close the whole Popover along with the calendar.

Governs: `src/components/notes/NoteFilterFields.tsx`

### Opening the Note Filter Popover focuses the include-Tags combobox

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

NotesList in src/components/notes/NotesList.tsx always passes dragAndDropHooks to the GridList and disables them while a search or Note Filter hides Notes or a title is being renamed. Swapping the hooks in and out of a mounted GridList breaks React's hook order, and leaving drag on during a rename makes a mouse drag move the row instead of selecting the title text.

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
