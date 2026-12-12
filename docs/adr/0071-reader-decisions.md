---
status: accepted
---

# Reader decisions

Decisions in the Reader Built-in Plugin (`plugins/maibuk-reader/`), recovered from code comments under ADR 0045. They refine ADR 0021.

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

### Side panel focus lands once from the drawn signal

In plugins/maibuk-reader/frame/entry.ts, showSidePanel publishes ChromeState.sidePanelFocusRequest with a fresh token instead of polling for the tab to draw. SidePanel in plugins/maibuk-reader/frame/app.tsx answers sidePanelDrawn from a layout effect once the requested tab is committed and the panel is open, and the Frame lands focus only when that request is still current and its token has not landed, so a superseded or cancelled request never moves focus. contents.toggle(true) only renders the tree; the drawn signal is the sole focus landing on this path.

Governs: `plugins/maibuk-reader/frame/entry.ts`, `plugins/maibuk-reader/frame/app.tsx`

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

### Frame tests flush the bundled Preact's deferred cleanups through its own options object

In plugins/maibuk-reader/frame.test.ts and frame-books.test.ts, the Frame script is a classic bundle with its own inlined Preact, so act from the test's Preact patches only the test's options object and leaves the bundle's effect cleanups queued past jsdom teardown. entry.ts hands the bundle's options to __readerTestHooks.onPreactOptions when present, and actOnFrame in test-support collects the bundle's requestAnimationFrame and debounceRendering callbacks and drains them after act runs the teardown, the way act drains the test's own options. A fixed 50 ms wait raced the framework timer, and relying on act alone lets window.removeEventListener run after the window is gone.

Governs: `plugins/maibuk-reader/test-support.ts`, `plugins/maibuk-reader/frame/hooks.ts`, `plugins/maibuk-reader/frame/entry.ts`, `plugins/maibuk-reader/frame.test.ts`, `plugins/maibuk-reader/frame-books.test.ts`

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

### The Preact portal roots use display: contents so portaled markup keeps its layout

In plugins/maibuk-reader/assets/ui/reader.css, #search-root and #contents-root are display: contents. The Preact app portals the search bar and the Contents panel into those roots. A box on #contents-root would make it a flex item of #body and squeeze the viewer beside it, so the roots stay layout neutral. Giving either root a box breaks the panel layout the legacy markup held.

Governs: `plugins/maibuk-reader/assets/ui/reader.css`

### The pdf.js text layer takes only placement rules from reader.css

In plugins/maibuk-reader/assets/ui/reader.css, #text-layer sets only position, inset, overflow, line height, and transform origin over the page canvas. pdf.js puts the selectable text layer over the canvas, and the viewer CSS that the session sends with the display source carries the remaining text-layer rules. Reimplementing those rules in Reader drifts from the pdf.js version the Document loads and misplaces the text spans.

Governs: `plugins/maibuk-reader/assets/ui/reader.css`

### A PDF Highlight note dot stays in the text layer and takes the PDF page ink

In plugins/maibuk-reader/assets/ui/reader.css, .textLayer .reader-hl-dot keeps position static and draws in --pdf-ink. pdf.js makes the text layer's text transparent over the drawn page, so a dot placed like a layer span would leave the line, and the always white PDF page needs its own ink rather than a Reading Theme color. Moving the dot out of the line or recoloring it breaks the highlight marker.

Governs: `plugins/maibuk-reader/assets/ui/reader.css`

### The Tap Zone preview sits one layer below the picker, whose scrim stays clear

In plugins/maibuk-reader/assets/ui/reader.css, .tap-zone-preview uses z-index calc(var(--z-dialog) - 1), and .tap-zone-picker .kit-scrim is transparent. The preview must show the real page under the picker so the author can map taps to page regions, so the picker's layer must not paint an opaque scrim or rise over the preview. Raising the preview or restoring the scrim hides the page the picker describes.

Governs: `plugins/maibuk-reader/assets/ui/reader.css`

### Only the viewer takes the Reading Theme ink while the body keeps Maibuk's

In plugins/maibuk-reader/assets/ui/reader.css, the Reading Theme block paints --reading-page on the body, the viewer, and a Flowing view's stage, but paints --reading-ink only on the viewer and the Flowing stage. The page and its gutter take the Reading Theme, a PDF or CBZ page is never recolored, and panels, the search bar, and sheets stay on Maibuk's surfaces with Maibuk's ink. Inking the body puts Reading Theme ink on Maibuk chrome and makes those controls unreadable.

Governs: `plugins/maibuk-reader/assets/ui/reader.css`

### sanitizer.js stays a separate classic script that never touches the port or the reading UI, so its security rules can be tested without a Frame run

In plugins/maibuk-reader/assets/ui/sanitizer.js, the file strips dangerous markup and rewrites relative references to archive blob: URLs as a classic script loaded before reader.js, and it never reaches the port or the reading UI. Keeping the two jobs in their own file lets sanitizer.test.ts load the shipped source with new Function and drive it with a real DOMPurify instance. Inlining the rules into the Frame script or letting them touch the port leaves the security behavior testable only through a full Frame run.

Governs: `plugins/maibuk-reader/assets/ui/sanitizer.js`

### FORBID_TAGS blocks every tag that can execute, submit, embed, or restyle the Frame

In plugins/maibuk-reader/assets/ui/sanitizer.js, FORBID_TAGS lists script, frame, object, embed, form, input, button, textarea, select, base, and meta because each can run code, submit a form, embed external content, or restyle the whole Frame. DOMPurify removes them from every section before it is drawn. Dropping a tag from the list, such as form or meta, reopens that capability inside the sandboxed Frame.

Governs: `plugins/maibuk-reader/assets/ui/sanitizer.js`

### ALLOWED_URI_REGEXP keeps only blob:, data:, and relative references, so javascript: URLs never survive

In plugins/maibuk-reader/assets/ui/sanitizer.js, ALLOWED_URI_REGEXP admits blob: and data: URLs and relative references, while DOMPurify drops every other scheme, javascript: above all. The Frame needs blob: and data: for images it already made and relative references for archive files. Loosening the expression lets a scheme URL reach the network or run code from book markup.

Governs: `plugins/maibuk-reader/assets/ui/sanitizer.js`

### sanitizeDocument scrubs external and protocol-relative URLs before DOMPurify because DOMPurify lets some through

In plugins/maibuk-reader/assets/ui/sanitizer.js, sanitizeDocument removes network and script URLs from src, href, poster, data, srcset, xlink:href, and CSS before it calls DOMPurify. DOMPurify lets some protocol-relative and external URLs through, so the earlier scrub is what keeps them out. Reordering the two passes or dropping the scrub leaves book markup able to reach the network.

Governs: `plugins/maibuk-reader/assets/ui/sanitizer.js`

### sanitizeDocument falls back to documentElement because an XHTML section parsed as XML has no body property

In plugins/maibuk-reader/assets/ui/sanitizer.js, sanitizeDocument sanitizes doc.body, then a body element, then doc.documentElement, because an XHTML section parsed as XML exposes no body property. The whole section stays untrusted in that case, so sanitizing the document element covers what body would have covered. Simplifying to doc.body leaves XML-parsed sections unsanitized.

Governs: `plugins/maibuk-reader/assets/ui/sanitizer.js`

### readingCss draws text in the live Reading Theme ink token so a theme switch recolors an open section

In plugins/maibuk-reader/assets/ui/sanitizer.js, readingCss sets color through var(--reading-ink, var(--maibuk-color-foreground, #1a1a1a)) and keeps the background transparent, so an open section follows a Reading Theme switch without redrawing. With a base length it also scales the author text size by the font setting and lets line height, alignment, hyphenation, and paragraph spacing win over book rules; without one, a fixed-layout page takes only the scale. A fixed color or a background freezes the section at the theme it opened with.

Governs: `plugins/maibuk-reader/assets/ui/sanitizer.js`

### importantCss adds !important only to style declarations, because @font-face and @page descriptors and keyframes drop it

In plugins/maibuk-reader/assets/ui/sanitizer.js, importantCss appends !important to each declaration of a style rule and rewrites html, body, and :root selectors to .reader-flow, the page root in the shadow tree. At-rule descriptors such as @font-face and @page, and keyframes, stay as written because !important there drops the declaration. Adding it everywhere silently loses font faces, page rules, and animations from Custom Style.

Governs: `plugins/maibuk-reader/assets/ui/sanitizer.js`

### The Custom Style parser reads an unquoted url() to its closing paren because a data: URL may contain semicolons

In plugins/maibuk-reader/assets/ui/sanitizer.js, importantCss scans an unquoted url() token through its closing paren instead of ending at the next semicolon. A data: URL inside url() can carry semicolons, so a semicolon-based split cuts the token and misreads the rest of the rule. Removing the url() branch breaks Custom Style that embeds a data: image.

Governs: `plugins/maibuk-reader/assets/ui/sanitizer.js`

### customStyle strips @import, non-data url(), and file image-set() then wraps the rest in a layer with !important

In plugins/maibuk-reader/assets/ui/sanitizer.js, customStyle removes every @import, every url() that is not a data: URL, and every image-set() that names a file, reporting each removal with its line. Custom Style has no archive to resolve against, so any surviving reference would reach the network. The rest goes into the reader-custom-style cascade layer with !important on each declaration, and important declarations in a layer beat unlayered important ones whatever their specificity, so the author rules win over Publisher Styles and text settings.

Governs: `plugins/maibuk-reader/assets/ui/sanitizer.js`

### Shelf row spacing lives in the row margin because the virtual window adds the measured gap to its stride

In plugins/maibuk-reader/assets/ui/shelf.css, .shelf__grid sets gap to 0 while .shelf__row carries its spacing as margin-bottom, mirrored by WIDE_ROW_GAP and NARROW_ROW_GAP in frame/shelf.tsx. The virtual window adds that gap constant to the measured row height when it computes stride, so a flex or grid gap here would add spacing the stride does not count and the padded rows would drift from the drawn rows.

Governs: `plugins/maibuk-reader/assets/ui/shelf.css`

### The Narrow cover override needs !important because the kit Cover writes its size inline

In plugins/maibuk-reader/assets/ui/shelf.css, .shelf-card--narrow .kit-cover sets width and height with !important while the cover fills its cell at a 2:3 ratio. The kit Cover in frame/kit/cover.tsx writes its width and height as an inline style, and inline styles outrank unlayered author rules, so dropping !important leaves the Narrow cover at the Wide size.

Governs: `plugins/maibuk-reader/assets/ui/shelf.css`

### The Shelf Import card paints below modal layers so a Sheet or Dialog covers it

In plugins/maibuk-reader/assets/ui/shelf.css, .shelf-import-card uses z-index var(--z-panel), which tokens.css orders below the popover and dialog layers. A phone Sheet or a Dialog must cover the floating card; raising the card above them made it take taps meant for the Sheet's lower rows (#948).

Governs: `plugins/maibuk-reader/assets/ui/shelf.css`

### The Narrow Import report is a full-height Sheet rather than the kit's 85vh

In plugins/maibuk-reader/assets/ui/shelf.css, .kit-layer--sheet.shelf-import-report .kit-sheet sets height and max-height to 100vh and removes the sheet radius, overriding the 85vh cap in kit.css. The Narrow report follows the ImportSheet artboard as the whole task surface; dropping the override returns it to the kit's shorter sheet, which is not the drawn shape (#948).

Governs: `plugins/maibuk-reader/assets/ui/shelf.css`

### Only the author line is a block in the Stats table so the row border stays on the row

In plugins/maibuk-reader/assets/ui/shelf.css, .stats-table__author is display:block so it stacks under the title, while .stats-table__meta keeps only the shared type. Making the table cell itself block sizes it to its text and draws its border mid-row instead of at the row edge, which is why the stacking happens inside the cell.

Governs: `plugins/maibuk-reader/assets/ui/shelf.css`

### The format badge on a cover keeps the same ink in Maibuk Light and Dark

In plugins/maibuk-reader/assets/ui/tokens.css, --format-badge-bg and --format-badge-fg are fixed values rather than host chrome tokens. The badge sits on generated cover art whose tone pairs are fixed in both color schemes, so theming its ink changes contrast against an unchanged cover. Mapping the badge to the chrome tokens makes it unreadable over some tone pairs.

Governs: `plugins/maibuk-reader/assets/ui/tokens.css`

### Reading Theme swatches draw each theme's own page and ink, not the theme in force

In plugins/maibuk-reader/assets/ui/tokens.css, the [data-reading-swatch] rules set --swatch-page and --swatch-ink to fixed colors for Light, Sepia, Dark, and Black. The swatches are the picker's preview of each theme, so they must show that theme while another one is applied. Replacing the values with --reading-page and --reading-ink makes every swatch show the current theme and removes the choice's preview.

Governs: `plugins/maibuk-reader/assets/ui/tokens.css`

### E-ink draws code in ink alone while a removed line keeps its strike-through

In plugins/maibuk-reader/assets/ui/tokens.css, the [data-eink="true"] block maps every code token, --code-removed included, to var(--fg). Color cannot separate a removed line on a grayscale panel, so reader.css .code-block__t--removed keeps its text-decoration line-through as the only cue. Restoring a color to --code-removed or dropping the strike-through makes a removal indistinguishable from the code around it.

Governs: `plugins/maibuk-reader/assets/ui/tokens.css`

### onFinished in createCoverJobs reports a failed shelf write as null, not an empty Shelf

In plugins/maibuk-reader/cover-jobs.ts, CoverJobsDeps.onFinished runs after each answer with the Shelf as stored, or null when library.updateShelf threw. The null is a failure result the session can skip so the Frame keeps the rows it drew. Passing an empty array on a failed write would redraw a Shelf with no Documents.

Governs: `plugins/maibuk-reader/cover-jobs.ts`

### finish in createCoverJobs ignores an answer whose documentId no longer owns the job

In plugins/maibuk-reader/cover-jobs.ts, CoverJobs.finish compares the answer's documentId with the running job and returns when they differ, so an answer that arrives after the job was cancelled, timed out, or replaced files nothing. Filing by arrival order instead would clear coverPending or write a cover for the wrong Document. The documentId is the only thing that ties a Frame answer to its job.

Governs: `plugins/maibuk-reader/cover-jobs.ts`

### end in createCoverJobs stops a job for good and leaves the Document in the asked set

In plugins/maibuk-reader/cover-jobs.ts, CoverJobs.end clears the running job without deleting its id from the asked set, so the Document is never asked for a cover again this session. cancel is the opposite: it deletes the id so the Shelf asks again. Giving end cancel's re-ask behavior would restart cover jobs after dispose.

Governs: `plugins/maibuk-reader/cover-jobs.ts`

### The asked set in createCoverJobs limits each Document to one cover attempt per session

In plugins/maibuk-reader/cover-jobs.ts, createCoverJobs adds a Document id to asked when start launches its job, and only cancel removes it, so a timeout or failed write does not schedule another attempt in the same session. Opening the Document later still draws the real cover. Dropping the set would retry an unreadable or unresponsive Document on every Shelf redraw.

Governs: `plugins/maibuk-reader/cover-jobs.ts`

### A cover job the Frame never answers is skipped after 30 seconds so the queue continues

In plugins/maibuk-reader/cover-jobs.ts, createCoverJobs gives every job started by start a COVER_JOB_TIMEOUT_MS deadline that calls finish with no cover when it fires. The row keeps its generated cover and the one-at-a-time queue frees up, while opening the Document later still draws the real cover. Without the deadline a Shelf Frame that never answers blocks every remaining cover job for the session.

Governs: `plugins/maibuk-reader/cover-jobs.ts`

### The vendored pdf.js loads in a Node test with the Worker prerequisites supplied by hand

In plugins/maibuk-reader/fixtures.test.ts, pdfjs() imports the vendored polyfills for APIs Node lacks (Uint8Array.prototype.toHex), assigns globalThis.self, and points GlobalWorkerOptions.workerSrc at the vendored worker so pdf.js's fake Worker can start. The vendored module is the browser build, so any of those three missing keeps it from loading in the plain Node suite. The module loads once per file and the promise is reused.

Governs: `plugins/maibuk-reader/fixtures.test.ts`

### Reader book tests inject a section page count because jsdom lays nothing out

In plugins/maibuk-reader/frame-books.test.ts, loadFrame installs a measureFlow hook under __readerTestHooks that returns a fixed page count per fixture section. jsdom performs no layout, so the Flowing view cannot measure its columns there; without the hook every section reports no pages and the page-turn tests cannot run.

Governs: `plugins/maibuk-reader/frame-books.test.ts`

### The book tests make createImageBitmap reject because jsdom never decodes an image

In plugins/maibuk-reader/frame-books.test.ts, beforeEach defines createImageBitmap as a mock that throws, so the cover path treats the bitmap as rejected and skips the optional cover. jsdom decodes no image, and the stub keeps the Frame on the same rejected-bitmap branch a real environment takes when decoding fails.

Governs: `plugins/maibuk-reader/frame-books.test.ts`

### The appearance redraw test clicks the Contents toggle natively because user-event flushes microtasks

In the redraw test in plugins/maibuk-reader/frame-books.test.ts, the Contents toggle is pressed with HTMLElement.click instead of user-event. The app mirrors the engines' visibility into aria-expanded a microtask after the engine writes it, and user-event flushes microtasks inside every step, so only a native click keeps the task open long enough to deliver the appearance change before the mirror lands.

Governs: `plugins/maibuk-reader/frame-books.test.ts`

### An appearance redraw must not re-impose stale surfaces state on a surface the author just opened

In plugins/maibuk-reader/frame-books.test.ts, the test delivers an appearance change in the same task that opened Contents and asserts the panel stays open and the toggle ends aria-expanded true. A redraw that writes the pre-open surfaces state back over the DOM closes the panel the author just opened; the engine's DOM state stays the source of truth until the app mirror lands.

Governs: `plugins/maibuk-reader/frame-books.test.ts`

### Back to the Shelf reuses the mounted Frame app so the page indicator node survives

In plugins/maibuk-reader/frame-books.test.ts, the test captures the page indicator element before opening a Document and asserts the same node after Back. Reusing the node proves Back switches the drawn view without remounting the Frame app; a remount discards app state and replaces the captured node.

Governs: `plugins/maibuk-reader/frame-books.test.ts`

### A host Shelf Command without a document id falls back to the Worker's selected row

In plugins/maibuk-reader/frame-books.test.ts, the Shelf posts a host removeFromShelf Command with no documentId when no row is selected, and the Worker resolves it against its own selectedDocumentId in session.ts. Sending a guessed row or dropping the Command when the Shelf has no selection would act on the wrong Document or lose the action.

Governs: `plugins/maibuk-reader/frame-books.test.ts`

### FrameShelfEntry.lastReadAt falls back to the Import time when never read

In plugins/maibuk-reader/frame-protocol.ts, FrameShelfEntry.lastReadAt is the last read time and the Import time when the Document was never read. The Worker's Recent sort needs every row to carry a time, and a never-read Document must sort by when it arrived. Leaving the field zero or undefined puts new Documents last instead of with recent imports.

Governs: `plugins/maibuk-reader/frame-protocol.ts`

### FrameLabels.stats keys drop the viewer.stats. prefix

In plugins/maibuk-reader/frame-protocol.ts, FrameLabels.stats holds the Stats tab and Document stats strings keyed without the viewer.stats. prefix. The Frame looks up the short key it draws, while the Worker builds the record from the i18n catalog. Keeping the prefix makes every stats label miss and draw its key.

Governs: `plugins/maibuk-reader/frame-protocol.ts`

### FrameShelfLabels.shownOf substitutes {{shown}} and {{total}}

In plugins/maibuk-reader/frame-protocol.ts, FrameShelfLabels.shownOf is the Shelf count template with the {{shown}} and {{total}} placeholders. The Frame fills both from the drawn and stored Document counts. Renaming or dropping a placeholder leaves the token visible in the Shelf footer.

Governs: `plugins/maibuk-reader/frame-protocol.ts`

### FrameImportReport.chosenCount substitutes {{chosen}} and {{total}}

In plugins/maibuk-reader/frame-protocol.ts, FrameImportReport.chosenCount is the footer template with the {{chosen}} and {{total}} placeholders, followed by the words after the count. The Frame fills both from the collision choices. A renamed or missing token leaves raw placeholder text in the report footer.

Governs: `plugins/maibuk-reader/frame-protocol.ts`

### FrameZipEntry.name uses slash separators inside the archive

In plugins/maibuk-reader/frame-protocol.ts, FrameZipEntry.name is the entry's path inside the archive with / separators. The Frame resolves archive lookups by splitting that path. Returning backslashes or a leading slash makes a lookup miss its entry.

Governs: `plugins/maibuk-reader/frame-protocol.ts`

### FrameOpenMessage.view absent means the Document view

In plugins/maibuk-reader/frame-protocol.ts, FrameOpenMessage.view selects the Shelf or Document view, and an absent field means the Document view. The Frame reads the absence as a Document open, so a message that leaves the field out still draws the reading surface. Treating absence as the Shelf turns a Document open into the Shelf and loses the Document the message carries.

Governs: `plugins/maibuk-reader/frame-protocol.ts`

### FrameOpenMessage.bookmarks is null when storage could not be read

In plugins/maibuk-reader/frame-protocol.ts, FrameOpenMessage.bookmarks carries the open Document's Bookmarks and is null when storage refused the read. The Frame must tell an unreadable list from an empty one so a failed read does not overwrite stored Bookmarks. Replacing null with an empty array loses that distinction.

Governs: `plugins/maibuk-reader/frame-protocol.ts`

### FrameImportMessage.state null means the Import was dismissed

In plugins/maibuk-reader/frame-protocol.ts, FrameImportMessage.state carries the background Import and is null when the author dismissed it. The Shelf removes its ProgressCard on null instead of drawing a completed import. Treating null as an empty state leaves a dismissed card on the Shelf.

Governs: `plugins/maibuk-reader/frame-protocol.ts`

### The Frame writes both Highlight export forms because only it knows the chapter titles

In plugins/maibuk-reader/frame-protocol.ts, FrameHighlightsExportMessage carries the open Document's Highlights as both Markdown and HTML, with the title. frame/entry.ts builds both through highlightsMarkdown and highlightsHtml because only the Frame has the chapter titles the grouped output needs, and the Worker only writes them through library:write or files:save. Moving formatting to the Worker drops the chapter headings or duplicates the Frame's Contents data there.

Governs: `plugins/maibuk-reader/frame-protocol.ts`

### shelfTone derives the cover tone from a Document id so the tone stays put

In plugins/maibuk-reader/frame-shelf.ts, shelfTone hashes the Document id with FNV-1a and takes the result modulo TONE_COUNT. A Document keeps its generated cover color across launches and row reorders because the tone is a function of its id, never of its drawn position. Switching to a random tone or an index makes covers change color between launches.

Governs: `plugins/maibuk-reader/frame-shelf.ts`

### Spanish remove copy names its nouns in the placeholder, so every count carries them

In plugins/maibuk-reader/frame-shelf.ts, shelfRemovalCopy passes a noun-bearing count to the remove body when the language is Spanish or a count is singular. The English plural body spells Bookmarks and Highlights itself, while the Spanish body reads Se eliminan también: {{bookmarks}} y {{highlights}} and needs each count to name its noun. Dropping the Spanish branch prints bare numbers in the Spanish body.

Governs: `plugins/maibuk-reader/frame-shelf.ts`

### An Enter the IME owns must not search, and Safari's commit Enter is told apart only by keyCode 229

In plugins/maibuk-reader/frame.test.ts, the search and password tests assert that an Enter still composing and Safari's commit Enter with keyCode 229 do nothing. The search handler claims its Enter with preventDefault synchronously, so an unclaimed event proves the handler ran nothing. Dropping the isComposing and keyCode 229 guards makes an IME commit start a search or submit a password mid-composition.

Governs: `plugins/maibuk-reader/frame.test.ts`

### The Reader Frame sandbox omits allow-forms, so the password form submits through a key handler and button click

In plugins/maibuk-reader/frame.test.ts, the password test listens for submit events because the Frame sandbox sets only allow-scripts, so a real browser blocks every form submission. The password therefore travels through the Enter key handler and the Open button click, never a form submit. Switching to a real submit passes in jsdom and fails silently in the deployed Frame.

Governs: `plugins/maibuk-reader/frame.test.ts`

### An Enter the IME owns must not search, and Safari's commit Enter is told apart only by keyCode 229

In plugins/maibuk-reader/frame.test.ts, the search and password tests assert that an Enter still composing and Safari's commit Enter with keyCode 229 do nothing. The search handler claims its Enter with preventDefault synchronously, so an unclaimed event proves the handler ran nothing. Dropping the isComposing and keyCode 229 guards makes an IME commit start a search or submit a password mid-composition.

Governs: `plugins/maibuk-reader/frame.test.ts`

### The hidden-bars focus test tabs until the page takes focus because jsdom ignores inert

In plugins/maibuk-reader/frame.test.ts, the hidden-bars test tabs up to twenty times before it expects the page to hold focus. jsdom ignores the inert attribute, so Tab can stop on a hidden bar button that a browser skips. Assuming the first Tab reaches the page fails in jsdom even though the shipped Frame falls back to the viewer correctly.

Governs: `plugins/maibuk-reader/frame.test.ts`

### Reader's runtime strings live in locales/runtime/ because the host manifest locale files refuse keys naming no manifest field

In plugins/maibuk-reader/i18n.ts, the en and es runtime catalogs live under locales/runtime/, away from the locales/<lang>.json files the host manifest override contract serves. That contract refuses keys that name no localizable manifest field, so runtime strings placed there fail validation. The host supplies the app language at mount and on every change, and the page re-renders from the new value. Moving runtime keys into the manifest locale files breaks the Plugin's locale validation.

Governs: `plugins/maibuk-reader/i18n.ts`

### File metadata is parsed with regular expressions because the Import runs in the Reader Worker

In plugins/maibuk-reader/import-meta.ts, readFileMeta extracts EPUB, CBZ, FB2, MOBI, and PDF title and author with regular expressions and TextDecoder, because the code runs in the Reader Worker where DOMParser does not exist. A file it cannot read returns empty title and author instead of throwing, so one bad file cannot abort an Import scanning a folder. Adding a DOM dependency breaks the Worker path.

Governs: `plugins/maibuk-reader/import-meta.ts`

### A failed MOBI full-name read keeps the EXTH author

In plugins/maibuk-reader/import-meta.ts, mobiMeta reads the MOBI full-name title inside its own try when no EXTH title exists, and a failure leaves an empty title while keeping the author already read from EXTH. The outer readFileMeta catch returns both fields empty, so letting the fallback read throw would discard a valid author. The fallback read must stay contained.

Governs: `plugins/maibuk-reader/import-meta.ts`

### Only the PDF Info dictionary object supplies the Document title and author, never an outline title

In plugins/maibuk-reader/import-meta.ts, pdfInfoDictionary follows the /Info object reference that the trailer or a cross-reference stream names and reads that object's dictionary, skipping any /Title elsewhere in the scanned bytes. An outline item also carries /Title, so scraping the first one would name a chapter as the Document. The newest /Info reference is checked first and only a reference that resolves to an object is used.

Governs: `plugins/maibuk-reader/import-meta.ts`

### The Import rechecks the Shelf for a Fingerprint inside the queued change

In plugins/maibuk-reader/import.ts, sortOne adds an imported entry through updateShelf and checks inside the change that no row already carries the Fingerprint. Another path can shelve the same file while the first one is probed, and that check keeps one file from becoming two Shelf rows. Replacing it with a plain append adds a duplicate whenever two paths import the same file at once.

Governs: `plugins/maibuk-reader/import.ts`

### A File Grant is released only when no Shelf row still names it

releaseUnlessHeld in plugins/maibuk-reader/import.ts reads the Shelf before releasing a grant and keeps the grant when that read fails. Picking the same file again can return the same grant id for a Document that already holds it, so releasing a shared grant breaks that Document's reads. Reversing the rule releases a grant another row still needs.

Governs: `plugins/maibuk-reader/import.ts`, `plugins/maibuk-reader/library.ts`

### Only an already gone File Grant is ignored when releasing

releaseGrant in plugins/maibuk-reader/library.ts ignores a release error whose code is file-missing and rethrows every other failure, and releaseUnlessHeld in import.ts plus the inline release sites in library.ts go through it. The host rejects releasing a grant the Plugin no longer holds with file-missing, which is cleanup's goal state, while a permission or storage failure would leak a grant that counts against Android's persisted-permission cap (ADR 0036). Swallowing every error hides the leak, and rethrowing file-missing fails cleanup for a grant already gone.

Governs: `plugins/maibuk-reader/library.ts`, `plugins/maibuk-reader/import.ts`

### An Import queues File Grant releases and ends failed when one fails

runImport and applyCollisionChoices in plugins/maibuk-reader/import.ts queue the grants they drop and release them after the per-file work, collecting failures before rethrowing. Releasing inside the read try/catch folds a release error into the unreadable-file result and can report one file as both relinked and unreadable. createImporter then emits ImportState failed with the last report rather than announcing a failed Import as done.

Governs: `plugins/maibuk-reader/import.ts`

### One background Import lives in the Reader Worker and outlives the Frame that started it

createImporter in plugins/maibuk-reader/import.ts owns the single ImportState and keeps the finished report until the author dismisses it; runtime.tsx creates it once per activation. The author can open a Document, go Back, and still see the Import card. Moving the Import into the Frame loses the card on navigation and restarts the work.

Governs: `plugins/maibuk-reader/import.ts`, `plugins/maibuk-reader/session.ts`

### A throwing Import subscriber cannot stop the Import or the other subscribers

emit in createImporter in plugins/maibuk-reader/import.ts calls each listener inside its own try/catch. One broken subscriber therefore neither aborts the loop nor rejects the import path that emitted. Removing the catch lets a listener exception skip the remaining listeners and leave the import reporting a failure it did not have.

Governs: `plugins/maibuk-reader/import.ts`

### A failed folder Collection filing is reported with its Collection name instead of dropped

fileInFolderCollection in plugins/maibuk-reader/import.ts returns filed, failed, or none instead of a boolean, so an error from library.fileInCollection is no longer indistinguishable from having nothing to file. recordFiling writes the name to ImportReport.collectionFailed on failure and clears it on a later success, and it clears ImportReport.collection on failure so the card never keeps a stale success; the reverse success clears the failure for the same reason. frame-shelf.ts maps the field to collectionFailedText, and shelf-import.tsx draws it in the Import card footer beside collectionText in both the plain and collision footers. Swallowing the error again leaves the author with a finished Import, no Collection, and no reason.

Governs: `plugins/maibuk-reader/import.ts`, `plugins/maibuk-reader/frame-shelf.ts`, `plugins/maibuk-reader/frame/shelf-import.tsx`

### The Reader Shelf has one stateless service shared by its page and Commands

createShelfService in plugins/maibuk-reader/library.ts keeps no state: each method reads the Shelf or Collections from storage, applies a rule from shelf.ts, and writes the result back. The page and host Commands both call this object, so opening, marking missing, removing, locating, and requesting access behave the same from either entry. Caching the Shelf in the service lets a page action write over a change a Command made.

Governs: `plugins/maibuk-reader/library.ts`

### readGrantRange returns an exactly sized buffer the Worker can transfer

readGrantRange in plugins/maibuk-reader/library.ts reads a File Grant in FILE_READ_MAX_BYTES chunks, stops at a short read, and returns a Uint8Array whose buffer holds exactly the bytes read. session.ts transfers that buffer straight into the bytes reply. Returning a view over a larger buffer would send bytes past the requested range.

Governs: `plugins/maibuk-reader/library.ts`

### fingerprintBytes skips the read for a zero-byte file because the API rejects an empty read

The files.read API requires a length of at least one, so fingerprintBytes in plugins/maibuk-reader/library.ts returns an empty head and fingerprints empty bytes when the file size is 0 instead of calling read. Removing the branch makes an empty file fail with an invalid-parameter error before it can be shelved.

Governs: `plugins/maibuk-reader/library.ts`

### Every Shelf change runs through one serialized read-change-write queue

updateShelf in createShelfService in plugins/maibuk-reader/library.ts chains each change onto shelfQueue, reads the Shelf, applies the change, and writes the sorted result before the next change starts. An Import adding Documents and a Reading Position save therefore cannot read the same Shelf and overwrite each other (#948). Dropping the queue loses one of the two writes.

Governs: `plugins/maibuk-reader/library.ts`

### A Collection name is unique ignoring case, and createCollection reuses the matching Collection

createCollection in plugins/maibuk-reader/library.ts trims the name through collectionName, throws empty-name for a blank name, and reuses an existing Collection whose sameCollectionName matches it ignoring case instead of adding a second one. Names the author sees as the same must not become two Collections. renameCollection refuses a duplicate name for the same reason.

Governs: `plugins/maibuk-reader/library.ts`

### loadShelf propagates a failed read so mutating paths refuse to write over an unread Shelf

loadShelf in plugins/maibuk-reader/library.ts does not catch storage.get, and the mutating methods let that rejection propagate, so a removal or Import stops instead of writing a Shelf it could not read. Returning an empty list on failure instead would let one storage hiccup erase every Document. The comment on updateShelf states the same rule for the queue.

Governs: `plugins/maibuk-reader/library.ts`

### A failed write of the current Document pointer is ignored because a relaunch reopens the Shelf

rememberCurrent in plugins/maibuk-reader/library.ts catches a failed write of CURRENT_DOCUMENT_KEY and continues. The key is a convenience: a relaunch falls back to the Shelf, so the failure costs only the remembered Document. Surfacing it would report a failure the author cannot act on.

Governs: `plugins/maibuk-reader/library.ts`

### Opening a Document marks it opened once, which clears New and makes it most recent

rememberCurrent in plugins/maibuk-reader/library.ts stamps openedAt and lastReadAt the first time a Document is opened, before any Reading Position is saved. shelfStatus reads openedAt to stop showing the Document as new, and the Recent sort uses lastReadAt to put it first. Relying on the first position save instead leaves an opened Document marked new until the author scrolls.

Governs: `plugins/maibuk-reader/library.ts`

### replaceDocument shelves the new Document before touching Collections and old keys

replaceDocument in plugins/maibuk-reader/library.ts first swaps the Shelf rows through updateShelf, then rewrites Collections, deletes the old position, bookmarks, highlights, and text override, and releases the old grant. A failure after the swap leaves stale Collections or keys, never a Shelf missing the new Document. Deleting the old data first can lose the new Document when the Shelf write fails.

Governs: `plugins/maibuk-reader/library.ts`

### A failed Shelf read during shelveGrant keeps the picked File Grant held

shelveGrant in plugins/maibuk-reader/library.ts fingerprints the picked file, then calls updateShelf; when that read throws, the picked grant stays held. The unread Shelf may already name the same grant for another Document, so releasing it on the error path breaks that Document. The comment on releaseUnlessHeld states the same reason.

Governs: `plugins/maibuk-reader/library.ts`

### refreshStates stats every grant before applying states to the current Shelf

refreshStates in plugins/maibuk-reader/library.ts collects a states map from files.stat for the Shelf it read, then calls updateShelf and applies each state to the Shelf as it is then. An Import can add Documents while the stats run, and those additions survive. Applying the states to the shelf read before the stats drops them.

Governs: `plugins/maibuk-reader/library.ts`

### A Document relinked during a state refresh keeps the state its new grant earned

refreshStates in plugins/maibuk-reader/library.ts records each Document's grant with its stat result and skips an entry whose current grant no longer matches. A Document relinked while the stats ran would otherwise be marked missing or unreadable from the old grant. Removing the grant comparison mislabels the relinked Document.

Governs: `plugins/maibuk-reader/library.ts`

### Vendored rendering libraries ship as raw source strings and are evaluated only when a Document opens

In plugins/maibuk-reader/loaders.ts, startPdfCore, foliateSource, purifySource, and withPdfPolyfills hold pdf.js, the foliate parsers, DOMPurify, and the core-js polyfills as ?raw string literals, because the Frame content security policy forbids Workers and relative module imports and the Vite build has no code splitting. pdf.js core starts as a nested classic Worker from blob URLs with a transferred MessagePort, and the foliate parsers ship as one self-contained ESM module because a blob module in an opaque origin cannot resolve a relative specifier. Importing the module starts nothing, and placing a library back behind a normal import breaks the Frame CSP or the opaque-origin module load.

Governs: `plugins/maibuk-reader/loaders.ts`

### The pdf.js core runs as a classic Worker because a module Worker cannot load from a blob URL in the sandbox origin

In plugins/maibuk-reader/loaders.ts, classicPdfCoreSource strips the core's trailing export block and rewrites import.meta.url, because the core is created from a blob: URL in the sandbox frame's opaque origin and Chromium refuses a module Worker's script fetch there while a classic Worker loads the same URL. The core reaches its handler through globalThis.pdfjsWorker, so those two module-only constructs are the only things that must go. Restoring either construct leaves the Worker unloaded with no error text.

Governs: `plugins/maibuk-reader/loaders.ts`

### The reading page hides the host Back because the Frame draws its own Back to the opener

In plugins/maibuk-reader/manifest.json, the document page sets hideBack because the Reader Frame draws its own Back control, which returns to the place that opened the Document (#786). Showing the host Back beside it gives the author two Back controls with different destinations. The flag depends on the Frame control existing, so removing it without dropping hideBack leaves the page with no way back.

Governs: `plugins/maibuk-reader/manifest.test.ts`

### SESSIONS_KEPT truncates the session log without losing per-Document totals

In plugins/maibuk-reader/reading-stats.ts, flush adds each batch into the per-Document ms, read, and word totals before it appends the batch sessions and slices the stored log to SESSIONS_KEPT. The totals therefore stay exact when old sessions fall off the log. Deriving Document totals from the kept sessions undercounts reading time once the log fills.

Governs: `plugins/maibuk-reader/reading-stats.ts`

### A refused Reading Stats write never interrupts reading

In plugins/maibuk-reader/reading-stats.ts, flush catches a refused load or save. The clock exists to record reading, and the author's page turn or close must not reject because storage refused a write. Removing the catch turns a storage refusal into a failed page turn or a failed Document close.

Governs: `plugins/maibuk-reader/reading-stats.ts`

### A second Reading Stats report of the same page keeps that page clock running

In plugins/maibuk-reader/reading-stats.ts, a progress report for the page already open leaves pageFrom alone so the page clock keeps running, while a first report or a page change closes the previous clock. One page turn arrives as several reports, and resetting the clock on each same-page report would drop the time read before the turn. Treating every report as a new page undercounts Reading Stats.

Governs: `plugins/maibuk-reader/reading-stats.ts`

### A return target change relabels every live Frame session

In plugins/maibuk-reader/runtime.tsx, followReturnTarget subscribes to navigation.returnTargetChanged, stores the label, and calls setLanguage on every session. The host replays the current label on subscription, and a session posts its Back text from the runtime's return label, so every mounted Frame must be told again after the target moves. Relabeling only the session that changed leaves other Frames showing a stale Back label.

Governs: `plugins/maibuk-reader/runtime.tsx`

### Back to the in-Frame Shelf clears the remembered Document

In plugins/maibuk-reader/runtime.tsx, onViewChange clears currentEntry and currentDocumentId when a Frame reports the Shelf view. Those fields are what a later Document Frame mount restores from, so leaving them set reopens the Document the author just left. The Shelf view is the reason no Document is open, so the runtime must mirror it.

Governs: `plugins/maibuk-reader/runtime.tsx`

### The documents source rejects on an unreadable Shelf so Canvas labels survive

In plugins/maibuk-reader/runtime.tsx, readShelf lets a storage failure reject instead of returning an empty shelf. The host keeps the stored labels for a failed request but marks a missing resolution Missing, so swallowing the error would make every Document reference look removed. The Canvas Reference source is the one caller that needs the failure surfaced.

Governs: `plugins/maibuk-reader/runtime.tsx`

### A refused Import notice never breaks the Import's listeners

In plugins/maibuk-reader/runtime.tsx, announceFinishedImport ends the notifications.show call with an empty catch. The notice is a courtesy at the end of a finished Import, and a host refusal must not reject the subscription that drives the Import card. Removing the catch turns a refused notification into an unhandled rejection in the Import listener.

Governs: `plugins/maibuk-reader/runtime.tsx`

### Reader's fixtures are written by hand so regeneration is deterministic and needs no PDF, image, or zip library

In plugins/maibuk-reader/scripts/generate-fixtures.mjs, every fixture is built from hand-written bytes with no third-party code, fonts, or images, so the files stay tiny, readable, and byte-for-byte reproducible. The PDF password fixture implements MD5 and RC4 because no PDF library is a Reader dependency, and qpdf is not needed. The script sits in scripts/ because the Plugin tooling prunes the root scripts folder and refuses Node builtins elsewhere in Plugin source. Moving it beside the fixtures or regenerating with a library breaks the import boundary or the determinism.

Governs: `plugins/maibuk-reader/scripts/generate-fixtures.mjs`

### paddedPassword puts the password bytes before the PDF padding, as Algorithm 2 step a requires

In plugins/maibuk-reader/scripts/generate-fixtures.mjs, paddedPassword lays the password's bytes first and fills the remaining 32 bytes from PASSWORD_PADDING. The Standard security handler hashes that order, so putting the padding first shifts it by the password length and hashes the wrong bytes. The password fixture then no longer opens with its password.

Governs: `plugins/maibuk-reader/scripts/generate-fixtures.mjs`

### buildZip stores every entry and writes mimetype first because EPUB requires a stored mimetype at the archive start

In plugins/maibuk-reader/scripts/generate-fixtures.mjs, buildZip writes stored entries with a fixed DOS time and date so the bytes never depend on a library timestamp or compression level. EPUB requires the mimetype entry first and stored, and the writer keeps every entry stored. Compressing the entries or reordering them makes the EPUB fixtures invalid.

Governs: `plugins/maibuk-reader/scripts/generate-fixtures.mjs`

### The PalmDB, PalmDOC, and MOBI headers store every number big-endian

In plugins/maibuk-reader/scripts/generate-fixtures.mjs, buildPalmDoc writes every PalmDB, PalmDOC, and MOBI header field with the big-endian Buffer writers. Those formats define big-endian fields, so the MOBI loader reads the fixture only when the byte order matches. Switching a header field to little-endian makes the fixture unreadable.

Governs: `plugins/maibuk-reader/scripts/generate-fixtures.mjs`

### The AZW3 fixture marks itself KF8 without INDX tables so Reader's damaged-file path is exercised

In plugins/maibuk-reader/scripts/generate-fixtures.mjs, buildAzw3 writes version 8 without the INDX, SKEL, and FRAG tables a real KF8 needs, so Reader detects the format, finds no readable skeleton, and reports the file as damaged. No test depends on a valid KF8 parse, and hand-building those tables would add fixture code with no coverage. Completing the fixture removes the only test of the unreadable AZW3 path.

Governs: `plugins/maibuk-reader/scripts/generate-fixtures.mjs`

### The bench PDF carries 96 uncompressed 420x420 images to reach the 50 MB issue #653 gate

In plugins/maibuk-reader/scripts/generate-fixtures.mjs, LARGE_PDF_PAGES and LARGE_PDF_IMAGE make 96 pages of one raw RGB image each, about 50 MB (96 x 420 x 420 x 3 bytes), the size issue #653's performance gate names. The images stay uncompressed on purpose: the file is large because it carries large image streams like a scanned book, without spending generation time on a compressor. Shrinking or compressing the images drops the fixture below the gate it exists to measure.

Governs: `plugins/maibuk-reader/scripts/generate-fixtures.mjs`

### The bench EPUB carries 320 sections because issue #653 asks for at least 300

In plugins/maibuk-reader/scripts/generate-fixtures.mjs, LARGE_EPUB_SECTIONS is 320, above the 300 sections issue #653 names for the bench EPUB. The bench opens, pages, and searches this fixture to measure the reader at that scale. Lowering the constant below 300 makes the perf fixture stop matching its gate.

Governs: `plugins/maibuk-reader/scripts/generate-fixtures.mjs`

### buildPdfFromBodies exists beside buildPdf so the large fixture can carry raw image bytes

In plugins/maibuk-reader/scripts/generate-fixtures.mjs, buildPdfFromBodies assembles a PDF whose object bodies may be strings or Buffers, with the same classic xref table and fixed trailer. buildPdf stringifies every body, so a raw image would have to become base64 or latin1 text. Reusing buildPdf for the large fixture corrupts the image streams.

Governs: `plugins/maibuk-reader/scripts/generate-fixtures.mjs`

### buildNoisyPng uses seeded low-bit noise that deflate cannot compress, so 800x1200 lands near a megabyte

In plugins/maibuk-reader/scripts/generate-fixtures.mjs, buildNoisyPng adds three seeded pseudo-random bits per channel from a small LCG so two seeds never produce the same bytes. Low-bit noise defeats the long runs deflate exploits, so an 800x1200 page comes out around a megabyte, the size the Android emulator lane wants from a page image. A flat or smoother image compresses far smaller and changes what that lane measures.

Governs: `plugins/maibuk-reader/scripts/generate-fixtures.mjs`

### buildNoisyPng takes the LCG's high bits because its low bits repeat quickly

In plugins/maibuk-reader/scripts/generate-fixtures.mjs, the noise function shifts the LCG output right by 29 to take its high bits. A small LCG's low bits cycle quickly, so low-bit noise would repeat and compress far smaller than the emulator lane's target. Changing the shift weakens the fixture's entropy and its size.

Governs: `plugins/maibuk-reader/scripts/generate-fixtures.mjs`

### FailingStorage creates its Shelf write log lazily because Map's constructor sets before subclass fields initialize

FailingStorage extends Map in plugins/maibuk-reader/session.test.ts and overrides set; Map's constructor calls set for seeded entries before the subclass field initializers run. shelfWrites is created with ??= inside set and then reset to an empty array by its field initializer, which keeps the seeded rows out of the log. Initializing the field normally throws on the constructor's set call, and logging the seeds breaks the no-write assertions.

Governs: `plugins/maibuk-reader/session.test.ts`

### Reader's Back returns to the place that opened the Document and opens the Shelf only without one

followReturnTarget and leaveReading in plugins/maibuk-reader/runtime.tsx keep the host's return label; the Frame labels Back as Back to {place} and posts the return instead of opening the Shelf. The Shelf opens only when the host has no return target or the return does not happen (#786). Sending every Back to the Shelf drops the page the author came from.

Governs: `plugins/maibuk-reader/session.test.ts`

### A stored Reading Position without a kind reads as a one-based page

In readPosition in plugins/maibuk-reader/session.ts, a stored value with no kind and a numeric page becomes a page position one lower than the stored number. Shelf rows written before Reading Position carried a kind used the one-based page the Shelf still shows, so the fallback keeps those saved positions on the right page. Dropping the fallback makes every pre-kind row resume one page late.

Governs: `plugins/maibuk-reader/session.ts`

### The Shelf view writer keeps one write in flight and coalesces the rest

In coalescedShelfViewWriter in plugins/maibuk-reader/session.ts, one save runs at a time, a running save keeps only the newest pending settings, and a failed save is dropped so the author keeps the Shelf as shown. A burst of view changes therefore costs at most two writes. Saving every change concurrently races the stored view, and serializing every change makes a burst cost one write per change.

Governs: `plugins/maibuk-reader/session.ts`

### openGeneration drops an open that a released Document superseded

In createReaderSession in plugins/maibuk-reader/session.ts, releaseDocument bumps openGeneration and sendOpen rechecks it after every await before posting `open`. A release or switch while an earlier open is still loading must not post that stale open into the new Frame. Removing the checks lets a superseded open arrive after the next Document open and draw the wrong file.

Governs: `plugins/maibuk-reader/session.ts`

### Reading Position saves run in order so the latest save wins

In createReaderSession in plugins/maibuk-reader/session.ts, pendingPosition chains every save so saves run one after another, latest last. Two concurrent saves would read and write the same Shelf row and lose one update, and `back` awaits the tail so the Shelf draws the Position the author just left. Dropping the chain lets a slow save overwrite a newer position.

Governs: `plugins/maibuk-reader/session.ts`

### Bookmarks writes are queued because each write carries the whole list

In createReaderSession in plugins/maibuk-reader/session.ts, pendingBookmarks chains each save so a slow write never lands after a newer one. Every write carries the whole bookmark list, so a late write would restore an older list. Removing the queue reorders writes and loses bookmarks added in between.

Governs: `plugins/maibuk-reader/session.ts`

### A failed cover-driven Shelf publish keeps the drawn rows

In the onFinished handler of createCoverJobs in plugins/maibuk-reader/session.ts, a Shelf publish failure is caught and the rows already drawn stay. The next redraw asks for the next cover, so a transient failure heals without a retry loop. Propagating the failure leaves the Frame with no Shelf update at all.

Governs: `plugins/maibuk-reader/session.ts`

### Collections are optional and a refused read draws the Shelf without them

In collectionsOrNone in plugins/maibuk-reader/session.ts, a failed loadCollections returns an empty list so the Shelf still draws. Collections are an accessory to the Shelf, and a storage refusal must not leave the author with no Shelf. Propagating the refusal replaces the whole Shelf with an error.

Governs: `plugins/maibuk-reader/session.ts`

### An Import redraws the Shelf rows as files arrive

In drawImport in plugins/maibuk-reader/session.ts, a running Import on the Shelf reloads and republishes the Shelf after drawing the import state. Imported Documents then appear as they are added instead of all at the end. Dropping the row reload leaves the author watching an unchanged Shelf until the Import finishes.

Governs: `plugins/maibuk-reader/session.ts`

### A failed Import-driven Shelf redraw keeps the drawn rows

In drawImport in plugins/maibuk-reader/session.ts, the Shelf reload after an import change catches its failure and keeps the rows already drawn. The next file or the Import finish redraws them, so a transient read failure does not blank the Shelf. Propagating the failure replaces the Shelf with an error.

Governs: `plugins/maibuk-reader/session.ts`

### An Import draws its first file and every status change at once

In onImportChange in plugins/maibuk-reader/session.ts, only files that arrive while the status is already running are throttled; the first file and every status change draw immediately. The author sees the Import start and finish without the throttle delay, while a long run of files costs at most one redraw per throttle. Throttling every change hides the start and finish.

Governs: `plugins/maibuk-reader/session.ts`

### The Markdown export copies its bytes into the Worker realm's Uint8Array

In exportHighlights in plugins/maibuk-reader/session.ts, Markdown bytes are copied with Uint8Array.from before client.files.save. The SDK checks that the buffer belongs to the Worker realm, and an array produced in another realm fails that check. Passing the encoder result directly makes Export Markdown fail.

Governs: `plugins/maibuk-reader/session.ts`

### A Word Lookup failure reads as not found, matching the editor

In answerLookUp in plugins/maibuk-reader/session.ts, any lookup error posts a null definition so the Frame shows its not-found state. The editor treats a failed Word Lookup the same way, and an offline or refused lookup must not present an error the author cannot act on. Reporting the failure instead makes Reader and the editor disagree for the same word.

Governs: `plugins/maibuk-reader/session.ts`

### A queued Reading Position save keeps the Document it was read from

In handleMessage in plugins/maibuk-reader/session.ts, the position case captures entry as `current` before chaining savePosition. A Document switch while an earlier save is still queued must not file that position under the next Document. Reading entry inside savePosition instead stores the position under whichever Document is open when the queue reaches it.

Governs: `plugins/maibuk-reader/session.ts`

### A failed Shelf progress update keeps the stored Reading Position

In savePosition in plugins/maibuk-reader/session.ts, the position write and the Shelf row update are separate, and a failed row update keeps the previous row because the Position is already stored. The author can still resume from the saved Position when the Shelf progress lags. Failing the whole save because the row update failed would discard a Position that was written.

Governs: `plugins/maibuk-reader/session.ts`

### Document metadata is optional and a failed update keeps the Shelf row

In applyMeta in plugins/maibuk-reader/session.ts, a refused Shelf update leaves the existing row in place. A Document's own title, author, and cover improve the imported row, so a storage refusal must not remove the row. Propagating the failure after taking the metadata loses the row the author can still read.

Governs: `plugins/maibuk-reader/session.ts`

### A failed unreadable-state update leaves the advisory Shelf state

In markUnreadable in plugins/maibuk-reader/session.ts, a refused Shelf update is ignored because the Frame has already told the author the Document failed. The Shelf state only refines the row label, so the refusal does not change what the author sees. Propagating it turns one load error into a second error.

Governs: `plugins/maibuk-reader/session.ts`

### SHA-256 is implemented in plain TypeScript and fed in slices so the Worker keeps answering

In plugins/maibuk-reader/sha256.ts, createSha256 implements FIPS 180-4 directly because the Fingerprint is built in a Worker started from a blob: URL, which is not a secure context and has no crypto.subtle. The same implementation runs in the Worker, the app, and tests, so a digest matches everywhere. The hash takes the message in slices and the Fingerprint yields between them, because one long pure hash would hold a slow device's Worker past the host heartbeat.

Governs: `plugins/maibuk-reader/sha256.ts`, `plugins/maibuk-reader/shelf.ts`

### The no-subtle Fingerprint test installs a crypto without subtle instead of editing the realm prototype

In plugins/maibuk-reader/shelf.test.ts, the fallback Fingerprint test calls withoutSubtleCrypto from src/test/support/worker-crypto.ts, which swaps globalThis.crypto for a stand-in without subtle that keeps the realm's other members, and restores the original property descriptor afterwards. The Plugin Worker runs on a blob: origin that is not a secure context, so its crypto lacks subtle, and the Fingerprint must still match the one with subtle. Deleting subtle from the realm crypto and its prototype mutates internals every later test shares; a stand-in leaves the realm untouched. Node and jsdom define globalThis.crypto as configurable, so the swap can replace it; a non-configurable global would refuse it.

Governs: `plugins/maibuk-reader/shelf.test.ts`, `src/test/support/worker-crypto.ts`

### The Fingerprint hashes in slices and yields so the Worker answers the host heartbeat

In fingerprint in plugins/maibuk-reader/shelf.ts, FINGERPRINT_SLICE is 8 KB and the hash yields after each slice. The yield gives a slow device time to answer the host's one-second heartbeat during a long hash. Hashing a whole window without yielding holds the Worker and misses the heartbeat.

Governs: `plugins/maibuk-reader/shelf.test.ts`, `plugins/maibuk-reader/shelf.ts`

### The Fingerprint yields through a macrotask so a queued host message runs

In yieldToEventLoop in plugins/maibuk-reader/shelf.ts, the yield resolves from setTimeout with zero delay rather than a microtask. A macrotask turn lets the Worker answer a host message already queued behind the hash. A microtask yield drains before the message queue and does not keep the Worker responsive.

Governs: `plugins/maibuk-reader/shelf.ts`

### Reattaching a Missing Document requires a matching Fingerprint

In plugins/maibuk-reader/shelf.ts, reattach relinks the picked file to the Missing Document only when the picked Fingerprint equals the stored one, and a mismatch returns fingerprint-mismatch without touching the Shelf. The Document keeps its id and Reading Position, so attaching a different file would resume the author at a position that belongs to another book. Dropping the check lets any chosen file adopt the missing Document's history.

Governs: `plugins/maibuk-reader/shelf.ts`

### Imported fonts are stored as File Grants, never bytes

In ImportedFont in plugins/maibuk-reader/shelf.ts, the stored record keeps the host File Grant rather than the font bytes. The bytes stay on the device with the author's file and out of Plugin storage and Backups, while the Frame reads them on demand through the grant. Storing the bytes puts font files into Backups and duplicates the author's file.

Governs: `plugins/maibuk-reader/shelf.ts`

### Stepped settings round away float noise after snapping

In stepped in plugins/maibuk-reader/shelf.ts, the snapped value is rounded to three decimals after clamping. A 0.1 step produces values such as 1.7000000000000002 that otherwise reach stored settings and the UI. Removing the rounding stores and displays binary float artifacts.

Governs: `plugins/maibuk-reader/shelf.ts`

### finishedAt is stamped once and survives later reading

In withProgress in plugins/maibuk-reader/shelf.ts, finishedAt is stamped the first time the entry reaches finished and is never cleared when progress later drops below the threshold. A reread or a jump back must not erase when the author first finished the Document. Recomputing it on every update loses that first-finished date.

Governs: `plugins/maibuk-reader/shelf.ts`

### The deflated archive fixture keeps the EPUB mimetype entry stored

In plugins/maibuk-reader/test-support.ts, deflatedArchive deflates every entry except mimetype, which stays at compression level 0 because EPUB requires the mimetype entry stored. The committed fixtures are all stored, so this copy is the only fixture a test can use to see the Frame inflate an entry. Deflating mimetype makes an invalid EPUB.

Governs: `plugins/maibuk-reader/test-support.ts`

### The zip reader opens an archive through ranged central-directory reads and rejects DRM-protected content

In plugins/maibuk-reader/zip.ts, openZip reads only the end-of-central-directory record and the central directory through ranged reads, and an entry's bytes only when a caller asks for them, so opening a large EPUB or CBZ never reads the whole file into the Worker. It classifies META-INF/encryption.xml: obfuscated fonts are still readable, while protection that names content or names no file makes the Document DRM-protected. Reversing the range rule reads whole archives into the Worker, and ignoring the encryption rule opens Documents whose text cannot be decrypted.

Governs: `plugins/maibuk-reader/zip.ts`

### The end-of-central-directory scan covers the longest comment a zip may carry

In plugins/maibuk-reader/zip.ts, EOCD_WINDOW is the 22-byte EOCD record plus 65535 bytes, because a zip comment can be as long as its 16-bit length field and pushes the record that far from the end. A smaller window misses archives with long comments and reports them as lacking a zip directory. The scan walks backward from the end of the window to the first matching signature.

Governs: `plugins/maibuk-reader/zip.ts`

### A ZIP64 archive is rejected as corrupt instead of read through its 32-bit sentinel fields

In plugins/maibuk-reader/zip.ts, ZIP64_MARKER is 0xffffffff, the value a ZIP64 archive writes where a classic count, size, or offset overflows, and openZip throws corrupt when any of those fields carries it. Reading a sentinel as a real number points the directory read at the wrong bytes. Supporting ZIP64 means reading the ZIP64 records instead of rejecting the archive.

Governs: `plugins/maibuk-reader/zip.ts`

### Reader's Back to Shelf Command returns to the page that opened the reader

In plugins/maibuk-reader/frame/entry.ts, the backToShelf Command calls leave, which posts the same back message as the reading bars' Back. plugins/maibuk-reader/runtime.tsx leaveReading calls navigation.return when the host reported a return label and only opens the Shelf page otherwise. A reader opened from a Canvas Reference therefore returns to that Canvas; opening the Shelf page unconditionally would strand the author away from the Canvas they came from.

Governs: `plugins/maibuk-reader/frame/entry.ts`, `plugins/maibuk-reader/runtime.ts`

### import-report.ts stays DOM-free so the node-run shelf frame test can share the Import report builder

In plugins/maibuk-reader/import-report.ts, emptyReport, copyReport, and the ImportReport type family live apart from the import runner in import.ts. import.ts value-imports library.ts, which reaches the Plugin SDK barrel and its UI module, while frame-shelf.test.ts runs in the node Vitest project and cannot load React or the DOM. A private copy of the default report shape in that test drifts silently when a field is added; sharing the builder turns a missed default into a type error. import.ts re-exports the module so existing importers stay unchanged, and import-boundary.test.ts fails if a runtime import or re-export reappears in import-report.ts.

Governs: `plugins/maibuk-reader/import-report.ts`, `plugins/maibuk-reader/import.ts`, `plugins/maibuk-reader/frame-shelf.test.ts`, `plugins/maibuk-reader/import-boundary.test.ts`
