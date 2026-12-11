---
status: accepted
---

# Library screen decisions

Decisions in the smaller Library screens: the projects page, Export, Metrics, Release Notes, and the Version panel, plus the Book editor and Ephemeral screens in src/pages/BookEditor.tsx and src/pages/Ephemeral.tsx. They were recovered from code comments under ADR 0045.

## Decisions

### The default Book Status filter on the projects page leaves out Archived

DEFAULT_STATUS_FILTER in src/components/project/book-list-model.ts lists Draft, In Progress, and Completed but not Archived. Hiding Archived Books by default is what makes archiving a Book declutter the projects page; adding Archived to the default would make archiving change nothing visible.

Governs: `src/components/project/book-list-model.ts`

### A busy export refuses every close path of the Export dialog

ExportDialog's handleClose in src/components/export/ExportDialog.tsx returns without closing while the export is preparing or saving. Closing mid-export would let the download fire after the dialog is gone and would let a navigating Command leave the screen during the export (issue #328), so the guard covers every close path, not only the Cancel button.

Governs: `src/components/export/ExportDialog.tsx`

### The PDF text warning re-reads the installed PDF fonts from storage before deciding

usePdfTextWarning in src/components/export/PdfTextWarning.tsx calls usePdfFonts.getState().refresh() before checking pdfFontPlan, even when the store already lists the fonts as installed. On the web, storage eviction can delete the font files behind the store's back; trusting the cached list would skip the warning and export a PDF whose text the fonts cannot render.

Governs: `src/components/export/PdfTextWarning.tsx`

### The Heatmap emits its cells in weekday-major order

placeByWeek in src/components/metrics/Heatmap.tsx lays the year out as week columns but emits cells row by row (all Mondays, then all Tuesdays). React Aria's grid keyboard delegate walks document order for Left/Right and real cell rectangles for Up/Down, so this order makes Left/Right move to the same weekday of the next week and Up/Down to the next day; emitting cells week by week would scramble arrow navigation.

Governs: `src/components/metrics/Heatmap.tsx`

### The Release Notes dialog loads the app language's bundled changelog at mount and on each language change, not on open

ReleaseNotesDialog in src/components/releases/ReleaseNotesDialog.tsx is mounted app-wide and loads the bundled Release Notes for the current language in an effect keyed on the language, then renders from cachedBundledReleaseNotes on the first render. Deferring the load until the author opens the dialog would render the English BUNDLED_RELEASES first and flash English to a non-English author.

Governs: `src/components/releases/ReleaseNotesDialog.tsx`

### The Version list's focus tracker counts only its own rows, and a wrapper carries aria-busy

In src/components/versions/VersionPanel.tsx, the div around the Version GridList tracks the focused row in onFocusCapture, filtering to rows of this list because React focus events bubble through portals such as a row's tooltips. The same wrapper carries aria-busy because GridList does not forward it. Without the filter, focus in a portaled tooltip retargets r, Delete, and F2; moving aria-busy onto the GridList drops it.

Governs: `src/components/versions/VersionPanel.tsx`

### The Book title bar shows labels only at or above its width threshold.

In src/pages/BookEditor.tsx, TITLE_BAR_LABELS_MIN sets the width at which titleBarShowsLabels shows Export, Design Cover, and Book Settings labels. Below that width the actions stay icon only from the four extra large container breakpoint or move to the More menu, so changing the constant without the container classes desynchronizes the title bar layout.

Governs: `src/pages/BookEditor.tsx`

### useTitleBarLabels reads the title bar from its own element.

In src/pages/BookEditor.tsx, useTitleBarLabels takes the title bar element from a callback ref because the bar unmounts in Focus mode and while the Book loads. Reading a ref owned inside the hook would lose the measure across those unmounts.

Governs: `src/pages/BookEditor.tsx`

### splitTitleBarLabel splits labels in code for cross engine consistency.

In src/pages/BookEditor.tsx, splitTitleBarLabel chooses the split that keeps the longer line shortest instead of using CSS wrapping. CSS line breaking differs across engines, so replacing the function with wrapping makes the two line title bar labels render differently per engine.

Governs: `src/pages/BookEditor.tsx`

### TitleBarAction keeps one string as label and accessible name.

In src/pages/BookEditor.tsx, TitleBarAction renders the same label string as the two line visible text and the button aria-label, and disables its tooltip while the label shows. Splitting those strings or enabling both surfaces announces or shows the action name twice.

Governs: `src/pages/BookEditor.tsx`

### focusOpenMobileChapters skips focus when the drawer carries inert.

In src/pages/BookEditor.tsx, focusOpenMobileChapters focuses the mobile chapters pane only when it has no inert attribute. The drawer can close before the animation frame runs, and focusing an inert pane would steal the focus restored to its trigger.

Governs: `src/pages/BookEditor.tsx`

### A newly created Chapter takes caret focus while other Chapters focus only when focus is lost.

In src/pages/BookEditor.tsx, focusEditorForChapterId marks a just created Chapter for caret focus, while other Chapters use the Editor if-unfocused behavior. Focusing on every Chapter switch would steal focus from controls the author is using.

Governs: `src/pages/BookEditor.tsx`

### Escape from the toolbar returns focus to the editor text.

In src/pages/BookEditor.tsx, handleEditorEscape focuses the editor when the active element is inside a toolbar role. Removing that branch sends Escape focus to the Chapter list flow below instead of back to the text.

Governs: `src/pages/BookEditor.tsx`

### Escape focuses the named chapter-list Pane inside the sidebar wrapper.

In src/pages/BookEditor.tsx, handleEditorEscape queries the data-focus-pane chapter-list element inside chapterPaneRef before focusing. Focusing the wrapper would place focus outside the Pane that F6 navigation stops on.

Governs: `src/pages/BookEditor.tsx`

### Exports read the live editor document instead of the lagging Edit Session content.

In src/pages/BookEditor.tsx, getLatestContent reads the live editor through tocEditorRef because editor serialization coalescing lets the Edit Session lag a typing burst. Reading only session content exports text that is a fraction of a second behind the document.

Governs: `src/pages/BookEditor.tsx`

### BookEditor copies the Canvas return target into state before navigation state is cleared.

In src/pages/BookEditor.tsx, returnTarget is copied from location state into useState. The deep link effect clears navigation state, so reading the return target from location state later would drop the Canvas return path.

Governs: `src/pages/BookEditor.tsx`

### The deep link effect waits for this Book chapters before clearing its request.

In src/pages/BookEditor.tsx, the deep link effect returns until currentBookId matches bookId. Chapters left from the previous Book would make the target lookup fail, and the effect would then clear a valid open request.

Governs: `src/pages/BookEditor.tsx`

### BookEditor sets shared search switches before the Chapter editor mounts.

In src/pages/BookEditor.tsx, the deep link effect writes the searchHandoff switches into useSearchSwitchesStore before setFindHandoff mounts the Editor. The Find and Replace panel reads that shared store, so setting the switches later opens the panel with the wrong switches.

Governs: `src/pages/BookEditor.tsx`

### A Plugin reveal for a Chapter is queued until its editor mounts.

In src/pages/BookEditor.tsx, the deep link effect calls requestEditorReveal for the reveal navigation state. The host queues the range until this Chapter editor mounts, so the caret lands after the content exists.

Governs: `src/pages/BookEditor.tsx`

### The Book toolbar clears an applied search handoff only after its panel has the query.

In src/pages/BookEditor.tsx, handleHandoffApplied clears findHandoff, and the match effect clears only a handoff for a different Chapter. Clearing on Chapter match would drop a handoff that arrives before the Editor toolbar mounts.

Governs: `src/pages/BookEditor.tsx`

### handleSaveNow forces a save even when nothing changed.

In src/pages/BookEditor.tsx, handleSaveNow calls sessionRef.current.save for the Save button and the save Shortcut. Replacing it with a change only flush would make an unchanged Chapter report no save when the author explicitly saves.

Governs: `src/pages/BookEditor.tsx`

### Chapter import re-reads the store order after creating Chapters.

In src/pages/BookEditor.tsx, handleImportFiles reads useChapterStore.getState().chapters after createChapter has appended the new Chapters. Using the component chapters snapshot would splice the imported ids into a stale order.

Governs: `src/pages/BookEditor.tsx`

### Keyboard chapter import shares the drop path and appends new Chapters last.

In src/pages/BookEditor.tsx, handleImportFromFiles picks files and calls handleImportFiles with a null target. The shared path keeps keyboard import identical to a file drop, and a null target leaves the new Chapters at the end.

Governs: `src/pages/BookEditor.tsx`

### The close checkpoint effect keys only on bookId.

In src/pages/BookEditor.tsx, the unmount effect depends only on bookId and reads flushEditorContent through flushEditorContentRef. Adding flushEditorContent as a dependency would rerun the close checkpoint on Chapter switches when its identity changes.

Governs: `src/pages/BookEditor.tsx`

### The close checkpoint is tracked so a Tutorial switch waits for it.

In src/pages/BookEditor.tsx, the unmount cleanup starts trackAuthorLibraryWork around flushNow, flushEditorContentRef, and createVersion. An unmount cleanup cannot await reliably, and tracking keeps a Tutorial switch from finishing the checkpoint inside the other Library.

Governs: `src/pages/BookEditor.tsx`

### The mobile drawer is a dialog only while open and a region while closed.

In src/pages/BookEditor.tsx, the mobile chapters pane sets role dialog with overlay props only while showMobileChapters holds, and role region while closed. A permanent dialog role makes restoreChaptersFocus skip focus restoration whenever focus is inside the closed drawer, stranding focus there.

Governs: `src/pages/BookEditor.tsx`

### The main editor area stays outside a size container for WebKit drag performance.

In src/pages/BookEditor.tsx, the main element uses relative z-0 without a container class. The Chapter pane drag resizes this area on every pointer move, and a WebKit size container here costs a frame per step, so a stacking context keeps the drag inside its frame budget.

Governs: `src/pages/BookEditor.tsx`

### Touch screens get an on screen Focus mode exit button.

In src/pages/BookEditor.tsx, the Focus mode exit button renders for pointer coarse devices. Touch screens have neither hover nor Escape, so removing the button leaves no quiet way out of Focus mode there.

Governs: `src/pages/BookEditor.tsx`

### The Ephemeral entity uses a fixed plugin id.

In src/pages/Ephemeral.tsx EPHEMERAL_PLUGIN_ENTITY fixes the plugin facing id because the Ephemeral has no Library row. The Editor receives the ephemeral Spell Check language separately because the Ephemeral has none of its own. Deriving the id or language from a Library row fails for a rowless scratch space.

Governs: `src/pages/Ephemeral.tsx`

### Escape exits the Ephemeral editor to header actions.

In src/pages/Ephemeral.tsx handleEditorEscape moves focus from the editor to Create note, falling through to the next enabled header control. Tab indents inside the editor, so Escape is the keyboard exit and without it an author stays trapped in the text. While the buffer is empty Create note is disabled, so focus must skip to the next enabled header control.

Governs: `src/pages/Ephemeral.tsx`

### The gallery first render mark fires once per page load.

In src/pages/Home.tsx galleryFirstRenderMarked is a module level flag rather than component state. The first content render marks once per page load even when the Gallery remounts inside that load. State resets on remount and marks the same page load twice.

Governs: `src/pages/Home.tsx`

### Gallery focus tracking uses a ref to avoid grid rerenders.

In src/pages/Home.tsx focusedBookIdRef stores the focused Book id outside React state. Storing it in state rerenders the grid on every focus change inside a card. That rerender lets the card row take focus back from the open status popover.

Governs: `src/pages/Home.tsx`

### The gallery mark waits for content behind the bench gate.

In src/pages/Home.tsx the effect marks app.gallery.first-render on the first committed render showing the Book list or empty state, not the loading spinner. The module flag guards remounts, benchMarksEnabled gates the mark, and a disabled gate makes no performance call. Marking the spinner or using state measures the wrong render or repeats per mount.

Governs: `src/pages/Home.tsx`

### Deleted book arrival restores focus to the gallery.

In src/pages/Home.tsx the arrival effect returns focus to the first visible Book or Start writing when arriving after the open Book was deleted. The deleted Book screen and its focus disappear with the route change. Leaving focus on body strands keyboard authors outside the Gallery.

Governs: `src/pages/Home.tsx`

### Gallery focus waits one frame for grid rows.

In src/pages/Home.tsx the arrival focus runs inside requestAnimationFrame. The grid renders its rows a frame after the collection is built, so an immediate focus finds no row. Focusing synchronously misses the first Book row.

Governs: `src/pages/Home.tsx`

### Gallery arrival focus runs only once.

In src/pages/Home.tsx the frame callback clears location state through a replace navigation. A reload or Back therefore does not move focus to the Gallery again. Leaving the state in place repeats the focus move on every return.

Governs: `src/pages/Home.tsx`

### The import button uses aria-disabled during scans.

In src/pages/Home.tsx the EPUB import button sets aria-disabled while scanning instead of disabled. A disabled button drops focus while the EPUB scans, and the compatibility report would then close onto body. Keeping the native disabled attribute breaks focus retention during the scan.

Governs: `src/pages/Home.tsx`

### Only grid rows count as focused book rows.

In src/pages/Home.tsx the grid focus capture accepts a data-key row only when gridRef contains it. React focus events bubble through portals, so a card status popover option also carries data-key outside the grid. Accepting portal rows corrupts focusedBookIdRef with popover options.

Governs: `src/pages/Home.tsx`
