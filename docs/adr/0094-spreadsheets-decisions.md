---
status: accepted
---

# Spreadsheets decisions

Decisions in the Spreadsheets Built-in Plugin (plugins/maibuk-spreadsheets/, issue #693). Its vocabulary is in the GLOSSARY.md beside the Plugin. ADR 0093 records why its Frame may compile WebAssembly.

## Decisions

### The Frame hosts IronCalc's own interface

Issue #693 asks for a spreadsheet, not a table form. plugins/maibuk-spreadsheets/frame/app.tsx renders IronCalc's React workbook (grid, formula bar, toolbar, Sheet tabs) instead of a grid built from Plugin UI components, which would have to rebuild selection, editing, clipboard, and formulas.

Governs: `plugins/maibuk-spreadsheets/frame/app.tsx`

### A Spreadsheet is an envelope plus chunked engine bytes, written in a fixed order

The envelope holds title, Charts, and the revision and count of the engine chunks. A save writes the new revision's chunks first, then the envelope that points at them, then deletes the old chunks and updates the index, so an interrupted save leaves the last complete revision readable.

Governs: `plugins/maibuk-spreadsheets/spreadsheets.ts`

### Structural edits run on a copy of the model

IronCalc's undo of a row, column, Sheet, fill, or paste change loses formulas. These edits run on a model rebuilt from the current bytes, and undo switches back to the earlier model.

Governs: `plugins/maibuk-spreadsheets/frame/engine.ts`

### The Plugin moves Named values and Chart ranges itself

The engine does not move defined names when rows or columns change (ironcalc/ironcalc#1834), and it knows nothing of Charts, so both are remapped here after each structural edit.

When rows or columns move and both their old and new places lie inside a range, the range of a Named value or Chart stays as it is, because it still covers the same cells. IronCalc's own formulas shrink in that case, so a formula and a Named value over the same cells can differ after such a move until the engine is fixed.

Governs: `plugins/maibuk-spreadsheets/frame/engine.ts`, `plugins/maibuk-spreadsheets/frame/refs.ts`

### A fill from a single label counts up

Filling from one labelled cell such as "Level 1" continues the series; the engine alone repeats the label.

Governs: `plugins/maibuk-spreadsheets/frame/series.ts`

### Spreadsheets are Library data only

A Spreadsheet has no Book link and is not synced. It is Plugin data, backed up with the Library (ADR 0023, ADR 0039).

Governs: `plugins/maibuk-spreadsheets/spreadsheets.ts`

### Web and desktop only in version 1

The grid's interaction is built for a pointer and a hardware keyboard, so the manifest omits Android.

Governs: `plugins/maibuk-spreadsheets/manifest.json`

### The Frame stands in for sessionStorage

The sandboxed Frame has an opaque origin where reading sessionStorage throws, and IronCalc's interface reads it. An in-memory stand-in lets it run.

Governs: `plugins/maibuk-spreadsheets/frame/session-storage.ts`

### F8 reaches the Charts, F9 the sheet tabs, and Escape leaves the cells

The grid takes Tab and the arrow keys, so F8 moves focus to the Charts, F9 to the sheet tabs, and Escape from the cells to the toolbar. Without F9 the bar under the grid cannot be reached by keyboard. Escape in the toolbar or in that bar returns to the cells.

Governs: `plugins/maibuk-spreadsheets/frame/chart-layer.ts`, `plugins/maibuk-spreadsheets/frame/grid-keys.ts`

### Imported CSV text starting with = is never a formula

A CSV file is outside data. A value that the engine would read as a formula is stored as text.

Governs: `plugins/maibuk-spreadsheets/frame/engine.ts`

### A CSV file's decimal separator comes from the file

The engine reads `1,250` as 1250 or 1.25 depending on the Spreadsheet's locale, which says nothing about a file. The import counts the values that can only be read one way and takes the majority; with no proof or a tie, a semicolon file has a decimal comma and any other a decimal point. Numbers are then rewritten for the Spreadsheet's locale, and a numeric-looking value that does not fit the file's format is kept as text rather than guessed. An export uses semicolons when the locale has a decimal comma, and ends a one-column line with one so that the file still shows its delimiter.

Governs: `plugins/maibuk-spreadsheets/csv.ts`, `plugins/maibuk-spreadsheets/frame/engine.ts`, `plugins/maibuk-spreadsheets/frame/transfer.ts`

### Hidden rows and columns are not inserted

A hidden row or column has size 0 in the engine. Inserted tables leave it out so that nothing the author hid is published; a CSV export keeps every cell.

Governs: `plugins/maibuk-spreadsheets/frame/transfer.ts`

### An insert is retried when there is no target

After navigation to a Chapter or Note resolves, its editor may still be remounting. "no-target" means nothing was applied, so the insert is tried again a bounded number of times.

Governs: `plugins/maibuk-spreadsheets/transfer.ts`

### The open Spreadsheet's id is kept in Plugin storage

The on-demand Worker stops while the author is elsewhere, so a session held only in memory is lost. The id is stored on open, removed by Back to the list and on delete, and the page reopens it when it mounts without a session. The WASM engine is inlined once: the Frame build drops the glue's unused default URL, which Vite would inline as a second copy.

Governs: `plugins/maibuk-spreadsheets/runtime.tsx`, `scripts/build-plugin.ts`
