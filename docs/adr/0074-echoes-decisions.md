---
status: accepted
---

# Echoes decisions

Decisions in the Echoes Built-in Plugin (plugins/maibuk-echoes/), recovered from code comments under ADR 0045. Teaching text that generalizes beyond Echoes was also moved by hand into docs/plugins/ (testing.md and host-rendered-ui.md) in the same change.

## Decisions

### Test literals pin the Echo color hash and Palette on purpose

In plugins/maibuk-echoes/colors.test.ts the expected colors for echoColor are literals computed outside the module with FNV-1a 32-bit mod 8. A hash or Palette change fails the suite instead of quietly following the new values, so the literals stay external.

Governs: `plugins/maibuk-echoes/colors.test.ts`

### Editor background literals mirror the app theme tokens

LIGHT_EDITOR_BACKGROUND and DARK_EDITOR_BACKGROUND in plugins/maibuk-echoes/colors.test.ts mirror --color-background from src/index.css in light and dark. The contrast gate only measures the real editor surfaces while these literals track that stylesheet.

Governs: `plugins/maibuk-echoes/colors.test.ts`

### CVD matrices use Machado severity-1 values on linear sRGB

CVD_MATRICES in plugins/maibuk-echoes/colors.test.ts carries the Machado et al. 2009 severity-1 matrices applied to linear sRGB channels. Substituting screen-space or other severity matrices changes the simulated Labs and invalidates the dE 15 gate.

Governs: `plugins/maibuk-echoes/colors.test.ts`

### Echo colors stay stable per match key across Chapters and sessions

Plugins/maibuk-echoes/colors.ts maps an Echo match key through FNV-1a to a Palette slot, so the same Echo keeps its color across Chapters and sessions. Every Palette color reaches 3:1 on both editor backgrounds and pairs stay at least dE 15 apart under CVD simulation, gated in colors.test.ts.

Governs: `plugins/maibuk-echoes/colors.ts`

### Okabe-Ito is the default Echo Palette for a new Library

DEFAULT_ECHO_PALETTE in plugins/maibuk-echoes/colors.ts is okabe-ito because that Palette is colorblind-safe. Unknown or malformed stored values fall back to it through parseEchoPalette.

Governs: `plugins/maibuk-echoes/colors.ts`

### Each Echo Palette holds eight gated colors in fixed slot order

ECHO_PALETTES in plugins/maibuk-echoes/colors.ts fixes eight colors per Palette in slot order, each reaching 3:1 on both editor backgrounds and pairwise at least dE 15 under normal, protan, deutan, and tritan vision. Vivid drops Tableau yellow because it cannot reach 3:1 on the light background and moves other hues within 25 degrees; Soft uses HLS saturation 0.15 to 0.45. Both come from a worst-case dE search over the 3:1 band, not from tuning by eye.

Governs: `plugins/maibuk-echoes/colors.ts`

### Editor controller tests use a fake SDK-shaped client

The editor API and its events are not part of createTestHost, so editor.test.ts in plugins/maibuk-echoes drives createEchoEditor over a fake client shaped like the SDK. The fake records setHighlights, reveal, and show calls and gates getContent, which makes coalescing observable without a Worker, host, or live editor.

Governs: `plugins/maibuk-echoes/editor.test.ts`

### One stored switch governs highlighting in every editor

CreateEchoEditor in plugins/maibuk-echoes/editor.ts keeps one switch for Chapter, Note, and Ephemeral editors, stored in Plugin storage and changed only by explicit toggle. Detection uses the host-reported content language on every recompute, while labels and announcements come from the Plugin's own catalog through createEchoTranslator rather than host i18n.

Governs: `plugins/maibuk-echoes/editor.ts`

### The recompute bench ring stays always on inside the Worker

A Plugin cannot read the host benchMarksEnabled gate, so RECOMPUTE_RING_MAX and recomputeDurations in plugins/maibuk-echoes/editor.ts stay always on and cheap. The bench:plugins lane reads globalThis.__maibukEchoesRecomputeMs, bounded to one timing pair and a fixed-length ring per recompute.

Governs: `plugins/maibuk-echoes/editor.ts`

### The Worker timeline keeps one recompute measure at a time

In recordRecompute in plugins/maibuk-echoes/editor.ts, clearMeasures runs before measure so the Worker timeline holds one echoes.recompute entry instead of one per recompute. The ring buffer remains the bench source for recent samples.

Governs: `plugins/maibuk-echoes/editor.ts`

### Timing failures never break a recompute

RecordRecompute in plugins/maibuk-echoes/editor.ts catches performance.measure failures so bench instrumentation cannot fail an editor recompute.

Governs: `plugins/maibuk-echoes/editor.ts`

### Focus events bump an epoch that stale toggles check

FocusEpoch and lastFocused in createEchoEditor in plugins/maibuk-echoes/editor.ts change on every editor.focusChanged event. A toggle that awaited editor reads checks both after the read, so a focus move during the read aborts the stale toggle.

Governs: `plugins/maibuk-echoes/editor.ts`

### An explicit toggle wins over the startup switch read

ToggledByAuthor in createEchoEditor in plugins/maibuk-echoes/editor.ts records the first explicit toggle. The startup read of the stored switch is ignored afterwards, so an author action always beats a late storage answer.

Governs: `plugins/maibuk-echoes/editor.ts`

### Typing bursts coalesce into one extra recompute

Running and pending in createEchoEditor in plugins/maibuk-echoes/editor.ts run one recompute at a time. A change arriving mid-recompute sets pending and runs exactly one more recompute afterwards.

Governs: `plugins/maibuk-echoes/editor.ts`

### A refused toast never fails the Command

Notify in plugins/maibuk-echoes/editor.ts catches a refused notifications.show call. The Command proceeds because a toast is a secondary side effect.

Governs: `plugins/maibuk-echoes/editor.ts`

### Paints dispatch concurrently and never cross editors

Paint in plugins/maibuk-echoes/editor.ts dispatches the three highlight kinds concurrently and stops when the focused entity differs from the paint target. Focus moving mid-recompute therefore never receives the previous editor's ranges, and an already empty kind is skipped unless force passes.

Governs: `plugins/maibuk-echoes/editor.ts`

### A refused paint waits for the next editor event

In paint in plugins/maibuk-echoes/editor.ts a setHighlights refusal is caught per kind. The editor may have lost focus between reads, and the next focus or content event repaints the right editor.

Governs: `plugins/maibuk-echoes/editor.ts`

### Detection and labelling cover only enabled kinds and the painted window

Apply in plugins/maibuk-echoes/editor.ts detects only the kinds the author enabled, centers the painted window on the caret, and stores the full navigation list. Only the window's ranges receive labels.

Governs: `plugins/maibuk-echoes/editor.ts`

### The bench span covers only Echoes compute with no await inside

In apply in plugins/maibuk-echoes/editor.ts the timed span covers findEchoesWithTokens plus building and labelling the painted window. No await runs inside the span, so the Worker recompute bench row measures Echoes compute only.

Governs: `plugins/maibuk-echoes/editor.ts`

### Content and caret reads run together for the paint center

RecomputeOnce in plugins/maibuk-echoes/editor.ts reads getContent and getSelection in parallel. The paint centers on the caret from the same round trip instead of a second read.

Governs: `plugins/maibuk-echoes/editor.ts`

### Every switch change goes through setOn

SetOn in plugins/maibuk-echoes/editor.ts is the only path that changes state.on and it sends toolbar setPressed with the same value. Bypassing it lets the Toggle Button lag the painted state.

Governs: `plugins/maibuk-echoes/editor.ts`

### A same-entity focus re-announcement is not a move

ReadFocused in plugins/maibuk-echoes/editor.ts aborts after an awaited read only when focusEpoch changed and lastFocused differs from the entity read. The host can re-announce the same focused entity during a read, and that re-announcement is not a move.

Governs: `plugins/maibuk-echoes/editor.ts`

### A stale null focus asks the host before forgetting the editor

CloseIfNoEditor in plugins/maibuk-echoes/editor.ts confirms through getContent that no editor holds focus before forget runs. A stale null arriving while the same editor stays focused therefore keeps the switch on and pressed for the next editor.

Governs: `plugins/maibuk-echoes/editor.ts`

### Any focus event supersedes a null focus confirmation

In closeIfNoEditor in plugins/maibuk-echoes/editor.ts a focusEpoch change after the null arrives discards the getContent answer. A newer focus event always wins over the pending confirmation.

Governs: `plugins/maibuk-echoes/editor.ts`

### Switching editors forgets the old entity before clearing it

SwitchTo in plugins/maibuk-echoes/editor.ts calls forget before clear. A content change for the old entity landing during the clear cannot repaint it, and the new editor never inherits its ranges.

Governs: `plugins/maibuk-echoes/editor.ts`

### Null focus means unmount or a stale report, never an automatic reset

In the editor.focusChanged listener in plugins/maibuk-echoes/editor.ts, null arrives on unmount or as a stale report after a toggle, while a blur to a toolbar button or Plugin page keeps the target. Null only triggers closeIfNoEditor confirmation, the switch stays on, and no later editor inherits the closed editor's ranges.

Governs: `plugins/maibuk-echoes/editor.ts`

### The toggle paint centers on the caret from the same read

In toggleHighlights in plugins/maibuk-echoes/editor.ts readFocused returns content and selection together. The first paint centers on that caret without an extra round trip.

Governs: `plugins/maibuk-echoes/editor.ts`

### A refused highlights switch write leaves the switch working in memory

ToggleHighlights in plugins/maibuk-echoes/editor.ts awaits writeHighlightsOn after turning highlighting on. The keyed setting write in plugins/maibuk-echoes/settings.ts already catches a refused storage write, and settings.test.ts expects the toggle to resolve in memory, so the switch keeps working for the session and the next toggle retries the whole write. Surfacing the refusal would fail the Command for a storage fault the session can outlive.

Governs: `plugins/maibuk-echoes/editor.ts`

### The highlights toggle Command boundary keeps the controller alive on a refused call

The catch-all in toggleHighlights in plugins/maibuk-echoes/editor.ts sits at the Command boundary, mirroring the nextEcho and previousEcho catches. Inner storage, paint and notify calls already catch their own refusals, so this catch only keeps the controller alive when a remaining call is refused; the next toggle retries from in-memory state. Failing the Command would report a storage or editor refusal as a toggle failure.

Governs: `plugins/maibuk-echoes/editor.ts`

### A refused editor call never fails Next echo

NextEcho in plugins/maibuk-echoes/editor.ts catches step failures from refused editor calls. The Command stays silent and alive instead of failing over a host refusal.

Governs: `plugins/maibuk-echoes/editor.ts`

### A refused editor call never fails Previous echo

PreviousEcho in plugins/maibuk-echoes/editor.ts catches step failures from refused editor calls. The Command stays silent and alive instead of failing over a host refusal.

Governs: `plugins/maibuk-echoes/editor.ts`

### Perf measurement warms the stemmer cache before timing

Measure in plugins/maibuk-echoes/find-echoes.perf.test.ts runs one untimed findEchoes pass because the stemmer cache is cold on the first call. Three timed runs follow and the median decides the budget.

Governs: `plugins/maibuk-echoes/find-echoes.perf.test.ts`

### Filler tokens stay below the eligibility floor

FillerWords in plugins/maibuk-echoes/find-echoes.test.ts emits distinct three-letter tokens below the four-letter eligibility floor in findEchoes. They set token distance and Book totals without forming Echoes, so tests pin exact gaps and counts.

Governs: `plugins/maibuk-echoes/find-echoes.test.ts`

### Echo occurrences stay in document order and never empty

In plugins/maibuk-echoes/find-echoes.ts, Echo.occurrences is always in document order by Chapter then offset and is never empty. sortByFirstOccurrence compares occurrences[0] of every Echo, and highlight building reads the first occurrence Chapter, so an empty or unsorted list breaks ordering and can fail the comparison.

Governs: `plugins/maibuk-echoes/find-echoes.ts`

### MIN_WORD_LETTERS excludes words shorter than four letters

In plugins/maibuk-echoes/find-echoes.ts, MIN_WORD_LETTERS is 4 because shorter words carry no signal for Nearby or Overused detection. Lowering it floods the match groups with short words that repeat by chance in ordinary prose.

Governs: `plugins/maibuk-echoes/find-echoes.ts`

### PHRASE_LENGTHS tries the longest phrases first

In plugins/maibuk-echoes/find-echoes.ts, PHRASE_LENGTHS is [5, 4, 3] so a longer flagged phrase covers its contained shorter phrases. Trying shorter lengths first reports a contained phrase instead of the longer one the text repeats.

Governs: `plugins/maibuk-echoes/find-echoes.ts`

### buildIgnoreIndex indexes only one-word ignore entries as word keys

In plugins/maibuk-echoes/find-echoes.ts, buildIgnoreIndex adds an ignore entry to the word indexes only when tokenize yields exactly one token, because longer entries are phrase keys handled by buildPhraseIgnoreKeys. Indexing a phrase word by word would ignore each constituent word on its own.

Governs: `plugins/maibuk-echoes/find-echoes.ts`

### GroupedToken.index counts every token in the Chapter

In plugins/maibuk-echoes/find-echoes.ts, GroupedToken.index is the token position counting every token, eligible or not, because nearbyEchoes measures the window between occurrences in those positions. Counting only eligible tokens shrinks every measured distance and widens what counts as nearby.

Governs: `plugins/maibuk-echoes/find-echoes.ts`

### tokenKey folds phrase words instead of stemming them

In plugins/maibuk-echoes/find-echoes.ts, tokenKey joins folded words and never stems them, so a repeated phrase matches on its exact words. Stemming phrase keys makes differently inflected phrases count as repeats of each other.

Governs: `plugins/maibuk-echoes/find-echoes.ts`

### phraseEchoes drops covered runs before resolving overlaps

In plugins/maibuk-echoes/find-echoes.ts, phraseEchoes filters out runs covered by a flagged longer phrase before withoutOverlaps runs, so a covered run never hides a free one. Reversing the order lets overlaps inside a covered run suppress a separate free occurrence.

Governs: `plugins/maibuk-echoes/find-echoes.ts`

### phraseEchoes folds coverEnd into a prefix max per Chapter

In plugins/maibuk-echoes/find-echoes.ts, phraseEchoes folds each coverEnd row into a prefix maximum after every phrase length, so a lookup answers how far a flagged longer phrase starting at or before a token reaches. Without the fold, a covering phrase that starts earlier in the Chapter is missed at later starts.

Governs: `plugins/maibuk-echoes/find-echoes.ts`

### findEchoesWithTokens concatenates pass results instead of spreading them into push

In plugins/maibuk-echoes/find-echoes.ts, findEchoesWithTokens concatenates the Nearby, Overused, and phrase results with flat, because a Book can yield more Echoes than a call accepts arguments. push(...echoes) throws a RangeError past the engine argument limit on a large Book.

Governs: `plugins/maibuk-echoes/find-echoes.ts`

### buildEchoBook generates a seeded 100000-word Book with Zipf-weighted vocabulary

In plugins/maibuk-echoes/fixtures/book.ts, buildEchoBook builds 20 Chapters of 5000 words from a seeded PRNG with vocabularies ordered by frequency and 1/rank weighting, so two languages share one byte-identical Book and common content words recur often enough for Overused detection to flag. An unseeded or uniform generator makes perf runs incomparable and can leave whole Echo kinds with nothing to find.

Governs: `plugins/maibuk-echoes/fixtures/book.ts`

### CHAPTER_WORDS sizes the generated Book to the 100000-word budget

In plugins/maibuk-echoes/fixtures/book.ts, CHAPTER_WORDS is 5000 because BOOK_CHAPTERS times CHAPTER_WORDS is the 100000-word Book budgeted in #401 for the performance lane. Changing it silently changes the size every Echoes perf budget is measured against.

Governs: `plugins/maibuk-echoes/fixtures/book.ts`

### Highlight labels come from the Plugin own runtime catalog through an injected translator

In plugins/maibuk-echoes/highlights.ts, the highlight model takes a translator built by its caller over the Plugin own runtime catalog and never reads host i18n or chooses a language itself, because only the Plugin runtime knows its generated label strings. A highlight module that reads host i18n cannot label ranges from inside the Worker, and one that picks its own language ignores the app language the host signals. The same file imports only this Plugin own files, so the model stays bundleable in the Worker.

Governs: `plugins/maibuk-echoes/highlights.ts`

### ECHO_PAINT_LIMIT caps the ranges one editor paints at 2000

In plugins/maibuk-echoes/highlights.ts, ECHO_PAINT_LIMIT is 2000 ranges per editor (#451, decision 7), and paintWindow slices the full list around the caret to that cap. Painting an unbounded Book sized list pushes every range and label across the editor boundary at once.

Governs: `plugins/maibuk-echoes/highlights.ts`

### EchoLabelSpec defers label text until a range is painted or announced

In plugins/maibuk-echoes/highlights.ts, EchoLabelSpec keeps the runtime key and word and count values instead of a label string (#451, decision 7), so a list of thousands builds no label text until echoHighlightSets paints a slice or echoAnnouncement speaks one entry. Eager labels pay string building and plural lookup for ranges nobody sees.

Governs: `plugins/maibuk-echoes/highlights.ts`

### stepFrom steps by index when the caret still sits on the last stepped entry

In plugins/maibuk-echoes/highlights.ts, stepFrom picks the neighbouring entry by caret offset, except when the caret still sits on the entry the last step landed on, where it steps by index (#451, decision 4). Two Echo kinds can share one offset, and offset only stepping skips the twin at that offset instead of visiting each entry.

Governs: `plugins/maibuk-echoes/highlights.ts`

### Runtime strings live in Plugin-owned runtime catalogs outside the manifest locale files

In plugins/maibuk-echoes/i18n.ts, runtime strings load from locales/runtime/ catalogs the Plugin owns, while the host only supplies the app language at startup and on every change and the page re-renders from it (#415). The sibling locales/<lang>.json files serve the host manifest override contract and refuse keys naming no manifest field, so putting runtime keys there fails validation. Counted strings ship _one and _other forms for the Intl.PluralRules categories en and es select, and a count-less lookup of a plural key reads _other. In translate in plugins/maibuk-echoes/i18n.ts a counted lookup whose selected form is missing falls back to _other, then the plain key, then the key itself, so a Spanish count selecting many (for millions) reads _other. catalogFor resolves a language by its base subtag through baseLanguage and falls back to the English catalog, so an unsupported language reads English instead of failing.

Governs: `plugins/maibuk-echoes/i18n.ts`

### compileTemplate precompiles placeholders once and fills unknown names empty

In plugins/maibuk-echoes/i18n.ts, compileTemplate finds the {{name}} placeholders once so a highlight update fills thousands of labels with no regex per call, and an unknown name fills empty to match the original replace callback behavior. Scanning per call taxes every label, and throwing on an unknown name breaks fills whose values omit a placeholder a template carries.

Governs: `plugins/maibuk-echoes/i18n.ts`

### The import boundary test limits Echoes imports to the Plugin SDK and its own folder

In plugins/maibuk-echoes/import-boundary.test.ts, every non-test source file may import Maibuk only through @/plugin-sdk and its subpaths plus relative files inside the Plugin folder, so Echoes builds the way a third-party Plugin does (#450). The vendor folder is skipped only while none of its files carries an import, and once one does its TypeScript files are checked like any other so vendored code cannot quietly reach into Maibuk.

Governs: `plugins/maibuk-echoes/import-boundary.test.ts`

### fold maps the typographic apostrophe to ASCII so contractions meet the stop lists

In plugins/maibuk-echoes/language.ts, fold replaces the typographic apostrophe with ASCII before lowercased stop word checks, so a word spelled with a curly apostrophe still meets the stop lists. Leaving the curly form in place exempts those contractions from stop word filtering.

Governs: `plugins/maibuk-echoes/language.ts`

### The editor test replaces the client editor namespace with a recording fake

In plugins/maibuk-echoes/plugin.test.tsx, the editor controller test spreads the real Plugin client and replaces only its editor namespace with a local fake recording each paint, because createTestHost provides no editor API. The Settings row still renders through the real Remote UI renderer and the Command still runs through the real broker, so the test proves a kind toggle repaints an open editor at once without faking the host surfaces around it.

Governs: `plugins/maibuk-echoes/plugin.test.tsx`

### The report cache keeps reports in memory per runtime and marks them stale on Book change

In plugins/maibuk-echoes/report-cache.ts, createReportCache keeps each computed report in memory for one Plugin runtime life so revisiting the report page skips rereading the Book, marks an entry stale when library.changed touches its Book, and recomputes only on the author Refresh. Dropping stale marking serves a report the Library has moved past, and recomputing eagerly on every change rereads Books the author may never revisit.

Governs: `plugins/maibuk-echoes/report-cache.ts`

### reportCacheKey sorts settings keys at every depth so key order never splits the cache

In plugins/maibuk-echoes/report-cache.ts, reportCacheKey sorts object keys at every depth through sortKeys, so two settings objects built in different key orders share one cache entry while any value difference still splits it. Serializing insertion order makes the same settings miss the cache whenever a caller builds the object differently.

Governs: `plugins/maibuk-echoes/report-cache.ts`

### Plugin tests query report options by role attribute instead of by role

ListOptions in plugins/maibuk-echoes/report-page.test.tsx finds options with a role attribute query because computing accessible names over a page of rows costs hundreds of milliseconds to seconds and waitFor polling on a hosted runner starves the repaint it waits for. React Aria sets the role attribute on every row, and the hidden native select options that a role query excludes carry none. Replacing this query with getAllByRole makes long list tests time out or starve the report page under test.

Governs: `plugins/maibuk-echoes/report-page.test.tsx`

### Plugin tests check one accessible name instead of one per row

OptionNamed in plugins/maibuk-echoes/report-page.test.tsx finds an option by textContent and checks only that option's accessible name, because computing one accessible name per row on a long list costs seconds. The text lookup selects the candidate the accessible name check then verifies. Computing every row name in the poll makes long list tests time out.

Governs: `plugins/maibuk-echoes/report-page.test.tsx`

### Plugin tests find Show more by text instead of by accessible name

ShowMoreButton in plugins/maibuk-echoes/report-page.test.tsx finds the tab Show more button by its text suffix for the same cost reason as listOptions, because accessible name queries over the page are slow on long lists. The button text ends with the left count in parentheses in the locales the test drives. A name query in this helper brings back the polling cost listOptions avoids.

Governs: `plugins/maibuk-echoes/report-page.test.tsx`

### Echo fixtures use consonant only code words

CodeWord in plugins/maibuk-echoes/report-page.test.tsx generates four letter consonant only words because detection in plugins/maibuk-echoes/find-echoes.ts skips words under four letters and stemming in plugins/maibuk-echoes/language.ts can fold distinct ordinary words to one normalized key. Colliding or skipped fixture words collapse distinct nearby rows and stop the pagination fixture from exercising distinct rows.

Governs: `plugins/maibuk-echoes/report-page.test.tsx`

### Plugin tests wait for Remote UI occurrences before pressing ArrowDown

The expanded row test in plugins/maibuk-echoes/report-page.test.tsx waits for occurrence rows to arrive over the Remote UI connection before ArrowDown, because the rows land a tick after Enter and an earlier Arrow press has nothing to move onto. Skipping the wait makes the keyboard walk race the host rendering and fail intermittently.

Governs: `plugins/maibuk-echoes/report-page.test.tsx`

### Plugin row descriptions fit chapter titles to the host description cap

The many Chapters test in plugins/maibuk-echoes/report-page.test.tsx guards the rule that a CollectionRow description fits the host 1024 code unit cap in src/plugin-sdk/ui-table.ts, because the host refuses a longer prop and stops the Plugin with a remote ui limit. Listing every long title for a word across 60 Chapters past that cap stops Echoes before the row draws.

Governs: `plugins/maibuk-echoes/report-page.test.tsx`

### Plugin tests poll cheaply while the report page yields between chapters

The 250 Chapter test in plugins/maibuk-echoes/report-page.test.tsx polls with listOptions text checks while computeReport in plugins/maibuk-echoes/report.ts yields between Chapters, because an expensive role query inside waitFor starves the yielding load loop. One role query after the cheap poll confirms the row name. Polling by role query here times out or stalls the load it awaits.

Governs: `plugins/maibuk-echoes/report-page.test.tsx`

### The pagination test reaches Show more by Shift Tab instead of walking every row

The pagination test in plugins/maibuk-echoes/report-page.test.tsx reaches Show more with shiftTabTo from test-support.ts, because each row Item Menu button is a Tab stop and a forward Tab walk from the list body passes the whole first page. Shift Tab from the body reaches Show more as a last stop in a few presses. Walking forward here spends hundreds of presses and can hit the helper tab limit.

Governs: `plugins/maibuk-echoes/report-page.test.tsx`

### The reset test reaches Show more by Shift Tab instead of walking every row

The reset test in plugins/maibuk-echoes/report-page.test.tsx reaches Show more with shiftTabTo from test-support.ts, because each row Item Menu button is a Tab stop and a forward Tab walk from the list body passes the whole first page. Shift Tab from the body reaches Show more as a last stop in a few presses. Walking forward here spends hundreds of presses and can hit the helper tab limit.

Governs: `plugins/maibuk-echoes/report-page.test.tsx`

### The report picker test walks up to Atlas by hand because pickOption only walks down

PickOption in plugins/maibuk-echoes/report-page.test.tsx only walks down with ArrowDown. The list opens on Emma below Atlas, so the test presses ArrowUp by hand to reach Atlas. Replacing the hand loop with pickOption never reaches an option above the opening focus.

Governs: `plugins/maibuk-echoes/report-page.test.tsx`

### Plugin tests watch the DOM across a remount to assert the first drawn frame

The first frame test in plugins/maibuk-echoes/report-page.test.tsx registers a MutationObserver before the second renderPage call, because the host draws asynchronously and only observing across the whole mount catches a transient loading screen or compute bar. The kept report rows must be present in the first frame the host draws. Checking only after the rows appear misses a loading flash on revisit.

Governs: `plugins/maibuk-echoes/report-page.test.tsx`

### The report pipeline loads chapters one at a time and merges echoes by key

ComputeReport in plugins/maibuk-echoes/report.ts loads one Chapter at a time, yields between Chapters, and reports progress so a large Book does not block a frame, then runs findEchoes once over the assembled text. buildReport merges echoes by kind and normalized key and orders rows by count descending then label ascending, which keeps row order stable and row ids unique for the page. Loading everything at once or emitting one row per Echo breaks frame responsiveness and row identity.

Governs: `plugins/maibuk-echoes/report.ts`

### EchoReportRow key is unique within its kind

The key field of EchoReportRow in plugins/maibuk-echoes/report.ts is the normalized match key shared by every merged Echo of a kind. That uniqueness within the kind makes a kind and key pair a stable unique row identity for the report page. Changing the key to a display label or a per Echo value duplicates row ids and loses track of expanded and ignored rows.

Governs: `plugins/maibuk-echoes/report.ts`

### buildReport merges echoes by kind and key before grouping into rows

BuildReport in plugins/maibuk-echoes/report.ts merges Echoes by kind and normalized key because findEchoes resets the nearby window at a Chapter break and returns separate Echoes for the same word in different Chapters. The merged row count is the total occurrences and its Chapter indexes are the union. Emitting one row per Echo duplicates one word across rows and shares accessible names in a tab.

Governs: `plugins/maibuk-echoes/report.ts`

### occurrenceContext cuts snippets on token offsets

OccurrenceContext in plugins/maibuk-echoes/report.ts tokenizes the Chapter text and cuts around token offsets, marking only cuts that land mid sentence, because character offsets clip words and a cut on a sentence boundary needs no marker. It falls back to the whole Chapter text when tokenRange finds no token at the occurrence offset. Replacing token offsets with character math clips words and misplaces ellipsis markers.

Governs: `plugins/maibuk-echoes/report.ts`

### Echoes fits CollectionRow strings to the host caps in ui-table

ROW_LABEL_MAX and ROW_DESCRIPTION_MAX in plugins/maibuk-echoes/report.ts mirror the maibuk-collection-row label and description caps of 512 and 1024 UTF-16 code units in src/plugin-sdk/ui-table.ts, because the host refuses a longer prop and stops the Plugin. Every row string Echoes sends passes through the fitting helpers in report.ts. Raising these constants past the ui-table caps stops the Plugin on a long row.

Governs: `plugins/maibuk-echoes/report.ts`

### clampText never splits a surrogate pair

ClampText in plugins/maibuk-echoes/report.ts cuts to at most max UTF-16 code units ending in an ellipsis and steps back from a trailing high surrogate, so the result is always well formed text. A plain slice at max can leave a lone surrogate at the cut. The fitted text goes into host row props, so a split pair produces malformed text instead of a clean truncation.

Governs: `plugins/maibuk-echoes/report.ts`

### fitChapterTitles binary searches a monotonic length

The binary search in fitChapterTitles in plugins/maibuk-echoes/report.ts relies on length growing with shown titles, because each extra title adds at least its separator while the hidden count shrinks by at most one digit. That monotonicity holds for the runtime render and more callbacks that prefix a count and join titles. A nonmonotonic render callback invalidates the search and can miss the longest fitting leading run of titles.

Governs: `plugins/maibuk-echoes/report.ts`

### fitOptions preserves the selected option past the host cap

FitOptions in plugins/maibuk-echoes/report.ts keeps at most max options in order and swaps the selected option into the last kept slot past the cap, because the host refuses a longer option list and stops the Plugin. Dropping the selected option would leave the Select holding a value it cannot show. Past the cap a Library picker loses tail entries, never the page.

Governs: `plugins/maibuk-echoes/report.ts`

### RememberedPage reuses a selection only while the scope object is unchanged

In plugins/maibuk-echoes/runtime.tsx, RememberedPage stores the runtime.scope object it was derived from by identity in scopeSeen. A later Find echoes run creates a new scope object, so a page mount that sees a different object applies the new scope as a cold open does. Reusing the remembered selection by value would let an older page visit override the Chapter the author just targeted.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### EchoRuntime counts touching changes per Book across a compute

In plugins/maibuk-echoes/runtime.tsx, the changes map on EchoRuntime counts library.changed events that touch each Book. A compute reads the count before and after it runs and marks its kept report stale when the count moved. Dropping the after read would present a report computed over changed Chapters as fresh.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### startEchoes subscribes to library.changed once for the runtime life

In plugins/maibuk-echoes/runtime.tsx, startEchoes subscribes to library.changed once when the runtime starts. The handler marks every kept report of a touched Book stale whether or not the report page is open. Subscribing only while the page mounts would leave kept reports fresh after changes that happen while the page is closed.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### ROW_PAGE pages rows because the host draws every row it receives

In plugins/maibuk-echoes/runtime.tsx, ROW_PAGE limits each report tab to 200 rows per page. The host draws every row a Plugin page gives it, so paging is the only control on the drawn row count. Handing the host the whole report at once would exceed the drawing budget on a long report.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### OCCURRENCE_PAGE stays smaller than ROW_PAGE to keep expansion fast

In plugins/maibuk-echoes/runtime.tsx, OCCURRENCE_PAGE limits an expanded row to 50 occurrences per page. Expanding a row rebuilds the host list, so the smaller page keeps a toggle near 100 ms. Raising it to ROW_PAGE would slow every expansion on occurrence-heavy rows.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### DRAW_BUDGET keeps the drawn report well under the host node limit

In plugins/maibuk-echoes/runtime.tsx, DRAW_BUDGET caps the report page at 5,000 drawn rows, well under the host limit of 10,000 elements per Plugin UI. The budget counts the top rows plus the open row, its shown occurrences, and its Show more row, and Show more offers only what fits under the cap. Drawing up to the host limit would leave no room for the expansion rows and the host refuses the excess.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### PROGRESS_STEPS bounds determinate bar repaints during a first compute

In plugins/maibuk-echoes/runtime.tsx, PROGRESS_STEPS moves the determinate first-compute bar in at most 10 steps. Every step repaints the whole page across the Remote UI connection, so a per-Chapter update spends more time repainting than reading on a long Book. Removing the step bound would stall the first compute on repaint work.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### sameSettings compares settings through the report cache key form

In plugins/maibuk-echoes/runtime.tsx, sameSettings compares two EchoSettings values through reportCacheKey in its canonical form. A setting added to EchoSettings enters the cache key and therefore enters the comparison automatically. A hand-written field list would miss a new setting and skip the recompute its change requires.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### sameBooks treats a Book title or language change as a change

In plugins/maibuk-echoes/runtime.tsx, sameBooks compares each Book id together with its title and language. The title is what the Book select shows and the language drives detection, so a rename or a language change counts as a change. Comparing ids alone would keep a stale title in the select and detect echoes in the previous language.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### EchoRowGroup memoization relies on stable callbacks and a stable Item Menu

In plugins/maibuk-echoes/runtime.tsx, EchoRowGroup is memoized so a tab switch or a Show more press rerenders only rows whose props changed. Every callback it receives is stable and its Item Menu stays stable per language, so unchanged rows keep their memoized output. Passing fresh callbacks would defeat the memo and rerender every row on each interaction.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### EchoRowGroup builds only the first occurrenceLimit occurrences for an expansion

In plugins/maibuk-echoes/runtime.tsx, EchoRowGroup builds occurrence rows for the first occurrenceLimit occurrences only. The slice caps the rows the host draws for the one open expansion, and the inputs change only with the report, so the memo holds while the row stays expanded. Building every occurrence would push the drawn rows over the budget on a heavily echoed word.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### ReportPage paints remembered state on its first render only for an unchanged scope

In plugins/maibuk-echoes/runtime.tsx, the ReportPage initial state reads the page state a previous visit left on the runtime. It reuses the remembered selection only while runtime.scope is the same object it was derived from, and a Find echoes run since then wins as on a cold open does. The kept report for the resulting key paints on the first render with no compute, so a revisit never shows the loading screen for unchanged state.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### Only the background settings load bumps settingsVersion

In plugins/maibuk-echoes/runtime.tsx, ReportPage bumps settingsVersion only when the background load finds settings that differ from the ones on screen. The bump makes the compute effect recompute for the new cache key. An in-page Ignore word action changes settings too but handles its own report, so it must not bump settingsVersion or the effect recomputes over its filtered report.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### The ReportPage compute effect reuses a kept report except on Refresh and detects in the Book language

In plugins/maibuk-echoes/runtime.tsx, the ReportPage compute effect shows a kept report for the same Book, scope, and settings as it is, and only a Refresh token recomputes it. Detection reads the Book's own language while the app language stays UI only. Recomputing on every dependency change would reread the Book needlessly, and detecting in the app language would stem and stop-word the wrong language.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### The ReportPage compute bounds progress repaints to PROGRESS_STEPS steps

In plugins/maibuk-echoes/runtime.tsx, the ReportPage compute effect forwards progress in at most PROGRESS_STEPS steps plus the final step. The bar repaints the whole page across the Remote UI connection, so a per-Chapter update spends more time repainting than reading on a long Book. Unbounded progress updates would stall the compute on repaint work.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### A touching library.changed event marks the report stale without reordering it

In plugins/maibuk-echoes/runtime.tsx, the ReportPage library.changed effect only marks the shown report out of date when the event touches its Book. It never recomputes or reorders the rows itself, because a list that moves under the focused row breaks keyboard and screen-reader use. Recomputing on the event would move rows under the author and discard the place the author is working from.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### toggleRow keeps one report row open at a time

In plugins/maibuk-echoes/runtime.tsx, toggleRow opens one row at a time and closes the rest, dropping their shown occurrence counts with them. Keeping every closed row count would let accumulated occurrence rows exceed DRAW_BUDGET. Allowing several open rows would draw more rows than the budget allows.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### ignoreRow filters the kept report and moves it to the new settings key

In plugins/maibuk-echoes/runtime.tsx, ignoreRow removes the ignored row from the displayed report without recomputing it. It moves the kept report to the cache key the new settings give, so a revisit still omits the row without a compute, and it filters the kept copy because the displayed and kept reports are the same object. Recomputing for an ignore would reread the scope, and leaving the kept report under the old key would resurrect the row on the next visit.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### shownTab follows a deferred tab so selection paints before rows

In plugins/maibuk-echoes/runtime.tsx, shownTab is useDeferredValue(tab) for the report rows. The urgent tab value moves the selection at once and the rows fill in on the next render, so a tab switch paints first. Deriving the rows from tab directly would delay the selection paint behind the row work on a large tab.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### DetectionSettings writes nothing before stored settings hydrate

In plugins/maibuk-echoes/runtime.tsx, the hydrated ref in createDetectionSettings gates every settings write until the stored values load. A slow storage read therefore cannot be clobbered by the initial defaults the row mounts with. Writing on mount would overwrite the stored settings with defaults before the read returns.

Governs: `plugins/maibuk-echoes/runtime.tsx`

### settings.ts never trusts stored settings and keeps editor kinds separate

In plugins/maibuk-echoes/settings.ts, stored values are never trusted: missing or malformed fields fall back to defaults field by field, the nearby window clamps to the range detection accepts, and the ignore list keeps trimmed, non-empty, unique words. Editor highlight kinds live under their own key so they never inherit the detection switches on-by-default values. Trusting the stored shape would let a malformed store change detection, and sharing the key would change the editor defaults.

Governs: `plugins/maibuk-echoes/settings.ts`

### toEditorFindOptions forces detection kinds to the editor kinds

In plugins/maibuk-echoes/settings.ts, toEditorFindOptions takes the detection settings and forces the three kind switches to the kinds the editor paints. Stemming, the nearby window, and the ignore list still come from the detection settings. Detecting a kind the editor does not show would spend work on echoes that never paint and would feed the editor rows the author turned off.

Governs: `plugins/maibuk-echoes/settings.ts`

### writeEchoesSettings treats a refused storage write as non-fatal

In plugins/maibuk-echoes/settings.ts, writeEchoesSettings catches a refused storage write and returns normally. Storage is best-effort, so a refused write must not break the Settings row the author is editing. Propagating the refusal would break the row on a storage failure the author cannot fix from the row.

Governs: `plugins/maibuk-echoes/settings.ts`

### writeEditorKinds treats a refused storage write as non-fatal

In plugins/maibuk-echoes/settings.ts, writeEditorKinds catches a refused storage write and returns normally. Storage is best-effort, so a refused write must not break the Settings row the author is editing. Propagating the refusal would break the row on a storage failure the author cannot fix from the row.

Governs: `plugins/maibuk-echoes/settings.ts`

### keyedSetting reads parser defaults on failure and writes best-effort

In plugins/maibuk-echoes/settings.ts, keyedSetting builds a reader and writer for one value under its own storage key. The reader returns the parser default when the key is unset or the read fails, and the writer swallows a refused write so a storage failure never breaks the Settings row. Propagating a read or write failure would leave every keyed setting row unusable on a refused storage call.

Governs: `plugins/maibuk-echoes/settings.ts`

### test-support.ts drives Echoes tests by keyboard over the shipped manifest

In plugins/maibuk-echoes/test-support.ts, the helpers drive the host through the same test kit the suites use and reach keyboard focus with user-event key presses, never a pointer. The file is never imported by the runtime because the Built-in build bundles only the entry and its import graph, and the import-boundary test skips it beside the test files. The helpers also parse the shipped manifest.json with the host Built-in rules. Importing test-support from the runtime would ship test helpers in the Plugin, and reaching controls by pointer would let keyboard paths go untested.

Governs: `plugins/maibuk-echoes/test-support.ts`

### Echo colors paint on the underline and background, never the text color

In src/features/plugins/editor-host.ts highlightColorStyle paints an Echo color as a 22 percent background tint and as text-decoration-color, so the underline carries the color and the text keeps the theme color. The spec in e2e/specs/plugins-echoes-editor.spec.ts asserts text-decoration-color on repeated harbor and night marks. Moving the color onto the text itself would make labeled ranges harder to read and change the assertions.

Governs: `src/features/plugins/editor-host.ts`, `e2e/specs/plugins-echoes-editor.spec.ts`
