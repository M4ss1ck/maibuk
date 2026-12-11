---
status: accepted
---

# Editor decisions

Decisions in the rich-text editor (src/components/editor/): TipTap and ProseMirror extensions, the Editor component, its menus and toolbars, paste cleanup, and the plain-text offset model shared with Plugins. Most are forced by ProseMirror, React Aria, or WebKit. They were recovered from code comments under ADR 0045 and refine ADRs 0025 and 0038.

## Decisions

### The Editor coalesces document serialization and word counting into one trailing-debounced job per typing burst, drained synchronously at every flush point

In src/components/editor/Editor.tsx, runEmit serializes the document with getHTML() and counts its words once per burst, scheduled by scheduleEmit as a trailing debounce of EMIT_COALESCE_MS (300 ms) that restarts on every keystroke, because that work grows with chapter length (about 10 ms per keystroke on a 150k-character chapter on Android) and serializing mid-burst missed vsyncs on WebKit (issue #556). Every consumer is already debounced longer (the chapter store saves after 1000 ms), and the pending burst is drained synchronously on blur, on unmount, through EditorHandle.flush, and on visibilitychange to hidden, because Android kills backgrounded apps without warning. Turning it into a leading or throttled emit brings the frame drops back, and dropping a flush point lets a save, export, sync Flush, or app kill read a document missing the last keystrokes.

Governs: `src/components/editor/Editor.tsx`

### The Editor's Escape handler yields to an open suggestion popup and to active Dictation

ProseMirror calls editorProps.handleKeyDown before any plugin key handler, so the Escape handler in src/components/editor/Editor.tsx returns false when hasActiveSuggestion reports an open suggestion popup (Wikilink, symbols) or dictationHub.isListening() is true. Otherwise the Editor's onEscape (leaving the text) consumes the key and the popup never closes, and dictation.stop never sees its Escape.

Governs: `src/components/editor/Editor.tsx`

### An outside content change discards the keystrokes still being coalesced instead of emitting them

When the content prop of src/components/editor/Editor.tsx changes to a document the editor does not already hold, the effect clears contentDirtyRef before setContentSilently, unless the queued burst already serializes to that exact document, in which case it emits it. Emitting the pending burst there instead would queue a save of the text the outside change (a sync pull, a Version restore) is replacing, overwriting it.

Governs: `src/components/editor/Editor.tsx`

### The Editor registers with the Plugin editor API under one stable id and updates the reported language without re-registering

src/components/editor/Editor.tsx keeps pluginEditorIdRef stable for the component's life and calls registerPluginEditor only when the editor instance or the Plugin entity changes, so a Note switch replaces the same focused-editor entry rather than leaking one, and re-registering drops the previous entity's highlights. A language change only calls setPluginEditorLanguage. Folding the language into the registration effect's dependencies would clear every Plugin's highlights whenever the writing language changes.

Governs: `src/components/editor/Editor.tsx`

### Editor children that read the TipTap view mount only after a layout effect has flushed useEditor's effect

TipTap's useEditor destroys a new editor on a 1 ms timer unless its own effect has run, and a time-sliced render (a lazy route's Suspense retry) can let that timer fire first; child effects also run before useEditor's. src/components/editor/Editor.tsx therefore gates the toolbar, OutlineRail, FootnoteList, and the floating menus on isEditorEffectFlushed, set in a useLayoutEffect, while EditorContent stays in the first commit because a parent's effect may focus the text on open. Rendering those children in the first commit lets one read view on a destroyed editor and take the app down.

Governs: `src/components/editor/Editor.tsx`

### ImageContextMenu claims contextmenu in the capture phase and EditorContextMenu yields in the bubble phase

ImageContextMenu in src/components/editor/ImageContextMenu.tsx listens for contextmenu on the editor DOM in the capture phase and calls preventDefault when it claims an image, while EditorContextMenu in src/components/editor/EditorContextMenu.tsx listens in the bubble phase and returns early when event.defaultPrevented is set. Moving the editor menu to capture, or dropping the defaultPrevented check, opens the text menu on top of (or instead of) the image menu.

Governs: `src/components/editor/EditorContextMenu.tsx`

### EditorContextMenu portals its zero-size anchor to the document body

EditorContextMenu in src/components/editor/EditorContextMenu.tsx positions the React Aria menu from a zero-size anchor at the pointer or caret, portaled to document.body. A Canvas node sits under a CSS transform, which becomes the containing block of any fixed-position descendant, so an anchor rendered in place would offset the menu inside Canvas text.

Governs: `src/components/editor/EditorContextMenu.tsx`

### Closing the editor context menu reclaims focus a frame later, only when focus fell to the body, with a synchronous view.focus

In src/components/editor/EditorContextMenu.tsx, onOpenChange(false) waits one requestAnimationFrame, after the Popover has unmounted and any focus move has landed, and refocuses the editor only when document.activeElement is the body, so a close on blur keeps focus where the author moved it and a reopened menu keeps its own. It calls editor.view.focus() rather than TipTap's focus command, which defers to the next frame, because a Canvas Text Box decides in a frame scheduled at menu close whether to keep editing and must see a focused editor then.

Governs: `src/components/editor/EditorContextMenu.tsx`

### The spelling suggestion branches in EditorContextMenu carry distinct React keys

The loading item and the suggestion items in EditorContextMenu (src/components/editor/EditorContextMenu.tsx) occupy the same slot in the menu section, and each branch has its own key. React Aria throws "Cannot change the id of an item" when React reuses one element for an item with a different id, so dropping the keys crashes the menu when suggestions arrive.

Governs: `src/components/editor/EditorContextMenu.tsx`

### Stored Footnotes are parsed by matching the sup tag first and each attribute separately

storedFootnotes in src/components/editor/FootnotesView.tsx finds each footnote sup tag with FOOTNOTE_TAG and then reads data-footnote-id and data-footnote-content with separate regexes, because attribute order is not guaranteed in stored Chapter HTML (imports, older saves). A single regex that assumes an order silently drops Footnotes from the side panel for those Chapters.

Governs: `src/components/editor/FootnotesView.tsx`

### Choosing Edit Alt Text in the image Context Menu keeps focus from returning to the editor

In src/components/editor/ImageContextMenu.tsx, choosing Edit Alt Text sets keepFocusInDialogRef so the menu's onOpenChange skips restoring focus to the editor. The menu closes and the Alt Text dialog opens in the same interaction, and the dialog's fields have not settled yet. Restoring focus to the editor there pulls it out of the dialog, and the dialog's focus containment then lands on its Close button instead of the Alt Text field.

Governs: `src/components/editor/ImageContextMenu.tsx`

### The image Context Menu's anchor is portaled to the document body

In src/components/editor/ImageContextMenu.tsx the zero-size anchor that MenuTrigger positions the menu from is rendered in a portal to the body. A Canvas node sits under a CSS transform, and a transformed ancestor becomes the containing block for a fixed-position element. Rendering the anchor inline offsets the menu by the Canvas transform whenever a Chapter editor lives inside a Canvas.

Governs: `src/components/editor/ImageContextMenu.tsx`

### ImageInsertDialog encodes picked pictures to base64 in 32 KB chunks

In src/components/editor/ImageInsertDialog.tsx, toBase64 builds the binary string in BASE64_CHUNK_BYTES slices before calling btoa. Spreading a whole photo's bytes into String.fromCharCode in one call exceeds the engine's argument limit and throws a call stack overflow. Collapsing it to a single spread breaks inserting any large picture.

Governs: `src/components/editor/ImageInsertDialog.tsx`

### Inserting a picture selects the new image by searching only the ranges the insertion changed

In src/components/editor/ImageInsertDialog.tsx the insert chain records the transaction's step count before insertContent and then scans only the mapped ranges of the later steps for the image node to select. Leaving the new image selected lets Shift+F10 reach its menu from the keyboard. Searching around the caret or the whole document instead can select an existing image next to the caret.

Governs: `src/components/editor/ImageInsertDialog.tsx`

### A click on a Link with a non-collapsed selection does not follow it

In src/components/editor/LinkClickHandler.tsx the click handler returns early when the document selection is not collapsed. A drag that selects a Link's text ends in a click event on the Link too. Without the check, selecting linked text with the mouse follows or opens the Link and the selection is lost.

Governs: `src/components/editor/LinkClickHandler.tsx`

### The follow-Link key handler listens on the editor DOM in the capture phase

In src/components/editor/LinkClickHandler.tsx the Mod+Enter handler for editor.followLink is added to editor.view.dom with capture true. ProseMirror handles Enter on keydown by splitting the paragraph, after which the caret is no longer inside the Link mark. Registering it in the bubble phase or through useShortcuts reads the Link too late and the command finds nothing to follow.

Governs: `src/components/editor/LinkClickHandler.tsx`

### Link Previews draw a Book cover once at thumbnail size and cache up to MAX_COVER_THUMBNAILS copies

In src/components/editor/LinkPreviewCard.tsx, getCoverThumbnail redraws a Book cover at thumbnail size and keeps the result in a bounded map. A cover is exported at print size, megabytes for a 6x9 at 300 DPI. Rendering the original in every preview card costs memory and decode time on each hover.

Governs: `src/components/editor/LinkPreviewCard.tsx`

### Dismissing the Markdown paste dialog inserts the pasted text as plain content

In src/components/editor/MarkdownPasteDialog.tsx, handleDismiss (Escape or a backdrop press) inserts the pasted Markdown verbatim. The paste has already been intercepted when the dialog opens. Treating dismissal as cancel silently drops what the author pasted.

Governs: `src/components/editor/MarkdownPasteDialog.tsx`

### The Outline Rail re-measures after a DOC_CHANGE_DEBOUNCE_MS pause in document changes

In src/components/editor/OutlineRail.tsx document-changing transactions schedule the measurement after DOC_CHANGE_DEBOUNCE_MS instead of running it per transaction. Every keystroke is a document-changing transaction and a measurement walks the whole Outline. Measuring on each one makes typing cost grow with the Chapter's heading count.

Governs: `src/components/editor/OutlineRail.tsx`

### The Outline Rail opens on focus-within from a wrapper around the React Aria Toolbar

In src/components/editor/OutlineRail.tsx the onFocus and onBlur that open and close the rail sit on an element around the Toolbar. React Aria's Toolbar filters out an onFocus prop, while React's onFocus still bubbles from the Toolbar's buttons to the wrapper. Moving the handlers onto the Toolbar stops the rail from opening when the keyboard reaches it.

Governs: `src/components/editor/OutlineRail.tsx`

### Jumping to an Outline heading sets the caret and focuses synchronously before scrolling

In src/components/editor/OutlineRail.tsx a jump calls setTextSelection and editor.view.focus() directly and only then scrolls the heading into view. Tiptap's focus command focuses on the next frame, and in WebKit that focus cancels a smooth scroll already running. Using the chained focus command leaves the caret moved while the page stays where it was.

Governs: `src/components/editor/OutlineRail.tsx`

### A failed save stays on screen until a later save succeeds

In src/components/editor/SaveStatus.tsx the error state has no timeout and clears only when a later save lands. Until then the text exists only in the editor, and the author needs to know before closing the app. Auto-dismissing the error risks the author closing Maibuk and losing unsaved work.

Governs: `src/components/editor/SaveStatus.tsx`

### The selection toolbar reports focus leaving it during the blur event itself

In src/components/editor/SelectionToolbar.tsx, useSelectionToolbarKeyboard calls onLeave synchronously from the toolbar's blur when focus moves somewhere other than its controls, a portaled list, or the text. A press on a Canvas can unmount the editor before any deferred callback runs. Deferring onLeave to a timer or effect loses the notification and leaves the Text Node in its editing state.

Governs: `src/components/editor/SelectionToolbar.tsx`

### Moving focus into the selection toolbar reads the DOM selection first

In src/components/editor/SelectionToolbar.tsx, focusFirstControl calls readDomSelection before focusing a control. The focus Command runs in the capture phase, before DomSelectionSync's keydown flush, so the last Shift+Arrow step may still be unread by ProseMirror. Skipping the read keeps a selection one step short once focus leaves the text.

Governs: `src/components/editor/SelectionToolbar.tsx`

### The selection toolbar treats a blur to nothing or to a portaled listbox as staying

In src/components/editor/SelectionToolbar.tsx the blur handler keeps the selection when the newly focused element is inside the toolbar or inside a [role="listbox"]. A window that loses focus reports no element at all, and a picker's list is portaled out of the toolbar while still acting on the selection. Treating either as leaving clears the kept selection and closes the bubble under the author.

Governs: `src/components/editor/SelectionToolbar.tsx`

### A pointer press on a toolbar field reports the toolbar as focused before the text blurs

In src/components/editor/SelectionToolbar.tsx, onPointerDownCapture calls onFocusChange(true) when the press lands on a field. The text's blur arrives before the field's focus in separate browser events. Without the early report, a Text Box's NodeFormatBubble unmounts under the press and focus falls to the page.

Governs: `src/components/editor/SelectionToolbar.tsx`

### Home and End in the selection toolbar go through the FocusScope's focus manager

In src/components/editor/SelectionToolbar.tsx Home and End call focusFirst and focusLast with tabbable true on the focus manager captured by FocusManagerBridge. React Aria's Toolbar does not handle Home and End, and the focus manager skips disabled controls and the picker chevrons. Removing FocusManagerBridge or querying controls by hand loses those keys or lands on chevrons.

Governs: `src/components/editor/SelectionToolbar.tsx`

### The selection toolbar hides Left and Right from React Aria's Toolbar key handling

In src/components/editor/SelectionToolbar.tsx, SelectionToolbarControls returns before forwarding ArrowLeft and ArrowRight to the Toolbar's onKeyDownCapture. useSelectionToolbarKeyboard owns the arrows, because a text field inside the bubble keeps them unless its caret sits at an edge. Letting React Aria see them moves focus out of a field mid-edit.

Governs: `src/components/editor/SelectionToolbar.tsx`

### The selection toolbar skips React Aria's focus restore while a field press is in progress

In src/components/editor/SelectionToolbar.tsx the Toolbar's onFocusCapture is not forwarded while fieldPressRef is set. React Aria restores the last focused child when focus re-enters a Toolbar. Forwarding it during a pointer press on a field moves focus to a different control than the one the author aimed at.

Governs: `src/components/editor/SelectionToolbar.tsx`

### The selection toolbar keeps its last position while it holds focus

In src/components/editor/SelectionToolbar.tsx, updatePosition returns early when toolbarHasFocus is true. Otherwise a selection scrolled out of view hides the bubble and removes the control the author is using, dropping keyboard focus to the page.

Governs: `src/components/editor/SelectionToolbar.tsx`

### The selection toolbar re-measures its position in a layout effect once it is visible

In src/components/editor/SelectionToolbar.tsx a useLayoutEffect calls updatePosition when isVisible turns true. The first position is computed before the bubble is in the DOM, using maxWidth as its width. Moving this to useEffect or dropping it paints one frame at the wrong place and width.

### The selection toolbar measures its position from the layout effect, not from a frame wait after selectionUpdate

In src/components/editor/SelectionToolbar.tsx the selector also returns the selection's from and to, and the layout effect calls updatePosition when they change (while a selection exists, floating groups are configured, and no modal is open). TipTap emits transaction only after ProseMirror's view update has flushed the DOM, so by the layout effect the selection's coordinates are settled, with no requestAnimationFrame wait. Measuring from a selectionUpdate listener behind a frame hides that ordering assumption and costs a frame of lag. This supersedes the trigger in the entry above; isVisible stays in the effect's dependencies so the bubble still re-measures at its real width once it mounts.

Governs: `src/components/editor/SelectionToolbar.tsx`

### Closing a Task List menu returns focus to the text only a frame later, and only if focus went nowhere

In src/components/editor/TaskListMenus.tsx handleOpenChange waits one animation frame after close and focuses the editor only when focus is on the body, nothing, or the slot. A menu closed by blur has already moved focus where the author sent it. Focusing the editor synchronously on close steals that focus back.

Governs: `src/components/editor/TaskListMenus.tsx`

### useEditorCommandSource notes an editor that is already focused when it subscribes

In src/components/editor/editor-command-source.ts, useEditorCommandSource calls noteEditorFocused when editor.isFocused is already true at subscribe time. A host such as a Text Box focuses the editor in a layout effect, which runs before this passive effect subscribes to the focus event. Without the check, that editor is never the active editor and its Command keys go to another one.

Governs: `src/components/editor/editor-command-source.ts`

### A third backtick after two backticks inserts literally instead of auto-closing

In src/components/editor/extensions/AutoClose.ts, tryAutoclose returns false for a backtick typed right after "``", so the author can type a Markdown code fence (```). Auto-closing that third backtick would insert a pair and break the fence input rule that turns ``` into a code block.

Governs: `src/components/editor/extensions/AutoClose.ts`

### toggleCodeBlock joins a multi-line selection into one code block

CodeBlockWithCopy in src/components/editor/extensions/CodeBlock.ts overrides toggleCodeBlock: when the selection spans several textblocks it replaces them with one code block whose text is the lines joined by newlines, which is how a multi-line block is stored. TipTap's default runs setBlockType per textblock and turns N lines into N separate code blocks. Dropping the override as a needless copy of the library command brings that splitting back.

Governs: `src/components/editor/extensions/CodeBlock.ts`

### The heading collapse button toggles on its own keydown and ignores keyboard-generated clicks

The collapse button built in src/components/editor/extensions/CollapsibleHeading.ts handles Enter and Space in its own keydown listener, because ProseMirror owns Enter keydown at the editor root and would otherwise act on it first. The click listener returns early for event.detail === 0, the click the browser synthesizes from that key press, so each activation toggles once. Removing either the keydown listener or the detail check makes the keyboard either split the heading or toggle twice.

Governs: `src/components/editor/extensions/CollapsibleHeading.ts`

### The inline code mark is non-inclusive

CustomCode in src/components/editor/extensions/CustomCode.ts extends TipTap's Code mark with inclusive: false, matching ProseMirror's own advice for code marks. StarterKit's default inclusive mark traps the caret at the trailing edge of inline code, so typing there stays monospace and the exitable ArrowRight escape inserts a phantom space. Turning inclusive back on brings both problems back; extending a span still works by typing inside it or re-toggling Mod-E.

Governs: `src/components/editor/extensions/CustomCode.ts`

### DomSelectionSync reaches ProseMirror's private domObserver and input.lastFocus

readDomSelection and keepCaretAfterFocus in src/components/editor/extensions/DomSelectionSync.ts cast the EditorView to reach view.domObserver.flush and view.input.lastFocus, which ProseMirror does not expose. flush applies ProseMirror's own reading of a pending DOM selection, node views and node selections included. Zeroing lastFocus switches off ProseMirror's repair that, for 200 ms after a focus event, reads a caret at the document start as the browser resetting it and puts the old caret back, which undid a Home pressed in that window. No public API does either; a prosemirror-view upgrade that renames these fields silently disables both, so its tests must keep covering a pending caret move and Home right after focus.

Governs: `src/components/editor/extensions/DomSelectionSync.ts`

### DomSelectionSync flushes the DOM selection from a keydown DOM handler at top priority, not from handleKeyDown

DomSelectionSync in src/components/editor/extensions/DomSelectionSync.ts reads the pending DOM selection into editor state on every non-passive keydown, because ProseMirror only reads a caret move on selectionchange, a moment after the DOM changed, so a fast Backspace, Enter, or shortcut acted on the old caret. It runs as a handleDOMEvents keydown handler with priority 10000 because ProseMirror calls the editor's own editorProps.handleKeyDown before any plugin's, and the Book Editor's Escape there moves focus away before a handleKeyDown plugin would run. Moving it into handleKeyDown or lowering its priority loses the last selection step before Escape.

Governs: `src/components/editor/extensions/DomSelectionSync.ts`

### A Footnote is addressed by id plus its index among the document's Footnotes

FootnoteTarget in src/components/editor/extensions/Footnote.ts carries an optional index next to the id, and footnoteKeys suffixes repeated ids, because a pasted copy of a Footnote keeps its id, so ids are not unique in practice. The index picks the right one and a stale index falls back to the first Footnote with that id. Addressing by id alone edits or deletes the wrong Footnote after a copy and paste.

Governs: `src/components/editor/extensions/Footnote.ts`

### Each Footnote command closes the history group before it runs

The Footnote commands in src/components/editor/extensions/Footnote.ts call closeHistory(tr) first. prosemirror-history otherwise merges a change into an adjacent edit made within 500 ms at the same place, so one undo reverts both, and a delete right after an insert reads as nothing happening. Removing closeHistory makes Footnote insert and delete merge with neighbouring edits on undo.

Governs: `src/components/editor/extensions/Footnote.ts`

### Block line height on a list item lives on the list item, and setting it clears its direct paragraphs

In src/components/editor/extensions/LineHeight.ts, collectTargets targets the closest list item for a textblock inside one, and applyLineHeight clears lineHeight on that item's direct-child paragraphs, because the list item's value wins over its paragraphs and also drives list spacing through the --line-height custom property. A stale paragraph value left inside would resurface when the item's value is unset; targeting the paragraphs instead leaves list item spacing unchanged.

Governs: `src/components/editor/extensions/LineHeight.ts`

### The legacy inline textStyle line height is still parsed and rendered unchanged, but nothing new writes it

LineHeight in src/components/editor/extensions/LineHeight.ts keeps a lineHeight attribute on the textStyle mark that parses and re-renders an inline span's line-height byte for byte, while setLineHeight writes only the block attribute and clears the legacy span value. Existing Chapters store line height on those spans. Removing the legacy attribute drops their line height on the next open and save.

Governs: `src/components/editor/extensions/LineHeight.ts`

### Opening Marks do not treat a right single quote as a closing quote

CLOSING in src/components/editor/extensions/OpeningMarks.ts maps ")", "]", "»", and "”" back to their openers but leaves out "’", because that character is also the apostrophe. Adding it makes every apostrophe in a question ("l’hôtel", "don’t") look like a closed quote and moves the ¿ or ¡ to the wrong place.

Governs: `src/components/editor/extensions/OpeningMarks.ts`

### Opening Marks dispatch the typed closer and the inserted opener as two history steps

addOpeningMark in src/components/editor/extensions/OpeningMarks.ts dispatches the typed ? or ! first, then inserts the ¿ or ¡ in a second transaction behind closeHistory. That way one undo removes only the opener and leaves what the author typed. Folding both into one transaction makes undo remove the author's own punctuation too.

Governs: `src/components/editor/extensions/OpeningMarks.ts`

### OpeningMarks runs at priority 1000 so its Backspace acts before any other Backspace handler

OpeningMarks in src/components/editor/extensions/OpeningMarks.ts sets priority 1000 so its Backspace, which takes back an opener only right after it landed, runs before list, code, and other Backspace handlers. At the default priority another extension can consume that keystroke first and the opener is never taken back.

Governs: `src/components/editor/extensions/OpeningMarks.ts`

### Pasted and dropped images are inserted as data URLs, and blob: images in pasted HTML are fetched and converted first

src/components/editor/extensions/PasteHandler.ts inserts every pasted or dropped picture as a data URL (readImageAsDataUrl), and convertBlobImagesInHtml fetches each blob: image in pasted HTML and converts it before insertion. Blob URLs are ephemeral and do not survive a reload, and the Tauri webview exposes pasted screenshots as blob: images in HTML rather than image clipboard items. Storing the blob: URL instead would save Chapters whose pictures vanish on the next launch.

Governs: `src/components/editor/extensions/PasteHandler.ts`

### The selection a toolbar acts on is painted by a decoration while focus sits in the toolbar

src/components/editor/extensions/SelectionKept.ts paints the kept range with a ProseMirror decoration controlled by setSelectionKept, because browsers stop painting the DOM selection once focus moves to a toolbar button. The flag is plugin state only and its transactions set addToHistory false, so it is never stored, synced, or undone. Relying on the native selection would leave the author with no visible target while using the toolbar, and storing the flag would put UI state into documents and history.

Governs: `src/components/editor/extensions/SelectionKept.ts`

### Underscore italics trigger on the boundary character typed after the closing underscore, while asterisk italics trigger on the closing asterisk

src/components/editor/extensions/SmartItalic.ts extends Italic with input rules that follow CommonMark: `_word_` becomes italic only when a word boundary is typed after the closing underscore, `*word*` becomes italic on the closing asterisk, and a leading backslash escapes either. An input rule cannot look ahead, so waiting for the boundary is the only way to keep identifiers such as `snake_case` and `_named_function` literal. Reverting to TipTap's default underscore rule italicizes those identifiers mid-word.

Governs: `src/components/editor/extensions/SmartItalic.ts`

### Android Backspace at the start of a task item is forwarded from beforeinput through the editor's keydown chain

src/components/editor/extensions/TaskItemDeletion.ts handles beforeinput with inputType deleteContentBackward at the start of a task item's first paragraph by dispatching a synthetic Backspace keydown through handleKeyDown, and prevents the native default only when that chain handles it. Android keyboards cross the noneditable checkbox with beforeinput instead of a Backspace keydown, which bypasses the ListKeymap chain. Without it, Backspace on Android deletes across the checkbox instead of lifting or joining the task item.

Governs: `src/components/editor/extensions/TaskItemDeletion.ts`

### Task List reorders map positions through taskListMoveMap instead of tr.mapping

src/components/editor/extensions/TaskListOrder.ts moves checked items by replacing the whole Task List in one ReplaceStep, so ProseMirror's tr.mapping collapses every position inside the list. taskListMoveMap and moveMapForStep compute where each item moved, for the move, its undo, and its redo, and the selection and any position tracker must use that map. Mapping through tr.mapping instead sends the caret and tracked positions to the list's edge after every reorder.

Governs: `src/components/editor/extensions/TaskListOrder.ts`

### Every Task List menu slot widget shares one decoration key

In src/components/editor/extensions/TaskListOrder.ts, decorate creates the slot widget for each outermost Task List with the same key, task-list-menu. ProseMirror reuses a widget's DOM element across edits only when its key matches, so the React portal in TaskListMenus and any open menu survive typing. Giving each widget a distinct or position-based key recreates the element on edits and closes the open menu.

Governs: `src/components/editor/extensions/TaskListOrder.ts`

### Task List menu slots register themselves when ProseMirror creates or destroys them

In src/components/editor/extensions/TaskListOrder.ts, the widget factory in decorate adds each slot to TaskListOrderStorage.slots and the widget's destroy removes it, notifying onSlotsChange both times. ProseMirror can rebuild its DOM without any transaction, so searching the DOM for slots after an update misses rebuilt ones. Replacing self-registration with a post-update query leaves ⋯ buttons missing or portaled into detached elements.

Governs: `src/components/editor/extensions/TaskListOrder.ts`

### Typography's double quote rules are off so only AutoClose or WritingQuotes handles double quotes

createRichTextExtensions in src/components/editor/extensions/createRichTextExtensions.ts configures Typography with openDoubleQuote and closeDoubleQuote false, and loads exactly one of AutoClose or WritingQuotes, both reading the writing language per keystroke. Typography's double quote rules always produce English curly quotes and would run alongside the language-aware extension. Re-enabling them curls quotes twice or in the wrong language for French and German Books.

Governs: `src/components/editor/extensions/createRichTextExtensions.ts`

### The Link mark is non-inclusive

createRichTextExtensions in src/components/editor/extensions/createRichTextExtensions.ts registers Link.extend({ inclusive: false }). TipTap makes the link mark inclusive whenever autolink is on, so text typed at a link's trailing edge joins the link, and the exitable ArrowRight escape only works at the end of a paragraph, so a link followed by ')' traps the caret. Autolink fires on whitespace and does not need inclusivity; making the mark inclusive again brings back the trapped caret.

Governs: `src/components/editor/extensions/createRichTextExtensions.ts`

### htmlToPlainText derives plain text exactly as the editor does, untrimmed, with a cached schema and parser

htmlToPlainText in src/components/editor/html-to-text.ts parses stored HTML through the app's rich-text schema the way TipTap's generateJSON and generateText do: blocks separated by "\n\n", hard breaks as "\n", whitespace-only text nodes between blocks dropped, nothing trimmed. Plugin Library reads and editor selection, highlight, and reveal ranges share these offsets as one coordinate system, so any divergence or trimming shifts every range. The schema, ProseMirror parser, serializers, and DOMParser are built once; rebuilding them per call made a full search index rebuild of a 1M-word Library take a minute and leaked a document per call.

Governs: `src/components/editor/html-to-text.ts`

### Paste hygiene turns background-colored spans into marks carrying data-color

splitHighlightSpans in src/components/editor/paste-cleanup.ts wraps the content of each span with a background color in a <mark> with data-color, during the always-on hygiene stage. The editor imports such spans as highlights and shows them as <mark> in the HTML view, so Custom Rules copied from there target mark; the split lets those rules match the raw paste too without changing what the editor imports. Dropping it makes highlight rules authored from the HTML view silently miss pasted content.

Governs: `src/components/editor/paste-cleanup.ts`

### A Custom Rule that throws is skipped without aborting the paste

applyCustomRules in src/components/editor/paste-cleanup.ts wraps each rule in try/catch and moves on when it throws, for example on an invalid CSS selector the author typed. Rules are user-authored data, and the cleanup runs inside the editor's transformPastedHTML. Letting the error escape fails every paste while one bad rule remains in settings.

Governs: `src/components/editor/paste-cleanup.ts`

### Removing a highlight color turns a colored <mark> into a <span>, and a mark that never had a color stays

removeHighlightColor in src/components/editor/paste-cleanup.ts clears background-color and data-color and renames a previously colored <mark> to <span>, which stage 4 unwraps once no attributes remain. The Highlight extension reads color from data-color as well as style and parses any <mark> as a highlight, painting a colorless one in the default color. Leaving the bare <mark> turns a removed color into a default yellow highlight, while renaming an originally colorless mark would drop the author's default highlight.

Governs: `src/components/editor/paste-cleanup.ts`

### buildPlainTextMap walks a document exactly as editor.getText() does

buildPlainTextMap in src/components/editor/plain-text-offsets.ts reproduces getTextBetween over the whole document: a "\n\n" separator before each block, a node's toText output (a hard break's newline, a Wikilink's [[label]]) for nodes that define one, and text node content otherwise, recording each text run's plain-text and document positions. Plugin editor API selection reads, highlights, and reveals convert offsets through it, and must agree with htmlToPlainText's Library reads. Any divergence from getText shifts every Plugin range in the editor.

Governs: `src/components/editor/plain-text-offsets.ts`

### The editor's Escape handling steps aside while any suggestion popup is open, detected from the plugin state shape

hasActiveSuggestion in src/components/editor/suggestion-state.ts scans plugin states for @tiptap/suggestion's shape, active true with a range, because the suggestion plugin exposes no shared key to query. ProseMirror runs editor props before plugin key handlers, so the editor's own Escape handling must check it and return early to let the suggestion plugin's keydown dismiss the popup. Removing the check makes Escape leave the editor or run its own action while a suggestion list stays open.

Governs: `src/components/editor/suggestion-state.ts`

### The toolbar's Escape handler ignores events whose target is outside the toolbar's DOM

The onKeyDownCapture handler in src/components/editor/toolbar/ResponsiveEditorToolbar.tsx returns early when the event target is not inside the toolbar element. React bubbles events from portaled popovers such as the color picker and menus through the component tree, so their Escape reaches this handler. Dropping the DOM containment check makes Escape in an open popover also exit the toolbar to the Chapter text.

Governs: `src/components/editor/toolbar/ResponsiveEditorToolbar.tsx`

### The Customize toolbar dialog moves Toolbar Buttons with a hand-written keyboard move mode, not React Aria's keyboard drag

useMoveMode in src/components/editor/toolbar/ToolbarArrangementLayouts.tsx implements the keyboard move mode (#672): Enter picks a Toolbar Button up, arrows move it with the preview updating live, Enter drops, and Escape restores the snapshot. React Aria's keyboard drag only moves between drop targets without moving the button, so the author would not see the arrangement change while carrying. The root claims the arrows through data-owns-arrows only while carrying, overriding the arrow navigation of ADR 0025; claiming them always would break leaving the previews by arrow.

Governs: `src/components/editor/toolbar/ToolbarArrangementLayouts.tsx`

### useMoveMode restores focus to the carried Toolbar Button in a passive effect

useMoveMode in src/components/editor/toolbar/ToolbarArrangementLayouts.tsx moves focus to the carried option, or to where a drop or cancel left it, in a useEffect rather than a layout effect. When the carried button leaves a list, React Aria hands focus to that list's next item during commit, and the passive effect has to run after that to win. Turning it into a layout effect lets React Aria's handoff land last, so focus ends on a neighbour instead of the moved button.

Governs: `src/components/editor/toolbar/ToolbarArrangementLayouts.tsx`

### useMoveMode pulls focus back to the carried button when React Aria focuses a list neighbour

onFocusCapture in useMoveMode (src/components/editor/toolbar/ToolbarArrangementLayouts.tsx) refocuses the carried option in a microtask whenever another option in the layout takes focus while a carry or post-drop focus key is set. When the carried button leaves a list, React Aria focuses that list's neighbouring item a render later, after the passive focus effect has already run. Removing the handler leaves focus on the neighbour, so the next arrow moves the wrong item.

Governs: `src/components/editor/toolbar/ToolbarArrangementLayouts.tsx`

### useMoveMode settles the post-drop focus key on explicit signals, not a timer
useMoveMode in src/components/editor/toolbar/ToolbarArrangementLayouts.tsx keeps focusKeyRef after a drop or cancel so the pullback above can still correct a late React Aria handoff, and clears it on explicit signals instead of a setTimeout(0): when the correction focusin lands on the expected option, on any keydown or pointerdown inside the layouts (the author's next move), and when focusout's relatedTarget is a user-focusable element outside the layouts. Clearing on the first focusin of the expected option would lose to a handoff that lands after the passive effect, since that first focusin is the effect's own. On the happy path, where the expected option never lost focus and no focusin fires at all, the key stays armed until one of those author signals; every path that moves focus or changes the config inside the dialog carries one, so no stale key can yank focus back. While carrying, leaving the layouts is likewise decided by signals, not a timer: focusout to a user-focusable element outside the layouts, a primary-button pointerdown outside the layouts or on a non-focusable non-option inside them (presses on the layouts' own containers, such as scrollbars, do not count), or a focusin on a user-focusable element outside the layouts (document listeners registered only while carrying). A null relatedTarget decides nothing, because removing the focused option during a move fires blur with a null relatedTarget while the passive effect is about to refocus the carried option inside the layouts; if that option cannot be found and focus fell to the body, the passive effect cancels the carry instead. The passive effect also refuses to refocus the expected option while focus already sits on a user-focusable element outside the layouts, so a cancel-by-leaving does not yank the author back in.

Governs: `src/components/editor/toolbar/ToolbarArrangementLayouts.tsx`

### The keyboard move mode swallows Enter and Space on options so React Aria starts no keyboard drag

useMoveMode in src/components/editor/toolbar/ToolbarArrangementLayouts.tsx stops propagation and prevents default for Enter and Space on preview options, in keydown capture (onKeyDownCapture) and in keyup capture (onKeyUpCapture). React Aria's press handling completes a press on keyup and starts its own keyboard drag on these draggable ListBox options. Dropping either capture handler starts React Aria's drag alongside the move mode, so one key press runs two competing moves.

Governs: `src/components/editor/toolbar/ToolbarArrangementLayouts.tsx`

### Toolbar previews show a copied markup of each Toolbar Button's controls instead of nesting the real controls

useControlMarkup in src/components/editor/toolbar/ToolbarArrangementLayouts.tsx renders the real Toolbar Button controls once outside the previews' lists and copies their innerHTML into each list item. React Aria controls such as the font Selects and color pickers, nested inside a ListBox item, rebuild that list's collection without end. Rendering the real controls inside the items again makes the Customize toolbar dialog loop on re-render.

Governs: `src/components/editor/toolbar/ToolbarArrangementLayouts.tsx`

### The Toolbar preview's End slot option is always mounted and only hidden when nothing moves

The END_SLOT_KEY ListBoxItem in ToolbarLayout (src/components/editor/toolbar/ToolbarArrangementLayouts.tsx) stays in the collection at all times and is made invisible with zero width when no carry or pointer drag is active. Mounting it only while moving changes the React Aria collection under a carried button, which shifts React Aria's focused key and breaks the move mode's focus tracking.

Governs: `src/components/editor/toolbar/ToolbarArrangementLayouts.tsx`

### The Customize toolbar dialog writes announcements into its live region directly, clearing it first

announce in ToolbarSettingsDialog (src/components/editor/toolbar/ToolbarSettingsDialog.tsx) empties the live region's textContent and sets the message in the next animation frame. Screen readers announce a live region only when its text changes, so repeating the same move message (for example two moves to the same slot) would be silent. Rendering the message through React state with no clearing step loses those repeated announcements.

Governs: `src/components/editor/toolbar/ToolbarSettingsDialog.tsx`

### useToolbarOverflow re-measures once after a resize settles for RESIZE_SETTLE_MS

useToolbarOverflow in src/components/editor/toolbar/useToolbarOverflow.ts debounces ResizeObserver fires by RESIZE_SETTLE_MS, restarting the wait on every fire; only the mount measurement runs immediately. Measuring on every step forces a layout of the toolbar row and its hidden measure lane each frame, which misses the frame budget on WebKit (issue #554). Until the size settles, the Start lane's overflow-hidden clips entries that no longer fit. Measuring on every resize brings back the jank while dragging a panel edge.

Governs: `src/components/editor/toolbar/useToolbarOverflow.ts`

### The editor context menu probes the clipboard on pointerdown, not in the contextmenu event

useClipboardProbe in src/components/editor/useClipboardProbe.ts starts probeClipboard on a right-click or touch pointerdown and hands the pending promise to the context menu through consumeProbe. WebKitGTK rejects clipboard reads made in the contextmenu event itself, so the read must start inside the pointerdown's user-activation window. Moving the probe into the contextmenu handler makes Paste and Paste without formatting always look unavailable on Linux desktop.

Governs: `src/components/editor/useClipboardProbe.ts`

### registerFileDropCaretPlugin replaces any registered file drop caret plugin instead of adding one

registerFileDropCaretPlugin in src/components/editor/useEditorFileDrop.ts registers the caret plugin with a reducer that filters out any plugin keyed fileDropCaretKey first. React can re-run the effect after a cleanup whose unregister did not reach the editor state, and ProseMirror throws when two instances of a keyed plugin are registered. Calling plain registerPlugin crashes the editor on that re-run.

Governs: `src/components/editor/useEditorFileDrop.ts`

### An empty locked range in the HTML code editor is drawn as a point widget

useCodeMirror in src/components/editor/useCodeMirror.ts maps each locked range to Decoration.replace, except a range whose from equals to, which becomes Decoration.widget. CodeMirror 6 drops an empty replace range, so an empty Canvas Widget CSS or JS body would show no read-only marker at all if every range used replace.

Governs: `src/components/editor/useCodeMirror.ts`

### The Quick Note editor reads Find bar state through refs because its keymap is created once

QuickNoteEditor in src/components/book/QuickNoteEditor.tsx passes isFindReplaceOpenRef and closeFindReplaceRef into the editor's handleKeyDown, because the TipTap editor and its editorProps are built once on mount. Reading React state there would capture the first render's values, so Escape would never see an open Find bar and would leave the editor instead of closing the bar.

Governs: `src/components/book/QuickNoteEditor.tsx`

### A picture with no stored width is drawn at its own width capped at the page width

In src/components/editor/image-figure-box.ts, imageFigureBox gives a picture with no parsable percent width the natural-width class instead of an inline width, and the .natural-width rules in src/index.css draw it at the picture own width capped at the page width. A figure with no width of its own otherwise draws at 100 percent, so a pasted 64px picture filled the page. Removing the class or giving unsized pictures a percent width brings that full page drawing back.

Governs: `src/components/editor/image-figure-box.ts`

### The Markdown paste fixture in e2e/specs/editor-clipboard.spec.ts carries two distinct signals because the detector is deliberately conservative

The detector in src/features/markdown/detect-markdown.ts requires two distinct signal types or one strong block signal before it prompts. The Escape test fixture therefore carries a heading and bold text as its two distinct signals. A fixture with a single weak signal never opens the Markdown detected dialog the test dismisses.

Governs: `e2e/specs/editor-clipboard.spec.ts`

### Figures in e2e/specs/editor-clipboard.spec.ts locates pasted pictures by figure because an image without alt text has no img role

A pasted picture has no alt text yet in the editor, so its img element exposes no img role. The figures helper in e2e/specs/editor-clipboard.spec.ts therefore locates figure elements with the editor-image-figure class. Locating the picture by the img role finds nothing to measure.

Governs: `e2e/specs/editor-clipboard.spec.ts`

### The editor-tools unclosed-tag test deletes the auto-inserted closing bracket to reach the unclosed warning

In e2e/specs/editor-tools.spec.ts the unclosed-tag test types <div> and then presses Delete six times before asserting the warning. closeBrackets auto-inserts the closing tag as <div> is typed, so the typed text alone is closed and removing the Delete loop never reaches the unclosed state the warning assertion needs.

Governs: `e2e/specs/editor-tools.spec.ts`
### hangulSyllableName follows the Unicode Hangul syllable name algorithm.

src/features/symbols/names.ts CHOSEONG, JUNGSEONG, and JONGSEONG encode the Unicode standard algorithm from UAX #42 chapter 3.12. hangulSyllableName in the same file combines the three indices for a Hangul syllable code point. Replacing the algorithm with a different jamo order gives wrong names for algorithmic Hangul syllables.

Governs: `src/features/symbols/names.ts`

### SymbolEntry label, code, and search fields carry contracts the type alone does not state

In src/features/symbols/types.ts, SymbolEntry.label is localized for emoji entries and the English Unicode name for character entries, SymbolEntry.code is the U+2014 form for single code points and null for multi-codepoint emoji sequences, and SymbolEntry.search is a pre-lowercased haystack of label plus keywords built in src/features/symbols/load.ts. Search in src/features/symbols/search.ts lowercases the query once and matches it against the stored haystack, so a producer that stores display casing or unsanitized label text silently breaks picker search and the label language rule.

Governs: `src/features/symbols/types.ts`

### Generated characters data tuples are positional, and HANGUL marks algorithmic ranges

In src/features/symbols/types.ts, CharactersData.chars tuples are [codePoint, name, blockIndex] and CharactersData.ranges tuples are [startCp, endCp, blockIndex, namePrefix], the generated shape of data/characters.json that src/features/symbols/load.ts destructures positionally. A namePrefix of HANGUL marks a range whose names are algorithmic: src/features/symbols/names.ts rangeCharName returns hangulSyllableName for it instead of a stored name. Reordering a tuple field or dropping the HANGUL marker misnames every character the loader builds from the file.

Governs: `src/features/symbols/types.ts`

### Generated emoji data tuples are positional, with pipe-joined keyword fields

In src/features/symbols/types.ts, EmojiData.groups tuples are [english, spanish] and EmojiData.emoji tuples are [glyph, nameEn, nameEs, keywordsEn, keywordsEs, groupIndex], the generated shape of data/emoji.json that src/features/symbols/load.ts destructures positionally. The keyword fields are pipe-joined so the loader can build the pipe-segmented search haystack it lowercases once. Reordering a tuple field shifts names or keywords between languages and breaks the segment matching in src/features/symbols/search.ts.

Governs: `src/features/symbols/types.ts`
