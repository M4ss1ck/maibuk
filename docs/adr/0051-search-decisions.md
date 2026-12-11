---
status: accepted
---

# Search decisions

Decisions in the search expression shared by Find and Replace and Library Search, and in the Library Search index, recovered from code comments under ADR 0045.

## Decisions

### The search index rebuild after a bulk write is non-fatal and loaded dynamically

`rebuildSearchIndexAfterBulkWrite` in `src/lib/db/index.ts` rebuilds the search index after a Database File load because the index is derived data, and it catches every error so a committed load never reports failure over an index problem. It imports `@/features/search/rebuild` dynamically because that module reads the Library through `src/lib/db/index.ts`; a static import creates a cycle.

Governs: `src/lib/db/index.ts`

### The Library Search index is device-local derived data with its FTS5 table created outside Drizzle

`searchText` in `src/lib/db/schema.ts` declares the plain `search_text` table (one row per block, plain text), and `ensureSearchSchema()` in `src/features/search/schema.ts` creates the FTS5 trigram virtual table over it with raw SQL because Drizzle has no FTS5 table type. The index is derived from Library content, so it is never synced and never listed in `SQL_EXPORT_TABLES`; it is rebuilt after Restore and Database File loads instead. Declaring the virtual table in Drizzle is not possible, and backing it up would bloat dumps with data the app regenerates.

Governs: `src/lib/db/schema.ts`

### A literal search folds accents on both sides while a Regex search matches accents exactly, and no match crosses a text block

`src/lib/search/expression.ts` is the one search expression shared by Find and Replace and Library Search, so both count matches the same way. A literal query (Regex off) is accent-insensitive with no switch: "cancion" finds "canción" and back, while a Regex runs on the text as written so an author can still pin exact accents. Callers run the expression once per text block and a match never spans two blocks. Changing either rule in one caller only makes Find and Library Search disagree on match counts.

Governs: `src/lib/search/expression.ts`

### HAN_KANA_LETTER matches by Script_Extensions so the prolonged sound mark and iteration marks count as Han or kana letters

`HAN_KANA_LETTER` in `src/lib/search/expression.ts` uses `\p{scx=Han}`, `\p{scx=Hiragana}` and `\p{scx=Katakana}` behind a `\p{L}` lookahead instead of plain `\p{Script=...}`. Characters such as ー and 々 have Script=Common but are letters a reader sees inside Japanese words. Switching to `Script=` drops them, so a Japanese term containing them gains a Whole word boundary and stops matching inside running text.

Governs: `src/lib/search/expression.ts`

### Whole word adds no boundary around a Han or kana term because those scripts put no spaces between words

`buildWholeWordRegExp` in `src/lib/search/expression.ts` returns the plain pattern when the term is all Han or kana (`HAN_KANA_TERM`). Chinese and Japanese text has no spaces between words, so a lookaround word boundary would make Whole word find nothing inside running text. Removing the exception makes Whole word useless for those scripts.

Governs: `src/lib/search/expression.ts`

### A Whole word Regex is compiled alone before it is wrapped in a group so invalid patterns still throw

`buildWholeWordRegExp` in `src/lib/search/expression.ts` compiles the bare pattern first and only then wraps it in `(?<!...)(?:pattern)(?!...)`. Wrapping can turn an invalid pattern such as `a)(b` into a valid one, so without the bare compile an invalid Regex silently matches the wrong text instead of surfacing the error to Find and Library Search.

Governs: `src/lib/search/expression.ts`

### A Whole word Regex that compiles only without the u flag falls back to an ASCII \b boundary instead of throwing

`buildWholeWordRegExp` in `src/lib/search/expression.ts` builds the Unicode-aware boundary with the `u` flag, which rejects legacy syntax such as `\-`, `a{`, or a lone `]`. When the `u` compile fails it retries with `\b...\b` and no `u`, so a Regex that was valid before keeps working with an ASCII boundary, and a truly invalid pattern still throws from that retry. Dropping the fallback turns previously valid author patterns into errors.

Governs: `src/lib/search/expression.ts`

### A folded match whose end falls inside one decomposed character is discarded

`matchFoldedRanges` in `src/lib/search/expression.ts` maps folded ranges back to the original text and filters out ranges whose end does not move past their start. A query that matches only part of a decomposed character (`か` inside `が`, `하` inside `한`) maps to an empty range; that character is not the query, so it must not count. Removing the filter makes Find highlight and count false hits in Japanese and Korean text.

Governs: `src/lib/search/expression.ts`

### matchRanges steps past a zero-length match by a whole code point when the Regex has the u flag

`matchRanges` in `src/lib/search/expression.ts` advances `lastIndex` after a zero-length match to avoid an infinite loop, and steps by two units when the Regex is Unicode and the current code point is astral. Under `u`, a `lastIndex` on a trail surrogate backs up to the lead surrogate, so a one-unit step loops forever on emoji or rare CJK characters.

Governs: `src/lib/search/expression.ts`

### A Library Search find handoff is applied once per object identity and the page clears it only on onHandoffApplied

useEditorSurface in src/components/editor/EditorSurface.tsx opens Find and Replace for a SearchHandoff once per object identity (appliedFindHandoffRef), so a Back/Forward entry, whose history state carries no handoff, never reopens it; FindReplace then sets the query from the handoff and skips the selection prefill for the open it caused. The page clears the handoff when onHandoffApplied fires. Clearing it when the open Chapter matches instead drops a handoff that arrives before the editor and its toolbar have mounted.

Governs: `src/components/editor/EditorToolbar.tsx`

### The Command Palette's text search reruns when a search index rebuild ends

The text search effect in src/components/command-palette/CommandPalette.tsx lists indexing in its dependencies though it never reads it. A query typed during a rebuild may have been answered from a partial index, and nothing else reruns it; dropping the dependency leaves stale, incomplete Text results on screen after the rebuild finishes.

Governs: `src/components/command-palette/CommandPalette.tsx`

### Library Search stores one index row per block.

In src/features/search/extract.ts, the header records one row per block and never one string per item. A query therefore never matches across two paragraphs, list items, or headings. Chapter and Note bodies stored as editor HTML take text from htmlToPlainText, with TipTap block separators and hard breaks preserved. Storing whole items lets matches span block boundaries.

Governs: `src/features/search/extract.ts`

### htmlBlocks uses the fast path with htmlToPlainText as the oracle fallback.

In src/features/search/extract.ts, htmlBlocks tries fastHtmlBlocks on every save and whole-index rebuild and falls back to htmlToPlainText for markup it does not handle under issue #639. The oracle preserves exact block boundaries for unusual markup. Dropping the fallback indexes unusual markup incorrectly.

Governs: `src/features/search/extract.ts`

### Note blocks reuse chapter extraction because notes share editor HTML.

In src/features/search/extract.ts, noteContentBlocks reuses toSearchBlocks over htmlBlocks because Notes share the editor HTML shape with Chapters. The same extraction keeps block boundaries identical across item kinds. A separate extractor drifts from chapter block splitting.

Governs: `src/features/search/extract.ts`

### Book search indexes title, subtitle, and description without cover data.

In src/features/search/extract.ts, bookFieldBlocks indexes only title, subtitle, and description. Cover data stays deliberately absent from Library Search. Indexing cover text returns Books for words outside the searchable fields.

Governs: `src/features/search/extract.ts`

### Canvas block ordinals run across the whole canvas for card mapping.

In src/features/search/extract.ts, canvasBlocks emits every Text Box block in canvas order while canvasCardIdsByBlock emits the matching card id per block. The shared ordinal lets search map a match back to its card. Note references and edges carry no body text and emit no blocks.

Governs: `src/features/search/extract.ts`

### Canvas card ids mirror canvas block order.

In src/features/search/extract.ts, canvasCardIdsByBlock maps canvasCardBlocks in the same walk canvasBlocks uses. A block ordinal therefore resolves to the card that produced it. Diverging walks map matches to the wrong card.

Governs: `src/features/search/extract.ts`

### Fast extraction reproduces the oracle walk without building a ProseMirror document per item.

In src/features/search/fast-extract.ts, fastHtmlBlocks parses HTML into one reused document and walks the DOM directly because htmlToPlainText cost about 4.9 ms per item and dominated a full rebuild under issue #639. It reproduces block separators, hard breaks, whitespace normalization, kept code whitespace, and textless atoms from the oracle walk. Markup it cannot prove it handles returns null so callers fall back to htmlToPlainText, and fast-extract.test.ts holds both paths to the same lines. Replacing the fast path with the oracle restores the rebuild cost.

Governs: `src/features/search/fast-extract.ts`

### Removed whitespace nodes mirror TipTap elementFromString.

In src/features/search/fast-extract.ts, REMOVED_WHITESPACE_NODE matches the whitespace-only text nodes TipTap elementFromString drops. ProseMirror never sees those nodes either, so the fast walk skips them. Keeping them inserts blocks the oracle does not produce.

Governs: `src/features/search/fast-extract.ts`

### Ignored tags mirror elements ProseMirror drops with their content.

In src/features/search/fast-extract.ts, IGNORED_TAGS lists head, noscript, object, script, style, and title. ProseMirror ignores those elements outright, content included. Walking their children indexes text the editor never stores as content.

Governs: `src/features/search/fast-extract.ts`

### Parse block tags mirror ProseMirror blockTags.

In src/features/search/fast-extract.ts, PARSE_BLOCK_TAGS copies ProseMirror blockTags. An element in the set closes the current inline context even without a schema rule, so identical markup extracts as one line or two depending on placement. A handpicked set changes block boundaries from the oracle.

Governs: `src/features/search/fast-extract.ts`

### Block tags mirror schema block nodes with div conditional on Scene break.

In src/features/search/fast-extract.ts, BLOCK_TAGS lists the schema block-node tags and isBlockElement treats div as a block only through isSceneBreak. A div without data-scene-break stays inline content. Treating every div as a block splits paragraphs the editor keeps together.

Governs: `src/features/search/fast-extract.ts`

### Closes-textblock tags mirror HTML parser paragraph closing rules.

In src/features/search/fast-extract.ts, CLOSES_TEXTBLOCK lists elements that close a paragraph under the HTML parser tree rules. restructuresTextblock uses the set to detect markup the fragment and document parsers restructure differently. Missing a closing tag sends restructuring markup down the fast path.

Governs: `src/features/search/fast-extract.ts`

### Restructuring textblocks take the oracle path.

In src/features/search/fast-extract.ts, restructuresTextblock detects block elements inside a paragraph or heading. The HTML parser closes the paragraph and moves the block out, with fragment and document parsers differing slightly, and the oracle uses the document parser. The editor never stores this markup, and a slipped-through paste still extracts exactly through the oracle.

Governs: `src/features/search/fast-extract.ts`

### htmlBody reuses one document per session.

In src/features/search/fast-extract.ts, htmlBody caches one HTMLDocument and sets body.innerHTML per item. Creating a parser per item was part of the old fixed cost, and the reused document parses well-nested editor HTML into the same DOM the document parser builds. restructuresTextblock sends markup where fragment parsing differs to the oracle.

Governs: `src/features/search/fast-extract.ts`

### fastHtmlBlocks returns null for markup the fast path does not handle.

In src/features/search/fast-extract.ts, fastHtmlBlocks returns null when restructuring markup or no DOM appears and when walkContainer rejects a node. Callers in extract.ts then use htmlToPlainText instead. Returning partial blocks silently changes index boundaries.

Governs: `src/features/search/fast-extract.ts`

### Break detection skips whitespace nodes TipTap pre-pass removed.

In src/features/search/fast-extract.ts, isBreakBefore skips preceding text nodes matching REMOVED_WHITESPACE_NODE. TipTap pre-pass removed those nodes, so ProseMirror never saw them when deciding line breaks. Keeping them hides a preceding br and drops the break handling.

Governs: `src/features/search/fast-extract.ts`

### appendInlineText mirrors ProseMirror addTextNode.

In src/features/search/fast-extract.ts, appendInlineText reproduces ProseMirror addTextNode whitespace handling for one text node. Matching the library routine keeps fast index text identical to oracle offsets. Hand-rolled trimming drifts at inline boundaries.

Governs: `src/features/search/fast-extract.ts`

### finishInline mirrors NodeContext.finish trailing trim.

In src/features/search/fast-extract.ts, finishInline strips trailing whitespace when the last appended node was text. NodeContext.finish applies the same strip to a textblock. Skipping the trim leaves separator-adjacent spaces the oracle removes.

Governs: `src/features/search/fast-extract.ts`

### Hard breaks append the schema serializer newline.

In src/features/search/fast-extract.ts, walkInlineElement appends a newline for br because the hardBreak schema node text serializer is newline. The fast walk therefore matches oracle line breaks inside a block. Emitting a space or nothing joins lines the editor keeps apart.

Governs: `src/features/search/fast-extract.ts`

### Inline atoms without serializers only end the text run.

In src/features/search/fast-extract.ts, walkInlineElement treats a Footnote sup as content-bearing with lastWasText false and appends no text. The inline atom has no text serializer in the schema. Emitting its marker text invents searchable content.

Governs: `src/features/search/fast-extract.ts`

### walkCode keeps ProseMirror code-block whitespace.

In src/features/search/fast-extract.ts, walkCode copies text with CRLF normalized and skips whitespace normalization. ProseMirror keeps code-block whitespace, unlike ordinary inline text. Collapsing it changes indexed code lines.

Governs: `src/features/search/fast-extract.ts`

### Scene break divs contribute no text.

In src/features/search/fast-extract.ts, walkBlock returns true for a div Scene break after startBlock. The schema atom contributes no text of its own. Walking its children or skipping startBlock changes block separation around it.

Governs: `src/features/search/fast-extract.ts`

### walkContainer creates implicit paragraphs for loose inline content.

In src/features/search/fast-extract.ts, walkContainer begins an inline run for stray text and unknown elements between blocks. ProseMirror creates implicit paragraphs for that inline content, including a bare li. Dropping loose content loses searchable text between blocks.

Governs: `src/features/search/fast-extract.ts`

### Unmatched block elements end inline runs without a separator.

In src/features/search/fast-extract.ts, walkContainer finishes the inline run and walks PARSE_BLOCK_TAGS children in block context without startBlock for the unmatched element itself. The element has no node of its own, so it earns no separator. Emitting one splits a block the oracle keeps whole.

Governs: `src/features/search/fast-extract.ts`

### The search rebuild runs as one bulk pass with FTS triggers stood down.

In src/features/search/rebuild.ts, rebuildOnce drops FTS triggers for the bulk pass under issue #639 because per-row trigger indexing would re-index the Library one row at a time. Every save still writes search_text, sweepSavedItems re-reads items saved since the pass began, and the final SEARCH_FTS_REBUILD command indexes the table once. The in-progress marker and dropped triggers let a later launch finish an interrupted pass, and the job skips while the Tutorial Library is active. Keeping triggers during the load restores the per-row cost the bulk pass removes.

Governs: `src/features/search/rebuild.ts`

### SEARCH_INDEX_VERSION bumps whenever extraction output changes.

In src/features/search/rebuild.ts, SEARCH_INDEX_VERSION is the stored index version contract. It bumps whenever a stored index no longer matches what extraction produces, so ensureSearchIndex rebuilds stale indexes at launch. Leaving the version unchanged serves lines extracted under old rules.

Governs: `src/features/search/rebuild.ts`

### sweepSavedItems rewrites items saved during a rebuild pass.

In src/features/search/rebuild.ts, sweepSavedItems re-reads rows with updated_at at or after the pass start. A page read before a save carries older text and its later write can land after the save, so rewriting from the current Library removes that ordering hazard. Every intervening save also wrote search_text for the final FTS rebuild.

Governs: `src/features/search/rebuild.ts`

### closeInterruptedRebuild restores triggers and marks the index stale after failure.

In src/features/search/rebuild.ts, closeInterruptedRebuild recreates the FTS index from search_text, recreates triggers, clears the marker, and sets the stored version to stale. If even that fails, the marker stays set so the launch check answers it. Leaving triggers down after failure stops indexing new saves.

Governs: `src/features/search/rebuild.ts`

### A rebuild starts in one batch that clears stale index rows idempotently.

In src/features/search/rebuild.ts, rebuildOnce marks the pass, drops triggers, empties the FTS index with delete-all, and deletes search_text in one executeAtomic batch. Clearing first keeps the rebuild idempotent so rows for items deleted while the app was closed do not survive. Splitting the batch lets a crash leave triggers down with a half-cleared index.

Governs: `src/features/search/rebuild.ts`

### A rebuild finishes in one batch that restores triggers and current version.

In src/features/search/rebuild.ts, rebuildOnce runs SEARCH_FTS_REBUILD, recreates triggers, clears the marker, and sets SEARCH_INDEX_VERSION in one executeAtomic batch. A save lands before the batch or after it, never inside it. Splitting the batch can expose a current version with triggers still down.

Governs: `src/features/search/rebuild.ts`

### rebuildLoop runs another pass when a restart arrives during a pass.

In src/features/search/rebuild.ts, rebuildLoop repeats while restartRequested stays set. A Restore that asks again during a pass may have landed after that pass read pre-Restore rows, so the follow-up pass runs after it. Answering with the running pass indexes pre-Restore content as current.

Governs: `src/features/search/rebuild.ts`

### requestSearchRebuild queues exactly one follow-up pass for concurrent requests.

In src/features/search/rebuild.ts, requestSearchRebuild sets restartRequested instead of starting a parallel pass while currentRun exists. A second request therefore gets another pass after the current one finishes, which is what a Restore needs. Starting a parallel pass races two rebuilds over the same index tables.

Governs: `src/features/search/rebuild.ts`

### requestSearchRebuild rechecks the restart flag after the running pass settles.

In src/features/search/rebuild.ts, the currentRun.then callback re-enters requestSearchRebuild when restartRequested is still set. The running pass may have checked the flag before the request arrived, and a Restore must never be answered by a pass that began before its data landed. Trusting the earlier check drops the requested rebuild.

Governs: `src/features/search/rebuild.ts`

### ensureSearchIndex rebuilds on version mismatch, interruption, or an empty index over a nonempty library.

In src/features/search/rebuild.ts, ensureSearchIndex rebuilds when the stored version differs from SEARCH_INDEX_VERSION, when the interrupted marker remains set with triggers possibly down for intervening saves, and when search_text is empty while the Library has rows. Each condition means stored lines no longer reflect current extraction or saves. Skipping any condition leaves stale or missing search results.

Governs: `src/features/search/rebuild.ts`

### installSearchIndex returns a no-op uninstaller because the job holds no timer.

In src/features/search/rebuild.ts, installSearchIndex fires ensureSearchIndex at launch and returns an empty uninstaller for symmetry with other installers. The job holds no timer between runs, so there is nothing to stop. Inventing timer state adds teardown the launch check does not need.

Governs: `src/features/search/rebuild.ts`

### The FTS5 tokenizer requires SQLite 3.45 or newer.

SEARCH_FTS_TOKENIZE in src/features/search/schema.ts uses trigram with remove_diacritics 1. SQLite versions before 3.45 lack this tokenizer form. Lowering the requirement or removing remove_diacritics breaks accent-insensitive narrowing on supported builds.

Governs: `src/features/search/schema.ts`

### The rebuild marker drops FTS triggers during a bulk load.

SEARCH_REBUILD_MARKER_KEY in src/features/search/schema.ts marks a rebuild in progress while triggers stay dropped. A crash leaves the marker set and the launch check finishes the rebuild on the next start. Keeping triggers during the load pays the FTS cost per row, and clearing the marker early can leave a stale index after a crash.

Governs: `src/features/search/schema.ts`

### Search trigger statements recreate idempotently after a crash.

createSearchTriggerStatements in src/features/search/schema.ts runs at schema creation and after a finished rebuild. IF NOT EXISTS tolerates triggers that a crash leaves in place. Removing it makes recreation fail on an already-present trigger.

Governs: `src/features/search/schema.ts`

### ensureSearchSchema recreates an index with an old tokenizer before ensureSearchIndex rebuilds rows.

ensureSearchSchema in src/features/search/schema.ts runs IF NOT EXISTS statements on every open and drops an FTS table whose sql lacks remove_diacritics. The tokenizer stays fixed at table creation, so an old index cannot learn the new one in place. The version bump makes ensureSearchIndex rebuild rows right after recreation.

Governs: `src/features/search/schema.ts`

### The FTS index uses external content over search_text.

ensureSearchSchema in src/features/search/schema.ts creates search_text_fts with content set to search_text. FTS5 external content reads block text from the plain table instead of a second copy. Storing a second copy duplicates every block and invites divergence between the copies.

Governs: `src/features/search/schema.ts`

### An old-tokenizer FTS index drops and recreates in one atomic batch.

ensureSearchSchema in src/features/search/schema.ts drops and recreates search_text_fts through one executeAtomic batch when the stored sql lacks remove_diacritics. SQLite fixes the tokenizer at table creation. Splitting the batch lets a write land between drop and recreation, and triggers survive since they address the table by name.

Governs: `src/features/search/schema.ts`

### Literal queries of at least three characters use the trigram index.

INDEX_MIN_CHARS in src/features/search/search.ts gates the indexedRows path for literal queries. The FTS5 trigram tokenizer needs three-character substrings, so shorter queries and Regex queries scan search_text. Lowering the gate sends sub-trigram queries to an index that cannot narrow them.

Governs: `src/features/search/search.ts`

### Quoted FTS phrases stay a superset of the shared matcher.

ftsPhrase in src/features/search/search.ts quotes the literal query so FTS5 operators stay literal. The trigram tokenizer with diacritics removed makes the phrase accent-insensitive substring matching. Unquoting the query lets operators change meaning, and narrowing below the shared matcher drops matches the editor counts.

Governs: `src/features/search/search.ts`

### A combining-marks-only literal query falls back to exact matching.

groupMatches in src/features/search/search.ts compiles a folded literal Regex once per call. A null folded result from buildFoldedLiteralRegExp for combining marks only takes the exact findMatchRanges path. Removing the fallback leaves that edge case unmatched.

Governs: `src/features/search/search.ts`

### A stable tiebreak keeps search page boundaries stable.

rankMatches in src/features/search/search.ts falls back to kind and itemId ordering after title, count, recency, and open Book. Cursor paging slices the ranked array by offset. Removing the final tiebreak lets equal items swap between calls and moves page boundaries.

Governs: `src/features/search/search.ts`

### A stale index row shows its block text as the title fallback.

toResult in src/features/search/search.ts falls back to item.best.text when readDetails has no title for the item. A stale index row can outlive its Library row for a moment. Removing the fallback renders an empty title row for that transient state.

Governs: `src/features/search/search.ts`

### Search row statements join the item save in one atomic batch.

The header of src/features/search/statements.ts builds statements for replaceSearchRowsStatements and the per-kind helpers. Callers place those statements in the same atomic batch as the item row. Splitting the batches lets an item persist without its index rows or index rows persist without the item.

Governs: `src/features/search/statements.ts`

### Multi-row inserts batch 200 blocks per statement.

BLOCKS_PER_INSERT in src/features/search/statements.ts binds seven parameters per row in rebuildSearchRowsStatements. The web engine prepares every statement fresh, so one statement per block makes prepare overhead dominate the rebuild load. Raising the batch past SQLite variable limits breaks the insert, and lowering it to one brings the prepare cost back.

Governs: `src/features/search/statements.ts`

### The whole-index rebuild tolerates saves that land mid-pass.

rebuildSearchRowsStatements in src/features/search/statements.ts uses INSERT OR REPLACE after the table clear. A save during the pass can write a block the rebuild later inserts, and OR REPLACE overwrites it instead of failing the unique key. The rebuild sweep re-reads that saved item before the FTS rebuild, so plain INSERT breaks the pass on a mid-pass save.

Governs: `src/features/search/statements.ts`

### Library Search and Find and Replace share one device-local switch store.

useSearchSwitchesStore in src/features/search/switches.ts persists matchCase, wholeWord, and regex under SEARCH_SWITCHES_STORAGE_KEY. One shared store keeps the palette field and the editor panel in agreement. Separate stores let the two surfaces diverge, and syncing or backing up the switches moves device-local preference state off the device.

Governs: `src/features/search/switches.ts`

### The search index covers only current-work item kinds.

SearchItemKind in src/features/search/types.ts lists book, chapter, note, and canvas only. Versions, Checkpoints, Cover data, Plugin data, Ephemeral text, and Chapter synopses stay absent because they are not current work. Adding a kind makes Library Search surface historical or non-Library text as current results.

Governs: `src/features/search/types.ts`

### The open Book breaks Library Search ranking ties without filtering.

openBookId in src/features/search/types.ts reaches rankMatches in src/features/search/search.ts after title, match count, and recency. It never filters results, so the author current Book wins ties only. Treating it as a filter hides matches outside the open Book, and dropping the bookId fallback loses the tiebreak when no Book is open behind the palette.

Governs: `src/features/search/types.ts`

### An invalid Regex returns an error result instead of throwing.

SearchError in src/features/search/types.ts carries error invalid-regex with a message. searchLibrary in src/features/search/search.ts catches the Regex build failure and returns this result. Throwing instead breaks callers that render search results as values.

Governs: `src/features/search/types.ts`

### The gate search seed stays small and mirrors the bench seed shape

GATE_SEED in src/test/unit/features/search/search-bench-fixture.test.ts is a small copy of the bench seed. The gate lane only proves every bench input still reaches its path, and a 1,000,000-word Library belongs in the periodic lane. The shape is the bench shape, so enlarging the seed slows the gate lane and changing its shape in one lane lets the two seeds drift.

Governs: `src/test/unit/features/search/search-bench-fixture.test.ts`

### The recording function records every SELECT to show which query path ran

recording in src/test/unit/features/search/search-bench-fixture.test.ts wraps a DatabaseAdapter and records every SELECT string it passes through. Tests read the recorded queries to see which query path ran. Removing the recording leaves assertions unable to distinguish the indexed path from the scan path.

Governs: `src/test/unit/features/search/search-bench-fixture.test.ts`
