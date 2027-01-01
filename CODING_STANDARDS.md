# Coding Standards

The rules code in this repo is written and reviewed against. `/code-review` reads this file; an implementer reads the section a task touches (AGENTS.md says which, and when). Two more documents are standards sources and are reviewed the same way:

- `docs/agents/utilities-and-components.md`: component and store patterns, and the shared utilities to reuse instead of rewriting.
- `docs/agents/design.md`: design context and the styling rules.

## Domain language

Before naming anything or proposing a restructure, read:

1. **`GLOSSARY.md`**: the domain glossary. New identifiers, UI copy, test names, commit messages, and docs use its terms (Book, Checkpoint, Unfiled Note, Deleted Elsewhere...). A word listed under a term's _Avoid_ is a review flag.
   - Terms in the main sections describe how the app works today.
   - Terms under **Decided, not built** have an accepted ADR the code has not caught up with. Until a change implements that ADR, new code uses the current mechanism (for example, Canvases do not sync until a Canvas adapter for Entity Sync ships). Use an ADR term only for something that already behaves as the term defines; otherwise refer to the current mechanism by its code name (`refreshBooks`) and do not coin a synonym. Implementing an ADR is its own change.
   - Terms under **Anticipated** are reserved names for features nobody has decided to build. Use them if that feature is built instead of inventing a synonym.
   - A `_UI_` label marked _(known mismatch)_ is shipped copy that contradicts the glossary. It may be fixed in a dedicated copy change or in any change that already touches that screen; neither is required. The fix updates both locale files and, in the same commit, edits only the mismatched part of that `_UI_` line in `GLOSSARY.md`: the new label replaces the old one and the _(known mismatch)_ marker goes. Correct labels on the same line stay. A label that only becomes wrong once a **Decided, not built** term ships is changed by the change implementing that ADR, not before.
2. **`docs/adr/`**: architecture decisions. Find the ones that bind a change by the files they govern (`grep -l '<path>' docs/adr/*.md`). Every ADR and every decision entry must be worth an agent's reading time: short, true today, and something the code, its names, or its tests do not already say. A decision about test code is not an ADR entry; the test's name says it. `src/test/unit/adr-records.test.ts` enforces the mechanical part: unique numbers, a `Governs:` line naming existing files on every decision entry, no entry governing only tests, and at most 120 words per entry. `status: accepted (not implemented)` means decided but not yet in the code. Do not re-propose an alternative an ADR rejected unless you can name what changed; if you do, write a new ADR that supersedes it.

A Plugin may carry its own glossary, `plugins/<id>/GLOSSARY.md`. Its terms bind only inside that Plugin's folder, and the Maibuk term gates (`gates.test.ts`, `e2e-coverage-guard.test.ts`) read only the root `GLOSSARY.md`, so a Plugin term never has to appear in the Tutorial or the E2E coverage matrix. Maibuk terms still apply inside a Plugin; a Plugin glossary adds words, it does not redefine root ones.

An existing identifier that uses an avoided word may be renamed by a change that already touches it; that change is not required to rename it, and no change renames identifiers in a sweep. A user-visible rename changes the string in both `en.json` and `es.json` in the same commit.

When a new domain concept appears, add it to `GLOSSARY.md` in the same change: one or two sentences saying what it is, no implementation details. Record a decision as an ADR only when it is hard to reverse, would surprise a future reader, and came from a real trade-off.

## Keyboard and accessibility

These are completion requirements: interactive UI that misses one is not done.

Every new or modified UI feature ships keyboard-operable and screen-reader-correct, or it is **not done** — same standing as tests passing. Definition of done for any interactive UI:

1. **Fully operable by keyboard alone** — every action reachable without a mouse. Pointer-only interactions (drag-and-drop, hover-only controls, canvas gestures) need a keyboard path or an explicit, documented exemption in the PR.
2. **Focus is managed** — visible focus, dialogs trap and restore focus to their trigger, arrow-key navigation inside lists/menus/toolbars, Escape closes or exits.
3. **Library behavior, never hand-rolled focus code** — React Aria is the approved standard for dialogs, collections, roving focus, and keyboard-operable drag-and-drop. Do not hand-write roving tabindex, focus traps, or listbox key handling. The one exception is `src/lib/arrow-navigation/` (ADR 0025): it moves focus when an arrow leaves a widget at its edge, and F6 between Panes. Arrow movement between widgets belongs there, never in a component's `onKeyDown`. A search field that leads its own results keeps the combobox pattern in its component, since text fields own their arrows: Down from the field into the results and Up back (`SymbolsDialog`, the editor's suggestion popups). Each list is one Tab stop: never set `keyboardNavigationBehavior="tab"` (`list-tab-stops.test.ts`).
4. **Labels are localized** — every `aria-label` goes through i18n like any other user-visible string.
5. **Shortcuts are registered, not inlined**: every action is a Command in `src/lib/shortcut-registry.ts` (`COMMANDS`: `contexts`, `defaults` (may be `[]`), `fixed`, `sealed`) and binds by id only: `useShortcuts([{ id, onTrigger }])` takes no keys, which come from the registry merged with the author's Custom Shortcuts (ADR 0012). The id is what makes it a Bound Shortcut under "On this screen" in the help. Item Menu actions carry `commandId` and the item calls `useItemCommands`; a menu entry or toolbar button without a Command carries `data-command-exempt="<reason>"` (`command-coverage.test.ts`). A key handled elsewhere (a component's own `onKeyDown`, a native control) declares its id with `useBoundShortcutIds`; TipTap formatting keys are `source: "editor-keymap"`, and `ShortcutOverrides` runs their Custom Shortcuts through `EDITOR_COMMANDS`. A new screen lists its Shortcut Contexts in `ROUTE_CONTEXTS`. `shortcut-bindings.test.ts` fails when a registry id is bound nowhere, `shortcut-registry.test.ts` when Default Shortcuts conflict or a route has no Contexts.
6. **Proven by behavioral tests** — see "Keyboard and accessibility test gate" under Testing.
7. **Reachable by touch** — Android and phone browsers have no hover, and Tailwind 4 only applies `hover:`/`group-hover:` where hover exists. Mouse devices keep their hover-revealed one-click actions; the same element gets `pointer-coarse:hidden`, and touch screens get the actions another way: an item's actions go in a ⋯ `ItemActionsMenu` shown with `hidden pointer-coarse:inline-flex` (or an `ItemActionsPopover` for Canvas nodes), opened also by long-press through `useItemContextMenu`; a single action becomes a visible control on coarse pointers. `src/test/unit/touch-reachability.test.ts` fails on a hover reveal with no `pointer-coarse:` class unless it is listed there with its touch path. Long-press opens the Item Menu, so on touch a drag starts only from a `data-drag-handle` (wrap the list in `useTouchDragFromHandle`); a React Aria drag button goes through `ReorderHandle`, because React Aria makes the button itself ignore pointers. Remember where phones actually browse: on a phone the Notes gallery, not the notes list, is how notes are reached. The `phone` E2E project (`@touch` specs) proves these paths with real touch input; a new touch path gets a row there too.
8. **Covered in the E2E suite**: new interactive UI is not done until it has a row in `e2e/coverage-matrix.ts` and a spec tagged `@wf:<row-id>`. See "Definition of done" under "E2E" in Testing.
9. **Shown in the PR**: a change to anything the app renders (a component's markup or classes, `src/index.css`, a token) ships before and after screenshots, light and dark, attached to the PR. Add a narrow viewport when the layout responds to width. Put a `capture(page, name)` point in the spec that reaches the state, run `pnpm screenshots -g "<test>"`, and attach through the script's `attach-args.txt`: `gh pr create --title "..." --body-file /tmp/pr-body.md $(cat /tmp/<branch>/screenshots/attach-args.txt)`. `gh` 2.99 or later uploads the files and rewrites the local image links; see `docs/agents/pr-screenshots.md`. Look at every image before attaching it: #229 shipped a misaligned hue thumb and a cropped toolbar trigger that no assertion covered and one glance would have caught.
10. **Enter waits for the IME**: an Enter handler on a text field that commits, creates, or submits skips IME composition through `isIgnoredKeyEvent` (`src/lib/shortcut-keys.ts`), passing `event.nativeEvent` from React. A Built-in Plugin, which cannot import it, checks `event.isComposing || event.keyCode === 229` with the `deprecated-api:` comment. Never write another check in host code.

Why this is a hard gate: this codebase has shipped UI whose ARIA attributes and `tabIndex` wiring looked correct while the widget was inoperable by keyboard, and attribute-level tests stayed green. Attributes are not accessibility; behavior is.

Documented exemptions:

- **Keys follow the browser's focus in `user-event`**: Tab starts from the element focused after `keydown` ran, so it leaves a React Aria list, grid, or toolbar in one press; reach the controls inside with arrows (ADR 0025). A key pressed while an iframe has focus goes to the iframe's document and never reaches the host, so post the message the iframe would relay (`WIDGET_ESCAPE_MESSAGE`) and prove the real key in E2E. React Aria moves focus one frame after an Enter or Space click, so assert the landing with `waitFor`.
- **A key pressed before ProseMirror reads the selection**: a test that models a browser caret move ProseMirror has not read yet (its `selectionchange` still pending) fires the key with `fireEvent.keyDown` in the same turn, because `user-event` awaits between events and jsdom delivers the `selectionchange` first. The real key presses are proven in the E2E spec for the same path (`SelectionToolbar.keyboard.test.tsx`, Alt+F10 after Shift+Arrow; `canvas-text-box-links.spec.ts`).
- **Frame plugins** (ADR 0021, `docs/plugins/frame-ui.md`): a Frame runs no host code, so React Aria cannot reach it. A Frame Plugin implements roving focus by hand, and the host does not verify its accessibility.

## Code conventions

### Single source of truth

- App constants live in `src/constants.ts`
- Type definitions live in `src/features/<feature>/types.ts`
- Design tokens live in `src/index.css` under `@theme`
- Translation strings live in `src/locales/en.json` and `src/locales/es.json`
- Database schema lives in `src/lib/db/schema.ts`
- **Never** hardcode values that belong in these canonical locations

### Naming

- **Components**: PascalCase files and exports — `BookCard.tsx`, `export function BookCard`
- **Hooks**: camelCase with `use` prefix — `useAutoSave.ts`, `export function useAutoSave`
- **Stores**: `store.ts` inside feature folder, export as `use<Feature>Store` — `useBookStore`, `useChapterStore`
- **Types**: `types.ts` inside feature folder, interfaces are PascalCase — `Book`, `CreateBookInput`, `UpdateBookInput`
- **Feature index**: `index.ts` barrel file re-exports public API from the feature
- **Constants**: UPPER_SNAKE_CASE — `APP_VERSION`, `DOWNLOAD_PAGE`
- **CSS variables**: `--color-<name>`, `--font-<name>`, `--spacing-<name>`

### Pull request titles

A PR title is a Conventional Commit (`<type>(<scope>)!: <subject>`), because a squash merge uses it as the commit subject. Work on one Built-in Plugin uses that Plugin's id without its `maibuk-` prefix as the scope (`feat(reader): ...`); the `plugins` scope names the Plugin system, not a Built-in Plugin. `scripts/pr-title-check.mjs` checks this in CI.

### Imports

Imports follow this order (observed from existing code):

1. React / React DOM
2. Third-party libraries (`zustand`, `react-router-dom`, `@tiptap/*`, `react-aria-components`, `lucide-react`)
3. Internal imports via `@/` alias (`@/features/books`, `@/lib/db`, `@/hooks/useAutoSave`)
4. CSS imports (only in `main.tsx`)

The `@/` path alias maps to `src/` and is configured in both `tsconfig.json` (paths) and `vite.config.ts` (resolve.alias). All internal imports must use `@/` — never relative paths.

### Do not

- **Import Tauri APIs directly** — always go through `src/lib/platform/` adapters so the web build works
- **Create new Zustand stores** for data that belongs in an existing store — check `books`, `chapters`, `settings`, `theme` stores first
- **Skip barrel exports** — every feature module needs an `index.ts` that re-exports its public API

### Comments

Code carries no comments (ADR 0045). Say it in names, types, and tests. A non-obvious decision goes in an ADR that names the file and symbol; a hack gets an issue and a fix. `pnpm lint` fails a file that gains a comment, through the ratchet in `scripts/comment-baseline.json`; after deleting comments, `pnpm lint:comments update` lowers it. Tool directives stay (`biome-ignore`, `@ts-expect-error`, `deprecated-api:`, `command-exempt:`, `time-budget:`, and the rest listed in ADR 0045). `/delete-comment` sweeps an area.

### i18n

Every user-visible string must use `useTranslation()` and have keys in both `src/locales/en.json` and `src/locales/es.json`. Do not hardcode UI text.

### Type safety

- `strict: true` in `tsconfig.json`
- All feature types defined in `types.ts` files
- Database rows typed as `Record<string, unknown>` with manual mapping via `toModel()` functions
- Platform adapters have explicit interface contracts in `src/lib/platform/types.ts`

### Linting and formatting

There is no ESLint or Prettier. Three gates run in CI's fast jobs, in parallel: `pnpm typecheck` (TypeScript strict mode, `tsconfig.json`, plus `tsconfig.node.json` for `vite.config.ts`), `pnpm lint`, and `pnpm check:deprecated`. Vitest strips types without checking them, so a type error in a test file passes `pnpm test:run` and fails only `pnpm typecheck`. Run all three before pushing.

**Lint and format stay at zero findings.** `pnpm lint` (`scripts/lint.mjs`) runs `biome check` over the whole repo and fails on any error, warning, or info, and on any unformatted file. `pnpm lint:fix` applies Biome's safe fixes and formatting. Fix a finding at its cause. A `biome-ignore` needs a reason saying why the rule is wrong for that line (the `!important` that beats Joyride's inline styles in `src/index.css`); never disable a rule in `biome.json` to clear a finding.

**No deprecated APIs.** `pnpm check:deprecated` (`scripts/deprecated-apis.mjs`, about 40 seconds, so CI only) fails on any use of an `@deprecated` symbol in `src/`, `plugins/`, `scripts/`, or `e2e/`, from a dependency or the DOM lib. Migrate to the alternative the tag names. A dependency bump that deprecates something we call migrates it in the same PR. Only a use with no documented alternative stays, under a marker on the line directly above it that gives the reason: `// deprecated-api: execCommand is the only edit that joins the field's native undo stack.` A marker without a reason, or with nothing deprecated on the next line, fails the gate.

`pnpm test:guards` is the third gate. It runs every test whose input is repo files rather than imports (`test-fixed-waits`, `test-time-budget`, `e2e-coverage-guard`, the Tutorial gates, command coverage), selected by `scripts/test-guards.mjs` from their `node:fs`, `e2e/guards/`, or `scripts/` imports. Vitest relates a test to a change only through imports, so a run narrowed to the touched files skips these guards, and they fail in CI on a file they read but never import. Run it with every narrowed run; it takes seconds. A new test that reads the repo some other way joins the lane by importing `node:fs`.

CI runs the Vitest suite in three shards (`--shard`, `--reporter=blob`) with the coverage thresholds off, then a `coverage` job merges the blobs (`vitest run --mergeReports --coverage`) and enforces `coverage.thresholds` on the whole. `src/test/unit/ci-workflow.test.ts` fails if that layout changes.

## Area rules

### Synced entity writes

Book, Chapter, Note, Canvas, and Presentation mutations go through `src/features/books/write.ts`, `src/features/chapters/write.ts`, `src/features/notes/write.ts`, `src/features/canvas/write.ts`, and `src/features/presentations/write.ts`. These paths own normalization, persistence, stored return values, and the Change Feed. Stores remain in-memory views. Restore, Import, and the sync serializer use the same paths.

A Chapter Change identifies its containing Book. Every local Change schedules Auto Sync, including metadata. Last Edited advances for content and title changes; pin, order, and status leave it unchanged. Publish only after persistence; tests must cover failed writes, partial multi-write failures, origin, and the resulting view refresh.

### The Tutorial Library switch (ADR 0008)

While the Tutorial runs, `getDatabase()` returns an in-memory Tutorial Library (`src/features/tutorial/library-switch.ts`). The author's own database is `getAuthorDatabase()`. Rules for every change:

- **Every background job that touches the Library checks `isTutorialLibraryActive()` and does nothing while it is on**, with a test proving it. Today: Auto Sync (launch and idle), the sync store and sync engine, daily/background Backups and `BackupService.createBackup`, idle and close Checkpoints, `metricsService` (record, mark active, flush), Reading Position saves, Dictation Model downloads (`createModelStore` takes the check as `isTutorialActive`), Media File upkeep (`migratePresentationPictures`, `removeUnusedMediaFiles`), and last-location tracking (`setLastPath`/`setLastNoteId` check `isTutorialRunInProgress()`). A new job joins this list in the same change.
- **Fire-and-forget work against the author's Library** (like the Book Editor's close Checkpoint) is wrapped in `trackAuthorLibraryWork()`, so a switch waits for it.
- **A store that caches Library rows** is listed in `LIBRARY_VIEWS` (`src/features/tutorial/tutorial-library.ts`) with how it empties and re-reads on a switch.
- **Sample ids start with `tutorial-`**. Every per-entity write path calls `assertWritableId()` on ids it did not generate; a new write path does the same.
- Sample content is built through the real write paths (`sample-library.ts`) from `tutorial.sample.*` strings in both locales.

### Tutorial steps and anchors

Steps live in `src/features/tutorial/sections.ts`. A step points at the element carrying `data-tutorial="<section>.<step>"`; never at a label or class. The attribute is a space-separated list (`tutorialTargetSelector` matches with `~=`), so one element can anchor several steps, and a fallback that replaces several controls (the unsupported message in Settings → Dictation) carries all their ids. Steps never open dialogs; a step about a dialog's contents points at the control that opens it. A step picture that must follow theme and locale is an `illustration` drawn in `TutorialIllustration` from tokens and i18n, not an `image`. When a control a step points at is renamed, moved, or removed, move its `data-tutorial` attribute with it: `tutorial-app.test.tsx` renders every step on its screen and fails when a target is missing. A new glossary term in `GLOSSARY.md` is either added to a step's `terms` or listed in `TUTORIAL_OUT_OF_SCOPE_TERMS` with a reason (`gates.test.ts`). While a run is active the app is `inert` and only the `tutorial.skip` shortcut works.

### Theme commits and the startup screen

Any code path that commits a theme change to the document — the `<html>` mode class, the accent color, a future theme token — calls `writeBootTheme` with the committed values in the same step, so the next launch's first frame paints them; a transient preview, like the Color Picker while the author drags, must not. The startup screen inside `index.html`'s `#root` is generated by `scripts/startup-screen.mjs` from `MaibukLogo.tsx`, `src/index.css`, and `boot-theme-script.js`: never hand-edit it, and never hand-copy its timing — the plugin reads it from the stylesheet, and its unit test fails when the two drift.

## Known footguns

- **The Library pool is app-owned** (ADR 0017, #196): the desktop/Android Library pool is built in `src-tauri/src/library_db.rs` and injected into tauri-plugin-sql; never re-add the sql `preload`, `sql:default`, `sql:allow-load` or `sql:allow-close` (`tauri-capabilities.test.ts` fails if you do), and open the Library with `Database.get`, never `Database.load`.
- **Sync write failures**: `client.ts` adds object kind/key, create/update operation, HTTP status, and validation codes to rejected writes; preserve the original status/data for duplicate detection. Test the failure through `useSyncStore` and assert an error log entry after the safety backup, not only `syncError`. A generic "Failed to create record" does not establish a duplicate: capture the validation codes before changing retry or overwrite behavior. Never log note content, auth tokens, or raw validation data.
- **Soft-deleted remote rows**: `listObjects` hides `deleted = true` rows, but they keep the unique `(user, app_name, kind, key)` identity. A local book/note with no live remote row must be checked against `listRemoteDeletedBooks()`/`listRemoteDeletedNotes()` before it is treated as local-only; creating it returns `validation_not_unique`. `resolveRemoteDeletion()` in `entity-sync.ts` owns the rules: unedited since the base → deletion review (`deletedRemotely: true`), edited → conflict with `remoteDeleted: true` (push updates the deleted row, pull removes locally). Local removal goes through `removeLocalBook()`/`removeLocalNote()` in `serializer.ts`, which record no tombstone and delete dependent rows explicitly because the web and sql.js Libraries leave SQLite's `foreign_keys` pragma off.
- **Backup dump coverage**: A Backup is whatever `SQL_EXPORT_TABLES` (`src/lib/db/sql-export-format.ts`) lists; restore (`replaceRestoreData` in `backup-service.ts`) deletes its own table list. A table restore deletes but the dump omits is wiped on every restore: Canvases were, from v0.4.14 through v0.7.1. When a table joins the dump, gate its delete on that table's section header (see `CANVASES_SECTION_TITLE`) so older Backups keep the device's rows. Test through `src/test/integration/backup-restore-canvases.test.ts`, which uses the real exporter; `createTestDatabase().exportData()` now calls `exportSqlDump` too, so never hand-write a dump in test helpers.
- **Editor latency**: Keep toolbar props stable across parent statistics updates. Toolbar controls subscribe to their own editor state; history availability should update history controls only. Share formatting snapshots through `getEditorToolbarState()` because visible and measurement groups mount separately. Build command helpers inside effects/selectors, not effect dependency arrays. Nothing whose cost grows with chapter length may run per keystroke: `Editor.tsx` coalesces `getHTML()` and word counting into one job per typing burst (`EMIT_COALESCE_MS`), so read the live document through the editor instance at save/export time rather than trusting a pushed snapshot. Nothing may commit to a store per pointer move beside the editor: a drag writes the DOM and commits on release (`ResizeHandle`), because each store commit re-renders the screen around the editor; `pnpm bench:frames --scenario chapter-list-resize` measures it. Verify changes with `EditorToolbarSubscriptions.test.tsx`, `editor-toolbar-state.test.ts`, `Editor.test.tsx`, and Android input measurements.
- **Filesystem scope grants**: the fs scope is the desktop webview's only write boundary. A Rust command must never widen it from a path the webview sends without native UI the author answers (folder picker or a confirmation worded in Rust); see ADR 0010, `src-tauri/src/trusted.rs`, and `src-tauri/src/plugins/`. The Plugin Directory (ADR 0020) is the reverse of a Backup Directory: it is forbidden recursively at setup and never granted, and only Rust reads it. Do not add `tauri-plugin-persisted-scope`: it keeps every picked file in scope forever
- **Built-in Plugin resources on a clean tree**: `src-tauri/build.rs` writes `dist/plugins/index.json` (the empty shipped list) before `tauri_build::build()`, because `tauri.conf.json` maps `../dist/plugins/` into `bundle.resources` and Tauri validates those paths, so `cargo check`/`cargo test` and `pnpm dev` on a checkout with no `dist/` would otherwise fail; it never touches an existing `index.json`. Build the Plugins after `vite build`, not before: `vite build` empties `dist/`, so `scripts/build-builtin-plugins.ts` run first would leave an `index.json` pointing at folders the Vite build deleted (that is why `pnpm build` and `pnpm build:web` chain them in that order).
- **Dev and release builds share the Plugin Directory**: `pnpm dev` (`http://localhost:1420`) and an installed desktop build (`tauri://localhost`) both default to `~/Documents/Maibuk/Plugins`, but each origin keeps its own approval records in localStorage. Each launch sync writes its own Built-in copy into the shared folder, so the other build finds a hash it never recorded and shows that Built-in as Modified with Update available, even when the version number matches. Only a machine that runs both hits this; users never do. Recover by accepting "Replace modified copy" in the build in use, or point the dev build at another folder in Settings. Do not "fix" the Modified classification for it: an untouched copy is recognized by the shipped hash the record pins (`syncBuiltIn` in `src/features/plugins/launch.ts`), and a folder another build wrote is genuinely not that copy.
- **Plugin repository tooling (`scripts/plugin/`, `templates/plugin/`)**: TypeScript 7 has no `baseUrl`, so a generated tsconfig maps `paths` to absolute targets; a `*` fallback into Maibuk's `node_modules` bypasses package `exports` and breaks `react/jsx-runtime`. Spawn a tool as `process.execPath <its JS bin>`, never a `node_modules/.bin` shim (a `.cmd` on Windows needs a shell) and never a shell string (paths with spaces). The template's root `biome.json` would be a second Biome root, so Maibuk's lint excludes `templates/`; `pnpm test:plugin-tooling` is what lints, typechecks, and tests the template. A Plugin typechecks `src/plugin-sdk/` source under the template's tsconfig, whose `lib` is ES2020, so an ES2021+ API there (`Array.prototype.at`, `Object.hasOwn`, `String.prototype.replaceAll`) passes `pnpm typecheck` and fails every Plugin build; run `pnpm test:plugin-tooling` after touching `src/plugin-sdk/` (#788).
- **Plugin UI caps stop the whole Plugin**: the host refuses any prop over its `ui-table.ts` cap (`maxLength`, `PLUGIN_UI_LIMITS.maxOptions`) and stops the Plugin with "declared an interface Maibuk could not accept". Text or lists built from Library data (Chapter titles, one option per Chapter) grow with the author's Library, so fit them to the cap (Echoes: `clampText`, `fitChapterTitles`, `fitOptions`) and test with a long Book, not a two-Chapter fixture. Prove flush-level limits (`maxRecordsPerBatch`, required props per batch, `maxNodes`) on the Worker path (`worker-ui`'s `servePluginUi` against `createValidatedConnection`, as `worker-ui.test.tsx` does): the jsdom test host coalesces a render into a few records and cannot show a flush the desktop refuses (ADR 0027). Every row the Plugin sends is a row the host renders, so page long lists (Echoes draws 200 rows and 50 occurrences at a time).
- **`lib` is the oldest webview's API set**: `tsconfig.json` `lib` (ES2023) declares which built-ins the code may call, and TypeScript cannot catch one the oldest engine lacks; the app just throws there. The oldest engines are Safari 16.4 (web on macOS; older ones cannot parse the main bundle), the distro's WebKitGTK (Linux desktop; match its Safari-era features), and Chrome 138 (Android WebView). The TypeScript and Node versions do not count. Before raising `lib` to ES2024 (`Promise.withResolvers`, `Object.groupBy`), confirm Safari 17.4 and WebKitGTK 2.44 are the floors.
- **Platform branching**: `IS_WEB` and `IS_TAURI` are build-time constants. Test both targets when touching platform code
- **Dictation runtime**: the npm `@moonshine-ai/moonshine-wasm` is stale; `pnpm fetch:dictation` vendors the pinned release. Moonshine Spanish models add no punctuation or capitals (`capabilities` in the catalog). Latency needs `transcription_interval=0.2` and the JS stream's own `updateInterval=0.2`; native needs `MOONSHINE_ORT_SINGLE_THREAD=1` or ONNX Runtime spins several cores. `libmoonshine.so` returns a null `lines` pointer with no lines. Linux builds need `libasound2-dev`. TinyASR is its own engine on web, Linux, and Windows: crate and WASM come from one pinned commit, never crates.io 0.1.0 (GPL-3.0), and its model files stay gzipped on disk.
- **Version content is split** (ADR 0032): `book_versions.snapshot` holds the whole Book only for `format = 'inline'` rows; a `split` row keeps its Chapters and Cover in `book_version_chapters`, `book_version_assets`, and `version_blobs`. Never read `snapshot` directly: use `readVersionSnapshot()`. Every insert goes through `createVersion` or the Version sync, and every delete through `deleteVersionRows()` or a statement list ending in `SWEEP_VERSION_CONTENT`, inside `withVersionWrites`, or shared content is lost or leaked. A new table holding Version content joins `SQL_EXPORT_TABLES`, both Restore lists, and `RESET_LIBRARY_TABLES` together. A `legacy` row is an inline row the upgrade could not split (bad JSON, duplicate Chapter ids); it stays whole and is never retried. A dump made before the format column carries whole Books with no `format`, so `importDatabase()` ends by setting every `split` row whose `snapshot` is not a manifest back to `inline`; a new import path keeps that step.
- **Foreign keys differ by platform**: sqlx turns `foreign_keys` on for every desktop connection, so `ON DELETE CASCADE` runs on desktop and not on the web. Never write `INSERT OR REPLACE` into `books` or `chapters`: REPLACE deletes the row first, and on desktop that cascades to the Book's Chapters, Checkpoints, assets, and EPUB structure (before this was fixed, every sync pull on desktop deleted the pulled Book's Checkpoints). Upsert with `ON CONFLICT(id) DO UPDATE`; Import does it through `normaliseToUpsert()`. `createTestDatabase()` enables foreign keys so tests see desktop behavior. Deletes are the other half: a delete removes its dependent rows by hand in the same `executeAtomic` on every platform, because the web never cascades and `links` has no foreign key at all (`chapterDependentDeletes()` in `src/features/chapters/write.ts` covers a Chapter's, and a Book's deletes reuse it). A test of a delete runs with `PRAGMA foreign_keys = OFF` as well as on, or it passes on the cascade and proves nothing for the web.
- **Opening the Library**: `getAuthorDatabase()` retries a failed open (`DATABASE_OPEN_RETRY_DELAYS_MS`) and never caches a rejection. The web adapter rejects when saved bytes cannot be read and starts an empty Library only when nothing was ever saved; an empty fallback would be persisted over the author's Library by the first schema write. A Gallery whose load failed shows `LibraryLoadError`, never its empty state.
- **Buttons inside a collection row**: the row's keyboard path is its `GridListItem` `onAction`; never put an Enter/Space `onKeyDown` on a row's container, because it also catches the keys of the buttons inside the row and its `preventDefault` cancels their click (the Notes list shipped Edit, Duplicate and Delete inert to Enter this way). In a real browser React Aria can also turn an Enter or Space that bubbles out of a row's button into the row's action (`CanvasCard`'s `stopRowActionKey`). jsdom reproduces neither, so a row with buttons gets a block in `e2e/specs/row-controls.spec.ts`. A small form inside a row (inline rename, delete confirm) spreads `rowFormProps`: otherwise React Aria sends its Tab out of the list and takes the focus a closing popover hands back to its trigger.
- **A caret in an inert editor**: while a React Aria keyboard drag makes the editor inert, a caret left in it costs Chromium a walk of the document on every focus change (about 1.5 ms per focus in a long Chapter, measured in issue #377). Every reorderable GridList passes its drag handlers through `useParkSelectionWhileDragging()` (Chapter list, Notes list, Toolbar Settings).
- **A keyboard drag re-hides the page on every mutation**: React Aria's DragManager re-runs `ariaHideOutside` (restore, then re-hide `inert` on everything outside the list) on every mutation during a keyboard drag. A Chapter list virtualizes its rows, so each scroll mounts rows, and on WebKit each flip restyles the whole long TipTap editor. `drag-inert.ts` pre-inerts the editor's outermost non-list ancestor before React Aria starts the session, so the re-hide skips it (#551). A list that reorders with the keyboard next to the editor keeps that shield.
- **Canvas watermark**: the faint figlet behind a Canvas must rasterize once per zoom and move on the compositor. Draw it as explicit `<use>` tiles, never an SVG `<pattern>`: WebKit re-evaluates a pattern fill on every paint, so a pan re-rasterizes the whole watermark (22 ms median frame on the headed WebKit probe; issue #553). `CanvasBackground` re-renders only when the zoom or the pane size changes, writes its `translate3d` straight to the DOM from a `useStoreApi().subscribe`, and sizes its layer one tile larger than the pane; the surface clips it. `CanvasBackground.test.tsx` and `pnpm bench:frames --scenario canvas` gate it.
- **Resizing a pane beside the editor**: the Chapter list drag changes the width of the editor's `<main>` on every pointer move, so on WebKit everything that width drives runs per frame (headed WebKit probe, `chapter-list-resize`, issue #554). Three things keep it inside the budget, measured one by one. `<main>` is not an `@container`: with `container-type: inline-size` on it the drag ran at a 29 ms median with about 90% of frames dropped, and removing it alone brought a 12 ms median and about 2% dropped. `<main>` carries `relative z-0`, its own stacking context. `useToolbarOverflow` re-measures only once a resize has settled for `RESIZE_SETTLE_MS`. Either of the last two alone sits at the 1% dropped line; together they pass with margin. A container-query layout inside the editor puts its own `@container` on an element the pane drag does not resize, never on `<main>` or a full-width wrapper inside it. `pnpm bench:frames --source probe --scenario chapter-list-resize` gates it; `useToolbarOverflow.test.tsx` holds the settle.
- **Hiding the page behind a Modal costs a frame on WebKit**: React Aria's `ariaHideOutside` walks every element outside the dialog and sets `inert` on each one. Over the long Chapter that is 1,735 elements and about 30 ms of style recalculation per open and per close, which is the Command Palette's whole long frame (#552). `useDialogOverlay()` + `hideOutsidePortal()` replace it: one `aria-hidden` on the widest branch that holds no live announcer, so the app and Tutorial are hidden from assistive technology with a handful of attributes while the overlay's underlay blocks the pointer and `FocusScope` keeps Tab inside. `Modal`, the phone navigation drawer, and the Book side panel use it; a new portaled dialog should too. Do not reintroduce `useModalOverlay` for a dialog over the editor (or open beside one); its per-element walk is the cost, and its MutationObserver can hide a dialog opened on top of it. The `hide-outside.test.ts` suite holds the ref count, top-layer exceptions, and the nested live-announcer case.
- **Scroll lock**: WebKit restyles the whole document for any inline style write on `<html>`, whichever property it is and even when no computed value changes. On a dense Canvas (about 6,000 elements, Playwright WebKit) `html.style.overflow = "hidden"` costs 137 ms of synchronous work; the same write on `<body>` costs 1 ms, a `data-` attribute on `<html>` 0 ms, and neither `html { overflow: hidden }` in the stylesheet nor `contain: strict` on the Canvas helps. React Aria's `usePreventScroll` makes that write on every open and close. The app shell is `fixed inset-0`, so the document normally cannot scroll and the lock protects nothing: `useDialogOverlay()` calls it only when the page can move (iOS, or a document that overflows, such as Android Chrome while the URL bar shows), decided once per open. `scrollIntoViewport` reads the `<html>` overflow to pick between native `scrollIntoView` and scrolling only scroll parents, which is why a document that overflows must keep the lock. Do not write `<html>` inline styles on a path that runs while an author works; `AppSettingsProvider` writes them only when a setting changes, which is fine. Popovers still pay this cost: React Aria's `usePopover` takes the same lock unless `isNonModal` is set.
- **Command Palette keystrokes**: the query field echoes every key, but the ranked list follows through `useDeferredValue`, so the keystroke's frame carries only the input. The rendered sections and rows are memoized; the list uses `rowSize` rather than `estimatedRowSize` (estimated rows are measured with a forced layout on WebKit); and the result count is written straight into the live region instead of through state, which would re-render the list again per keystroke. `pnpm bench:frames --source probe --scenario palette` gates it (#552).
- **Live regions under a Modal**: an open `Modal` hides everything outside it from assistive technology, live regions included, so what they say meanwhile is never heard. A live region the app shell mounts outside the routes carries `data-live-announcer="true"` (the Dictation region, `RouteAnnouncer`), or `data-react-aria-top-layer` when it paints above the Modal (toasts); `hideOutsidePortal()` keeps both markers reachable while it hides their siblings. The guard is "the app shell's live regions" in `tutorial-app.test.tsx` (issue #336).
- **A new surface that uses the arrow keys**: `src/lib/arrow-navigation/` runs in the window capture phase, before any component, and moves focus away when an arrow is at a widget's edge. Text entry, sliders, comboboxes, Select triggers, resize handles, and open menus and popovers already keep their arrows; any other surface that reads arrows itself (a canvas, a designer, a custom grid) carries `data-owns-arrows`, or its arrows move focus to the neighbouring control instead. A new Pane carries `data-focus-pane` and an `aria-label`, and its main list or grid carries `data-focus-pane-entry` so F6 lands there.
- **The dev server watches and pre-bundles from lists** (`scripts/dev-server.mjs`): it watches only `src/`, `public/`, `vendor/`, `scripts/`, `docs/research/`, and the root's own files, and its dependency scan starts from `index.html` plus each Worker entry. App code that imports from a new root folder, or a new `new Worker(new URL(...))`, needs a line there, or HMR misses the file or the first start of the Worker reloads the page; `dev-server.test.ts` fails until it is added. Tailwind reads classes from `src/` only (`source(".")` in `src/index.css`)
- **Database migrations**: Schema changes add columns through `addMissingColumns()` (`src/lib/db/columns.ts`), which reads `PRAGMA table_info` and runs `ALTER TABLE ... ADD COLUMN` only for columns that are missing. Never wrap a migration in `.catch()`: a failed migration (locked or corrupt Library, failed backfill) must fail the open instead of being read as "column already exists"
- **TipTap content**: Chapter content is stored as TipTap JSON string in the database, not raw HTML. The export pipeline converts it via `processChapterHtml()`
- **Line height**: a block attribute on paragraph, heading, listItem, and taskItem (`src/components/editor/extensions/LineHeight.ts`), rendered as `line-height: X; --line-height: X`. Inside a list it goes on the closest list item so the marker follows. `.editor-content` derives paragraph and list item spacing from `--line-height` (`(L - 1) * 4/3 em`, exactly 1em at the default 1.75), so do not give editor paragraphs a fixed vertical margin. Older documents store inline `<span style="line-height">` on the `textStyle` mark: it still parses and renders byte for byte, but nothing writes it, and it can only make a line taller than its block. Do not use the CSS `lh` unit for this spacing: WebKit computed a stale value.
- **Word count**: `countWords` in `src/features/metrics/word-count.ts` counts whitespace-separated tokens, except in Han and kana text, where each letter is one word and CJK punctuation separates words. The Chapter write path, the editor's Character Count, the selection count, and the metrics classifier all use it
- **Session restoration**: `StartupRedirect` restores the last visited path on app launch. If you add new routes, they will be automatically tracked by `PathTracker`
- **Diagnostic Log schema**: a new Diagnostic Log event kind or field is added to the union in `src/features/diagnostics/types.ts` and its sanitizer in `src/features/diagnostics/repo.ts` with a test, never as a free string; never pass an error message, title, or path into an event.

## Testing

### Architecture

Testing is configured with **Vitest + Testing Library**, on jsdom or plain Node per file (below), following a **phased coverage expansion** pattern (inspired by the kaont project).

- Test files: `src/test/**/*.test.ts` and `src/test/**/*.test.tsx`
- Environments: Vitest runs two projects (`vite.config.ts`). A `.test.tsx` file gets jsdom (`dom`). A `.test.ts` file runs in plain Node (`node`), which skips the jsdom start each file pays. A `.test.ts` that needs the DOM (`document`, `window`, `localStorage`, `DOMParser`, TipTap, Testing Library) opts in with `// @vitest-environment jsdom` on its first line. Default to Node and opt in only when the file fails without a DOM. The docblock beats the project, so a `.test.tsx` that must not get jsdom says `// @vitest-environment node`. Benchmarks run in `dom` only. Projects split by extension, not by environment: `--project dom` runs the `.test.tsx` files, `--project node` every `.test.ts`, its jsdom opt-ins included.
- Test setup: `src/test/setup.ts` (its DOM half, with Testing Library, jest-dom, and the polyfills, runs only under jsdom). Tests that render a real React Flow import `src/test/support/canvas-jsdom-polyfills.ts` for its side effects: it installs a `DOMMatrixReadOnly` polyfill when jsdom lacks one (a native implementation wins) and an 800x600 default element rect, which React Flow reads and sizes from. Tests that mock `@xyflow/react` do not import it, so they keep jsdom's unmodified `DOMMatrixReadOnly` and zero-size rects (`src/test/unit/jsdom-canvas-polyfill-scope.test.tsx` proves the polyfill does not leak; `src/test/unit/features/canvas/canvas-jsdom-polyfills.test.tsx` proves it installs)
- Support helpers: `src/test/support/` (fixtures, factories)
- The Maps Plugin tests stub `Tooltip` once, in `plugins/maibuk-maps/test-support.tsx` (`tooltipStub`): a focused button opens its Tooltip and Floating UI walks the ancestor chain's computed styles, which under jsdom took 38% of a Maps keyboard test's time (#850), so the stub renders only the child. Importing `test-support` installs it, so a Maps test needs no mock of its own. A test that needs the real Tooltip sets `tooltipStub.useRealTooltip = true` before rendering and back to `false` after; `plugins/maibuk-maps/tooltip-stub.test.tsx` proves both paths. Tests that never import the Maps `test-support` (the Tooltip unit tests included) keep the real Tooltip.
- Commands:
  - `pnpm test` (watch mode — TDD loop)
  - `pnpm test:run` (single run, the whole suite)
  - `pnpm test:coverage` (coverage report with threshold enforcement)
  - Before pushing, run what the change reaches: `pnpm exec vitest related <touched files> --run` plus `pnpm test:guards`. Leave the full suite to CI: a PR runs only the tests its diff reaches (plus the guards), and the full sharded suite with coverage gates runs on every push to `main`, nightly, and on any PR touching a full-run trigger (`forceRerunTriggers` in `vite.config.ts`).

### Coverage strategy

Coverage uses a **targeted include list** in `vite.config.ts` — only files with actual tests are measured. Each phase of testing adds new files to the list and ratchets thresholds upward.

**Current thresholds** (Phase 1 — pure logic):

| Metric     | Threshold |
| ---------- | --------- |
| Lines      | 80%       |
| Statements | 80%       |
| Functions  | 90%       |
| Branches   | 60%       |

**How to expand coverage:**

1. Write tests for a new file in `src/test/unit/` (or `src/test/integration/`)
2. Add the source file path to `coverage.include` in `vite.config.ts`
3. Verify thresholds still pass with `pnpm test:coverage`
4. Ratchet thresholds upward if the new file pushes averages above current limits

### Test patterns

**Pure function tests** (no mocks needed):

```ts
import { describe, expect, it } from "vitest";
import { someFunction } from "../../../../features/module/file";

describe("someFunction()", () => {
  it("describes expected behavior", () => {
    expect(someFunction(input)).toBe(expected);
  });
});
```

**Tests with platform mocks** (vi.hoisted + vi.mock):

```ts
const { mockFn } = vi.hoisted(() => ({ mockFn: vi.fn() }));
vi.mock("../../lib/platform", () => ({ getOS: mockFn }));
```

**Test fixtures** (shared factories in `src/test/support/fixtures.ts`):

```ts
import { buildBook, buildChapter } from "../../../support/fixtures";

const book = buildBook({ title: "Custom Title" });
const chapter = buildChapter({ content: "<p>Hello</p>" });
```

**DB-backed store tests** (in-memory sql.js + vi.mock):

```ts
import { vi, describe, it, expect, beforeEach } from "vitest";
import type { DatabaseAdapter } from "../../../../lib/platform/types";
import { createTestDatabase } from "../../../support/db-test-context";

let testDb: DatabaseAdapter;
const { mockGetDatabase } = vi.hoisted(() => ({ mockGetDatabase: vi.fn() }));
vi.mock("../../../../lib/db", () => ({ getDatabase: mockGetDatabase }));
const { useBookStore } = await import("../../../../features/books/store");

beforeEach(async () => {
  testDb = await createTestDatabase();
  mockGetDatabase.mockResolvedValue(testDb);
  useBookStore.setState({
    books: [],
    currentBook: null,
    isLoading: false,
    error: null,
  });
});
```

**Hook tests** (renderHook + fake timers):

```ts
import { renderHook, act } from "@testing-library/react";
import { vi } from "vitest";

vi.useFakeTimers();
const { result } = renderHook(() => useDebouncedCallback(callback, 300));
act(() => {
  result.current("arg");
});
act(() => {
  vi.advanceTimersByTime(300);
});
```

**Testing unexported helpers** — when a function is private (e.g., `hexToRgb`, `compareVersions`), replicate the logic in the test file, and switch to a direct import if the function is ever exported.

### Phased rollout plan

| Phase                  | Scope                                                                                                                  | Status              |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------- |
| **1 — Pure logic**     | Export generators, styles, crypto, i18n, constants, cover/settings types, paste-handler transforms, version comparison | ✅ Done (127 tests) |
| **2 — Stores + hooks** | Zustand stores (in-memory sql.js DB), useAutoSave, useVersionCheck, useSettingsStore, useThemeStore, useSyncStore      | ✅ Done (231 tests) |
| **3 — UI components**  | UI primitives (Button, Modal, Input, Select, Switch, Toast, Combobox)                                                  | ✅ Done (305 tests) |
| **4 — Integration**    | Page rendering, routing, StartupRedirect, theme toggling, Layout, LoadingScreen                                        | ✅ Done (335 tests) |

### Property-based tests

`fast-check` covers code whose inputs nobody can list by hand (the SQL dump, Backup restore, the Sync decision, Version retention). Write `await fc.assert(...)` even for a synchronous `fc.property`: `fc.assert` returns a Promise, and without the `await` the test passes whatever the property finds. Show that each property fails against a deliberately broken version of the code before trusting it. Cap `numRuns` when a run opens a database.

### Time budget (no per-test timeouts)

Every test and hook runs on one timeout, `TEST_TIMEOUT_MS` (60 s), and every `waitFor`/`findBy*` on `ASYNC_UTIL_TIMEOUT_MS` (10 s), both in `src/test/time-budget.ts`. A hosted CI runner is about 2x slower than a laptop under coverage and varies up to 1.9x between runs, so the 5 s default and the per-file raises that followed each red run left tests at 80-100% of their limit (`docs/research/ci-549-vs-548.md`).

- **A test never sets its own timeout.** The setup file fails a test whose timeout is not the suite's; a file that truly needs longer goes in `TIMEOUT_EXCEPTIONS` with its reason. A timeout literal anywhere in a test file (`{ timeout: N }`, `}, N);`) needs a `// time-budget: <why>` comment on the line above (`test-time-budget.test.ts`).
- **A slow test gets cheaper, not a bigger limit.** Split a sweep into one test per case (see `navigating-commands.test.tsx`), query once instead of per keypress, render the section instead of the page.
- **Wait for what you assert, never for a number of turns.** A `tick()`/`flush()` built on `setTimeout(resolve, 0)`, or an assertion right after a `waitFor` on something else, guesses how many event-loop turns the code needs. A busy CI runner delivers a MessagePort message, commits a render triggered outside `act`, or finishes real hashing a few turns later, and the test fails at random with an assertion error, not a timeout (`docs/research/flaky-tests-2026-10.md`). Use `findBy*`, `waitFor`, or `vi.waitFor` on the asserted condition (all three get the 10 s limit from the setup file), or await a promise the code resolves. A "never called" check first waits for a later event that must arrive after it. `test-fixed-waits.test.ts` fails on a new fixed wait; its baseline in `src/test/time-budget.ts` only shrinks.
- **An assertion after an action must fail if the action did nothing.** A page-wide query for text an earlier step left on screen ("Copied", "Saved", a toast, a status) matches that stale node at once, so the test proves nothing and then flakes when the new render unmounts the node before the next line reads it (#893). Scope the query to the action's target (`within(row)`), or wait for the old element to go first. Never wrap a `findBy*` in `expect(...).toBeInTheDocument()`: the resolved find already proves presence, and the extra check fails on a node detached in between. `await screen.findBy*(...)` alone is the assertion; `test-find-then-assert.test.ts` keeps the wrapper out.
- **Prove a race fix under load.** `pnpm test:stress <files>` runs Vitest with every core busy (three rounds by default). A flaky test reproduces there in a few rounds; the fix is done when it passes every round.
- **The CI summary names the next timeouts.** The time budget reporter (`src/test/support/time-budget-reporter.ts`) runs on the merged CI report and annotates every test past half its timeout. The same summary is printed in the step log, retrievable with `gh run view --log`. It never fails the run: wall time on a shared runner is noise, and the timeout stays the only failure. Act on its list before a test crosses the line.

### TDD workflow

1. Write a failing test
2. Implement the minimum code to pass
3. Refactor safely with tests green

### Feature-critical test gate (current scope: sync safety, backups + Plugin storage)

For changes in `src/features/backup/`, `src/features/sync/`, `src/features/versions/`, `src/features/plugins/storage.ts`, the Plugin write paths (Plugin storage and entity writes a Plugin makes), `src/lib/platform/*/backup.ts`, `src/lib/db/sql-parser.ts`, or the backup/sync/version UI that triggers destructive behavior, the feature is **not done** until tests cover the spec-critical paths.

Required coverage for the current sync-safety / backup / version-control / Plugin-storage feature:

1. **Pre-sync backup aborts sync** with the exact user-facing error required by the spec.
2. **Restore order is correct**: create `pre-restore` backup before verifying or mutating data.
3. **Invalid or empty backup inputs are safe**: restore must leave existing data untouched when checksum verification fails, parsing fails, or no allowed INSERT statements are found.
4. **Platform defaults and settings agree**: retention defaults, backup directory behavior, and platform-specific capabilities must be tested for both web and Tauri code paths where applicable.
5. **Adapter integrity rules are enforced**: checksum verification, orphan metadata handling, and quota-retry failure messaging must be covered by direct adapter tests.
6. **Conflict outcomes are truthful**: equal-timestamp conflicts, remote-only pulls, cancel behavior, and final sync status must be tested end-to-end through the store/UI flow.
7. **Lifecycle triggers are covered**: launch, close, manual, pre-sync, and pre-restore backup triggers must be tested at the orchestration layer.
8. **Shared destructive helpers are tested directly**: if a helper is extracted and used by restore/import/sync, it needs its own unit tests and must be added to `coverage.include`.
9. **Version restore and version sync are safe**: `restoreVersion` lands pending editor saves first (a failed save rejects before anything changes), creates a `pre-restore` version before applying the snapshot, bumps `updated_at` to now, and emits a local content Change through the shared Book write path; `syncVersions` verifies checksums before inserting pulled blobs; pure-union sync with no duplicates.
10. **Unsaved editor text is never dropped silently**: every sync run flushes open editors before its pre-sync backup or first read, and a failed save stops the run with a Sync Log error; a failed editor save shows Save Status "Not saved" and is retried on the next edit, Flush, or unmount. Test through `NoteEditor.dataSafety.test.tsx` and `BookEditor.dataSafety.test.tsx`.
11. **Plugin storage is Library data, never a Synced Item** (ADR 0023): a Backup/Restore round trip carries every Plugin namespace, including one whose Plugin is absent; a Backup made before Plugin storage joined the dump leaves the device's Plugin data while a current Backup (even with no rows) replaces it; Reset Library clears it while Reset settings leaves it alone; loading a Database File merges by Plugin id and storage key (incoming values replace matching keys, the rest stay); a Plugin-private write emits no Change and schedules no Sync. The table-coverage agreement test fails when a Plugin table is missing from `SQL_EXPORT_TABLES` or a Restore or Reset delete list, so no Plugin table can join one path and be missed by another.

Rules for this feature:

- Do **not** let tests codify spec drift. If the implementation intentionally changes the contract, update the design doc / plan and the tests in the same change.
- Do **not** keep destructive restore/sync orchestration only inside React components. Put it in feature services/stores so it can be tested without UI wiring.
- For this feature, passing tests should be enough to recreate confidence from scratch: every data-loss prevention guarantee must have at least one test that fails if the guarantee regresses.

### Keyboard and accessibility test gate (all interactive UI)

Any change that adds or modifies interactive UI is **not done** until behavioral keyboard tests exist:

1. **Test behavior, not attributes.** Asserting `tabIndex`, `role`, or `aria-*` values alone is insufficient — such tests have stayed green on widgets that were inoperable by keyboard. Use `@testing-library/user-event` to press the actual keys. `user.paste` may stand in for typing a search or filter query when the behavior under test is the text, not the typing; keep typing where the widget reacts per key (Autocomplete auto-select, shortcuts).
2. **Required coverage:**
   - Every user-facing action in the feature is exercised keyboard-only (arrows / Enter / Space / Escape / Tab as appropriate), asserting the resulting state or focus change.
   - Dialogs: Escape closes, and focus returns to the trigger element.
   - Lists / menus / toolbars: arrow keys move focus — assert `document.activeElement` changed, not that a handler is attached.
   - Reordering / drag-and-drop: the keyboard reorder path is tested end-to-end.
3. **New shortcuts** are tested through their `useShortcuts` binding: they fire when expected, are suppressed in typing targets (`isTypingEvent()` in `src/lib/keyboard.ts`, which also honors a key a Frame forwarded from one of its fields), and the screen's test asserts its id is bound (`useBoundShortcutStore`).

### E2E (keyboard-first Playwright suite)

```bash
pnpm test:e2e                                     # guard, guard self-tests, e2e typecheck, web build, Playwright
pnpm test:e2e --project=chromium                  # one browser
pnpm test:e2e --project=phone                     # the @touch specs on a phone
pnpm test:e2e --project=voice                     # the audio specs (voice-*, dictation*), one at a time
pnpm test:e2e specs/books-create.spec.ts          # one file
pnpm test:e2e --grep @wf:books-create             # one matrix workflow
pnpm test:e2e --grep @sandbox                     # the Plugin sandbox lane (chromium, webkit, firefox)
pnpm test:e2e --repeat-each=3                     # the acceptance run
pnpm test:e2e:sync                                # Sync lane: local PocketBase + maibuk-sync migrations, specs/sync/
```

**The Plugin sandbox lane is local and required.** A change to the Plugin
sandbox, broker, or remote UI renderer (`src/features/plugins/sandbox.ts`,
`src/features/plugins/broker.ts`, `src/features/plugins/remote-ui/**`,
`src/plugin-sdk/protocol.ts`) is not done until `pnpm test:e2e --grep @sandbox`
passes locally on Chromium, WebKit, and Firefox, and the PR body says it ran.
Playwright never runs in CI.

The frame-rate lane (`pnpm bench:frames`, `e2e/frames/`) is a measurement, not
a spec: its drivers use the wheel and mouse drags where the measured gesture
is a pointer one, and the keyboard contract below does not apply to it.

Three more exemptions sit beside it, each limited to the files named:

- **Reader bench lanes** (`e2e/reader-bench/`, like `e2e/frames/`) are measurements, so they may use `evaluate`, `fill`, and `press` to measure. Their specs still drive Reader by keyboard.
- **File picker stub** (`e2e/support/file-picker.ts`): no keyboard path can choose a file in a native dialog, so the stub installs a File System Access stand-in with `addInitScript`. Specs call it through `installFilePicker` and never call `addInitScript` themselves.
- **Save picker stub** (`e2e/support/save-picker.ts`): no keyboard path can answer the browser's Save dialog either, so the stub removes `showSaveFilePicker` with `addInitScript` and the app takes its own documented download fallback. Specs call it through `forceDownloadSaves` and never call `addInitScript` themselves.

Specs live in `e2e/specs/`. The suite drives the production web build in
Chromium and WebKit, runs locally, and is invisible to `pnpm test`,
`pnpm test:run`, `pnpm test:coverage`, the builds, release scripts, CI, and
hooks. It never runs in CI. `e2e/README.md` documents install, the full run,
single file/test/tag runs, headed, debug and UI mode, trace viewing, and
troubleshooting.

**Definition of done.** A new feature or new interactive UI is not done until it
has a row in `e2e/coverage-matrix.ts`, and a spec tagged `@wf:<row-id>` (and
`@sc:<id>` for each new shortcut) that passes locally with `pnpm test:e2e`; a
single file is fine while iterating (`pnpm test:e2e specs/<file>`). A gap whose
right interaction is undecided may stay `not-accepted` with a real GitHub issue
and `test.fail` citing it. Playwright never runs in CI (timing). CI runs the
coverage guard through Vitest (`src/test/unit/e2e-coverage-guard.test.ts`),
which fails when a route, registry shortcut, or GLOSSARY.md term has no row, or a
row has no tagged spec, and it typechecks the e2e project
(`tsc --noEmit -p e2e`), so a broken e2e config or spec type fails the PR.
Running the specs is the author's local pre-PR check and the first diagnosis
tool when behavior breaks.

**Keyboard contract (every spec).** Enter each workflow through keyboard-reachable
UI and drive it with Tab, Shift+Tab, arrows, Enter, Space, Escape, and registered
shortcuts only. No spec uses `click`, `dblclick`, `hover`, `tap`, `dragTo`,
`check`, `fill`, `clear`, element `.focus()`, `locator.press`, `mouse`,
`touchscreen`, `dispatchEvent`, `evaluate`, or any other pointer or programmatic
API; the pre-run guard fails a spec that does. The one exception is touch:
`@touch` specs run only in the `phone` project and may `tap`, use
`touchscreen`, and import `e2e/support/touch.ts`; nothing else may. The other
is a drawing surface's mouse gestures: a test tagged `@pointer` may call the
pointer helpers (`e2e/support/pointer.ts` for the Cover stage,
`e2e/support/frame-stroke.ts` for the Maps Frame), which hold the mouse calls
and the geometry reads, and a matrix row tagged `pointer` needs at least one
`@pointer` test. Every canvas editor (the Cover Designer, Maps) carries one:
its keyboard specs never reach hit testing, pointer capture, or painting, and
#1113 shipped a Cover stage that passed every keyboard spec and failed with a
mouse. A `@pointer` test asserts geometry the browser laid out (outline box
equals drawn box, a dragged Layer moved by the pointer's offset), not only that
a row exists. Locate elements by role and
accessible name, and assert the focused element and visible outcomes, never
component internals or store state. Every dialog spec asserts focus entry, Tab
containment (tabbing past the last control stays inside), Escape dismissal, and
focus restored to the trigger. Collection, menu, and toolbar specs assert that
the focused element changes on arrow keys. `data-testid` is allowed only where no
accessible name can exist, and the PR says why. Press `ControlOrMeta` for
Mod; a spec that also runs in `mac-platform` presses the `mod` fixture.

**Adding a matrix row.** `e2e/coverage-matrix.ts` is the frozen minimum: one row
per workflow in `ROWS`, plus `EXCLUSIONS`. A row carries its `id`, `area`,
`workflow`, `edges` (each edge gets its own test), `terms`, `shortcuts`,
`routes`, `fixture`, `tags`, and `status`. Add it with `status: "planned"`,
write the spec, then set `status: "accepted"` once each edge passes in both
engines with `--repeat-each=3`. Specs declare coverage with `@wf:<id>` and
`@sc:<registry id>` tags in test or describe titles. A gap whose right
interaction is undecided stays `not-accepted` with an `issue` field (the GitHub
issue URL) and a test kept as
`test.fail(title, { annotation: { type: "issue", description: url } }, fn)`
citing that same URL. The guard fails an expected failure whose URL is missing
or not a real issue, and it fails a `test.fail()` that starts passing. Never add
`test.skip`, `test.fixme`, or `.only`, and never enable retries.

**Seed fixtures.** Named seed Libraries live in `e2e/support/seed/`, one file per
fixture, each registered in `SEED_LIBRARIES` (`e2e/support/seed/libraries.ts`).
A builder runs in Node through the app's real per-entity write paths against an
in-memory Library, and the file also exports the visible names its spec locates
by. `empty` is a fresh device and is the default; Tutorial specs set
`tutorialProgress: "clean"`. Only `e2e/support/storage.ts` and
`e2e/support/fault.ts` may touch IndexedDB or localStorage.
