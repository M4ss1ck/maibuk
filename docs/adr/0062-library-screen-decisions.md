---
status: accepted
---

# Library screen decisions

Decisions in the smaller Library screens: the projects page, Export, Metrics, Release Notes, and the Version panel, plus the Book editor and Ephemeral screens in src/pages/BookEditor.tsx and src/pages/Ephemeral.tsx, and the PDF fonts in src/features/pdf-fonts/. They were recovered from code comments under ADR 0045.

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

In src/components/gallery/useGalleryFocus.ts focusedIdRef stores the focused item's id outside React state, for every Gallery and layout. Storing it in state rerenders the grid on every focus change inside a card. That rerender lets the card row take focus back from the open status popover.

Governs: `src/components/gallery/useGalleryFocus.ts`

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

In src/components/gallery/useGalleryFocus.ts the focus capture accepts a row (data-key on a card, data-row-id in the List) only when the Gallery container holds it. React focus events bubble through portals, so a status popover option also carries data-key outside the Gallery. Accepting portal rows corrupts focusedIdRef with popover options.

Governs: `src/components/gallery/useGalleryFocus.ts`

### Gallery focus waits for a card that is not drawn yet.

In src/components/gallery/useGalleryFocus.ts withCard watches the container with a MutationObserver when the card is missing, scrolls to it through revealCard, and stops as soon as focus moves elsewhere. A GridList draws its cards after the layout effect, and the Notes grid draws only the visible ones, so focusing at once loses focus to body when the author zooms from List to cards.

Governs: `src/components/gallery/useGalleryFocus.ts`

### Single documents reuse the book PDF pipeline

src/features/export/document-pdf.ts generateDocumentPdf reuses the book PDF pipeline and omits cover, contents, and chapter numbering.

Governs: `src/features/export/document-pdf.ts`

### Endnote arrow stays out of PDFs

src/features/export/html-sanitizer.ts ENDNOTE_BACKLINK selects the endnote arrow link that built-in PDF fonts cannot draw.

Governs: `src/features/export/html-sanitizer.ts`

### Image layout carries into export classes

src/features/export/html-sanitizer.ts carryImageFigureLayout copies alignment and width to classes and inline style before data attributes are stripped.

Governs: `src/features/export/html-sanitizer.ts`

### Custom properties strip for EPUB validation

src/features/export/html-sanitizer.ts sanitizeHtmlForEpub removes CSS custom properties that EPUB validators reject and drops an empty style attribute.

Governs: `src/features/export/html-sanitizer.ts`

### List repair prevents Paged.js errors

src/features/export/html-sanitizer.ts processChapterHtml repairs orphan list items so Paged.js rendering stays valid.

Governs: `src/features/export/html-sanitizer.ts`

### Heavy exporters load on demand

src/features/export/index.ts index barrel omits re-exports for the PDF and image exporters so screens avoid loading them upfront.

Governs: `src/features/export/index.ts`

### Chapter href map keys and values

src/features/export/internal-link-export.ts ExportLinkContext.chapterHref maps each chapter id to a package relative href.

Governs: `src/features/export/internal-link-export.ts`

### Inline styles preserve the editor look in PDFs

src/features/export/pdf-content-renderer.tsx renderHtmlContent converts sanitized HTML and inline span and mark styles so PDFs keep the editor look.

Governs: `src/features/export/pdf-content-renderer.tsx`

### Embedded families follow the mapped family

src/features/export/pdf-content-renderer.tsx embeddedFontFamilies returns embedded families that follow a mapped inline family for missing code points.

Governs: `src/features/export/pdf-content-renderer.tsx`

### Line height returns undefined for unsupported values

src/features/export/pdf-content-renderer.tsx blockLineHeight returns a finite positive unitless line height and undefined for missing, px, or normal values.

Governs: `src/features/export/pdf-content-renderer.tsx`

### Renderer expects sanitized HTML

src/features/export/pdf-content-renderer.tsx renderHtmlContent expects HTML that processChapterHtml sanitizes first.

Governs: `src/features/export/pdf-content-renderer.tsx`

### Fonts register once outside the shell bundle

src/features/export/pdf-font-registration.ts embeddedPdfFontFamilies registers each family once per session and stays out of the shell bundle through generator only imports.

Governs: `src/features/export/pdf-font-registration.ts`

### Font families follow catalog order

src/features/export/pdf-font-registration.ts embeddedPdfFontFamilies returns families for text in catalog order or undefined when built-in fonts suffice.

Governs: `src/features/export/pdf-font-registration.ts`

### Storage errors read as no installed font

src/features/export/pdf-font-registration.ts embeddedPdfFontFamilies treats storage errors as no installed font.

Governs: `src/features/export/pdf-font-registration.ts`

### Unreadable fonts skip this run

src/features/export/pdf-font-registration.ts embeddedPdfFontFamilies skips fonts it cannot read for the current run.

Governs: `src/features/export/pdf-font-registration.ts`

### createPdfStyles measures dimensions in points

createPdfStyles in src/features/export/pdf-styles.ts treats every StyleSheet dimension as points and takes its settings from PdfExportOptions.

Governs: `src/features/export/pdf-styles.ts`

### codeFontFamily puts Courier first

createPdfStyles in src/features/export/pdf-styles.ts puts Courier before embedded families in codeFontFamily because react-pdf picks the first family that can draw each code point.

Governs: `src/features/export/pdf-styles.ts`

### builtInFontsCanRender gates embedded PDF fonts

builtInFontsCanRender in src/features/export/pdf-text-support.ts decides embedded PDF font use because pdfkit standard fonts keep only the low byte outside WinAnsi.

Governs: `src/features/export/pdf-text-support.ts`

### WIN_ANSI_CHARS mirrors the encoder table

WIN_ANSI_CHARS in src/features/export/pdf-text-support.ts mirrors the pdfkit encoder by decoding all 256 windows-1252 bytes instead of listing characters by hand.

Governs: `src/features/export/pdf-text-support.ts`

### bookPdfText skips metadata when a cover image is present

bookPdfText in src/features/export/pdf-text-support.ts excludes title, authorName, and subtitle when coverImagePath is set because a cover image replaces the text cover and those strings are never drawn.

Governs: `src/features/export/pdf-text-support.ts`

### hyphenateWord breaks CJK runs per character

hyphenateWord in src/features/export/pdf-text-support.ts gives every CJK character a zero-width break because react-pdf layout otherwise drops text past the first line.

Governs: `src/features/export/pdf-text-support.ts`

### mergeAggregatePayloads never paginates streaks

mergeAggregatePayloads in src/features/metrics/aggregates/compute.ts returns the first streak payload unchanged because streak math is not linear across chunks and streaks compute in one shot from day totals.

Governs: `src/features/metrics/aggregates/compute.ts`

### computeHeatmap measures intensity not net words

computeHeatmap in src/features/metrics/aggregates/compute.ts counts only typed and pasted words because deletions do not subtract from a writing day intensity.

Governs: `src/features/metrics/aggregates/compute.ts`

### MAX_SOURCE_EVENTS_PER_SEGMENT bounds synced meta

MAX_SOURCE_EVENTS_PER_SEGMENT in src/features/metrics/events-repo.ts caps source events per daily segment at 250 so the encrypted meta payload with source ids stays under the sync server per-field limit.

Governs: `src/features/metrics/events-repo.ts`

### compactUnpushedRawMetricEvents splits aggregates losslessly

compactUnpushedRawMetricEvents in src/features/metrics/events-repo.ts caps each daily segment because aggregates embed source ids for cross-device dedup in synced meta and the read side sums aggregates per date.

Governs: `src/features/metrics/events-repo.ts`

### syncMetricsRows compacts events and keeps tombstones row-level

syncMetricsRows in src/features/metrics/metrics-sync.ts sends compacted immutable daily segments through generic objects while tombstones stay row-level so category purges keep tombstone-wins semantics.

Governs: `src/features/metrics/metrics-sync.ts`

### PUSH_CONCURRENCY batches metrics uploads

PUSH_CONCURRENCY in src/features/metrics/metrics-sync.ts pushes ten rows at a time because one request per row lets a backlog drain as serial requests and hangs the first sync.

Governs: `src/features/metrics/metrics-sync.ts`

### pushInChunks marks rows pushed serially

pushInChunks in src/features/metrics/metrics-sync.ts pushes a chunk in parallel then marks rows pushed serially because concurrent local database writes can race and lose an update.

Governs: `src/features/metrics/metrics-sync.ts`

### writeWatermark tolerates unavailable localStorage

writeWatermark in src/features/metrics/metrics-sync.ts swallows a localStorage failure because the next pull refetches a tail window and the server enforces tombstone-wins.

Governs: `src/features/metrics/metrics-sync.ts`

### syncMetricsRows pulls tombstones before events

syncMetricsRows in src/features/metrics/metrics-sync.ts pulls tombstones first so tombstone-wins applies to concurrently pulled events.

Governs: `src/features/metrics/metrics-sync.ts`

### syncMetricsRows compacts before pushing events

syncMetricsRows in src/features/metrics/metrics-sync.ts compacts local raw events before pushing so sync volume stays bounded after writing, first-device backlogs, and cutover resets.

Governs: `src/features/metrics/metrics-sync.ts`

### decodeRemoteEvent leaves undecryptable rows on the server

decodeRemoteEvent in src/features/metrics/metrics-sync.ts returns null for undecryptable rows so they stay on the server for a device with the right key.

Governs: `src/features/metrics/metrics-sync.ts`

### purgeMetricCategory invalidates all aggregate caches

purgeMetricCategory in src/features/metrics/purge.ts invalidates every aggregate cache after a category purge because enumerating affected aggregates can go stale for future keys.

Governs: `src/features/metrics/purge.ts`

### MetricsCategory separates data collection from view preference

MetricsCategory in src/features/metrics/types.ts treats writing and time as data-collection categories that purge rows when off and engagement as a view-only preference derived from session events gated by time.

Governs: `src/features/metrics/types.ts`

### EventType reserves ai.inserted and ai.edited

EventType in src/features/metrics/types.ts reserves ai.inserted and ai.edited without emitting them in v1.

Governs: `src/features/metrics/types.ts`

### CJK_PUNCTUATION excludes letters and numbers through its lookahead

CJK_PUNCTUATION in src/features/metrics/word-count.ts excludes letters and numbers in CJK and fullwidth blocks through the lookahead in countWords.

Governs: `src/features/metrics/word-count.ts`

### countWords avoids Intl.Segmenter for stable stored counts

countWords in src/features/metrics/word-count.ts uses its own token rules instead of Intl.Segmenter because ICU versions make devices store different counts for the same Chapter and sync reads them as edits.

Governs: `src/features/metrics/word-count.ts`

### PDF font pins stay upstream and coverage lists only code points in every style.

In src/features/pdf-fonts/catalog.ts, PDF_FONT_CATALOG pins Latin and CJK files to upstream commits and never mirrors them. The coverage ranges are the intersection of fontkit characterSet over every file of a font, so listed code points exist in every style the exporter may request. Re-pinning without regenerating coverage or changing pins silently misreports what installed fonts cover, and an old device copy reads as not installed.

Governs: `src/features/pdf-fonts/catalog.ts`

### A PDF font joins the embed stack only for code points earlier fonts do not cover.

In src/features/pdf-fonts/catalog.ts, pdfFontPlan adds a font only when addedBy returns code points not already covered. A Latin-only book therefore never loads the CJK font. Scanning every installed font into the stack embeds unused fonts and inflates the PDF.

Governs: `src/features/pdf-fonts/catalog.ts`

### Download offers ignore code points the built-in PDF fonts render when no font is embedded.

In src/features/pdf-fonts/catalog.ts, pdfFontPlan filters uncovered points through builtInFontsCanRender when stack is empty. Built-in fonts still draw WinAnsi characters, so only characters they cannot show justify a download and Latin does not fix an emoji. Once a font is embedded every uncovered character counts as a gap.

Governs: `src/features/pdf-fonts/catalog.ts`

### PDF font offers pick the font covering the most uncovered code points first.

In src/features/pdf-fonts/catalog.ts, pdfFontPlan greedily selects the candidate that adds the most offered code points. Mixed text therefore suggests CJK before Latin and a Polish book suggests Latin alone. Catalog order alone offers the weaker font first and can suggest a download that leaves the common script uncovered.

Governs: `src/features/pdf-fonts/catalog.ts`

### PDF font installation verifies all files before writing and marks completion last.

In src/features/pdf-fonts/install.ts, installPdfFont fetches and verifies every pinned file before any write, then writes files before the pin marker. A wrong download writes nothing and a partial install reads as not installed. Writing first or marking first exposes a broken font as installed.

Governs: `src/features/pdf-fonts/install.ts`

### The PDF fonts store stays unpersisted because installed files are the device truth.

In src/features/pdf-fonts/store.ts, usePdfFonts holds installed ids only in memory; refresh derives them from getPdfFontFiles through isPdfFontInstalled. Persisting the list lets it drift from files deleted, replaced, or re-pinned on the device. Removing the in-memory derivation makes the store report fonts that are not on disk.

Governs: `src/features/pdf-fonts/store.ts`

### PdfFont coverage lists code points present in every file of the font.

In src/features/pdf-fonts/types.ts, PdfFont.coverage holds hex start-end ranges present in every one of its files. The exporter asks for arbitrary styles, so a code point listed from only one style renders with a fallback glyph in another style. A union instead of the intersection overstates coverage.

Governs: `src/features/pdf-fonts/types.ts`

### The PDF embed stack follows catalog order.

In src/features/pdf-fonts/types.ts, PdfFontPlan.stack lists fonts to embed in catalog order. pdfFontPlan in src/features/pdf-fonts/catalog.ts builds the stack by scanning PDF_FONT_CATALOG, so order stays deterministic across calls. Reordering breaks deterministic plans that embedders compare.

Governs: `src/features/pdf-fonts/types.ts`

### One file-naming rule names changelogs in the loader, guard, and raw URLs.

In src/features/releases/bundled.ts, loadersByLocale accepts only paths whose slice matches releaseNotesFile(locale) from src/features/releases/release-notes-parity.ts. The same rule names the file in the parity guard and in the raw URL a newer Release reads. Independent naming makes one path find a file another path misses.

Governs: `src/features/releases/bundled.ts`

### Release notes language extraction mirrors src/i18n.ts base-language handling.

In src/features/releases/bundled.ts, releaseNotesLanguage splits on the first hyphen, trims, and lowercases. It mirrors the base-language extraction in src/i18n.ts, turning es-ES into es. Reading the full tag instead misses the CHANGELOG.es.md loader.

Governs: `src/features/releases/bundled.ts`

### Cached bundled notes stay synchronously available for English and fileless languages.

In src/features/releases/bundled.ts, cachedBundledReleaseNotes returns BUNDLED_RELEASES immediately for en or a locale with no loader. That readiness lets the dialog read notes synchronously on first render while other languages load. Making English wait on a loader leaves the first render empty.

Governs: `src/features/releases/bundled.ts`

### Bundled release notes fall back to English so the notes dialog is never empty.

In src/features/releases/bundled.ts, loadBundledReleaseNotes returns BUNDLED_RELEASES while a language loads, when it has no file, and when loading fails. The bundled English notes keep the dialog populated in every failure mode. Propagating the load failure shows an empty notes dialog.

Governs: `src/features/releases/bundled.ts`

### Release checks read Releases rather than tags.

In src/features/releases/release-check.ts, RELEASES_URL calls the GitHub Releases endpoint because release.yml publishes a Release only after every platform builds. A tag exists as soon as it is pushed, and drafts never reach an unauthenticated caller. Reading tags offers builds whose platforms are not ready or hides them behind drafts.

Governs: `src/features/releases/release-check.ts`

### The changelog fallback bypasses the unauthenticated GitHub API rate limit.

In src/features/releases/release-check.ts, CHANGELOG_FALLBACK_URL reads the English changelog from raw.githubusercontent on main. Unauthenticated callers get 60 API requests an hour per IP and shared addresses can spend them, while the raw host is not counted and answers CORS-open in every webview. In the window before release.yml publishes, that fallback can list a Release the Update and Download Page do not offer yet.

Governs: `src/features/releases/release-check.ts`

### Localized release note URLs use the CORS-open raw host at the release tag.

In src/features/releases/release-check.ts, localizedReleaseNotesUrl builds the raw.githubusercontent URL at the given tag with releaseNotesFile(locale). The raw host answers CORS-open so every webview can fetch it. Using the API host subjects language switches to the unauthenticated rate limit.

Governs: `src/features/releases/release-check.ts`

### Release tags add v to the stored release number.

In src/features/releases/release-check.ts, releaseTag prefixes v to a ReleaseNotes.number. Releases are tagged v<number> while ReleaseNotes.number drops the v in src/features/releases/release-notes.ts. Dropping the prefix fetches a tag that does not exist.

Governs: `src/features/releases/release-check.ts`

### Localized fetch caches empty answers from the file but retries failed requests.

In src/features/releases/release-check.ts, fetchLocalizedReleaseNotesResult marks 404, unreadable grammar, and files listing other Releases as cacheable empty answers. Network errors and other non-OK statuses return cacheable false so the caller retries instead of caching the miss. Caching failures hides localized notes until a new release arrives.

Governs: `src/features/releases/release-check.ts`

### Localized fetch answers an empty map on failure so callers fall back to English.

In src/features/releases/release-check.ts, fetchLocalizedReleaseNotes returns an empty map for English, missing files, unreadable files, and failed requests. Callers then show the Release English body rather than hiding the update. Throwing instead of answering empty breaks that fallback contract.

Governs: `src/features/releases/release-check.ts`

### Localized newer release loading shares one request per language and newest tag.

In src/features/releases/release-check.ts, loadLocalizedNewerReleases deduplicates through PENDING and reads only the newest tag file. The language switch and update check share the request, and a language switch costs no Releases API call. Repeating requests spends the unauthenticated rate limit and can store stale notes.

Governs: `src/features/releases/release-check.ts`

### Localized notes are stored only when the newer release list has not been replaced.

In src/features/releases/release-check.ts, loadLocalizedNewerReleases checks the store newest number before setLocalizedNewerReleases. A check that ran meanwhile replaces the list, so notes fetched for the old list do not belong to the new one. Storing them attaches the wrong language notes to current releases.

Governs: `src/features/releases/release-check.ts`

### Release checks repeat within half an hour so hotfixes reach long-running apps.

In src/features/releases/release-check.ts, RELEASE_CHECK_INTERVAL_MS is 30 minutes. A hotfix should reach a long-running app within half an hour even without a relaunch. A longer interval delays hotfix notices past that bound.

Governs: `src/features/releases/release-check.ts`

### The changelog fallback returns null when the file cannot answer for newer releases.

In src/features/releases/release-check.ts, newerReleasesFromChangelog maps CHANGELOG_FALLBACK_URL through parseChangelog and returns null on a failed read or grammar problems. The page it reads is the one release.yml publishes for that tag. Returning an empty list instead of null discards the last known update list.

Governs: `src/features/releases/release-check.ts`

### Release checks keep the last known update when a request fails.

In src/features/releases/release-check.ts, checkForNewerReleases falls back to newerReleasesFromChangelog when GitHub refuses, including a spent rate limit. A failed request leaves the stored list untouched, so going offline does not retract an update the author was told about. Clearing the list on failure hides available updates.

Governs: `src/features/releases/release-check.ts`

### Dev-build detection returns false where no Tauri identifier exists.

In src/features/releases/release-check.ts, defaultIsDevBuild catches import and identifier failures from @tauri-apps/api/app and returns false. On the web and in jsdom there is no Tauri identifier to read. Treating that platform failure as a dev build disables release checks in the web build.

Governs: `src/features/releases/release-check.ts`

### Release checks run at launch and on visibility after the interval, never on web or dev builds.

In src/features/releases/release-check.ts, installReleaseCheck runs once at launch and again when the app becomes visible after RELEASE_CHECK_INTERVAL_MS. The web build is served from main and has nothing to download, and a .dev identifier build must not offer to install a Release over itself. Checking either build offers an update path that cannot apply.

Governs: `src/features/releases/release-check.ts`

### Translated changelogs mirror English releases, sections, and item counts one to one.

In src/features/releases/release-notes-parity.ts, the header defines parity as the same Releases in the same order, the same section kinds in the same order, and the same item count per section. This module is the pure comparison the guard runs over repository files and parsed notes never reach a reader through it. Relaxing the invariant lets a translation drop or reorder release content silently.

Governs: `src/features/releases/release-notes-parity.ts`

### releaseNotesFile is the single naming rule for changelog files.

In src/features/releases/release-notes-parity.ts, releaseNotesFile returns CHANGELOG.md for en and CHANGELOG.<locale>.md otherwise. The bundled loader, the parity guard, and raw URLs for newer Releases all name files through it. Independent naming drifts so one path finds a file another path misses.

Governs: `src/features/releases/release-notes-parity.ts`

### Section keys pair repeated kinds by occurrence.

In src/features/releases/release-notes-parity.ts, keyedSections names each section by kind and occurrence index. Two Added blocks in one Release therefore pair in order instead of collapsing into one entry in compareSections. Keying by kind alone compares the wrong blocks and reports false mismatches.

Governs: `src/features/releases/release-notes-parity.ts`

### Release notes parse as text data and never become HTML.

In src/features/releases/release-notes.ts, bundled CHANGELOG.md and each published Release body share one Keep a Changelog grammar without the heading. The small fixed grammar parses into data rendered as text, so nothing here ever becomes HTML. Rendering changelog markup as HTML widens the injection surface for hand-edited release bodies.

Governs: `src/features/releases/release-notes.ts`

### The other section kind mirrors unclassifiable commits in changelog.sh.

In src/features/releases/release-notes.ts, SECTION_KINDS includes other because scripts/lib/changelog.sh files commits it cannot classify there. The kind keeps those notes visible under a known heading. Dropping it turns generated other sections into grammar problems.

Governs: `src/features/releases/release-notes.ts`

### A null section kind marks notes that fell back to plain items.

In src/features/releases/release-notes.ts, ReleaseSection.kind uses null for notes that did not follow the Release Notes grammar. parseReleaseBody shows those lines as plain items instead of dropping the Release. Giving fallback lines a named kind mislabels unclassified content.

Governs: `src/features/releases/release-notes.ts`

### Only https release-note links leave the app.

In src/features/releases/release-notes.ts, parseInline downgrades non-https inline links to text segments. Anything else reads as its link text. Keeping http or other schemes creates outbound links the app does not vet.

Governs: `src/features/releases/release-notes.ts`

### parseSections takes firstLine so problems point into the source file.

In src/features/releases/release-notes.ts, parseSections offsets problem lines by firstLine, the 1-based position of the first input line. Callers in parseChangelog and parseReleaseBody pass their source offsets. Dropping the offset reports grammar problems on wrong lines.

Governs: `src/features/releases/release-notes.ts`

### Changelog parsing skips preamble and closing note but reports other bad lines.

In src/features/releases/release-notes.ts, parseChangelog skips text before the first Release and filters > lines only in the last release body. Every other malformed line becomes a problem. Treating the preamble or closing note as grammar breaks parsing of a well-formed file.

Governs: `src/features/releases/release-notes.ts`

### A hand-edited release body still shows as plain items.

In src/features/releases/release-notes.ts, parseReleaseBody converts non-empty lines to plain items when the grammar does not fit. A Release edited by hand on GitHub therefore stays visible. Rejecting malformed bodies hides a published Release for its formatting.

Governs: `src/features/releases/release-notes.ts`

### A new newer-release list clears localized notes for the old list.

In src/features/releases/store.ts, setNewerReleases replaces newerReleases and resets localizedNewerReleases to a new Map. Notes a language answered for the old list are not the new list's notes, and the check reads them again for the current language. Keeping them attaches stale translations to different releases.

Governs: `src/features/releases/store.ts`
