---
status: accepted
---

# The Data Table is TanStack Table and TanStack Virtual on our own markup, with a `maibuk-data-table` Plugin element

Settings and Plugins draw tables by hand or through `maibuk-table`, which is read-only, one element per row, text cells only. The Backups list, the MCP activity table and the Echoes report cannot be sorted or filtered. One **Data Table** (GLOSSARY) replaces them, with one **Table View** per table. Decided in #1494 and its spike (#1496), and reopened once after the spike (below). The stack and the Plugin contract are hard to reverse, so this ADR needs a human review before it merges.

Governs: `src/features/data-table/` (new), `src/components/ui/data-table/` (new), `src/components/gallery/GalleryTable.tsx`, `src/plugin-sdk/ui-table.ts`, `src/features/plugins/remote-ui/components.tsx`, `src/components/settings/BackupSection.tsx`, `docs/plugins/host-rendered-ui.md`

## What the spike changed

The first plan was `@tanstack/react-table` v9 as the row model plus React Aria `Table` inside `Virtualizer` and `TableLayout`, with no second virtualizer so ADRs 0025, 0050 and 0059 would keep one model. The spike (Chromium, production build, 1x unless stated) broke that plan:

| 100,000 rows | React Aria `Table` | TanStack Table + TanStack Virtual |
| --- | --- | --- |
| first paint | 2,432 ms | 168 ms |
| sort | 22,497 ms | 263 ms |
| filter | 3,332 ms | 298 ms |
| sort at 4x CPU throttle | over 120 s | 942 ms |
| filter at 4x CPU throttle | not run | 1,032 ms |
| sort / filter at 10,000 rows | 565 / 266 ms | 82 / 49 ms |

TanStack itself was 3.8% of the React Aria profile; the cost was React committing and rebuilding React Aria's collection for every row. Separately, stock `TableLayout` mis-sized the scrollbar by 10.5%, moved the scroll anchor 120 px when a row above expanded, and could not do pinned columns with plain CSS. That tripped the spike's kill criterion. The author decided on 2026-12-18, after the TanStack Virtual run, to **leave React Aria's `Table` and `TableLayout` and render our own grid markup**. The TanStack Virtual page was bare divs with no keyboard, ARIA or selection model, so a real build will be slower than the last column; the renderer slice must re-measure and keeps the frozen gates (sort and filter under 100 ms) as its target at 10,000 rows. Past that, **manual mode** is the route, and 100,000 client rows is not a promise.

## Decisions

- **Stack.** `@tanstack/react-table` v9 is the headless row model. Rows are virtualized by `@tanstack/react-virtual`. The grid markup is ours (`role="grid"`), built on React Aria's focus, selection and press primitives, not on its `Table`. This is the one place a second virtualizer is allowed: GridList lists and card grids keep React Aria's `Virtualizer` (ADRs 0050 and 0059). The renderer owns what `Table` gave for free and the spike left unproven: roving focus, Home and End, typeahead, Space to select, `aria-level` and `aria-expanded`. ADR 0025's window-level edge handler applies unchanged. Unverified until the renderer slice: keyboard behavior, screen readers, unequal row heights through TanStack Virtual's measurement, sticky header and pinned columns on WebKitGTK, WebView2 and the Android System WebView (none was tested).
- **Loaded lazily.** The Data Table sits behind `React.lazy` so the TanStack chunks stay out of the entry chunk (ADR 0048).
- **Data modes.** In **client** mode the host sorts, filters, pages and virtualizes in memory. In **manual** mode state is controlled and an async loader answers. Backups uses client mode with `listBackups()` (retention caps it at 100) and keeps today's pager as client-side paging.
- **Filter model.** One serializable model: a search string plus column filters. Search is case and accent insensitive substring over searchable columns, with no Regex and none of the Library Search switches. Selection by "all N matching" carries this model, so manual mode never needs an id list.
- **Cells.** Standard kinds (text, number, date, datetime, relative time, bytes, duration, boolean, badge, progress, link, actions) are formatted by the host with `Intl` in the app language and sort and filter by typed value. **Custom cells** are first-class. A custom column may supply a sort and filter `value`; without one it cannot be sorted or filtered and its header shows no sort control.
- **One hierarchy per table.** A table has tree rows (owner-supplied, lazy children) or derived groups, never both in v1, so `aria-level`, `aria-expanded` and parent selection mean one thing.
- **Table View.** One versioned, device-local store, `useDataTableViewStore` in `src/features/data-table/`, keyed by table id (`settings.backups`, `plugin.<id>.<table>`). It stores the view, never row data. It is pruned when a Plugin is removed, cleared by Reset all, and in no Backup or Sync. A Reset view action is always available.
- **Settings.** Each Data Table is one declared Settings row (ADR 0018). Its contents are not indexed in the Command Palette, and a Plugin's table in a Settings row stays inside that row.
- **CSV export.** The selection if any, else every row passing the filter, in visible column order, as typed values (ISO dates, raw numbers). A cell starting with `=`, `+`, `-` or `@` gets a leading apostrophe. It goes through the platform dialog and file adapters with the author's approval; no extra Plugin Permission.
- **Frame Plugins are excluded.** A Frame runs no host code, so the Reader's own table stays as it is.

## A Gallery's List is a Data Table (#1558)

The List layout of the four Galleries is drawn by `GalleryTable` (`src/components/gallery/GalleryTable.tsx`), a thin wrapper that sets the options below once. A second table renderer would have needed its own keyboard, focus and virtualizer code.

- **The Gallery owns the state.** `sort` with `onSortChange` makes the table draw the owner's Sort and never sort rows itself: the Gallery sorts (Pinned first) and passes the rows in order. A header has two directions and no unsorted step, and `firstSort` names the first one. A List has no toolbar (`toolbar={false}`), so its header menu carries what the toolbar would: "Show column" for the hidden ones and "Reset view".
- **`look="plain"`** drops the box and fill so the List sits on the page. Focus on the lead cell rings the whole row, other cells ring themselves. A column that follows an `align: "end"` column starts 24px further in, so the numbers and the next text do not touch. Its header has no ⋯ button, because even an invisible one takes room and pushes a right-aligned name off its numbers: the header menu opens by right-click, long-press, Shift+F10, and Alt+ArrowDown.
- **`fitColumns`** reads widths as percentages of the table, so a List never scrolls sideways. Resizing a column moves the edge it shares with the next one (the previous one, for the last column) and stores every visible width as a percentage of the data columns, so the other columns stay put and a new window size scales them all. `minWidth` is a floor in px, never above the designed width. Hiding a column gives its room to the rest. Pin and Group are not in this menu: nothing scrolls sideways, and the owner orders the rows.
- **`columnControls`** is on above 700px, so a List keeps its column order, widths, and hidden columns in its Table View. When it is off, the stored ones are ignored, because the narrow rows share the same `tableId`. `alwaysVisible` keeps the title from being hidden, and makes its cell the one `focusRow` lands on and that rings the row, so `j`, `k` and the digits still reach the item when another column is first. The columns of a List were fixed until the author asked for this menu.
- **`control`** marks a cell that holds one control (Book Status, Book): Enter and Space press it, and arrows still move between cells.
- **`typeahead={false}`** in Galleries, because typeahead takes the digits, `j`, `k` and the `g` sequences that a Gallery page uses.
- **`handleRef`** gives `focusRow` and `showRow`, so the page can put focus on an item that is not drawn yet.
- **`rowActionsLabel`** names the ⋯ button after its item, and `actionsColumn={false}` keeps the Item Menu on right-click and long-press without a column (Books, whose Item Menu holds only Plugin actions).
- **`header={false}`** below 700px of the Gallery's own width: `GalleryTable` swaps to `narrowColumns` (a two-line title and a short date), and the column names stay for screen readers only. The header is then no focus stop, and focus held there moves to the first row.

Every option keeps today's behaviour by default, so the tables in Settings and in Plugins did not change. None of them is part of the Plugin contract.

## The `maibuk-data-table` Plugin contract

- **`columns`** declares id, a kind (standard or custom), header, priority, optional sort and filter `value`, an editor kind and validator where editable, and whether the column is searchable.
- **`rows`** is a schema-validated prop of up to 10,000 rows, with a payload byte cap. The cap's figure is set in the Plugin slice from the measured 10,000-row fixture; this ADR fixes the limit's existence, not its value. After first load the Plugin sends **keyed upserts and removals**, not the whole prop.
- **The host owns view state** (sort, filter, selection, expansion) and sends events: `sort`, `filter`, `selection`, `expansion`. Selection is keyed by row id; a row that leaves the data leaves the selection, except a cell being edited, which keeps its row until commit or cancel.
- **Tree rows.** `expand` asks the Plugin for a row's children, and the Plugin patches them in.
- **Windowed custom cells.** `rangechange` carries the visible row range; the Plugin fills custom-cell nodes for that window only.
- **Manual mode.** `mode="manual"` makes the host send `query` events (sort, filter, range, search). The Plugin answers with `{ rows, total }`, tagged with the query's sequence number so a stale answer is dropped.
- **`maibuk-table` stays** and keeps working unchanged, drawn through the same internals. It is marked superseded in the generated UI reference and removed only at a Plugin API major version. Built-in Plugins move to the new element.

## The Plugin node budget

The rule from #1494 was: windowed fill is the design, and Data Table mounts get their own budget only if one window update misses the 1,000-changed-rows figures in `docs/research/plugins-remote-ui.md` (6 ms p50 on desktop, 20 ms at 4x). The spike measured a 50-row window with three custom cells (about 15 nodes a row, about 750 nodes, all changing on every keystroke): **14.2 ms p50 at 1x and 44.8 ms at 4x**, about three times the per-node cost of plain changed rows. A full 10,000-row fill (about 150,000 nodes) tripped the host's limit. The measurement is a proxy, not a real `rangechange` over a 10,000-row table.

So the rule failed, and the decision is:

- The 10,000-node mount cap and the 2,000-change batch limit stay as they are. A window never comes near the mount cap; the failure is latency, not count.
- Data Table custom cells get **their own windowed budget of about 750 custom-cell nodes per window** (50 rows of about 15 nodes). A Plugin that sends more is stopped with `remote-ui-limit`. This is the only measured point, so the Plugin slice re-measures with the real element and may lower the figure; it may not raise it without new numbers.
- The host-side `rangechange` mock filled in about 310 ms p50 at 1x. That ran on React Aria's collection, which this ADR drops, so it is not a figure for the new renderer and must be measured again.

## Considered Options

- **TanStack + React Aria `Table` and `TableLayout`**: rejected, on the numbers above. Keeping it with a `TableLayout` subclass would add an upgrade risk on protected members for a result that misses the 100 ms gate at 1,000 rows.
- **One more prototype of keyboard and selection before deciding**: not chosen. The author decided to build the renderer on this stack; the renderer slice owns the proof and reports back if it fails.
- **AG Grid or another full grid**: not pursued. The settled design needs React Aria's keyboard and focus model, Maibuk's own Commands, and Remote UI cells.
- **Raising the Remote UI mount budget for Data Tables**: rejected. The latency, not the node count, is what failed.
- **Groups and tree rows together in v1**: rejected. Two hierarchy models in one grid make ARIA levels and parent selection ambiguous.

## Consequences

- Slices 2 to 8 in #1494 build on this ADR; each names the frozen-rubric scenarios it touches and adds its rows to `docs/agents/utilities-and-components.md` and `e2e/coverage-matrix.ts`.
- A new dependency pair (`@tanstack/react-table` 9.x, `@tanstack/react-virtual` 3.x) enters `package.json` in slice 2 and 3, behind `React.lazy`.
- ADR 0025, 0050 and 0059 are not changed: they describe GridList and card-grid behavior, and the Data Table owns its own grid keyboard code.
- If the renderer slice cannot reach the 10,000-row gates, or cannot make the keyboard model pass the keyboard test gate, it stops and reports BLOCKED here instead of widening the stack.
