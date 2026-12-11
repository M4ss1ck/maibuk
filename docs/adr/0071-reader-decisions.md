---
status: accepted
---

# Reader decisions

Decisions in the Reader Built-in Plugin Frame (`plugins/maibuk-reader/frame/`), recovered from code comments under ADR 0045. They refine ADR 0021.

## Decisions


### The Frame renders chrome in Preact in place while the Contents and Find engines keep writing their own DOM

In plugins/maibuk-reader/frame/app.tsx, the Preact app draws the toolbar, search bar, Contents panel, page indicator, message area, password prompt, and Shelf and re-renders them in place when language, reading state, or the Shelf changes, so the UI entry.ts wires never reloads or reopens. The Contents and Find engines stay non-React and keep writing the tree and status line, while the app publishes their open state and owns the toggles aria-expanded and post-close focus, and the viewer and stage stay with entry.ts. The Frame bundles as one classic script, so app.tsx takes the Preact automatic runtime and nothing else. Moving the engines or viewer into the app without rewiring entry.ts breaks those direct DOM writes, and importing another runtime breaks the classic script bundle.

Governs: `plugins/maibuk-reader/frame/app.tsx`

### The Frame renders chrome synchronously before it answers the next protocol message

In plugins/maibuk-reader/frame/app.tsx, options.debounceRendering runs the callback immediately. The chrome is small, and a protocol message that changes it must show before the Frame answers the next message. Deferring the render to a microtask makes the next answer observe stale chrome.

Governs: `plugins/maibuk-reader/frame/app.tsx`

### FrameRoot mirrors its data attributes on the document root for portals outside the wrapper

In plugins/maibuk-reader/frame/app.tsx, FrameRoot writes data-color-scheme, data-eink, and data-motion on its wrapper and also on document.documentElement. Portals drawn outside the wrapper cannot inherit the wrapper attributes, while descendants and root selectors can see the document root values. The layout effect cleanup restores whatever the document carried before FrameRoot wrote them, so removing the mirror breaks portal appearance and failing to restore leaks Frame values after unmount.

Governs: `plugins/maibuk-reader/frame/app.tsx`

### SIDE_TABS keeps the side panel tabs in drawn order

In plugins/maibuk-reader/frame/app.tsx, SIDE_TABS lists contents, bookmarks, and highlights in drawn order. SidePanel maps the array to render the tabs and uses the same array order to cycle tabs with the arrow keys. Reordering SIDE_TABS changes both the visible tab order and the keyboard cycle.

Governs: `plugins/maibuk-reader/frame/app.tsx`

### A layout effect subscribes to appearance changes during mount

In plugins/maibuk-reader/frame/app.tsx, App calls useLayoutEffect to subscribe to appearance changes during mount, before any port message can arrive. An ordinary effect lands on the next frame, and an open that finished first would be lost. Subscribing in the layout effect closes that arrival window.

Governs: `plugins/maibuk-reader/frame/app.tsx`

### A closing Frame surface returns focus in a layout effect and repeats only with a token

In plugins/maibuk-reader/frame/app.tsx, App treats SurfacesState.focus in chrome.surfaces.focus as a request to return focus to the Contents or Find toggle when a surface closes. The token makes a repeated close fire again, and a silent reset sends no request. A layout effect, not an ordinary effect, runs the return because Preact 11 defers effects through a timer and a late focus return steals focus from a surface the author just opened.

Governs: `plugins/maibuk-reader/frame/app.tsx`

### Focus falls back to the viewer when hidden bars make the surface toggle inert

In plugins/maibuk-reader/frame/app.tsx, App checks toggle.closest('[inert]') before focusing the Contents or Find toggle after a surface closes. With the bars hidden the toolbar is inert and its toggle cannot take focus, so the viewer element takes focus instead. Leaving focus on the closed surface hidden field loses every reading key.

Governs: `plugins/maibuk-reader/frame/app.tsx`

### The search bar and side panel portal into the legacy markup roots

In plugins/maibuk-reader/frame/app.tsx, App portals SearchBar into search-root between the toolbar and #body and SidePanel into contents-root inside #body beside the stage. Those placements match the legacy markup roots that the Frame layout and non-React engines target by id and position. Moving the portals into the natural Preact tree breaks that layout and ordering contract.

Governs: `plugins/maibuk-reader/frame/app.tsx`

### The Shelf portals into shelf-root above the reading surface

In plugins/maibuk-reader/frame/app.tsx, App portals the Shelf into shelf-root, which sits inside #body above the reading surface. That placement matches the shell markup where the Shelf fills #body before the viewer. Moving the Shelf portal elsewhere breaks the shell layout the styles and document view expect.

Governs: `plugins/maibuk-reader/frame/app.tsx`

### The message area and password prompt portal into viewer beside the stage

In plugins/maibuk-reader/frame/app.tsx, App portals MessageArea and PasswordPrompt into #viewer beside the stage that entry.ts draws. Portals keep both surfaces in that same place and order in the viewer subtree. Moving them out of #viewer separates them from the stage layout and the order the legacy wiring establishes.

Governs: `plugins/maibuk-reader/frame/app.tsx`

### Page turns are announced in a live region whether or not the status bar shows

In plugins/maibuk-reader/frame/app.tsx, App renders span#page-indicator with aria-live polite outside the StatusBar portal. Page turns are announced there whether or not the status bar shows, so visibility of the status bar does not control assistive announcements. Tying the live region to the status bar silences page turn announcements when the bar is hidden.

Governs: `plugins/maibuk-reader/frame/app.tsx`

### The Frame archive factory owns its entry table and object URLs and imports only Frame-local modules

In plugins/maibuk-reader/frame/archive.ts, createArchive closes over the entry table and the object URLs it owns, so reset and revoke reach the same state entry.ts uses through the protocol client. Archive requests travel over protocol.ts instead of module-level functions. Like the rest of frame/, the file inlines into one classic script and may import only Frame-local modules (types.ts and protocol.ts). Giving the factory external module state or non-local imports breaks the single archive entry.ts composes and the classic script bundle.

Governs: `plugins/maibuk-reader/frame/archive.ts`

### The Frame refuses an FB2 Document larger than 20 MiB as too large

In plugins/maibuk-reader/frame/archive.ts, FB2_MAX_BYTES is 20 * 1024 * 1024 and caps the largest FB2 the Frame reads whole. entry.ts and covers.ts refuse a larger file with the too-large DocumentError instead of reading it whole. Raising or removing the cap admits an unbounded whole-file read into the Frame.

Governs: `plugins/maibuk-reader/frame/archive.ts`

### The Frame captures ReaderSanitizer from sanitizer.js before its script runs

In plugins/maibuk-reader/frame/archive.ts, the sanitizer constant reads globalThis.ReaderSanitizer as ArchiveSanitizer. sanitizer.js defines that global before the Frame script runs, and the ArchiveLoader media types call sanitizer.mediaTypeFor. Reversing the load order leaves the captured global undefined when the EPUB loader runs.

Governs: `plugins/maibuk-reader/frame/archive.ts`

### ArchiveLoader matches the loader shape the foliate EPUB parser expects over the Worker archive

In plugins/maibuk-reader/frame/archive.ts, ArchiveLoader exposes loadText, loadBlob, and getSize for the foliate EPUB parser. createArchive backs those methods with bytes and text from the Worker archive through the protocol client and with the sanitizer media type lookup. Changing the shape breaks foliate EPUB loading, and backing it outside the Worker archive breaks the Frame archive the protocol client owns.

Governs: `plugins/maibuk-reader/frame/archive.ts`

### The Frame inflates archive entries itself because the Worker hands them over stored

In plugins/maibuk-reader/frame/archive.ts, inflateEntry inflates raw deflate bytes with DecompressionStream. The Worker hands entries over as stored so a large image never holds the Worker past the host heartbeat, and the Frame inflates them in inflateEntry. Inflating in the Worker risks the heartbeat on large entries, and handing deflated entries to the Frame without inflating leaves unusable bytes.

Governs: `plugins/maibuk-reader/frame/archive.ts`

### rangedFile presents only size and slice to the vendored foliate MOBI parser

In plugins/maibuk-reader/frame/archive.ts, the rangedFile factory returns a File-like object whose slice reads byte ranges through requestBytes. The vendored foliate MOBI parser reads only size and slice and never name, and entry.ts plus covers.ts share rangedFile for the open Document and cover jobs. Presenting a real File or reading whole ranges in the Frame would break the parser contract and defeat ranged reads through the Worker.

Governs: `plugins/maibuk-reader/frame/archive.ts`

### The editable CodeBlock paints tokens under a transparent textarea so the browser owns text input

In plugins/maibuk-reader/frame/code-block.tsx, CodeBlock draws highlighted lines only to paint and lays a transparent textarea exactly over the drawn tokens when editable. Typing, selection, caret, and screen reader behavior stay the browser's own textarea behavior, while Custom Style editing and read-only Code view share the same drawn lines. Replacing the overlay with a content editable or custom input surface breaks native caret, selection, and assistive behavior.

Governs: `plugins/maibuk-reader/frame/code-block.tsx`

### The Comic engine owns the page list and cache and imports only Frame-local modules

In plugins/maibuk-reader/frame/comic.ts, createComic owns the page list and page URL cache that the Frame used to keep at module level, so load fills them, clearCache revokes URLs and empties the cache, and reset drops the list at the same points Document close uses. entry.ts supplies the archive, media type lookup, containers, view guards, and draw callbacks, so the engine knows nothing about the other views. Like the rest of frame/, the file inlines into one classic script and may import only Frame-local modules. Moving cache ownership to module state or reaching into other views breaks the close order and the bundle constraint.

Governs: `plugins/maibuk-reader/frame/comic.ts`

### A CBZ becomes a minimal pre-paginated Document with one section per image in reading order

In plugins/maibuk-reader/frame/comic.ts, ComicDocument is a minimal Document with metadata, sections, toc, resolveHref, and rendition layout pre-paginated. comicPages lists image entries sorted in natural reading order, and load creates one section per image in that order. Reordering sections or dropping the minimal Document shape breaks the Document contract the Frame draw code consumes.

Governs: `plugins/maibuk-reader/frame/comic.ts`

### The Contents engine in plugins/maibuk-reader/frame/contents.ts stays decoupled from entry.ts and imports only Frame-local modules

plugins/maibuk-reader/frame/contents.ts defines createContents over FrameContentsDeps accessors supplied by entry.ts, so the engine knows nothing about the toolbar or views beyond where a destination lands. A PDF outline resolves through getDestination and getPageIndex, while other formats use documentOutline over foliate TOC hrefs that the Document resolves to a section. The file is inlined into one classic script with the rest of frame/, so it may import only Frame-local modules and imports none. Adding an external import or toolbar coupling breaks that inlining and the engine boundary.

Governs: `plugins/maibuk-reader/frame/contents.ts`

### chapters() in plugins/maibuk-reader/frame/contents.ts returns sorted chapter starts from the top level or lone wrapper children and drops unresolved entries

FrameContents.chapters in plugins/maibuk-reader/frame/contents.ts uses the outline top level, or the children of a lone top-level entry when that entry has more than one child, and resolves each entry to a Page view page index or a Flowing view section index. It sorts the resolved starts and drops entries that resolve nowhere. Removing the lone entry unwrapping breaks chapter starts for outlines wrapped in one top level entry, and keeping unresolved entries breaks callers that expect real page or section indexes.

Governs: `plugins/maibuk-reader/frame/contents.ts`

### documentOutline in plugins/maibuk-reader/frame/contents.ts normalizes foliate TOC entries into OutlineItem values

documentOutline in plugins/maibuk-reader/frame/contents.ts maps each foliate TOC label to an OutlineItem title, using an empty string when label is not a string, and maps href to dest. It reads nested entries from subitems and falls back to items when subitems is absent. Assuming only subitems or only string labels breaks outlines from foliate formats that use items or untyped TOC data.

Governs: `plugins/maibuk-reader/frame/contents.ts`

### createContents in plugins/maibuk-reader/frame/contents.ts builds the outline tree once per open with one focusable tree item

createContents in plugins/maibuk-reader/frame/contents.ts builds the tree once per show and keeps roving tabindex so one tree item is focusable at a time. It resolves an activated entry destination through the pdf.js or foliate accessors in FrameContentsDeps. Making every item a tab stop or rebuilding focus state on each key press breaks the tree keyboard navigation pattern.

Governs: `plugins/maibuk-reader/frame/contents.ts`

### Cover jobs in plugins/maibuk-reader/frame/covers.ts run one at a time in the Shelf Frame and answer by documentId

plugins/maibuk-reader/frame/covers.ts runs one cover job at a time in the Shelf Frame, opens the job Document with pdf.js or foliate parsers, draws through createMeta in meta.ts, and answers the Worker with cover. Every read carries the job documentId so the Worker answers from that Document File Grant rather than the open Document grant. Any failure answers with no cover so the Shelf row keeps its generated cover, and a later job or open cancels the running job so it answers nothing. Dropping documentId or letting jobs overlap reads the wrong grant or answers for a superseded job.

Governs: `plugins/maibuk-reader/frame/covers.ts`

### FrameCovers in plugins/maibuk-reader/frame/covers.ts runs cover jobs one at a time

FrameCovers in plugins/maibuk-reader/frame/covers.ts defines run and cancel for a Shelf Frame that runs one cover job at a time. A new run cancels the job still running, and a cancelled job answers nothing. Overlapping jobs break the generation check that suppresses superseded answers.

Governs: `plugins/maibuk-reader/frame/covers.ts`

### close in plugins/maibuk-reader/frame/covers.ts ignores a throwing destroy call

close in plugins/maibuk-reader/frame/covers.ts calls destroy on a Document, task, or worker a cover job opened and ignores a close that throws. Cleanup runs during cancellation and release, where a throwing destroy must not replace the cover result or stop the remaining cleanup. Propagating the error breaks cancellation and release paths.

Governs: `plugins/maibuk-reader/frame/covers.ts`

### createCovers in plugins/maibuk-reader/frame/covers.ts runs jobs one at a time and cancels the previous job

createCovers in plugins/maibuk-reader/frame/covers.ts serializes cover jobs through a generation counter. Each run cancels the prior job and the isCurrent check suppresses answers from superseded jobs. Running jobs in parallel or removing the generation check lets a stale job answer for the current Document.

Governs: `plugins/maibuk-reader/frame/covers.ts`

### createCovers in plugins/maibuk-reader/frame/covers.ts imports each engine once because blob module evaluation leaks

createCovers in plugins/maibuk-reader/frame/covers.ts caches pdfjsModule and foliateModule promises instead of importing on every job. Each import evaluates a module from a new blob URL and an evaluated module is never freed. Importing per job leaks one evaluated engine module per job in the Frame.

Governs: `plugins/maibuk-reader/frame/covers.ts`

### metaFor in plugins/maibuk-reader/frame/covers.ts builds a metadata engine over the job Document for parity with an open Document

metaFor in plugins/maibuk-reader/frame/covers.ts creates a metadata engine through createMeta in meta.ts over one job Document, with a no-op post and isPageMode false. The same metadata engine draws covers for open Documents, so a job cover draws as an open Document cover does. Duplicating cover drawing in covers.ts makes Shelf covers diverge from open Document covers.

Governs: `plugins/maibuk-reader/frame/covers.ts`

### The transport catch in pdfCover in plugins/maibuk-reader/frame/covers.ts lets a refused range fail the render

pdfCover in plugins/maibuk-reader/frame/covers.ts installs requestDataRange on PDFDataRangeTransport and catches a refused requestBytes range without supplying bytes. A refused range fails the render, so the job answers with no cover under the covers.ts failure rule. Inventing bytes or treating the refusal as empty data corrupts the PDF render.

Governs: `plugins/maibuk-reader/frame/covers.ts`

### pdfCover in plugins/maibuk-reader/frame/covers.ts closes a password protected PDF task without asking for a password

pdfCover in plugins/maibuk-reader/frame/covers.ts sets task.onPassword to close the pdf.js task for a password protected PDF. A background Shelf cover job has no reader present to ask, so the Document keeps its generated cover. Prompting or leaving the task open hangs the one-at-a-time cover queue.

Governs: `plugins/maibuk-reader/frame/covers.ts`

### CustomStyle in plugins/maibuk-reader/frame/custom-style.tsx draws a non-modal wide panel so the page stays a live preview

plugins/maibuk-reader/frame/custom-style.tsx defines CustomStyle for All Documents and This Document scopes. Wide draws a 600px panel at the Frame right with no scrim so the page beside it is the live preview, while Narrow draws a full-height sheet. Code view reuses that shape. entry.ts owns the text, its scope, and storing it. Adding a scrim or modal in Wide covers the preview the author is styling against.

Governs: `plugins/maibuk-reader/frame/custom-style.tsx`, `plugins/maibuk-reader/frame/code-view.tsx`

### CustomStyle in plugins/maibuk-reader/frame/custom-style.tsx sends Esc from the editor to Done instead of closing

CustomStyle in plugins/maibuk-reader/frame/custom-style.tsx handles Esc through useLayer so Esc while the editor input is active moves focus to the Done button and keeps every character in the editor. Esc anywhere else closes the layer. Closing on Esc from the editor removes the step that keeps the author in the editor before confirming with Done.

Governs: `plugins/maibuk-reader/frame/custom-style.tsx`

### The Reader Frame ships as one classic script and imports no Worker-side module

In plugins/maibuk-reader/frame/entry.ts, the frame/ folder is bundled by scripts/build-plugin.ts into one classic script at assets/ui/reader.js because a relative import cannot resolve in the Frame opaque origin. Nothing under frame/ imports a Worker-side file, so the Frame declares the wire shapes it needs in types.ts and protocol.ts, mirroring frame-protocol.ts. The Frame receives pdf.js, foliate parsers, and DOMPurify as blob: sources on the open message and answers byte requests through the protocol client. Reversing this boundary breaks loading in the opaque origin or pulls Worker-only code into the Frame.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### The Frame adopts the Preact-drawn surfaces before any Document opens

In plugins/maibuk-reader/frame/entry.ts, adoptSurfaces runs when the Preact app mounts, before any Document opens, and stores the search bar and Contents elements in the variables the non-React engines read. Adopting them lazily at open time leaves those engines with null accessors until adoption runs. Moving adoption into the open path also risks binding the search bar after the first Document has been drawn.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### The Preact app owns the Contents toggle aria-expanded state and post-close focus

In plugins/maibuk-reader/frame/entry.ts, createContents receives button as a function returning null, so the Contents engine never writes the toolbar toggle aria-expanded state or restores its focus. The Preact app owns both because it draws the toolbar. Wiring the engine to the real button makes two owners fight over the same aria state and focus target.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### The Preact app owns the Find toggle post-close focus

In plugins/maibuk-reader/frame/entry.ts, createFind receives toggle as a function returning null, so closing the search bar never focuses a DOM toggle from the engine. The Preact app owns that focus because it draws the toolbar. Wiring the engine to the real toggle gives the toggle two focus owners on close.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### Back returns focus to the Shelf row that opened the Document, then clears that row

In plugins/maibuk-reader/frame/entry.ts, shelfOpenDocumentId holds the Shelf row whose Document was last asked to open, and the Shelf view hands it to the bridge as the focus target on Back. The Frame clears it when the Shelf open arrives and drops it when the refreshed Shelf no longer carries that row. Keeping a stale value sends focus to the wrong row or to a row that is gone.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### Reading Commands do nothing while the Shelf is the view, and backToShelf stays out of the set

In plugins/maibuk-reader/frame/entry.ts, READING_COMMANDS holds Commands that act on an open Document, and the Shelf now lives in the same page, so the host can send one while nothing is open. Each is a no-op then, matching the hidden reading toolbar. backToShelf stays out because on the Shelf it only asks for the Shelf again.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### The surfaces observer derives toolbar chrome from the engines hidden state

In plugins/maibuk-reader/frame/entry.ts, the engines toggle the hidden property of the Contents panel and search bar themselves, and surfacesObserver turns that DOM state into the chrome the Preact app draws. Tracking open state in entry variables instead desynchronizes aria-expanded and bar visibility when a close comes from Escape or the tree rather than from the app. The observer keeps one source of truth for every close path.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### applyReadingTheme writes the Reading Theme synchronously before first paint

In plugins/maibuk-reader/frame/entry.ts, applyReadingTheme puts the shown Reading Theme on the document root synchronously, so a Document first paint already uses it. The Shelf has no Reading Theme and keeps the host Light or Dark appearance instead. Deferring the write flashes the page in the wrong theme on open.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### Back focus for the opening Shelf row lands when the refreshed Shelf draws

In plugins/maibuk-reader/frame/entry.ts, handleOpen stores shelfOpenDocumentId in the bridge with setFocusDocumentId while the Shelf is still loading and before its rows exist. The Shelf component focuses that row once the refreshed state draws it. Focusing immediately at Back time loses the target because no row is in the DOM yet.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### A page turn clears the selection menu with the text it pointed at

In plugins/maibuk-reader/frame/entry.ts, updateIndicator clears selectionMenu and selected on every page turn. The menu anchors to the stretch on the page being left, so keeping it draws the menu over text that is no longer shown and lets an action act on the wrong stretch. Removing the cleanup leaves a live menu pointing at a departed page.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### destroyDocument tolerates an already destroyed foliate Document

In plugins/maibuk-reader/frame/entry.ts, destroyDocument catches errors from currentDocument.destroy() and continues teardown. A Document that is already gone throws on destroy, and propagating that error would skip the archive, comic, position, and pdf.js cleanup below it. The catch treats already destroyed as the goal state of teardown.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### A pdf.js load timeout stays retryable instead of marking the Document damaged

In plugins/maibuk-reader/frame/entry.ts, failDocument maps LoadTimeoutError to the timeout code and message. A slow provider is transient and is not a damaged file, so the Worker leaves the Shelf row openable and the author can try again. Mapping the timeout to a corrupt error marks a sound file as unreadable.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### onPasswordSubmit retries the pdf.js engine when no password request is waiting

In plugins/maibuk-reader/frame/entry.ts, onPasswordSubmit hands the submitted password to the waiting passwordResolver when one exists and otherwise calls pdf.retry. The password form can be shown outside a load, with no resolver pending, and dropping that submit loses the password the author just typed. Removing the fallback strands that submit with no engine receiving it.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### A host Shelf Command forwards only while the Shelf is the view

In plugins/maibuk-reader/frame/entry.ts, the locateDocument and removeFromShelf cases forward a host Command with the selected Shelf row id and return unless the Shelf is the view. A host Command here acts on that selected row, never on the open Document. Forwarding while reading targets the wrong item, and substituting the open Document id locates or removes the file being read.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### View Import Report asks only while a finished Import has a report

In runCommand in plugins/maibuk-reader/frame/entry.ts, viewImportReport calls bridge.requestImportReport only when chrome.importState.status is done. The Shelf has no report to show while an Import is running or after one fails, so a request then would open a report the Shelf cannot fill. Asking unconditionally shows the author an empty report.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### The Frame intercepts Ctrl or Cmd+F so the browser find bar stays shut

In plugins/maibuk-reader/frame/entry.ts, onKeyDown handles Ctrl or Cmd+F as the Find in Document Command and prevents the browser default. Focus inside the Frame would otherwise open the browser find bar over the reading surface. On the Shelf the same keys run the Shelf search Command instead of the in-Document find.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### The Shelf grid and its layers own every key while the Shelf is the view

In plugins/maibuk-reader/frame/entry.ts, onKeyDown returns before all reading key handling whenever the view is the Shelf. The Shelf grid and its layers own those keys, Escape included, so Frame handling would close bars or leave full screen instead of the open Shelf layer. Handling any of them in the Frame while the Shelf shows steals the key from its owner.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### Escape closes only the top layer and never leaves the Document

In plugins/maibuk-reader/frame/entry.ts, onKeyDown gives Escape to the top layer only: kit menus and sheets take it first in the capture phase, then the bars hide, then full screen leaves. Escape never leaves the Document, which Back owns. Letting Escape fall through to the Document exit or to several layers at once closes more than the top layer in one press.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### Controls inside an open sheet or dialog keep Space and arrow keys from the page

In plugins/maibuk-reader/frame/entry.ts, onKeyDown returns before page keys when the target sits in a role dialog. A switch inside the sheet toggles on Space and a range moves on the arrows there, and the page handler must never take those presses. Intercepting them turns pages or moves the scrubber while the author operates the control.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### Hover shows the reading bars on Wide and never hides them

In plugins/maibuk-reader/frame/entry.ts, onPointerMove shows the bars when a Wide mouse nears the top or bottom edge and does nothing when the mouse leaves. The author dismisses the bars, so a panel or the search bar opened from a bar keeps its bar under the mouse. Toggling on hover removes the bar from under an open panel or search field.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### A PDF-only Frame runs without the sanitizer script

In plugins/maibuk-reader/frame/entry.ts, publishReading reads customStyleReport through sanitizer only when the sanitizer global exists and otherwise reports an empty style. A PDF-only Frame never loads the sanitizer script, so the global is absent there by construction. Assuming the global always exists breaks Custom Style reporting in PDF-only Frames.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### Switching the text settings scope to This Document copies the defaults into an override

In plugins/maibuk-reader/frame/entry.ts, setTextScope gives the Document its own copy of the defaults as its override when the sheet switches to This Document, and All Documents edits the defaults while a Document with an override keeps reading in it. Copying at switch time freezes the starting point for per-Document choices. Aliasing the defaults instead makes later default edits change a Document that already chose its own settings.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### Stretch text holds the selected text with whitespace collapsed for Highlights

In plugins/maibuk-reader/frame/entry.ts, the Stretch interface keeps text as the selected text with white space collapsed, which is the form a Highlight quotes. Highlight stores and redraws from character offsets plus this quoted form. Keeping newlines and runs of space in text changes what a Highlight quotes and breaks its match against the stored stretch.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### Stretch raw holds the selected text exactly as selected for Copy

In plugins/maibuk-reader/frame/entry.ts, the Stretch interface keeps raw as the text exactly as selected, separately from the collapsed text field. Copy posts the as-selected form. Replacing raw with the collapsed text loses the author selected spacing and line breaks on copy.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### selectionInPage reads the Flowing selection through getComposedRanges

In plugins/maibuk-reader/frame/entry.ts, selectionInPage reads the selection inside the Flowing view shadow root through getComposedRanges, with Chromium ShadowRoot.getSelection as the older path. A document selection reaches into a shadow root only through those APIs. Using document.getSelection alone returns a selection outside the shadow tree and finds no text in the Flowing view.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### Safari 17 takes shadow roots as getComposedRanges arguments

In plugins/maibuk-reader/frame/entry.ts, selectionInPage falls back to passing the shadow root as an argument when the options-object getComposedRanges call throws. Safari 17 takes the shadow roots as arguments instead of an options object. Dropping the fallback returns no selection for text selected in the Flowing view on Safari 17.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### currentFindRange gives keyboard authors a selection through the Find match

In plugins/maibuk-reader/frame/entry.ts, currentFindRange returns the Find current match as a Range, so Ctrl+F, the search words, Enter, and Shift+F10 open the selection menu over that match from the keyboard. A keyboard-only author has no pointer selection to act on. Removing the Find range path leaves keyboard selection of page text impossible through Find.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### PDF Highlights anchor by page index and text-layer character offsets

In plugins/maibuk-reader/frame/entry.ts, pdfPageOf locates the PDF page and text layer for a selection node, and a PDF Highlight anchors by that page index and character offsets into the layer text. pdf.js lays the text layer out the same at any scale, so the offsets survive zoom. Anchoring by screen coordinates instead moves Highlights when the page zoom changes.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### takeSelection acts on the menu snapshot and clears the live selection

In plugins/maibuk-reader/frame/entry.ts, takeSelection returns the stretch the selection menu opened over, or the live selection when a Command runs from the palette, then closes the menu and clears the selection. Clearing lets the new Highlight show instead of staying under the native selection paint. Acting on the live selection alone misses the menu stretch, and leaving the selection in place covers the Highlight just drawn.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### Revert restores the Custom Style snapshot from editor open or scope change

In plugins/maibuk-reader/frame/entry.ts, customStyleOpened snapshots the Custom Style when the editor opens and again when the edited scope changes, and Revert reapplies that snapshot. Refreshing the snapshot on every keystroke makes Revert restore the edited style itself. Keeping only the open-time snapshot restores the wrong scope style after a scope switch.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### leave posts closed so the Worker releases its pdf.js core

In plugins/maibuk-reader/frame/entry.ts, leave posts kind closed after destroying the Document when the Frame is gone without a Back. The Worker holds the pdf.js core for the Frame and releases it on that message. Omitting the post leaks the Worker-side core for a Document the Frame no longer shows.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### A fresh Shelf state clears its removal confirmation and any focus row it no longer has

In plugins/maibuk-reader/frame/entry.ts, protocol.onShelf clears the Shelf removal confirmation and clears the focus Document id when the refreshed entries no longer carry it. A confirmation raised against the previous Shelf state no longer names the row it meant, and a gone row cannot take the focus Back asked for. Keeping either value acts on the wrong row or focuses a row that is gone.

Governs: `plugins/maibuk-reader/frame/entry.ts`

### Find counts non-overlapping case-insensitive matches in a Frame-local classic script

In plugins/maibuk-reader/frame/find.ts, a match is one case-insensitive occurrence counted one after another, so overlapping occurrences do not count and no whole-word or accent rule applies. The Page view stores one match per page with its occurrence count, and the Flowing view stores the section and character offset counted over the same text nodes the highlighter walks. Like the rest of frame/, this module is inlined into one classic script and may import only Frame-local modules, while entry.ts supplies the bar elements, view state, and navigation. Changing the counting or text-node set desyncs stepping and offsets, and importing Worker-side code breaks the classic script in the opaque-origin Frame.

Governs: `plugins/maibuk-reader/frame/find.ts`

### Join the same text nodes the Flowing view pages by when searching

In runFlowSearch in plugins/maibuk-reader/frame/find.ts, the searched text is built from deps.textNodes(body). That is the same non-empty node set the Flowing view pages by, so a foliate match offset still names the same character when pageForCharOffset computes the page. Searching a differently joined text shifts offsets and lands hits on the wrong page or character.

Governs: `plugins/maibuk-reader/frame/find.ts`

### Count Flowing match offsets over the text nodes highlightFlow walks

In currentFlowOffset in plugins/maibuk-reader/frame/find.ts, match offsets count the same text nodes highlightFlow walks. Keeping that mirror lets highlightFlow compare base plus index against the current match offset to flag the is-current mark. Counting by a different node set flags the wrong occurrence.

Governs: `plugins/maibuk-reader/frame/find.ts`

### Let the current mark column, not the character estimate, choose the Flowing page

In revealFlowHit in plugins/maibuk-reader/frame/find.ts, pageForCharOffset estimates the page by character count, which images and headings skew. The mark's own column in the laid-out columns therefore decides the page, and columns are measured only when there is layout to measure. Trusting the estimate alone turns Find hits to the wrong Flowing page.

Governs: `plugins/maibuk-reader/frame/find.ts`

### Start highlightFlow offsets at the same section count the search uses

In highlightFlow in plugins/maibuk-reader/frame/find.ts, base is the section offset where each node starts, using the same count the search match offsets use. That shared count lets base plus index identify the current match. A different base flags the wrong hit as current.

Governs: `plugins/maibuk-reader/frame/find.ts`

### Draw one sanitized section in a shadow root paged by CSS columns in a Frame-local classic script

In plugins/maibuk-reader/frame/flow.ts, createFlow draws one sanitized section inside a shadow root, pages its text into CSS columns, and reports CFI and character-offset positions for Reading Position and Find. entry.ts supplies the containers, archive, sanitizer, live settings, view guards, and callbacks, so the engine knows nothing about the toolbar or the other views. Like the rest of frame/, this module is inlined into one classic script and may import only Frame-local modules. Breaking the seam or importing Worker-side code breaks the opaque-origin Frame build and couples the engine to the toolbar.

Governs: `plugins/maibuk-reader/frame/flow.ts`

### Load sanitizer.js before the Frame script that reads its global

FlowSanitizer in plugins/maibuk-reader/frame/flow.ts describes the sanitizer that sanitizer.js defines before the Frame script runs. The Frame reads that global at startup when entry.ts wires the flow dependencies. Loading the Frame script first leaves the sanitizer undefined, so section sanitizing and rewriting are unavailable.

Governs: `plugins/maibuk-reader/frame/flow.ts`

### Keep the parsed Document alive for CFIs after the shadow copy is highlighted

In renderSection in plugins/maibuk-reader/frame/flow.ts, the parsed Document stays alive after its body is cloned into a shadow root. CFIs and ranges are computed from the parsed Document after the shadow copy has been highlighted by Find or Highlights. Dropping the parsed Document breaks Reading Position computation on highlighted sections.

Governs: `plugins/maibuk-reader/frame/flow.ts`

### Capture the viewport meta before DOMPurify sanitizes the section

In renderSection in plugins/maibuk-reader/frame/flow.ts, fixedViewport reads the viewport meta before deps.sanitizer.sanitizeDocument runs. DOMPurify removes meta along with every other element that can restyle the Frame, so reading it afterwards loses the fixed-layout width and height. The section would then draw at document defaults instead of its declared size.

Governs: `plugins/maibuk-reader/frame/flow.ts`

### Insert Custom Style before the book styles in the shadow root

In renderSection in plugins/maibuk-reader/frame/flow.ts, the Custom Style element is appended before the cloned book styles. Its cascade layer is then declared first, which is the strongest place for its important declarations. Reversing the order lets book styles override the author's Custom Style.

Governs: `plugins/maibuk-reader/frame/flow.ts`

### Mark cloned publisher styles for Code view readback

In renderSection in plugins/maibuk-reader/frame/flow.ts, each cloned publisher style gets dataset.publisher. codeSource reads those styles back by that mark from the shadow root to show the book styles as displayed. Removing the mark leaves Code view with no displayed styles.

Governs: `plugins/maibuk-reader/frame/flow.ts`

### End a stale section load quietly instead of as an unhandled rejection

In loadFlowSection in plugins/maibuk-reader/frame/flow.ts, closing the Document aborts its reads while a load nobody waits for any more may still be pending. The catch returns quietly when the load is stale rather than surfacing an unhandled rejection. Rethrowing stale failures reports errors for Documents the author already left.

Governs: `plugins/maibuk-reader/frame/flow.ts`

### Attach the section host to the document before measuring columns

In loadFlowSection in plugins/maibuk-reader/frame/flow.ts, the host must be in the rendered document before the columns are measured, so stage.append(rendered.host) precedes flowPageCount. An element outside the document has no layout, so scrollWidth is 0. Measuring detached would make every section look like a single page.

Governs: `plugins/maibuk-reader/frame/flow.ts`

### A saved Reading Position CFI that no longer resolves opens the first section

In flowStart in plugins/maibuk-reader/frame/flow.ts, a throwing owner.resolveCFI is caught and the open falls through to the saved section index or to the first section. A stored Reading Position can name a CFI an edited or repaginated Document no longer carries, so failing the open there would leave the author with no page. Dropping the fallback turns a stale bookmark into an open failure.

Governs: `plugins/maibuk-reader/frame/flow.ts`

### A Format jump or repagination whose CFI no longer resolves keeps the current section and page

In goToFlowSection, loadFlowSection, and repaginateFlow in plugins/maibuk-reader/frame/flow.ts, a throwing anchor or owner.resolveCFI leaves the page the caller gave in place: loadFlowSection keeps targetPage, goToFlowSection keeps the drawn page, and repaginateFlow keeps the section index and page it was called with. A repaginated or edited Document can stop resolving a CFI that was valid a moment before. Failing the jump or resetting to the first page would move the author away from the text they were reading.

Governs: `plugins/maibuk-reader/frame/flow.ts`

### Read Code view file markup from archive bytes not the sanitized copy

In codeSource in plugins/maibuk-reader/frame/flow.ts, As in file reads the archive's own bytes again, so it is never the sanitized copy, while As displayed reads back what the shadow root holds. Showing the sanitized copy as the file would misrepresent the Document in Code view.

Governs: `plugins/maibuk-reader/frame/flow.ts`

### Fall back to the Publisher font when an imported font is gone

In plugins/maibuk-reader/frame/font-picker.tsx, FontPicker draws the page of the text settings sheet while entry.ts owns the font list, the import, and the bytes. Imported fonts stay on this device through their File Grants, and a Document set to an imported font that is gone reads in the Publisher font. Drawing without that fallback leaves the page in a font the device no longer has.

Governs: `plugins/maibuk-reader/frame/font-picker.tsx`

### Serve bundled fonts as blob URLs with no network request

In plugins/maibuk-reader/frame/fonts.ts, bundled fonts are @font-face rules in assets/ui/fonts.css whose files the host shim hands the Frame as blob URLs, so they load with no network request. An imported font's bytes come from the Worker through the font's File Grant and register as a FontFace under userFontFamily. Linking font files directly would need network access the sandboxed Frame does not have.

Governs: `plugins/maibuk-reader/frame/fonts.ts`

### Keep the bundled fonts array in picker order

BUNDLED_FONTS in plugins/maibuk-reader/frame/fonts.ts is listed in picker order, and FontPicker maps it in array order. Sorting or reordering the constant changes the order authors see in the Font picker. Each entry also carries the label key of its note.

Governs: `plugins/maibuk-reader/frame/fonts.ts`

### Return true from registerUserFont where the Frame has no FontFace

registerUserFont in plugins/maibuk-reader/frame/fonts.ts returns false when the bytes do not load as a font, and true where the Frame has no FontFace to register with. Environments without FontFace therefore do not report a usable imported font as failed. Returning false there breaks the fallback handling for those environments.

Governs: `plugins/maibuk-reader/frame/fonts.ts`

### Mirror the FrameRoot and host document-root signals in the gallery bootstrap

applyGalleryEnvironment in plugins/maibuk-reader/frame/gallery-entry.tsx writes the Frame's document-root signals for the dev-only gallery. FrameRoot publishes data-color-scheme, data-eink, and data-motion, while the host publishes the Reading Theme and the --maibuk tokens the Frame inherits. Omitting a channel makes the gallery draw unlike the production Frame.

Governs: `plugins/maibuk-reader/frame/gallery-entry.tsx`

### Restore Node globals around the esbuild bundle in jsdom tests

In plugins/maibuk-reader/frame/gallery.test.tsx, the production proof bundles frame/entry.ts with the same transform and production define scripts/build-plugin.ts uses. jsdom swaps Uint8Array, TextEncoder, and TextDecoder for its own realm, which trips esbuild's startup invariant, so bundleFrame puts Node's back for the call and restores them immediately after. Without the restore the in-memory production bundle does not build under jsdom.

Governs: `plugins/maibuk-reader/frame/gallery.test.tsx`

### Keep the gallery outside the Frame entry graph and assets so production never bundles it

In plugins/maibuk-reader/frame/gallery.tsx, the Reader component gallery is deliberately outside the Frame entry's import graph and outside assets/, so scripts/build-plugin.ts never bundles or copies it. gallery.test.tsx proves that exclusion with an in-memory production bundle. Moving the gallery into the entry graph or assets ships dev-only screenshot code in the production Frame.

Governs: `plugins/maibuk-reader/frame/gallery.tsx`

### Keep the gallery marker string searchable by the production exclusion test

GALLERY_MARKER in plugins/maibuk-reader/frame/gallery.tsx is drawn as the gallery heading and searched for in the bundled production Frame output by gallery.test.tsx. The marker string is the test's evidence that gallery code stayed out of the bundle. Removing it makes that exclusion proof vacuous.

Governs: `plugins/maibuk-reader/frame/gallery.tsx`

### The selection menu ceiling sits below the Find bar or top bar when either shows

SelectionMenuState.ceiling in plugins/maibuk-reader/frame/highlight-ui.tsx is the highest edge the selection menu may reach, set below the Find bar or the top bar when shown. SelectionMenu in the same file places the menu below its ceiling instead of above the selection when space is short. Raising the ceiling over a bar lets the menu cover that bar.

Governs: `plugins/maibuk-reader/frame/highlight-ui.tsx`

### MENU_HEIGHT matches the selection menu height as drawn

MENU_HEIGHT in plugins/maibuk-reader/frame/highlight-ui.tsx is 112 because the drawn menu holds a swatch row and an action row. SelectionMenu uses the constant to place the floating menu above the selection. Changing the drawn rows without the constant misplaces the menu by the height difference.

Governs: `plugins/maibuk-reader/frame/highlight-ui.tsx`

### Syntax highlighting uses a small tokenizer instead of a highlighting library

highlightCss and highlightHtml in plugins/maibuk-reader/frame/highlight.ts use a small tokenizer because CodeBlock draws only five token classes and highlights the author Custom Style or one Code view section. The smallest maintained highlighters carry grammars, themes, and an editing layer this Frame never draws. Replacing the tokenizer with a library adds bundle code for unused grammars and themes.

Governs: `plugins/maibuk-reader/frame/highlight.ts`

### Grouping at-rules hold rules while other blocks hold declarations

GROUPING in plugins/maibuk-reader/frame/highlight.ts matches grouping at-rules such as media, supports, layer, container, scope, document, and keyframes. highlightCss treats a block after a grouping at-rule prelude as holding rules rather than declarations, so selectors inside it keep the selector token kind. Folding grouping at-rules into declaration blocks miscolors nested selectors as properties.

Governs: `plugins/maibuk-reader/frame/highlight.ts`

### toLines keeps an empty last line after a final newline

toLines in plugins/maibuk-reader/frame/highlight.ts cuts tokens into lines and flags runs and lines that a removed mark covers. A final newline leaves an empty last line, as an editor shows it, so the line model keeps a place for the caret after the newline. Dropping that empty line makes the shown lines diverge from the source ends.

Governs: `plugins/maibuk-reader/frame/highlight.ts`

### One Highlights grouping feeds the list, Markdown export, and Note in Document order

groupHighlights in plugins/maibuk-reader/frame/highlights-export.ts is the one grouping behind the side panel list, the Markdown file from highlightsMarkdown, and the Note from highlightsHtml. Groups follow Document order with each note after its quote. Giving an output its own grouping or order makes the list, file, and Note disagree.

Governs: `plugins/maibuk-reader/frame/highlights-export.ts`

### Highlights store character offsets counted over every text node in tree order

Highlight storage in plugins/maibuk-reader/frame/highlights.ts uses character offsets into a section text, counted over every text node in tree order as Range.toString counts them. That counting keeps a Highlight on the same words when font size, a text setting, or a Reading Theme changes. Counting only visible or styled text moves Highlights when presentation changes.

Governs: `plugins/maibuk-reader/frame/highlights.ts`

### E-ink Mode adds a per-color underline to Highlight marks without changing stored color

highlightStyle in plugins/maibuk-reader/frame/highlights.ts always carries the fill and, in E-ink Mode, adds the color underline style from tokens.css. The underline keeps five Highlights apart on a grayscale panel while the stored color never changes. Removing the underline makes the five colors indistinguishable on that panel.

Governs: `plugins/maibuk-reader/frame/highlights.ts`

### paintOne counts SVG and MathML text without wrapping it in marks

paintOne in plugins/maibuk-reader/frame/highlights.ts wraps covered text in mark elements inside the section shadow root and advances offsets over every text node. Text inside an SVG or MathML element counts toward offsets but receives no mark because a mark there would not draw. Wrapping that text puts invisible markup in foreign content and breaks the drawn Highlight.

Governs: `plugins/maibuk-reader/frame/highlights.ts`

### The Frame reads its test hooks once and keeps injected imports opaque

ReaderTestHooks and hooks in plugins/maibuk-reader/frame/hooks.ts form the Reader Frame test seam read from globalThis.__readerTestHooks once at startup, with production defining nothing. A Frame module may not import Worker-side code, so the Frame keeps its own typings and hands injected import results to their consumers without reading into them here. Reading the seam late or importing Worker types breaks the Frame bundle boundary and the test setup order.

Governs: `plugins/maibuk-reader/frame/hooks.ts`

### The test seam supplies a selection Range because jsdom keeps none inside a shadow root

ReaderTestHooks.selectionRange in plugins/maibuk-reader/frame/hooks.ts supplies the selected text Range in tests because jsdom keeps no selection inside a shadow root. Entry code falls back to the seam when it is present and uses the page selection otherwise. Removing the seam leaves Frame tests with no selection to highlight in a shadow root.

Governs: `plugins/maibuk-reader/frame/hooks.ts`

### Segmented gives the first option the tab stop when none is selected

SegmentedProps.value in plugins/maibuk-reader/frame/kit/controls.tsx accepts null for no chosen option, and Segmented then puts the first option on the group tab stop. Only the selected option holds the tab stop otherwise. Removing the fallback leaves the whole radio group unreachable by Tab before a first selection.

Governs: `plugins/maibuk-reader/frame/kit/controls.tsx`

### A removable Chip draws a separate remove button beside its label

Chip in plugins/maibuk-reader/frame/kit/controls.tsx draws a toggle as one native button with aria-pressed. A removable chip is a plain span with its own labelled x button, never a button inside a button. Nesting the remove button invalidates the toggle button content and breaks activation.

Governs: `plugins/maibuk-reader/frame/kit/controls.tsx`

### Cover colors and shadow live only in tokens.css

Cover in plugins/maibuk-reader/frame/kit/cover.tsx draws with kit.css tokens while its colors, spine shade, and two-part shadow come only from tokens.css. Centralizing those values lets E-ink Mode and reduced motion flatten the generated cover in one place. Stating cover colors in the component bypasses that flattening.

Governs: `plugins/maibuk-reader/frame/kit/cover.tsx`

### Generated covers cycle through the artboard eight tone pairs

TONE_COUNT in plugins/maibuk-reader/frame/kit/cover.tsx is eight because the artboard defines eight generated-cover tone pairs in tokens.css. Cover wraps tone numbers modulo TONE_COUNT. Raising the count past the defined pairs selects tone variables that do not exist.

Governs: `plugins/maibuk-reader/frame/kit/cover.tsx`

### The icon inventory follows the design sheet gallery order with one stroke correction

ICON_PATHS in plugins/maibuk-reader/frame/kit/icons.tsx follows the design sheet gallery order, with the four toolbar controls the gallery lacks drawn on the same 24 px grid at 20 px. The sheet allows 1.75 stroke with round caps and joins, and it corrects the gallery dots for more and moreV so the stroke stays 1.75 for every icon. Reordering the inventory or restyling the dots breaks gallery and cross-check parity.

Governs: `plugins/maibuk-reader/frame/kit/icons.tsx`

### IconName preserves the design sheet gallery order

IconName in plugins/maibuk-reader/frame/kit/icons.tsx is keyof ICON_PATHS, so its order is the design sheet gallery order held by ICON_PATHS. Screens and galleries rely on that order when they list every icon. Sorting or regrouping the keys changes the gallery presentation without changing any drawing.

Governs: `plugins/maibuk-reader/frame/kit/icons.tsx`

### ICON_NAMES lists the inventory in artboard order for galleries and cross-checks

ICON_NAMES in plugins/maibuk-reader/frame/kit/icons.tsx is Object.keys(ICON_PATHS) as IconName[], preserving artboard order. Galleries and cross-checks consume the list in that order. Deriving the list in another order makes those checks report false differences.

Governs: `plugins/maibuk-reader/frame/kit/icons.tsx`

### The focusable selector includes a details summary inside a layer

FOCUSABLE_SELECTOR in plugins/maibuk-reader/frame/kit/overlays.tsx includes details > summary:first-of-type because a details disclosure summary takes focus natively, as in the Import report Details. Leaving it out makes Tab from a focused summary read as outside the layer and jump back to the first control. The trap then breaks keyboard reading of disclosure content inside a modal layer.

Governs: `plugins/maibuk-reader/frame/kit/overlays.tsx`

### focusFirst takes Frame focus before focusing a control in Firefox

focusFirst in plugins/maibuk-reader/frame/kit/overlays.tsx calls window.focus when document.hasFocus is false before focusing the first control. Firefox ignores element focus while the Frame document is unfocused, which happens when a host palette Command opens the layer and the host still holds the keyboard. Omitting the step leaves focus outside the layer the author just opened.

Governs: `plugins/maibuk-reader/frame/kit/overlays.tsx`

### An outside press closes non-modal layers until it enters one or reaches a trigger or modal

handlePointerDown in plugins/maibuk-reader/frame/kit/overlays.tsx closes non-modal layers top down for a press outside them. The walk stops at the layer containing the press, at the layer whose trigger the press hit, and at a modal layer whose scrim closes it. Closing the trigger layer there reopens it on its own toggle click, and closing a parent loses a nested Menu press.

Governs: `plugins/maibuk-reader/frame/kit/overlays.tsx`

### useLayer marks a layer opened over a modal as nested and restores focus into its parent

useLayer in plugins/maibuk-reader/frame/kit/overlays.tsx registers the layer, focuses its first control, and returns focus on close to the element that held it at open. A non-modal layer that opens while a modal is on the stack is marked nested so it paints above that modal and its scrim, and focus restore lands in the parent control rather than the outer trigger. Leaving either behavior out strands a nested layer under the scrim or sends keyboard focus to the wrong screen.

Governs: `plugins/maibuk-reader/frame/kit/overlays.tsx`

### An inline Menu leaves position, Escape, and focus return to its container layer

MenuProps.inline in plugins/maibuk-reader/frame/kit/overlays.tsx draws Menu rows in place as the body of the Sheet or Popover holding them. That container is the layer and owns position, Escape, and focus return, so an inline Menu neither portals nor registers a layer. Registering its own layer nests a second Escape target inside the container layer.

Governs: `plugins/maibuk-reader/frame/kit/overlays.tsx`

### Menu slots sit outside roving focus and keep their own keys

MenuProps.slots in plugins/maibuk-reader/frame/kit/overlays.tsx draws content just before the row with the given id, outside roving focus. Tab reaches a slot field such as a text input, arrow keys skip it, and keys pressed inside it stay its own. Routing slot keys through Menu navigation makes typing in the field select or jump rows.

Governs: `plugins/maibuk-reader/frame/kit/overlays.tsx`

### Menu keys move from the last key target before Preact redraws

Menu in plugins/maibuk-reader/frame/kit/overlays.tsx keeps activeRef beside the active state because Preact batches renders. Keys dispatched before the Menu draws again move from the row the last key reached, not the row the last render drew. Reading only rendered state makes a fast second arrow key restart from the stale row.

Governs: `plugins/maibuk-reader/frame/kit/overlays.tsx`

### Menu first-row focus never undoes an author key move

The open effect in Menu in plugins/maibuk-reader/frame/kit/overlays.tsx guards first-row focus with keyed because Preact 11 defers effects through a timer. That focus can land after the author already moves with a key, and the guard stops it undoing the move that ran End then Enter on the first row in #950. Removing the guard returns focus to the first row after fast keyboard use.

Governs: `plugins/maibuk-reader/frame/kit/overlays.tsx`

### Look up prefers the first non-empty Document language tag, else the app language

lookUpLanguage in plugins/maibuk-reader/frame/look-up.tsx takes the Document metadata tag or list of tags and returns the first non-empty one with source document. It falls back to the app language with source app when the Document carries none. Preferring the app language or a later tag looks the word up in the wrong language.

Governs: `plugins/maibuk-reader/frame/look-up.tsx`

### cleanDefinition sanitizes the host definition again inside the Frame

cleanDefinition in plugins/maibuk-reader/frame/look-up.tsx sanitizes the host definition again in the Frame so nothing that runs, loads, or styles itself survives. It uses DOMPurify when the Frame loaded it, with script, style, frame, object, embed, form, link, and meta tags and the style attribute forbidden, else it strips the same things by hand. Trusting the host copy alone lets a changed host response inject active content into the sandboxed Frame.

Governs: `plugins/maibuk-reader/frame/look-up.tsx`

### wiktionaryPage mirrors the host base language Wiktionary page

wiktionaryPage in plugins/maibuk-reader/frame/look-up.tsx builds the word page on its base language Wiktionary subdomain, using en when the base is not two or three letters, matching the page the host lookup.openPage opens. Changing the base or fallback rule opens a different page from the host action for the same word.

Governs: `plugins/maibuk-reader/frame/look-up.tsx`

### Links inside a Look up definition stay text in the sandboxed Frame

onDefinitionClick in plugins/maibuk-reader/frame/look-up.tsx prevents the default on clicks inside a definition link. A link inside the definition navigates the sandboxed Frame, so the definition text stays readable in place. Leaving the click through replaces the Reader Frame content with the linked page.

Governs: `plugins/maibuk-reader/frame/look-up.tsx`

### The host opens the Wiktionary page because the sandboxed Frame cannot

The Wiktionary link handler in plugins/maibuk-reader/frame/look-up.tsx prevents the default anchor navigation and calls props.onOpenPage. The sandboxed Frame cannot open the external page, so the host opens the system browser. Letting the anchor navigate in the Frame fails to open the page for the author.

Governs: `plugins/maibuk-reader/frame/look-up.tsx`

### The Reader Frame caps a cover data URL at the largest size the Worker keeps

In plugins/maibuk-reader/frame/meta.ts, COVER_MAX_BYTES limits every JPEG cover data URL that createMeta posts in a meta message, and coverDataUrl and cover return null past it. The cap mirrors the largest cover the Worker keeps, so raising the Frame cap alone does not enlarge stored covers and only risks oversized messages. Lowering or removing it changes which Documents keep a cover on the Shelf.

Governs: `plugins/maibuk-reader/frame/meta.ts`

### A CBZ's first page is read from page names supplied in reading order

In plugins/maibuk-reader/frame/meta.ts, FrameMetaDeps.comicFiles supplies a CBZ page names in reading order and createMeta documentCover uses the first name as the cover image. The order is the natural reading order of the archive pages. Supplying names in any other order silently makes a later image the Document cover.

Governs: `plugins/maibuk-reader/frame/meta.ts`

### A page-mode Document reports its section count as its page count

In plugins/maibuk-reader/frame/meta.ts, FrameMetaDeps.isPageMode reports whether the open Document turns whole pages, and createMeta sendDocument then sets pageCount from the foliate section count. Whole pages make sections and pages the same count for PDF, fixed-layout, and comic Documents. Reporting that count for a Flowing Document would give the Shelf a section count dressed as a page count.

Governs: `plugins/maibuk-reader/frame/meta.ts`

### The Reader Frame posts Document metadata and cover once per open

In plugins/maibuk-reader/frame/meta.ts, the createMeta factory owns the metaSent flag, so send and sendDocument post a Document metadata and cover once per open and reset clears the flag for the next open. The Worker receives one meta message per open instead of one per draw or retry. Removing the flag would post duplicate meta messages for the same Document open.

Governs: `plugins/maibuk-reader/frame/meta.ts`

### The Reader Frame decodes a cover Blob through an img element where createImageBitmap is unavailable

In plugins/maibuk-reader/frame/meta.ts, loadImage decodes a cover Blob through an HTMLImageElement for coverDataUrl on platforms without createImageBitmap. createImageBitmap is the primary path in coverDataUrl and is absent on some platform engines. Using only createImageBitmap would leave those platforms with no cover for Documents that supply one.

Governs: `plugins/maibuk-reader/frame/meta.ts`

### The Reader Frame runs pdf.js core in a nested Worker with script evaluation, auto-fetch, and streaming disabled

In plugins/maibuk-reader/frame/pdf.ts, createPdf drives pdf.js over the transferred pdfPort into a nested PDFWorker and reads file bytes through a range transport that asks the Plugin Worker for chunks. loadDocument passes isEvalSupported false, disableAutoFetch true, and disableStream true, and covers.ts mirrors the same getDocument options. Enabling evaluation would let PDF content run script, and enabling auto-fetch or streaming would bypass the Worker range reads that are the Frame's only route to the file. Like the rest of frame/, pdf.ts is inlined into one classic script and may import only Frame-local modules, so an outside import breaks the Frame bundle.

Governs: `plugins/maibuk-reader/frame/pdf.ts`

### pdf.js loads a PDF in 64 KB range chunks so finding the last page does not read the whole file

In plugins/maibuk-reader/frame/pdf.ts, PDF_CHUNK_BYTES sets rangeChunkSize for getDocument in loadDocument to the pdf.js 64 KB default, while RANGE_CHUNK_BYTES caps each Worker range read at 1 MB. pdf.js finds the last page of a flat page tree by reading every top-level page, one chunk each, before the first page draws. At 1 MB a 50 MB scan read the whole file before showing anything (issue 1004), so enlarging this chunk reintroduces that first-page stall.

Governs: `plugins/maibuk-reader/frame/pdf.ts`

### A PDF load that never answers fails visibly after 30 seconds instead of hanging

In plugins/maibuk-reader/frame/pdf.ts, PDF_LOAD_TIMEOUT_MS bounds how long createPdf waits for pdf.js to answer an open. pdf.js core answers through a MessageHandler that calls Promise.try in a deferred LoopbackPort callback, and engines below the pdf.js floor (the polyfills cover only Chrome 138) have no Promise.try, so the call throws and the loading task promise never settles. The 30 second bound leaves a slow large Document on a low-end device room to answer while turning that permanent hang into a load error the author can act on.

Governs: `plugins/maibuk-reader/frame/pdf.ts`

### Aborting the pdf.js range transport rejects every byte read still in flight

In plugins/maibuk-reader/frame/pdf.ts, FramePdfDeps.abortReads is called from createPdf when pdf.js aborts its range transport, and the entry wiring delegates to protocol abortReads, which rejects every pending read. This mirrors pdf.js abort semantics for its transport. Leaving reads pending would strand pdf.js operations that are waiting on bytes from a transport that will never deliver them.

Governs: `plugins/maibuk-reader/frame/pdf.ts`

### Word counts for drawn PDF pages outlive the render cache entry for the page

In plugins/maibuk-reader/frame/pdf.ts, the pageWordCounts map in createPdf keeps words on each drawn page after pageCache drops the drawing. Reading Position reports the words on the page the previous report named, which is often already evicted by the time the next report is sent (issue 964). Storing the count only on the cached RenderedPage would lose it at eviction and understate what the author read.

Governs: `plugins/maibuk-reader/frame/pdf.ts`

### A refused Worker range read fails through the pdf.js page render instead of being reported at the transport

In plugins/maibuk-reader/frame/pdf.ts, createPdf requestDataRange catches a refused deps.requestBytes call without reporting it there. The refusal leaves the pdf.js page render to fail, and the Frame reports that render failure once through its load error path. Reporting the range failure at the transport as well would duplicate the author's error for one failed read.

Governs: `plugins/maibuk-reader/frame/pdf.ts`

### The PDF load deadline pauses while the password form is open and restarts on progress

In plugins/maibuk-reader/frame/pdf.ts, loadDocument in createPdf clears the load deadline timer in task.onPassword and rearms it in task.onProgress and after the author submits a password. A password request keeps the pdf.js loading task pending while the author types, so that wait is exempt from the deadline. Every progress report restarts the clock, so a slow but moving load is left alone and only an inactive one fails.

Governs: `plugins/maibuk-reader/frame/pdf.ts`

### A drawn PDF canvas stays in its page slot until the render cache drops it

In plugins/maibuk-reader/frame/pdf.ts, buildSlots in createPdf lays out one slot per page sized from the first page until each page renders, and a drawn canvas stays in its slot until evict drops it. WebKit can hand back a blank canvas when a detached canvas is shown again, so the Frame never detaches a canvas and reshows it. Moving canvases out of their slots on a redraw risks blank pages in WebKit.

Governs: `plugins/maibuk-reader/frame/pdf.ts`

### The pdf.js text layer carries the viewer scale variables Reader's lack of a pdfViewer page requires

In plugins/maibuk-reader/frame/pdf.ts, drawPage in createPdf sets scale factor and scale rounding variables on the textLayer div it creates. pdf.js sizes and places each text span from the scale its viewer sets on a pdfViewer page element, and Reader draws no such page. Without these variables on the layer, the text and the Highlights painted on it sit off the glyphs.

Governs: `plugins/maibuk-reader/frame/pdf.ts`

### PDF text runs join with no inserted space and lines break at hasEOL

In plugins/maibuk-reader/frame/pdf.ts, drawPage in createPdf counts words from pdf.js text items by joining item strings directly and inserting a line break only where an item hasEOL, and it records counts only while the draw generation is current. pdf.js gives spaces between words their own items and marks line ends with hasEOL. Inserting spaces between items would double count the spaces pdf.js already supplies and corrupt the page word count.

Governs: `plugins/maibuk-reader/frame/pdf.ts`

### A drawn PDF page keeps a bitmap copy because WebKit drops a shown then hidden canvas

In plugins/maibuk-reader/frame/pdf.ts, drawPage in createPdf stores a bitmap copy on each RenderedPage and repaint paints it back when the page shows again. WebKit drops a canvas's pixels once it has been shown and then hidden. Dropping the bitmap copy would leave reshown pages blank in WebKit even though the slot and text layer remain.

Governs: `plugins/maibuk-reader/frame/pdf.ts`

### Highlights are painted into a PDF text layer before Find marks

In plugins/maibuk-reader/frame/pdf.ts, drawPage in createPdf calls paintHighlights before paintPdfMatches for each drawn page. Find marks wrap the text inside Highlights when Highlights are already in the text layer. Painting Find first would leave its marks outside or split across Highlight spans.

Governs: `plugins/maibuk-reader/frame/pdf.ts`

### Paging back to a tall PDF page opens it at its bottom

In plugins/maibuk-reader/frame/pdf.ts, goToPage in createPdf scrolls to the bottom when atEnd is set in single-page layout. Paging back by wheel arrives at the end of the tall page the author was reading, so it expects to land at the bottom. Landing at the top would present the start of a page the author had already read past.

Governs: `plugins/maibuk-reader/frame/pdf.ts`

### Reading Position fractions and previous-page words keep the values the Frame has always reported

In plugins/maibuk-reader/frame/position.ts, flowPageFraction and flowFraction compute a section fraction as pageIndex over pages and a Document fraction as the section index plus that fraction over the section count, clamped to 0 to 1. The last page of a section therefore never reaches 1, and missing layout or Document reports 0, matching the fractions position.test.ts asserts literally. Each report also carries the words on the page the previous report named so Reading Stats can credit the page actually read. Like the rest of frame/, position.ts is inlined into one classic script and may import only Frame-local modules.

Governs: `plugins/maibuk-reader/frame/position.ts`

### The next Reading Position report credits words to the opening page

In plugins/maibuk-reader/frame/position.ts, FramePosition.begin records the page createPosition drew at opening, and flush attaches that page's words to the next report when the shown page changes. Reading Stats decide which turns were reading from those words. Attributing the opening page's words to a later page would credit reading to the wrong page.

Governs: `plugins/maibuk-reader/frame/position.ts`

### The Reader Frame duplicates the Worker wire shapes in protocol.ts because it cannot import the Worker file

plugins/maibuk-reader/frame/protocol.ts holds the Frame copy of the wire shapes in ../frame-protocol.ts and the FrameProtocol client. The Frame is one classic script in an opaque origin and cannot import Worker-side files, so the shapes stay duplicated. A change to a message lands on both sides at once; reversing the duplication by importing the Worker file breaks the Frame bundle.

Governs: `plugins/maibuk-reader/frame/protocol.ts`

### One FrameProtocol client owns its in-flight requests and posts nothing after close

createFrameProtocol in plugins/maibuk-reader/frame/protocol.ts makes one client per Frame on the port. The client closes over the in-flight byte reads, archive requests, font reads and lookups so a settling port message finds the request it answers, and it posts nothing once close has run. Splitting that state out of the client or posting after close sends answers to the wrong request or posts to a Frame that is being cleaned up.

Governs: `plugins/maibuk-reader/frame/protocol.ts`

### Zip list and Zip entry requests share one id space in pendingZip in protocol.ts

In createFrameProtocol in plugins/maibuk-reader/frame/protocol.ts, pendingZip is keyed by ids from one counter shared by requestZipList and requestZipEntry through waitForZip. One shared map settles both answer kinds by id alone, so the ids must never collide across the two request kinds. Separate counters in the one map let a list answer settle an entry request or the reverse.

Governs: `plugins/maibuk-reader/frame/protocol.ts`

### Each Zip request id receives only its own answer, so waitForZip narrows the shared pending value to its request type

waitForZip in plugins/maibuk-reader/frame/protocol.ts stores each Zip resolve in the shared pendingZip map under the id that requestZipList or requestZipEntry issued. Because an id receives only the answer its own request asked for, the wrapper narrows the shared unknown value back to T at that request. Removing the id discipline makes the narrowing unsound and can hand one request another request's answer.

Governs: `plugins/maibuk-reader/frame/protocol.ts`

### The reading bars stay mounted while hidden so they can slide and fade in both directions

plugins/maibuk-reader/frame/reading-chrome.tsx draws the top and bottom reading bars from state owned by entry.ts. The bars stay mounted while hidden, inert and out of the accessibility tree, so transitions run both ways. Rendering them only while shown removes the hidden state the slide and fade transitions start from.

Governs: `plugins/maibuk-reader/frame/reading-chrome.tsx`

### The reading status bar stays quiet because the hidden page indicator announces page turns

StatusBar in plugins/maibuk-reader/frame/reading-chrome.tsx renders role status with aria-live off. The hidden page indicator announces page turns, so this visible progress line stays quiet and does not announce the same turn again. Turning live announcements on makes assistive technology report each turn twice.

Governs: `plugins/maibuk-reader/frame/reading-chrome.tsx`

### The progress scrubber reads its input value before clearing the draft

In Scrubber in plugins/maibuk-reader/frame/reading-chrome.tsx, the change handler reads the range input value before it clears the draft. The Frame renders synchronously, so clearing the draft first puts the shown Reading Position back into the input at once. Reversing the order seeks to the old position instead of the value the author chose.

Governs: `plugins/maibuk-reader/frame/reading-chrome.tsx`

### E-ink Mode shows a mapped Reading Theme while keeping the stored choice

plugins/maibuk-reader/frame/reading-theme.tsx draws a reflowable Document apart from Maibuk Light or Dark, and entry.ts owns the stored Reading Theme. In E-ink Mode only Light and Black are offered, a stored Sepia shows as Light and a stored Dark shows as Black, and the stored choice stays intact for when E-ink Mode goes off. Writing the mapped theme back over the stored one loses the author's Sepia or Dark choice.

Governs: `plugins/maibuk-reader/frame/reading-theme.tsx`

### E-ink panels offer only the Light and Black Reading Themes

EINK_READING_THEMES in plugins/maibuk-reader/frame/reading-theme.tsx lists Light and Black, the two Reading Themes an E-ink panel draws cleanly. ReadingThemeControl offers only these themes in E-ink Mode and shows the others through the mapping in shownReadingTheme. Adding Sepia or Dark to the offered list asks an E-ink panel to draw a shade it cannot draw cleanly.

Governs: `plugins/maibuk-reader/frame/reading-theme.tsx`

### The Han and kana word regex leaves fullwidth letters and numbers out of the letter count

HAN_KANA_LETTER and CJK_PUNCTUATION in plugins/maibuk-reader/frame/reading-time.ts match Han and kana letters and the CJK punctuation that separates them. The lookahead requires a letter, so fullwidth letters and numbers in these blocks stay out instead of counting as Han or kana words. Dropping the lookahead counts those fullwidth forms as words the reader does not read that way.

Governs: `plugins/maibuk-reader/frame/reading-time.ts`

### countWords in reading-time.ts mirrors Maibuk's word rule because the Frame cannot import it

countWords in plugins/maibuk-reader/frame/reading-time.ts follows the rule in src/features/metrics/word-count.ts: whitespace tokens count, every Han or kana letter is a word of its own, and a token with no letter or number is not a word. The Frame cannot import that host file, so this copy stays in step with it by hand. Letting the two rules drift makes Reading Stats time-left estimates count words Maibuk itself does not count.

Governs: `plugins/maibuk-reader/frame/reading-time.ts`

### Reading input reaches the Worker at most once every five seconds while the Worker pause is ten minutes

INPUT_THROTTLE_MS in plugins/maibuk-reader/frame/reading-time.ts limits reading-input reports from the Frame to at most one every 5,000 ms. The Worker's Reading Session pause is ten minutes, so throttled input still lands well inside the pause window. Raising the throttle toward or past ten minutes lets an active reader look paused and ends the Reading Session early.

Governs: `plugins/maibuk-reader/frame/reading-time.ts`

### watchReadingActivity reads focus a turn after each event because a nested page iframe blur keeps Reader in use

watchReadingActivity in plugins/maibuk-reader/frame/reading-time.ts watches focus, visibility and input and reports Reader activity to the Worker. Focus moving into a nested page iframe blurs the Frame window but keeps Reader in use, so the watcher defers through later and then reads document.hasFocus(). Reading focus synchronously on blur reports the author gone while they read in the nested page.

Governs: `plugins/maibuk-reader/frame/reading-time.ts`

### NAME_LIMIT in shelf-collections.tsx mirrors the Worker's Collection name limit because the Frame cannot import it

NAME_LIMIT in plugins/maibuk-reader/frame/shelf-collections.tsx caps a Collection name at 100 characters and mirrors collectionName and sameCollectionName in the Worker's shelf.ts. The Frame is its own bundle and cannot import those helpers, and the Worker stays the judge: it trims, cuts by code point, and refuses. Letting the Frame limit drift from the Worker limit offers names the Worker then cuts or refuses.

Governs: `plugins/maibuk-reader/frame/shelf-collections.tsx`

### The Collection dialog submit reads the name field itself so an Enter pressed before a render still submits

The submit helper in CollectionDialog in plugins/maibuk-reader/frame/shelf-collections.tsx takes the field value its caller read from the input. Reading the value from the field itself means a key pressed before a render, including Enter in the name field, submits what the author typed rather than the last rendered state. Submitting the rendered state instead drops that keystroke.

Governs: `plugins/maibuk-reader/frame/shelf-collections.tsx`

### ImportKind in shelf-import.tsx mirrors the Worker's ImportPickKind because the Frame cannot import it

ImportKind in plugins/maibuk-reader/frame/shelf-import.tsx names the chooser's two options, files and folder. It mirrors ImportPickKind in ../import.ts, which the Frame cannot import because that file runs in the Plugin Worker. Adding or renaming an option on one side only leaves the chooser asking for a pick the Worker does not accept.

Governs: `plugins/maibuk-reader/frame/shelf-import.tsx`

### Showing more collisions moves focus to the first revealed row because the Show more button leaves

In Collisions in plugins/maibuk-reader/frame/shelf-import.tsx, expanding the list removes the Show N more button the author just pressed. The layout effect then moves focus to the first row it revealed, at COLLISIONS_SHOWN. Leaving focus where it was drops it from the removed button when the list expands.

Governs: `plugins/maibuk-reader/frame/shelf-import.tsx`

### DEFAULT_SHELF_VIEW in shelf-options.tsx mirrors the Worker's default Shelf view

DEFAULT_SHELF_VIEW in plugins/maibuk-reader/frame/shelf-options.tsx is the Shelf a fresh Reader shows. The Worker's DEFAULT_SHELF_VIEW mirrors it, and the Frame cannot import the Worker file, so the defaults stay duplicated on both sides. Letting them drift makes a fresh Reader show one Shelf and the Worker keep another.

Governs: `plugins/maibuk-reader/frame/shelf-options.tsx`

### The Reader Frame inlines shelf-query.ts into one classic script with Frame-local imports only

plugins/maibuk-reader/frame/shelf-query.ts holds the Shelf view rules as plain values in and out for the Frame seam tests. Like the rest of plugins/maibuk-reader/frame/, it is inlined into one classic script and imports only Frame-local modules. Adding a non-Frame runtime import breaks that inline script.

Governs: `plugins/maibuk-reader/frame/shelf-query.ts`

### collatorFor falls back to the runtime default collator for an invalid language tag

In plugins/maibuk-reader/frame/shelf-query.ts, collatorFor caches an Intl.Collator per language with base sensitivity and numeric ordering. An invalid language tag raises a RangeError, so collatorFor catches that error and builds the runtime default collator instead, keeping sortShelf working. Removing the fallback makes an invalid stored language break Shelf sorting, and other errors still propagate.

Governs: `plugins/maibuk-reader/frame/shelf-query.ts`

### sortShelf reverses only the sort key, breaks ties by title then id, and keeps empty authors last

In plugins/maibuk-reader/frame/shelf-query.ts, sortShelf applies descending only to the primary key comparison. Ties always break by title ascending and then id ascending, and an empty author always sorts after every author. Reversing the whole comparison or the tie breaks changes the Shelf order the author sees when descending.

Governs: `plugins/maibuk-reader/frame/shelf-query.ts`

### gridColumns uses the narrow and wide gutter sizes the artboards draw

In plugins/maibuk-reader/frame/shelf-query.ts, gridColumns counts covers across a Frame width using 16 px gutters on each side in the narrow layout and 24 px around the grid and between covers in the wide layout. These are the gutter and gap sizes the artboards draw. Changing them without the artboards changes how many covers fit across the Frame.

Governs: `plugins/maibuk-reader/frame/shelf-query.ts`

### Shelf test fixtures mirror Worker row order by assigning descending lastReadAt to unset rows

In plugins/maibuk-reader/frame/shelf.test.tsx, workerOrder gives rows that leave lastReadAt unset descending times in fixture order. The Worker sends its rows most recently read first, so the default Recent sort then keeps the order the test wrote. Leaving those times equal lets the title tie break reorder rows the test expects in written order.

Governs: `plugins/maibuk-reader/frame/shelf.test.tsx`

### Shelf rail tests read shelf.css text because jsdom draws no layout

In plugins/maibuk-reader/frame/shelf.test.tsx, the rail height test matches rules in the shipped shelf.css instead of measuring drawn boxes. jsdom draws no layout, and the two rules it checks are ones a browser run caught. Measuring layout in jsdom would pass without the CSS sizing the browser needs.

Governs: `plugins/maibuk-reader/frame/shelf.test.tsx`

### Shelf rail counts may fade but must not use visibility hidden

In plugins/maibuk-reader/frame/shelf.test.tsx, the rail test forbids visibility hidden on shelf rail counts in shelf.css. A hidden count drops out of the accessible name, so a count with no value may only fade. Hiding it with visibility hidden removes it from the rail button name.

Governs: `plugins/maibuk-reader/frame/shelf.test.tsx`

### The Shelf Frame draws only localized Worker rows and token colors, never File Grants or Fingerprints

In plugins/maibuk-reader/frame/shelf.tsx, the Worker sends Shelf rows localized and stripped of the File Grant and Fingerprint and stores the author choices. The Shelf component owns what it draws from those rows, sends every action back as a callback, takes every user-visible string from the Worker catalogs, and takes every color from tokens.css through shelf.css, composing the shared kit instead of reimplementing color, focus rings, or motion. Giving the Frame a File Grant or Fingerprint breaks the stripped boundary, and hardcoding strings or colors breaks localization and theming.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### MORE_WIDE_SIZE matches the 28 px More button the Wide artboard draws

In plugins/maibuk-reader/frame/shelf.tsx, MORE_WIDE_SIZE is 28 px by 28 px beside a cover title on Wide, as the Shelf desktop grid M artboard draws it. Narrow keeps the larger touch target instead. Resizing it without the artboard breaks the drawn Wide layout.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### The Shelf gutter and gap constants match the sizes the artboards draw

In plugins/maibuk-reader/frame/shelf.tsx, NARROW_GUTTER, NARROW_COLUMN_GAP, NARROW_ROW_GAP, and WIDE_ROW_GAP are the Narrow and Wide page gutters and cover gaps the artboards draw. Shelf layout and stride math use these values. Changing one without the artboards shifts covers, rows, and column counts away from the drawn design.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### EMPTY_COLLECTIONS is one shared empty array so memoized Shelf queries keep their inputs

In plugins/maibuk-reader/frame/shelf.tsx, EMPTY_COLLECTIONS is the single shared empty Collections array used when a Shelf state sends none. Shelf passes it into memoized queryShelf and collectionCounts inputs. Creating a new empty array per render changes those inputs every render and defeats the memoization.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### ShelfCollectionRequest.serial changes on every request so a repeated Command runs again

In plugins/maibuk-reader/frame/shelf.tsx, ShelfCollectionRequest carries a serial that changes on every host Collection Command request. The Shelf effect depends on that serial, so pressing the same Command again runs the effect again. Dropping the serial or depending only on the command makes a repeat request do nothing.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### LIST_ROW and COMPACT_ROW match the row heights fixed by the spec sheet

In plugins/maibuk-reader/frame/shelf.tsx, LIST_ROW and COMPACT_ROW are the list and compact row heights the spec sheet fixes. Estimated stride math uses them until a drawn row is measured. Changing them without the spec sheet makes the virtual window estimate rows at the wrong height.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### OVERSCAN_ROWS draws three extra rows past each viewport edge so fast scrolling shows no gap

In plugins/maibuk-reader/frame/shelf.tsx, windowOf draws OVERSCAN_ROWS rows beyond each edge of the viewport. The overscan covers the distance the Shelf scrolls between renders during a fast scroll. Removing it lets a fast scroll reveal blank space where rows have not been drawn yet.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### Collision choices live in Shelf state so reopening the Import report restores them

In plugins/maibuk-reader/frame/shelf.tsx, the Shelf keeps the author collision choices in its own choices state. Closing the report with Close, decide later and reopening it with View report therefore brings back the same rows with the same choices. Moving the choices into the report component loses them on close (#949).

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### The Shelf scroll effect keeps the window it registered on for its cleanup

In plugins/maibuk-reader/frame/shelf.tsx, the scroll effect in Shelf stores frameWindow from window at registration and uses it for requestAnimationFrame, cancelAnimationFrame, and listener removal. Preact may run the cleanup on a timer after unmount, so the cleanup cancels and removes through that stored reference instead of resolving window again at cleanup time. Inlining the ambient window in the cleanup breaks that late cleanup path.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### Shelf measures the first drawn row so virtual window stride follows the real CSS

In plugins/maibuk-reader/frame/shelf.tsx, a layout effect in Shelf measures the first drawn row and stores its height for stride math. Until that measurement exists the window math uses the artboard estimated row height, and after it the window keeps step with the real CSS in shelf.css. Removing the measurement leaves stride at the estimate when the drawn rows have a different height.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### Shelf ignores cell map entries whose node is no longer connected

In plugins/maibuk-reader/frame/shelf.tsx, the pending focus layout effect in Shelf checks cell.isConnected before focusing. A row drawn by an earlier render may linger unmounted in the cells map after the Shelf re-renders. Focusing that stale node does nothing visible and drops the keyboard focus request.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### Shelf matches a pending focus row by Document id, not by an earlier render index

In plugins/maibuk-reader/frame/shelf.tsx, the by-Document pending focus effect in Shelf finds the index of the Document id and verifies the drawn cell dataset document id matches. Renders before the one that draws its row may still list other Documents at that index. Focusing by the earlier index alone can focus the wrong Document row.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### Shelf applies a caller focus request once so re-renders never steal focus from a new surface

In plugins/maibuk-reader/frame/shelf.tsx, the focusDocumentId layout effect in Shelf remembers the last applied Document id in lastFocus. A caller that names the row to focus gets it once per request. Applying it on every render steals focus back from a surface the author has just opened.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### Shelf reads the search return Document from the focused cell, not from a stale render closure

In plugins/maibuk-reader/frame/shelf.tsx, focusSearch reads the Document id from the active cell element dataset. The slash listener that calls it holds an older render rows whose order may differ from what is drawn. Reading the id from that closure can return focus to the wrong Document after search closes.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### Shelf search requests arrive through the host so Custom Shortcuts rebind them and open layers keep focus

In plugins/maibuk-reader/frame/shelf.tsx, the searchShelf Command and Find in Document reach Shelf through the host as searchRequest, so a Custom Shortcut rebinds them instead of a Shelf-local key listener. While a layer is open the Shelf does not run the request and the search waits behind the layer. Handling the keys locally breaks Custom Shortcuts, and focusing search over an open layer takes focus away from it.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### Shelf returns search focus by Document id when the search unmounted its row

In plugins/maibuk-reader/frame/shelf.tsx, returnFromSearch queues pendingFocusId with the Document id focus came from when the stored element is no longer connected. A search that matched nothing unmounted that row, and the cleared Shelf draws it again after search closes. Focusing only the stored element loses focus when the row was unmounted.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### Shelf returns focus before clearing search so a synchronously redrawn row is already waiting

In plugins/maibuk-reader/frame/shelf.tsx, onSearchKeyDown calls returnFromSearch before it clears the search text. The cleared Shelf may draw synchronously, and a row it brings back must already be the one waiting for focus. Clearing first can draw the row before pendingFocusId names it and miss the focus return.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### Shelf opens only readable rows and opens the menu for every other row

In plugins/maibuk-reader/frame/shelf.tsx, activate sends openDocument only when the entry state is ok. Every other row opens its Document menu so the author sees Locate or Remove instead of a command that cannot run. Sending openDocument for a Missing or unreadable row runs a command Reader cannot complete.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### Shelf keeps the Tab stop on the first drawn cell while the active row is scrolled out of the window

In plugins/maibuk-reader/frame/shelf.tsx, tabStop falls back to the first drawn cell when activeIndex is outside the virtual window. The grid owns exactly one Tab stop, so Tab always finds the Shelf even when the active row is not drawn. Leaving the Tab stop on an undrawn active row makes the Shelf unreachable by Tab.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### The Wide More button uses the small drawn size while Narrow keeps the 44 px touch target

In plugins/maibuk-reader/frame/shelf.tsx, moreButton applies MORE_WIDE_SIZE only for the small Wide treatment beside a cover title. On Narrow the button keeps the 44 px touch target. Shrinking the Narrow button to the Wide drawn size makes its touch target too small.

Governs: `plugins/maibuk-reader/frame/shelf.tsx`

### Stats tests unmount inside act so Preact timer cleanups never fire against a torn down jsdom window

In plugins/maibuk-reader/frame/stats.test.tsx, the afterEach hook unmounts the StatsView tree inside act. Outside act, Preact 11 runs effect cleanups on a timer, and when the test file ends first that timer fires against a torn-down jsdom window. Unmounting outside act reproduces the CI failure where frameWindow.removeEventListener is not a function.

Governs: `plugins/maibuk-reader/frame/stats.test.tsx`

### Stats counts a removed Document time in totals and the heatmap while its table row leaves

In plugins/maibuk-reader/frame/stats.tsx, StatsView computes totals and heatWeeks from the stored FrameReadingStats record the Worker sends, while the per-Document table rows come only from entries still on the Shelf. A removed Document time therefore still counts in the heatmap and totals after its row leaves the table. Deriving totals from the table rows drops removed reading time from the totals.

Governs: `plugins/maibuk-reader/frame/stats.tsx`

### SPEED_MIN_MS requires a full counted minute before Stats shows a reading speed

In plugins/maibuk-reader/frame/stats.tsx, SPEED_MIN_MS is one minute and wordsPerMinute returns null below it, as Reading Stats decide. Below a minute counted, a speed says nothing. Showing a speed from a shorter sample presents a number Reading Stats do not support.

Governs: `plugins/maibuk-reader/frame/stats.tsx`

### dayKey formats local days exactly as Reading Stats key them

In plugins/maibuk-reader/frame/stats.tsx, dayKey formats a local date as YYYY-MM-DD, the key Reading Stats use in the stored days and sessions records. StatsView and DocumentStats look days up by this key. Changing the format makes the heatmap and per-day bars miss the stored Reading Stats.

Governs: `plugins/maibuk-reader/frame/stats.tsx`

### The Reader Frame style contract is tested from the shipped sources as text

In plugins/maibuk-reader/frame/style-contract.test.ts, the style and source contract tests read the shipped Frame sources as text. The shipped sources are the contract because they are what the Frame installs, so importing this unit's implementation would stop the tests from guarding the installed screens. Reversing this makes a literal color or a reimplemented control in a shipped screen pass unnoticed.

Governs: `plugins/maibuk-reader/frame/style-contract.test.ts`

### The tap zone presets stay in picker order

In plugins/maibuk-reader/frame/tap-zones.tsx, TAP_ZONE_LAYOUTS names the presets in the order the picker draws them. TapZonePicker iterates this array, so reordering or sorting it changes the preset order the author sees. Reversing this order breaks the picker order without any test on the array itself failing.

Governs: `plugins/maibuk-reader/frame/tap-zones.tsx`

### Each tap zone grid is encoded in row major order

In plugins/maibuk-reader/frame/tap-zones.tsx, GRIDS encodes each preset as nine cells in rows top to bottom. tapZoneAction indexes those cells by row and column, so reading the strings column first assigns back, forward, and menu to the wrong cells. Reversing this order mapping breaks every preset that is not symmetrical.

Governs: `plugins/maibuk-reader/frame/tap-zones.tsx`

### Unknown stored tap zone values fall back to Sides

In plugins/maibuk-reader/frame/tap-zones.tsx, toTapZoneLayout returns Sides for any value outside TAP_ZONE_LAYOUTS. Stored Reader settings can be absent or written by another version, so throwing or returning off would strand the author without the expected tap behavior. Reversing this fallback breaks reading for Documents whose stored layout is missing or unrecognized.

Governs: `plugins/maibuk-reader/frame/tap-zones.tsx`

### The tap band is capped at a quarter of a short page

In plugins/maibuk-reader/frame/tap-zones.tsx, tapBand returns the smaller of TAP_BAND and a quarter of the page height. On a very short page a fixed 96 px top and bottom band would consume most of the page and leave the middle row too small to tap. Reversing this cap breaks tap targets on short pages.

Governs: `plugins/maibuk-reader/frame/tap-zones.tsx`

### The Reading Theme stays global across text settings scopes

In plugins/maibuk-reader/frame/text-settings.tsx, TextSettings draws the Reading Theme row as global whatever the scope. TextScope switches only the text settings a Document can override, while ReadingThemeControl receives theme separately, so scoping the theme per Document would make the same Document change page colors by scope. Reversing this breaks the global Reading Theme choice.

Governs: `plugins/maibuk-reader/frame/text-settings.tsx`

### Absent or unknown text settings fields take their defaults

In plugins/maibuk-reader/frame/text-settings.tsx, textSettingsOf replaces each absent or unknown field in ReaderSettings with its default. Settings arrive from storage as a partial record and can predate a field or hold a value no longer recognized, so trusting them would pass undefined or invalid values into TextSettings. Reversing this breaks text rendering for Documents with partial stored settings.

Governs: `plugins/maibuk-reader/frame/text-settings.tsx`

### The font picker swaps the sheet body instead of stacking a second layer

In plugins/maibuk-reader/frame/text-settings.tsx, TextSettings renders FontPicker as the swapped body of the one ResponsiveLayer. Esc and Back therefore return to the sheet, and focus never leaves the layer, whereas a stacked layer would need its own close and focus handling. Reversing this breaks Esc, Back, and focus return between the sheet and the font picker.

Governs: `plugins/maibuk-reader/frame/text-settings.tsx`

### Reader design tokens are tested from the stylesheet as text

In plugins/maibuk-reader/frame/tokens.test.ts, the token tests read tokens.css as text. The stylesheet is the contract because every other Reader screen consumes its token surface, so testing a copy in this unit would let the shipped tokens drift from the tested values. Reversing this stops the tests from guarding the tokens other screens actually use.

Governs: `plugins/maibuk-reader/frame/tokens.test.ts`

### Reader Frame types mirror the Worker frame protocol types

In plugins/maibuk-reader/frame/types.ts, the shared Document shapes mirror ../frame-protocol.ts, the Plugin Worker copy. The Frame may not import that module, so the shapes stay duplicated and a change lands on both sides at once. Reversing this by editing only one side makes the Worker hand the Frame shapes it no longer draws.

Governs: `plugins/maibuk-reader/frame/types.ts`

### Section positions locate Documents with no fragment identifier

In plugins/maibuk-reader/frame/types.ts, SectionPosition records a Reading Position by spine index and fraction for formats with no fragment identifier. A reflowable Document in such a format has no canonical fragment to store, so using CfiPosition there would save a locator Reader cannot resolve on reopen. Reversing this loses the Reading Position for spine only formats.

Governs: `plugins/maibuk-reader/frame/types.ts`

### Highlights anchor to section character offsets

In plugins/maibuk-reader/frame/types.ts, Highlight stores character offsets into its section text. No font size, text setting, or Reading Theme changes those offsets, so the Highlight redraws at the same words after any text setting changes. Anchoring to rendered positions instead would move or lose Highlights whenever the author changes how text reads.

Governs: `plugins/maibuk-reader/frame/types.ts`

### Shelf cover sizes map to fixed grid widths

In plugins/maibuk-reader/frame/types.ts, ShelfCoverSize names the grid cover widths 88, 128, and 176 px. The Shelf draws covers at the size the author picked, so treating small, medium, and large as relative widths would change the grid layout the author chose. Reversing this mapping breaks the remembered cover size setting.

Governs: `plugins/maibuk-reader/frame/types.ts`

### A Document is finished at 99% progress

In plugins/maibuk-reader/frame/types.ts, ShelfStatus marks a Document finished at its last page when progress is 99% or more. The threshold absorbs rounding on the final page, so requiring exactly 100% would leave finished Documents showing as still reading. Reversing this threshold changes the status the Shelf filters and labels by.

Governs: `plugins/maibuk-reader/frame/types.ts`

### An empty Shelf filter list means no filter

In plugins/maibuk-reader/frame/types.ts, ShelfViewSettings stores the Shelf formats and statuses filters as lists. An empty list means no filter is applied, so treating empty as matching nothing would show an empty Shelf after the author clears every filter. Reversing this sentinel breaks clearing Shelf filters.

Governs: `plugins/maibuk-reader/frame/types.ts`

### Reading Stats load as null when storage refuses the read

In plugins/maibuk-reader/frame/types.ts, FrameReadingStatsMessage carries FrameReadingStats or null. Storage can refuse the read, so null is the failure result the Frame draws instead of partial stats. Replacing null with an empty record would present missing Reading Stats as zero reading history.

Governs: `plugins/maibuk-reader/frame/types.ts`

### File Grants and Fingerprints stay in the Worker

In plugins/maibuk-reader/frame/types.ts, FrameShelfEntry is one Shelf row the Frame draws without the Document File Grant or Fingerprint. Those values stay in the Worker, so sending them to the Frame would expose a device local read grant and file identity to the drawing code that has no use for them. Reversing this widens what the Frame can learn about the author file.

Governs: `plugins/maibuk-reader/frame/types.ts`

### Imported fonts are identified with the user prefix

In plugins/maibuk-reader/frame/types.ts, TextSettings.font names a Publisher, bundled, or system font, or an imported font as user:<id>. The prefix is how the Frame tells an author imported font from a font the Document or Reader bundles, so dropping it would make imported fonts resolve as bundled or system fonts. Reversing this format breaks font selection for imported fonts.

Governs: `plugins/maibuk-reader/frame/types.ts`

### Custom Style applies after Publisher Styles and text settings

In plugins/maibuk-reader/frame/types.ts, TextSettings.customStyle holds the author CSS drawn after Publisher Styles and the text settings. That cascade order lets the author Custom Style override both sources, so moving it earlier would let Publisher Styles or a text setting silently win over the author rule. Reversing this order breaks the Custom Style promise.

Governs: `plugins/maibuk-reader/frame/types.ts`

### The Frame window width decides the Reader layout mode

In plugins/maibuk-reader/frame/use-layout-mode.ts, useLayoutMode takes the mode from the Frame window width, never the host viewport or the device. A Pane can be narrow on a desktop, so a host viewport wide screen would draw Wide chrome into a narrow Pane. Narrow sits below 600 px and Wide starts at 600 px, with a 44 px target in Narrow and under a coarse pointer and a 40 px target in Wide with a fine pointer. Reversing this source breaks Narrow and Wide layouts in Panes whose width differs from the host window.

Governs: `plugins/maibuk-reader/frame/use-layout-mode.ts`

### Layout cleanup keeps the window it subscribed to

In plugins/maibuk-reader/frame/use-layout-mode.ts, useLayoutMode stores frameWindow before subscribing and removes its listeners from that window in cleanup. Preact may run cleanup on a timer after unmount, so reading the global window again can act on a different window than the one subscribed. Reversing this leaves listeners unremoved or removes them from the wrong window when the Frame unmounts.

Governs: `plugins/maibuk-reader/frame/use-layout-mode.ts`

### The Frame reads the host motion token, never a media query

In plugins/maibuk-reader/frame/use-reduced-motion.ts, useReducedMotion reads MOTION_TOKEN from the Frame root instead of a media query. The host writes its resolved app motion preference onto the root inline style and resends it on change, so the Frame follows the app choice rather than the OS setting, and one MutationObserver on the style attribute catches every committed update. Reversing this makes Reader motion ignore the preference Maibuk resolved for the app.

Governs: `plugins/maibuk-reader/frame/use-reduced-motion.ts`
