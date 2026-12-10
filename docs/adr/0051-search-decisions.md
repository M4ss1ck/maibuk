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
