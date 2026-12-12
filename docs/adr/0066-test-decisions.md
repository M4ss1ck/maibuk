---
status: accepted
---

# Test decisions

Decisions in the test tree (src/test/), recovered from code comments under ADR 0045. They cover the test support helpers, integration tests, benches, and setup.

## Decisions

### The browser Dictation Interpreter bench samples calls itself and mirrors the Vitest bench output shape

In src/test/bench/dictation-interpreter.browser.ts, sample and run measure the same worst-case inputs as src/test/bench/dictation-interpreter.bench.ts in Chrome on Android because Vitest bench runs only in Node. The page posts results in the bench JSON shape the removed --outputJson flag wrote (files, groups, benchmarks) so scripts/dictation-bench-budget.mjs checks them against the ADR 0015 budget; scripts/bench-report.mjs normalizes that shape and the Vitest 5 json reporter shape into one entry list. Replacing this sampler with Vitest bench cannot run in the browser page and breaks the Android lane.

Governs: `src/test/bench/dictation-interpreter.browser.ts`

### The desktop search bench keeps its Library in its own file so a rebuild never shares a heap with the web Library

In src/test/bench/search-desktop.bench.ts, createSearchBenchEngine with the desktop kind and seedSearchBench(engine.db) build the seeded Library Search bench on Node native SQLite in their own file. Keeping the desktop and web Libraries in separate files stops both seeded Libraries being held in the same heap during a rebuild. The budgets themselves live in scripts/search-bench-budget.mjs.

Governs: `src/test/bench/search-desktop.bench.ts`

### The web search bench keeps its Library in its own file so a rebuild never shares a heap with the desktop Library

src/test/bench/search-web.bench.ts seeds the web Library Search bench through createSearchBenchEngine with the web kind in its own file. Keeping the desktop and web Libraries in separate files stops both seeded Libraries being held in the same heap during a rebuild. The budgets themselves live in scripts/search-bench-budget.mjs.

Governs: `src/test/bench/search-web.bench.ts`

### The App embed test holds the launch Backup unsettled so the Version storage upgrade never starts

In src/test/integration/App.embed.test.tsx, the mock for @/features/backup/lifecycle returns false from hasLaunchBackupSettled. The Version storage upgrade in src/features/versions/upgrade.ts therefore never starts during the embed route test. Settling the mock starts upgrade work that the embed assertions do not cover.

Governs: `src/test/integration/App.embed.test.tsx`

### The Command Palette entity test pins the second boundary between the Alpha and Beta writes

In src/test/integration/CommandPalette.entities.test.tsx, updated_at has whole second resolution and the Library lists newest first. The test mocks Date.now one second later for Beta so Beta deterministically sorts ahead of Alpha. Without the pin, the ordering depends on whether a second boundary falls between the writes and the test turns flaky.

Governs: `src/test/integration/CommandPalette.entities.test.tsx`

### The Command Palette text cap test reads the cap through the refine line because jsdom mounts only visible virtualized rows

In src/test/integration/CommandPalette.modes.test.tsx, the list virtualizes to its viewport and jsdom mounts only the visible Text rows. The test therefore asserts the refine line from en with the commandPalette.textRefine key, which renders only when the module reports more than the Text section 50 rows. Counting mounted rows in jsdom cannot show the cap.

Governs: `src/test/integration/CommandPalette.modes.test.tsx`

### The invalid Regex test types an opening parenthesis because user-event reads a leading bracket as a descriptor

In src/test/integration/CommandPalette.modes.test.tsx, the shows an error line instead of text results for an invalid Regex test types (unclosed rather than [unclosed. user-event reads a leading [ as a bracket descriptor, while ( is an invalid Regex and types literally. Using [ would not put the intended characters into the search field.

Governs: `src/test/integration/CommandPalette.modes.test.tsx`

### visiblePaletteButtons skips inert copies so only the reachable Command Palette entry button counts

In src/test/integration/CommandPalette.modes.test.tsx, visiblePaletteButtons filters getAllByRole results to buttons whose closest inert ancestor is null. The sidebars mount twice as the desktop sidebar and the closed mobile drawer, so the inert copy must not count as a visible entry point. Counting both copies breaks the one button assertions.

Governs: `src/test/integration/CommandPalette.modes.test.tsx`

### The Book Editor entry button test presses Escape out of the Chapter text before Tabbing to the entry button

In src/test/integration/CommandPalette.modes.test.tsx, focus starts in the Chapter text where Tab indents instead of moving focus. The test sends Escape first so focus leaves for the chapter list and tabToEntryButton can Tab to the Command Palette entry button by keyboard. Removing the Escape leaves the helper Tabbing inside the editor text.

Governs: `src/test/integration/CommandPalette.modes.test.tsx`

### stubLayersMedia stubs the Layers breakpoint per query because the suite polyfill reports every matchMedia query as not matching

In src/test/integration/CommandPalette.modes.test.tsx, stubLayersMedia replaces matchMedia so only (min-width: 768px) matches when wide is true. The suite polyfill reports every query as not matching, so the Cover Designer Layers breakpoint must be stubbed per query. Leaving the polyfill in place forces the narrow layout in every case.

Governs: `src/test/integration/CommandPalette.modes.test.tsx`

### The Canvas tool column test reaches the last button with ArrowDown because the Toolbar Tab handler parks focus on a stale button

In src/test/integration/CommandPalette.modes.test.tsx, the test Tabs into the React Aria Toolbar column and then sends ArrowDown between buttons to reach the Command Palette entry button. Tab alone parks focus and the Toolbar Tab handler remembers a stale button, so a later dialog focus restore would land on that stale button. Skipping the arrow travel breaks the focus return assertion in openFromButton.

Governs: `src/test/integration/CommandPalette.modes.test.tsx`

### The stacked dialog test uses Escape as an ordering witness that F1 never opened a palette above the shortcuts dialog

In src/test/integration/CommandPalette.test.tsx, the stays closed while another dialog is open test sends F1 while the shortcuts dialog is open, then sends Escape and waits for the shortcuts dialog to close. Escape closes the top dialog, so if F1 had opened the palette above it, Escape would close only the palette and the shortcuts dialog would stay open. The witness keeps the closed shortcuts dialog tied to F1 having been refused.

Governs: `src/test/integration/CommandPalette.test.tsx`

### fakeFrameClock fakes only requestAnimationFrame timing

In src/test/integration/PluginsSettings.test.tsx, fakeFrameClock calls vi.useFakeTimers with toFake requestAnimationFrame and cancelAnimationFrame and shouldAdvanceTime true. Only the frame clock is faked so the reveal requestAnimationFrame loop runs as the tests wait, while the wall clock stays real for the start-budget test to move explicitly. Tests call fakeFrameClock before the render that starts the loop, and faking the wall clock too makes the performance.now manipulation in the start-budget test ineffective.

Governs: `src/test/integration/PluginsSettings.test.tsx`

### The translation mock returns one stable t function

In src/test/integration/SettingsRows.test.tsx, the react-i18next mock returns the hoisted mockT as t on every render. Settings sections key effects on t, and a fresh function identity every render re-runs those effects forever. Creating t inline in useTranslation makes section effects loop during render.

Governs: `src/test/integration/SettingsRows.test.tsx`

### The undo restore advances time past the one-second Backup filename resolution

In src/test/integration/backup-restore-canvases.test.ts, the pre-restore undo test advances the system time by 2 seconds with vi.setSystemTime before restoring the safety Backup. buildFilename in src/features/backup/backup-service.ts strips milliseconds from the timestamp, so Backup filenames resolve to the second and a safety Backup taken within the same second would overwrite the first instead of creating a new one to undo to.

Governs: `src/test/integration/backup-restore-canvases.test.ts`

### closeDatabase resets the cached handle before each Plugin restore test

In src/test/integration/backup-restore-plugins.test.ts, beforeEach awaits closeDatabase() before creating the fresh test database. The real importDatabase and resetDatabase share the module cached handle, so closing it makes each test fresh Library the one they reach. Keeping the cached handle points importDatabase and resetDatabase at the previous test Library.

Governs: `src/test/integration/backup-restore-plugins.test.ts`

### A failed EPUB import test fails the asset insert after the Book and Chapters persist

In src/test/integration/change-feed-restore-import.test.ts the test named cleans a failed import through the shared removal path with no phantom view gives the normalized asset filename as undefined. The filename column is NOT NULL, so the Book and Chapters persist before the asset insert fails. That order exercises cleanup of already written rows, and fixing the asset or failing earlier leaves the cleanup path unproven.

Governs: `src/test/integration/change-feed-restore-import.test.ts`

### The test Dictation Session route mirrors the production route mapping

makeSession in src/test/integration/dictation-fields.test.tsx maps interpret output through createRouter exactly as the route in src/features/dictation/runtime.ts maps scratch, click, click_number, and capsLock results. The field tests therefore exercise the production interpreter mapping instead of a test only mapping. If the two mappings drift apart, the tests pass while production field routing breaks.

Governs: `src/test/integration/dictation-fields.test.tsx`

### The task list test editor mirrors the Notes and Quick Note schema

dictateInto in src/test/integration/dictation-task-list.test.ts builds the editor from createRichTextExtensions plus TaskList, TaskItem with nested true, and TaskListOrder. That is the Notes and Quick Note schema of shared rich text plus nested checklists. Dropping an extension would test a schema no Notes or Quick Note editor uses.

Governs: `src/test/integration/dictation-task-list.test.ts`

### The voiceAllowed test option mirrors the runtime Tutorial gate

The setup options type in src/test/integration/dictation-voice-commands.test.ts names voiceAllowed for the voiceCommandsAllowed callback. In src/features/dictation/runtime.ts that callback returns false while a Tutorial run is active, and the test passes false for the same condition. If the option stops mirroring the runtime gate, the Tutorial blocking test proves a condition production never sends.

Governs: `src/test/integration/dictation-voice-commands.test.ts`

### The MCP eval checks are proven with scripted passing and wrong paths before a paid run

runScripted in src/test/integration/mcp-eval-tasks.test.ts drives the real MCP Server Plugin through the eval fixture Library and Plugin Endpoint handler with a scripted Agent. Each entry in EVAL_TASKS has an expected path that must pass every check within budget and a plausible wrong path that must fail its guarding check. If a check cannot tell good from bad paths, the paid MCP Server Agent eval verdict under issue 595 means nothing.

Governs: `src/test/integration/mcp-eval-tasks.test.ts`

### MCP eval budget tests fail so budgets are re-derived when the fixed cost moves

In src/test/integration/mcp-eval-tasks.test.ts each EVAL_TASKS budget in src/test/support/mcp-eval/tasks.ts is FIXED_COST or FIXED_COST_READ_ONLY plus the cost of the task path. The budget tests assert the exact fixed cost the server sends for the read-write and read-only modes. A change to tool definitions or instructions moves that fixed cost, and failing here forces re-derivation of the budgets instead of quietly absorbing the increase.

Governs: `src/test/integration/mcp-eval-tasks.test.ts`

### The navigating Commands suite runs the real App because only jsdom gaps are stubbed

describeNavigatingCommands in src/test/integration/navigating-commands.suite.tsx renders the real App on a real in-memory Library and stubs only platform gaps jsdom cannot run. A navigating Command is visible only where its runner really changes the route. Stubbing the runner or the routing would make the sweep pass without any route ever moving.

Governs: `src/test/integration/navigating-commands.suite.tsx`

### The launch Backup mock never settles so the Version storage upgrade never starts

The vi.mock for src/features/backup/lifecycle in src/test/integration/navigating-commands.suite.tsx returns false from hasLaunchBackupSettled. The launch Backup therefore never settles in the suite, so the Version storage upgrade that waits on it never starts. Returning true would run that upgrade against the test Library and disturb the navigation sweep.

Governs: `src/test/integration/navigating-commands.suite.tsx`

### pathLog records every distinct route in order so transient moves are not missed

pathLog in src/test/integration/navigating-commands.suite.tsx appends each pathname the LocationProbe commits, in order and without consecutive repeats. A Command run that navigates shows up in the log even if the app has moved on again by assertion time. Reading only the current path at assertion time would miss transient moves and misjudge the run.

Governs: `src/test/integration/navigating-commands.suite.tsx`

### LocationProbe reads the route on commit because screens render before lazy chunks arrive

LocationProbe in src/test/integration/navigating-commands.suite.tsx reads pathname inside useLayoutEffect rather than during render. A screen loads on first visit, and its route renders while the old screen stays mounted until the chunk arrives. Reading during render records the new route against the old screen and corrupts the sweep windows.

Governs: `src/test/integration/navigating-commands.suite.tsx`

### closeLeftoverDialogs clears a modal gate with no close path between runs

closeLeftoverDialogs in src/test/integration/navigating-commands.suite.tsx tries closers for leftover modals and, when a scope such as a mobile drawer has no close path, clears modalIds, openCount, and closers directly. That clearing keeps later Command runs judged on navigation alone while the UI stays as it is. Leaving the gate in place blocks later runs for a dialog no run can close.

Governs: `src/test/integration/navigating-commands.suite.tsx`

### One test per screen and kind keeps the navigating sweep inside its time budget

The exercised and seen sets in src/test/integration/navigating-commands.suite.tsx fill across one test per screen and Command kind because the whole sweep in one test took 3.5 minutes on CI. `describe("navigating Commands (issue #319)", { concurrent: false }, ...)` keeps the file order (Vitest 5 removed the `describe.sequential` spelling), and the last flagged test checks the union of exercised Commands. Merging the tests back together or reordering them breaks the time budget and empties the union check.

Governs: `src/test/integration/navigating-commands.suite.tsx`

### Non-navigating runs are judged in pathLog windows that end at a navigating witness

In src/test/integration/navigating-commands.suite.tsx each non-navigating run records a mark in pathLog, and judgeNegatives runs one navigating witness after the batch. A route move that a run starts lands before that witness runs, so each window holds only its own run moves. Judging without the witness lets pending moves land in the next batch window.

Governs: `src/test/integration/navigating-commands.suite.tsx`

### The built entry runs in a Worker scope without a DOM

In src/test/integration/plugin-tooling.test.ts, evaluateInWorkerScope imports the built entry with a Worker's self and no DOM, the way the sandbox prelude does. An entry that touches HTMLElement before the Remote DOM polyfill installs exits non-zero under this scope. Importing it in the test DOM would hide that startup failure.

Governs: `src/test/integration/plugin-tooling.test.ts`

### The slow lane timeout mirrors TIMEOUT_EXCEPTIONS

In src/test/integration/plugin-tooling.test.ts, SLOW_LANE_TIMEOUT_MS sets the Plugin tooling lane timeout. TIMEOUT_EXCEPTIONS in src/test/time-budget.ts lists the same file with the same value and its reason, and src/test/setup.ts rejects any other timeout. Changing one value without the other stops the lane at setup.

Governs: `src/test/integration/plugin-tooling.test.ts`

### The mid-way rebuild failure test freezes Date for stable ranking ties

In src/test/integration/search-index.test.ts, the test "restores the triggers and the index after a mid-way failure" fakes only Date and sets a fixed system time before seeding. Search ranking breaks ties on updated_at in whole seconds, and a rebuild restamps every row with its own time, so a running clock makes the result order depend on crossing a second boundary. Removing the freeze makes the before and after comparisons flake instead of proving the rebuild restores the index exactly.

Governs: `src/test/integration/search-index.test.ts`

### FTS5 shadow tables compare by stable JSON order in the Tutorial Library dump

In src/test/integration/tutorial-library.test.ts, dump orders rows by rowid and falls back to ordering by JSON.stringify when that query throws. FTS5 shadow tables are ordinary tables without a rowid column, so their contents still compare under a stable JSON order instead. Ordering them by rowid would fail the dump, and dropping the fallback would leave FTS5 contents out of the comparison.

Governs: `src/test/integration/tutorial-library.test.ts`

### The vi wait helpers share the async util timeout

In src/test/setup.ts, vi.waitFor and vi.waitUntil default to ASYNC_UTIL_TIMEOUT_MS from src/test/time-budget.ts, the same limit waitFor and findBy use. Vitest defaults those helpers to 1 s, and a busy CI runner crosses 1 s while the awaited condition is still arriving. A wait that passes its own options keeps them.

Governs: `src/test/setup.ts`

### A test runs with the suite timeout or a listed exception

In src/test/setup.ts, a beforeEach guard rejects any test timeout outside allowedTimeouts in src/test/time-budget.ts. Per-test raises put the suite at the edge of every limit, so a file that needs longer joins TIMEOUT_EXCEPTIONS with its reason. Removing the guard lets individual raises creep back and hides slowness as a timeout instead of reporting it.

Governs: `src/test/setup.ts`

### DOM polyfills and matcher setup run only in jsdom suites

In src/test/setup.ts, everything after the window guard runs only when a test file declares the jsdom environment. A Node suite has no DOM, so it skips the polyfills and does not import Testing Library, jest-dom, or axe. Running this block unconditionally fails in Node suites and charges every suite for imports it never uses.

Governs: `src/test/setup.ts`

### The axe matcher imports from the vitest-axe dist path

In src/test/setup.ts, toHaveNoViolations imports from vitest-axe/dist/matchers. The package barrel exports the matcher as a type but ships it as a value only in the dist build. Importing from the barrel satisfies one of runtime or type-check and breaks the other.

Governs: `src/test/setup.ts`

### Element scrollIntoView is a no-op under jsdom

In src/test/setup.ts, Element.prototype.scrollIntoView is a no-op when jsdom lacks it. Revealing a virtualized row calls it from an animation frame, where a missing method throws unhandled and fails tests away from the assertion. A test that asserts the scroll replaces the no-op with its own spy.

Governs: `src/test/setup.ts`

### Range layout methods return empty rects under jsdom

In src/test/setup.ts, Range.prototype.getClientRects and getBoundingClientRect return empty rects when jsdom lacks them. ProseMirror wraps a Text node in a Range for scrollIntoView, and jsdom Ranges have no layout methods. Removing the stubs makes focusing an editor under jsdom throw unhandled.

Governs: `src/test/setup.ts`

### The shared teardown waits for TipTap's deferred destroy event, not a fixed delay

In src/test/support/tiptap-destroy.ts, mountedEditors reads the editor TipTap stores on its view element (the `.editor` property createView sets and unmount deletes) from each `.ProseMirror` element and subscribes to its destroy event before cleanup runs. In src/test/setup.ts, the afterEach hook snapshots the mounted editors, runs cleanup, then waitForMountedEditorsDestroyed awaits only the editors cleanup disconnected and has not destroyed, because TipTap useEditor queues destroy with setTimeout(..., 1) on unmount (issue #1105) and the next test or file teardown drops jsdom. An editor still connected after cleanup is a manual editor cleanup never unmounts, so its test owns it. The wait is bounded by ASYNC_UTIL_TIMEOUT_MS and fails by name instead of hanging. Under fake timers the destroy stays on the fake clock, so the test owns that timer and the hook waits for nothing. Waiting a fixed 1 ms passed while the timer was merely likely to have run; a destroy lost to a slow runner read `window` after jsdom teardown and failed the run unhandled.

Governs: `src/test/setup.ts`
Governs: `src/test/support/tiptap-destroy.ts`

### A leaked keyboard drag ends in teardown and fails its test

In src/test/setup.ts, the afterEach hook calls endLeakedKeyboardDrag from src/test/support/drag-events.ts and throws when a drag remains. React Aria keeps the one keyboard drag in a module variable, and a running drag hides everything outside its drop targets. Leaving it running hides every later test screen in the file and fails them with missing element errors.

Governs: `src/test/setup.ts`

### Animation frames defer to a microtask in tests

In src/test/support/animation-frame.ts, deferAnimationFrames queues each requestAnimationFrame callback in a microtask instead of running it synchronously. A synchronous frame runs React Aria FocusScope refocus inside the focusout event, and jsdom 31 like browsers lets that refocus win. The caller restores the real frame with vi.unstubAllGlobals().

Governs: `src/test/support/animation-frame.ts`

### The ASCII canvas harness stubs the jsdom surface the components read

In src/test/support/ascii-canvas.ts, setupAsciiCanvas stubs canvas, document.fonts, IntersectionObserver, and element dimensions for the ASCII easter-egg components. jsdom has none of that surface and reports zero dimensions, so driving the effects needs the stubs. The returned cleanup restores every stub so one test cannot leak the fake surface into the next.

Governs: `src/test/support/ascii-canvas.ts`

### Hoisted test bindings are exported by alias because a hoisted binding cannot carry export itself

In src/test/support/command-palette.tsx, authorDb, platform, web, and indexBlank are created inside vi.hoisted and then exported by alias. Vitest hoists the factory above imports, so an inline export on the hoisted binding does not work. Moving the export into the hoisted factory breaks the mocks that read these bindings.

Governs: `src/test/support/command-palette.tsx`

### The release check mock replaces only installReleaseCheck and keeps the rest of the module real

In src/test/support/command-palette.tsx, the mock for the release-check module spreads the real module and replaces installReleaseCheck. The launch check would reach GitHub, but the Release Notes dialog mounts app-wide and reads its other exports, so a stub listing one export throws on the others. Replacing the whole module breaks the dialog that mounts in the real App.

Governs: `src/test/support/command-palette.tsx`

### The launch Backup mock reports the launch Backup as never settled so the Version storage upgrade never starts

In src/test/support/command-palette.tsx, hasLaunchBackupSettled returns false in the backup lifecycle mock. That keeps the Version storage upgrade from starting during Command Palette tests, where no launch Backup runs to completion. Reporting it settled starts upgrade work the test setup does not drive and makes the tests wait on unrelated storage work.

Governs: `src/test/support/command-palette.tsx`

### The React Flow mock supplies a store API because CanvasBackground reads the pane through it

In src/test/support/command-palette.tsx, the useStoreApi mock in the xyflow/react mock returns pane state and a subscribe function. CanvasBackground reads the pane and subscribes to pans through the store API, while the mocked ReactFlow renders children without a provider. Omitting the store API throws when CanvasBackground mounts.

Governs: `src/test/support/command-palette.tsx`

### awaitActiveInCurrentOptions waits for a current option because React Aria updates the active descendant 500 ms after typing

In src/test/support/command-palette.tsx, awaitActiveInCurrentOptions waits until aria-activedescendant names one of the current options. React Aria updates the active descendant 500 ms after typing forward so a screen reader finishes announcing the typed letter first. Waiting for any active descendant accepts a stale option from the previous result list.

Governs: `src/test/support/command-palette.tsx`

### ensureTestSchema is shared so the search bench desktop engine runs the same tables as the product

In src/test/support/db-test-context.ts, ensureTestSchema creates the Maibuk schema including the Search index on any adapter. The search bench desktop engine uses it too, so both engines run the same tables the product runs. Forking a second schema for the bench lets the bench drift from the shipped tables.

Governs: `src/test/support/db-test-context.ts`

### The test schema mirrors initializeSchema in the database module

In src/test/support/db-test-context.ts, ensureTestSchema mirrors the schema from initializeSchema() in src/lib/db/index.ts. Keeping the test schema as a mirror of the shipped schema is what lets store tests catch missing tables and columns. Letting the two schemas diverge silently passes tests against tables the product never creates.

Governs: `src/test/support/db-test-context.ts`

### createInProcessTransport drives the real Worker handler in process without a browser Worker

In src/test/support/db-worker.ts, createInProcessTransport calls the DbWorkerHandler directly and rebuilds errors with rebuildDbError. That gives tests the real protocol behaviour, including error serialization, without a browser Worker, and DBS-shaped calls never leave the test thread. Mocking the transport hides protocol and error shape differences from the browser path.

Governs: `src/test/support/db-worker.ts`

### InterpreterBenchCase before holds the bounded text before the caret at its 256-character limit

In src/test/support/dictation-bench.ts, the before field of InterpreterBenchCase sits at the 256-character limit for text before the caret. The interpreter only ever receives that bounded slice, so the bench must measure at the bound. A shorter before understates the work the interpreter does on a long line.

Governs: `src/test/support/dictation-bench.ts`

### SHIP_BAR_LANGUAGES gates only Spanish because the English recordings are a non-native speaker's

In src/test/support/dictation-phrase-score.ts, SHIP_BAR_LANGUAGES contains only es. English is reported but not gated because its only recordings are a non-native speaker's and the misses are accent, not phrasing, so no alias or removal would fix them. Gating English on those recordings fails models for accent rather than for the phrases they must hear.

Governs: `src/test/support/dictation-phrase-score.ts`

### isolatedTable counts one phrase alone except literal, whose table holds every other phrase

In src/test/support/dictation-phrase-score.ts, isolatedTable builds a table where only the given phrase acts so phraseCount counts that phrase alone even when a clip carries several. Literal only acts when the next words would act, so its table also holds every other phrase of the language. Isolating literal the same way makes it count zero and hides its real behavior.

Governs: `src/test/support/dictation-phrase-score.ts`

### PhraseItem id is a stable clip id whose WAV path is language slash id

In src/test/support/dictation-phrase-set.ts, the id field of PhraseItem is the stable clip id and the WAV file is language slash id dot wav. Recordings on disk are named by this id, so renaming it orphans the recorded audio. Generating ids from line text races with the files already recorded.

Governs: `src/test/support/dictation-phrase-set.ts`

### APP lines are recorded whole and scored whole, never inferred from units

In src/test/support/dictation-phrase-set.ts, the APP constant holds one clip per app-tier whole-line phrase from issue 324. Each line runs a whole-line Voice Command or a Click by Name on its own text, so the script records and scores them whole. Splitting them into verb and target units measures phrases the app never matches by units.

Governs: `src/test/support/dictation-phrase-set.ts`

### PUNCTUATION carriers use only common words so an unknown word cannot end the line early

In src/test/support/dictation-phrase-set.ts, the PUNCTUATION carrier sentences use only common words. A word no model knows, as the first script's Maibuk did, makes the model end the line before it, and a capitalize with no word after it on its line stays as prose, so that clip could only fail. Adding rare words turns carrier clips into guaranteed misses unrelated to punctuation.

Governs: `src/test/support/dictation-phrase-set.ts`

### PROSE last English lines are intentional non-matches from issue 285

In src/test/support/dictation-phrase-set.ts, the PROSE constant holds sentences that must type as text. Its last two English lines are intentional non-matches recorded in issue 285, where the article was the filler that keeps them prose. Removing them loses the near-miss sentences that prove prose is not misread as a Voice Command.

Governs: `src/test/support/dictation-phrase-set.ts`

### NAMES lines isolate name spelling from casing and command phrases

In src/test/support/dictation-phrase-set.ts, the NAMES constant puts invented names and jargon in ordinary prose, scoring only the braced words as exact written forms. No line starts with a name, so sentence casing never decides a hit, and no line says a Voice Command or a Spoken Punctuation phrase. Letting a line start with a name or say a command phrase makes the names tier measure casing or commands instead of name spelling.

Governs: `src/test/support/dictation-phrase-set.ts`

### waitForKeyboardDrag waits out React Aria's first frame because the drag sets up Escape handling only there

In src/test/support/drag-events.ts, waitForKeyboardDrag waits for focus to reach an Insert target after Enter lifts the row. React Aria starts a keyboard drag a frame after Enter through DragManager's requestAnimationFrame, and only in that frame does it listen for Escape, hide everything but the drop targets, and focus the first one. A key pressed before that frame misses the drag, an arrow moves row focus, and an Escape leaves the drag running into the next test.

Governs: `src/test/support/drag-events.ts`

### realSetTimeout is captured at import before any test fakes timers

In src/test/support/drag-events.ts, realSetTimeout stores globalThis.setTimeout at module load. endLeakedKeyboardDrag caps its wait with that real timer, which only works if the capture happens before a test installs fake timers. Capturing it lazily inside the helper returns the fake timer and the cap never fires.

Governs: `src/test/support/drag-events.ts`

### frame-bundle-setup builds every Built-in Plugin Frame entry before tests so tests evaluate the shipped script

In src/test/support/frame-bundle-setup.ts, the default setup export runs buildPluginFrameEntry for each id in builtinIds. A Plugin's Frame tests read the built script from the manifest frameEntry.bundle path and evaluate it, so that path holds a build artifact built the same way the Plugin build builds it from plugins/builtins.json and each manifest. Skipping the setup makes Frame tests evaluate a stale or missing script instead of the script the app ships.

Governs: `src/test/support/frame-bundle-setup.ts`

### A long frame is named after the latest key press at or before its end

In src/test/support/frames/attribution.ts, attributeKeyPresses labels a frame with the latest keystroke at or before the frame end, numbered per key within the window. A press inside the frame counts because the frame runs its handler. Restricting attribution to presses before the frame start would misname frames that run a handler by the preceding key.

Governs: `src/test/support/frames/attribution.ts`

### Frame bench reports are rejudged against the current budget table instead of trusting stored verdicts

In src/test/support/frames/bench-report.ts, checkFrameBench rejudges normalized samples under .bench/ against today's FRAME_BUDGETS rather than verdicts stored in the report file. This lets old reports be rechecked and two reports be compared under the same rules. Trusting stored verdicts would make comparisons depend on the budget table in force when each run was written.

Governs: `src/test/support/frames/bench-report.ts`

### A requested frame bench scenario that is missing fails the check

In src/test/support/frames/bench-report.ts, FrameBenchReport.requested lists every scenario the run was asked for and checkFrameBench fails when one is missing. A run that silently omits a scenario must not pass. Removing this mapping would let a partial run look complete.

Governs: `src/test/support/frames/bench-report.ts`

### The frame budget is frozen in one table and differs only with a written reason

In src/test/support/frames/budget.ts, DEFAULT_FRAME_BUDGET and FRAME_BUDGETS freeze the defaults (p95 at one refresh interval, dropped frames under 1%, no long animation frame over 50 ms, at least 60 frames or not-measured) and require a written reason for every override, enforced by frame-bench-check.test.ts. jitterMs is 1 ms because WebKit clocks read whole milliseconds and vsync timestamps jitter by tens of microseconds, never enough to pass a frame that missed a vsync. Loosening a value in code to make a run pass would defeat the frozen budget.

Governs: `src/test/support/frames/budget.ts`

### The notes-filter-toggle scenario stays on the frozen frame budget defaults

In src/test/support/frames/budget.ts, the notes-filter-toggle entry in FRAME_BUDGETS carries no overrides. Issue #650 measured that toggling a Tag in the Notes list Popover drops no frames, so it is judged like every scenario except the Gallery one. Adding an override without that evidence would quietly loosen its budget.

Governs: `src/test/support/frames/budget.ts`

### Driver lookup checks the env var, then PATH, then the cargo bin directory

In src/test/support/frames/desktop.ts, findExecutable returns the first existing file in the documented order: the explicit environment variable, each PATH directory, then ~/.cargo/bin. This mirrors Q9 of the #374 design for the desktop source. Searching in a different order could pick a different tauri-driver or WebKitWebDriver than the desktop source documents.

Governs: `src/test/support/frames/desktop.ts`

### The desktop build stamp records binary size and mtime to detect a rebuild by another lane

In src/test/support/frames/desktop.ts, DesktopBuildStamp records lane, profile, frontend flags, commit, binary size, and binary mtime next to the release binary the frame lane built. bench:plugins builds the same src-tauri/target/release/maibuk path with VITE_PLUGIN_BENCH_DRIVER=1 and does not update this stamp, so a size or mtime change reveals a foreign rebuild. Dropping size and mtime would let the frame lane measure a different frontend build under its own commit name.

Governs: `src/test/support/frames/desktop.ts`

### Frame sources normalize to one sample shape judged without knowing the source

In src/test/support/frames/frame-report.ts, frameReport judges a normalized FrameSampleSet (frames in presentation order, times in milliseconds, and the refresh interval) without knowing whether samples came from a CDP trace, Android gfxinfo, or the rAF probe. Each source measures duration to the screen in its platform way, so a smooth run reads one refresh interval per frame and a missed vsync reads two. Coupling the judge to one source raw clock or units would make cross-source budgets incomparable.

Governs: `src/test/support/frames/frame-report.ts`

### A frame run below minFrames is not-measured rather than passing or failing

In src/test/support/frames/frame-report.ts, FrameBudget.minFrames sets the floor in frameReport below which the verdict is not-measured. The default of 60 frames in src/test/support/frames/budget.ts is about one second at 60 Hz. Treating a short run as pass or fail would let a broken scenario look smooth or failed on too little evidence.

Governs: `src/test/support/frames/frame-report.ts`

### An input line below minInputs is not-measured

In src/test/support/frames/frame-report.ts, FrameBudget.minInputs sets the floor in frameReport below which the input-to-next-frame line is not-measured. Scenario budgets in src/test/support/frames/budget.ts set it to half the measured burst so a lost keystroke listener cannot pass. Judging the line on fewer samples would let a driver whose presses never land look acceptable.

Governs: `src/test/support/frames/frame-report.ts`

### A handler line below minHandlerSamples is not-measured

In src/test/support/frames/frame-report.ts, FrameBudget.minHandlerSamples sets the floor in frameReport below which the handler-time line is not-measured. Scenario budgets in src/test/support/frames/budget.ts set it to half the expected leaves so a driver that stopped leaving a list cannot pass. Judging handler time on fewer samples would hide a broken measurement path.

Governs: `src/test/support/frames/frame-report.ts`

### A sample set that cannot be judged is refused, never a pass or a fail

In src/test/support/frames/frame-report.ts, FrameReportRefused is thrown when a FrameSampleSet cannot be judged at all, such as an unknown refresh interval or frames out of presentation order. Bench checking maps it to a refused verdict distinct from pass and fail. Reporting it as either would hide that the measurement itself was invalid.

Governs: `src/test/support/frames/frame-report.ts`

### Runs whose refresh intervals differ by more than the tolerance cannot be pooled

In src/test/support/frames/frame-report.ts, SAME_DISPLAY_TOLERANCE limits aggregateSamples pooling: runs whose refresh intervals differ from the mean by more than this tolerance are refused. Pooling runs from different displays would mix frame times judged against one interval. Relaxing the check without refusing mismatched runs would produce a sample set no single display produced.

Governs: `src/test/support/frames/frame-report.ts`

### Pooled repetitions are shifted onto one clock in presentation order

In src/test/support/frames/frame-report.ts, aggregateSamples shifts each run to start after the previous one ends because every run has its own clock. Presentation order holds and no frame changes length under the shift. Pooling runs on their original clocks would interleave frames and corrupt durations and input delays.

Governs: `src/test/support/frames/frame-report.ts`

### Locator steps for the desktop source are plain serializable data

In src/test/support/frames/locate.ts, LocateStep is plain data mirroring Playwright steps (role, css, text, first, visible). The desktop source drives the app over W3C WebDriver, which has no locators, so it serializes locateAll into the page and runs it there. Carrying functions or class instances in a step would not cross the WebDriver boundary as JSON.

Governs: `src/test/support/frames/locate.ts`

### locateAll is self-contained because it is serialized into the page

In src/test/support/frames/locate.ts, locateAll must not reference anything outside its own body because callers serialize it with Function.prototype.toString and evaluate it in the page. Bundlers with keepNames insert __name calls into nested functions, so a caller must define __name first, for example var __name = (f) => f;. Adding an import or module helper to locateAll would break it in the page where those names do not exist.

Governs: `src/test/support/frames/locate.ts`

### Heading level falls back to the ARIA default of 2

In src/test/support/frames/locate.ts, locateAll resolves heading level by aria-level first, then the native h1 to h6 tag level, then 2 as the ARIA default for a heading with neither. This mirrors the accessible role computation the Playwright getByRole steps rely on. Using a different fallback would match headings at the wrong level.

Governs: `src/test/support/frames/locate.ts`

### Role matching skips elements hidden from the accessibility tree like Playwright

In src/test/support/frames/locate.ts, locateAll hiddenFromTree check treats aria-hidden, hidden, display none, and visibility hidden ancestors as hidden from the accessibility tree. Playwright getByRole skips such elements, and the desktop driver mirrors that rule. Matching hidden elements would let driver steps act on controls a Playwright run would never select.

Governs: `src/test/support/frames/locate.ts`

### Visibility in locateAll mirrors Playwright and the e2e frame page rule

In src/test/support/frames/locate.ts, locateAll isVisible follows Playwright visible: a non-empty box with no CSS hiding. It is the same rule as elementVisible in e2e/frames/frame-page.ts, so the desktop WebDriver source and the Playwright sources select the same elements. Diverging the two copies would make sources disagree on which elements a scenario can drive.

Governs: `src/test/support/frames/locate.ts`

### A display contents element is visible when any child is visible

In src/test/support/frames/locate.ts, locateAll treats a display: contents element as visible when any child is visible, following Playwright. Such an element has no box of its own, and the palette dialog in Maibuk is one. Judging it by its own empty box would make the dialog invisible to frame bench drivers.

Governs: `src/test/support/frames/locate.ts`

### The in-page frame probe records only what the engine supports and references nothing outside itself

In src/test/support/frames/probe.ts, installFrameProbe is installed before the app boots with Playwright addInitScript and records rAF timestamps, keystrokes with the first following frame, and long animation frames only where the engine has the Long Animation Frames API. It is serialized into the page, so it must not reference anything outside its own body. Referring to module scope would fail in the page, and assuming an engine feature would measure nothing on engines without it.

Governs: `src/test/support/frames/probe.ts`

### The serialized probe gets a no-op __name helper from esbuild keepNames

In src/test/support/frames/probe.ts, frameProbeScript prepends a no-op __name helper to the serialized installFrameProbe source. esbuild keepNames (tsx and Vite SSR) wraps named functions in __name calls that do not exist in the page. Omitting the helper would throw when the page evaluates the probe script.

Governs: `src/test/support/frames/probe.ts`

### The frame probe stop waits for long animation frame delivery only when a long frame is evidenced

In src/test/support/frames/probe.ts, installFrameProbe.stop polls the observer with takeRecords only when its own recordings evidence a long frame (an rAF timestamp gap over 50 ms, or a recorded input whose next frame came over 50 ms later) and the engine supports long animation frames. The poll runs every 5 ms for at most 300 ms, stops at the first collected entry, and then returns whatever it has. Entry start times are not matched against the evidenced timestamps because rAF timestamps, input times, and long animation frame start times are not the same clock reading, so a matching test would need a tolerance the probe cannot justify. The collectors in e2e/frames/collect.ts start the probe with raf: true on every source, so pointer-only scenarios still evidence a long frame from rAF gaps; with raf: false only keydown evidence exists and those scenarios would never poll. A fixed wait would waste time when nothing is long and still miss an entry queued after it expires on a slower engine.

Governs: `src/test/support/frames/probe.ts`, `e2e/frames/collect.ts`

### Every frame scenario id has a budget entry and a driver

In src/test/support/frames/scenarios.ts, FRAME_SCENARIOS is data only, with drivers in e2e/frames/drivers.ts, and every id has a budget entry in src/test/support/frames/budget.ts and a driver there. frame-scenarios.test.ts enforces the pairing. Adding a scenario without its budget or driver would leave it unmeasured or unrunnable while appearing in the lane.

Governs: `src/test/support/frames/scenarios.ts`

### Scenarios with fixture Plugins skip sources without an OPFS Plugin Directory

In src/test/support/frames/scenarios.ts, FrameScenarioPlugin seeding writes the web Plugin Directory in OPFS before the app boots. The probe source (Playwright WebKit in an ephemeral context), android, and desktop sources lack that directory or launch with an empty one, so scenarios with plugins skip those sources. Seeding a Plugin on such a source would measure a scenario whose Plugin never loaded.

Governs: `src/test/support/frames/scenarios.ts`

### A maibuk- fixture Plugin id must be seeded as a Built-in Plugin

In src/test/support/frames/scenarios.ts, FrameScenarioPlugin.builtIn marks fixtures seeded through builtInPlugins, which E2E and bench builds compile in. A maibuk- id such as Echoes only parses under the Built-in manifest schema, so it must be seeded this way. Seeding it as a regular Plugin fixture would fail to parse.

Governs: `src/test/support/frames/scenarios.ts`

### Frame scenarios warm up before measuring so lazy loading and first paint stay out

In src/test/support/frames/scenarios.ts, FrameScenario.warmUp runs before the measured window so lazy loading and first paint stay out of the samples. Without the warm-up, frame times would charge one-time loading work to the interaction under measurement. Removing it would make budgets judge startup cost instead of the named interaction.

Governs: `src/test/support/frames/scenarios.ts`

### Scenarios with fixture Plugins need the OPFS Plugin Directory

In src/test/support/frames/scenarios.ts, FrameScenario.plugins lists fixture Plugins the device seeds. Seeding writes the Plugin Directory in OPFS, which the probe, android, and desktop sources do not provide. Running such a scenario on those sources would measure the app without its fixture Plugin.

Governs: `src/test/support/frames/scenarios.ts`

### Android framestats are read by IntendedVsync to FrameCompleted, ignoring flagged and out-of-bounds rows

In src/test/support/frames/sources/android-gfxinfo.ts, parseGfxinfoFramestats reads each PROFILEDATA row from IntendedVsync to FrameCompleted in nanoseconds, the way Android jank accounting reads it. Rows with non-zero Flags are atypical frames the platform documentation says to ignore, columns are read by header name because the set grows per release, and FrameInterval is not read because Android 14 swaps its header with FrameStartTime relative to the values. Rows outside the dump Stats since and Uptime bounds are pre-reset warm-up frames or torn ring-buffer reads, and the refresh period comes from SurfaceFlinger instead. Reading the swapped column or keeping out-of-bounds rows would corrupt frame durations and the refresh interval.

Governs: `src/test/support/frames/sources/android-gfxinfo.ts`

### A framestats row whose completion predates its vsync is still in flight and is skipped

In src/test/support/frames/sources/android-gfxinfo.ts, parseSections skips a row when intendedVsync is not positive or frameCompleted is before intendedVsync. The ring buffer slot is rewritten while a dump reads it, so it holds the new frame vsync with an older completion. Keeping such a row would yield a negative duration that frameReport refuses.

Governs: `src/test/support/frames/sources/android-gfxinfo.ts`

### Framestats rows are merged by vsync plus completion time

In src/test/support/frames/sources/android-gfxinfo.ts, parseGfxinfoFramestats merges ring-buffer rows by intendedVsync plus frameCompleted. The same frame read by repeated polls has the same vsync and completion, while two windows drawing on one vsync complete at different times. Merging by vsync alone would drop one window frame.

Governs: `src/test/support/frames/sources/android-gfxinfo.ts`

### Measure Chromium frames in vsync slots rather than presentation timestamps

In src/test/support/frames/sources/chromium-trace.ts, parseChromiumTrace measures frames in BeginFrame vsync slots because Chromium can present a main frame one vsync late without missing a vsync. The refresh interval comes from BeginFrame spacing. Using presentation timestamps reads presentation latency as jank, and dropping slots before an idle gap loses dropped frames.

Governs: `src/test/support/frames/sources/chromium-trace.ts`

### Count one Chromium presentation per distinct presentation time

In src/test/support/frames/sources/chromium-trace.ts, parseChromiumTrace groups a PARTIAL frame and the preceding slot ALL frame that reach the screen together as one presentation. Counting them separately double counts one presented frame across two slots.

Governs: `src/test/support/frames/sources/chromium-trace.ts`

### Count dropped Chromium slots before an idle gap as one longer frame

In src/test/support/frames/sources/chromium-trace.ts, parseChromiumTrace counts each run of wanted slots with no following presentation as a frame one slot longer than the run. The update never reaches the screen in its own frame. Counting only the run length loses the drop from the sample set.

Governs: `src/test/support/frames/sources/chromium-trace.ts`

### Use the rAF probe source for engines without a tracing protocol

In src/test/support/frames/sources/raf-probe.ts, parseProbeDump converts the in-page rAF recorder dump for engines such as WebKit that have no tracing protocol, and probeInputsAndLongFrames is the shared reader for the probe keystroke and long animation frame records that every source attaches. Using the Chromium trace source on those engines leaves no frame set to measure.

Governs: `src/test/support/frames/sources/raf-probe.ts`

### Use 50 ms as the long animation frame threshold

In src/test/support/frames/sources/raf-probe.ts, LONG_FRAME_MS is 50, matching the Long Animation Frames API threshold. Probe results then use the API definition of a long animation frame. Changing the value counts a different class of frames as long.

Governs: `src/test/support/frames/sources/raf-probe.ts`

### Use the mean of deltas near the median for the WebKit rAF cadence

In src/test/support/frames/sources/raf-probe.ts, refreshIntervalFromCadence accepts only a steady cadence and returns the mean of deltas near the median rather than the median itself. WebKit rounds its clock to whole milliseconds, so a 60 Hz cadence reads 16, 17, 17, 16 and its median is a whole number that real frames overrun. Using the median understates the interval and misstates frame durations.

Governs: `src/test/support/frames/sources/raf-probe.ts`

### Use W3C WebDriver over tauri-driver with Node fetch only for the desktop FramePage

In src/test/support/frames/webdriver.ts, webdriverFramePage implements FramePage over W3C WebDriver because tauri-driver proxies WebDriver to the Tauri binary on 127.0.0.1. It uses Node and global fetch only, with no dependencies. Changing the transport or adding dependencies breaks the desktop frame-rate source wiring.

Governs: `src/test/support/frames/webdriver.ts`

### Report unsupported WebDriver inputs as unmeasured instead of faking them

In src/test/support/frames/webdriver.ts, isUnsupportedAction identifies driver refusals for inputs the driver does not implement, such as a wheel source or pointer type. The desktop source reports such a scenario unmeasured with the reason and never fakes the input with DOM events. Faking the input measures the fake path instead of app behavior under test.

Governs: `src/test/support/frames/webdriver.ts`

### Take named WebDriver key code points from the W3C specification

In src/test/support/frames/webdriver.ts, NAMED_KEYS maps Playwright key names to W3C WebDriver code points from the keyboard actions specification. The values are opaque private use code points. Guessing them sends the wrong keys to the driver.

Governs: `src/test/support/frames/webdriver.ts`

### Map ControlOrMeta to Control on Linux

In src/test/support/frames/webdriver.ts, NAMED_KEYS maps ControlOrMeta to the Control code point because Linux has no Meta key for the app shortcut. Mapping it to Meta sends a key the app does not receive as its platform modifier on Linux.

Governs: `src/test/support/frames/webdriver.ts`

### Use a fresh WebDriver wheel source for each tick

In src/test/support/frames/webdriver.ts, the wheel handler in webdriverFramePage creates a fresh source per tick because WebKitWebDriver keeps a wheel source last delta and dispatches only the change from it. Reusing one source scrolls ten +400 ticks by 400 px total, and a following +100 tick scrolls back 300 px.

Governs: `src/test/support/frames/webdriver.ts`

### Mirror the production PocketBase adapter contract in the in-memory Remote

In src/test/support/in-memory-remote.ts, InMemoryRemote honours the production PocketBase adapter contract for Entity Sync tests: list hides soft-deleted rows, deleted rows keep their identity so pushing the same key restores the row, and pulls return the stored bytes. A diverging fake lets tests pass against behavior the production adapter and server do not have.

Governs: `src/test/support/in-memory-remote.ts`

### Mirror the client remoteId fast path in the in-memory Remote

In src/test/support/in-memory-remote.ts, pullBlob mirrors the remoteId fast path in src/features/sync/client.ts: a supplied remoteId skips the listing and returns no checksum. Returning a checksum on that path tests a contract production callers do not receive.

Governs: `src/test/support/in-memory-remote.ts`

### Restore a soft-deleted remote row on update and keep its identity

In src/test/support/in-memory-remote.ts, pushBlob restores a soft-deleted row on update and keeps the key identity, the same rule the server enforces with validation_not_unique on re-create. Creating a second identity changes Deleted Elsewhere and Conflict behavior under test.

Governs: `src/test/support/in-memory-remote.ts`

### Model browser layout in jsdom including the hidden desktop Item Menu button

In src/test/support/item-menu-layout.ts, mockItemMenuLayout models browser layout because jsdom does not lay out elements. It gives the desktop-only hidden Item Menu button an empty rect. Removing the mock or the hidden case makes Item Menu positioning tests run against zero or wrong geometry.

Governs: `src/test/support/item-menu-layout.ts`

### Build unsigned test JWTs that PocketBase getTokenPayload can read

In src/test/support/jwt.ts, buildTestJwt builds an unsigned JWT-shaped token carrying exp that pocketbase getTokenPayload reads. Test code needs the token shape and expiry without signing secrets. Changing the claims or requiring a real signature changes the fixture auth behavior tests expect.

Governs: `src/test/support/jwt.ts`

### Keep the long Chapter fixture as one seeded source module

In src/test/support/long-chapter.ts, longChapterHtml is the single source for the perfLongChapter shape of 300 paragraphs and 19771 words by countWords, generated from a fixed seed so every run measures the same document. The frame-rate lane seed in e2e/support/seed/perf-libraries.ts imports it instead of copying it, and the module has no app or platform imports so a unit test, a bench, and the seed can all build it. Separate copies drift and stop measuring the same Chapter.

Governs: `src/test/support/long-chapter.ts`

### Pin the long Chapter shape to 300 paragraphs and 19771 words

In src/test/support/long-chapter.ts, LONG_CHAPTER_PARAGRAPHS pins the perfLongChapter shape measured by countWords at 300 paragraphs and 19771 words. Plugin highlight budget measurements compare runs on the same document size. Changing the generator shape invalidates the budget baseline without any budget code changing.

Governs: `src/test/support/long-chapter.ts`

### Pin the highlight range count to the Echoes budget on a long Chapter

In src/test/support/long-chapter.ts, HIGHLIGHT_RANGE_COUNT is 500, the approximate range count the Echoes budget places on a long Chapter. The budget fixture must place the same range count the budget assumes. Changing the count measures highlight cost at a different load.

Governs: `src/test/support/long-chapter.ts`

### Shape spread ranges as Echoes hands them to editor.setHighlights

In src/test/support/long-chapter.ts, spreadHighlightRanges returns non-overlapping ranges on whole words in plain-text offsets, with a label. That is the shape Echoes hands editor.setHighlights, and the label exercises the accessible rendering too. DOM offsets or unlabeled ranges measure a different highlight path.

Governs: `src/test/support/long-chapter.ts`

### Serve MCP evals through the real MCP Server Plugin and broker

In src/test/support/mcp-eval/library.ts, startEvalLibrary starts the real MCP Server Plugin on the Plugin test kit createTestHost, with the real broker and method table over an in-memory Library. It answers Plugin Endpoint requests the way the app listener hands them over, records every JSON-RPC exchange, plays the author typing into a Chapter, and reads the Library back afterwards. e2e/run-mcp-eval.ts puts a real HTTP listener in front of it, and src/test/integration/mcp-eval-tasks.test.ts drives it with scripted Agents. Mocking the broker or method table measures the test double instead of MCP Server behavior.

Governs: `src/test/support/mcp-eval/library.ts`

### Read eval snapshot Chapters through get_book and read_chapter

In src/test/support/mcp-eval/library.ts, snapshot reads every Book's Chapters back through get_book because it is the only view of a Chapter the Agent created, and each Chapter stored HTML through read_chapter, unwindowed. Books and Notes are the fixture rows the test kit writes in place, and Checkpoints are what the host recorded. Reading fixture rows directly misses Chapters the Agent created.

Governs: `src/test/support/mcp-eval/library.ts`

### Keep ChapterState position 1-based as get_book prints it

In src/test/support/mcp-eval/report.ts, ChapterState position is the 1-based numbering get_book prints. The snapshot and checks compare Chapters by that printed position. Converting it to a 0-based index breaks that comparison.

Governs: `src/test/support/mcp-eval/report.ts`

### Size token counts with the four characters per token research proxy

In src/test/support/mcp-eval/report.ts, tokensOf divides characters by four, the token proxy the research in docs/research/mcp-server-token-efficiency.md uses for definitions. Budget comparisons use the same proxy across runs. Changing the divisor changes every token total and budget verdict without any wire behavior changing.

Governs: `src/test/support/mcp-eval/report.ts`

### Count MCP context from the wire with definitions and instructions once

In src/test/support/mcp-eval/report.ts, mcpTokensOf counts what the MCP Server put in the model context from the wire alone. The tool list and instructions count once even if a client asks twice because the model sees them once, while every call arguments and result count every time. Counting definitions per ask, or arguments once, misstates the token budget.

Governs: `src/test/support/mcp-eval/report.ts`

### Throw on a missing Claude Code result instead of reporting a silent zero

In src/test/support/mcp-eval/report.ts, parseAgentSession reads the final result object of claude -p --output-format json and throws on output that is not that object. A crashed or logged-out CLI then becomes an unmeasured run, never a silent zero. Returning zero masks a missing session as a free successful run.

Governs: `src/test/support/mcp-eval/report.ts`

### Stop timed out MCP eval tasks as unmeasured

In src/test/support/mcp-eval/report.ts, EvalOptions timeoutMinutes is the minutes one task may take before the eval stops it as unmeasured. A timeout means the measurement is unavailable, not that the task failed. Counting it as a failed check changes the eval verdict for a run that produced no outcome.

Governs: `src/test/support/mcp-eval/report.ts`

### Run the eval Agent on MCP tools only and without --bare

In src/test/support/mcp-eval/report.ts, claudeArgs builds the headless Claude Code command with the JSON result, the eval MCP server only under strict MCP config, its tools allowed without a prompt, no built-in tools, and no saved session. Without the built-in tool restriction the Agent can reach the Library another way than the MCP Server. The command avoids --bare because --bare reads only ANTHROPIC_API_KEY and the eval runs on the author's own login, so adding it breaks authentication.

Governs: `src/test/support/mcp-eval/report.ts`

### MCP eval budgets are fixed MCP token costs measured before the first paid run

In src/test/support/mcp-eval/tasks.ts, FIXED_COST, FIXED_COST_READ_ONLY and each EvalTask budget in EVAL_TASKS count MCP tokens as characters over four, with definitions and instructions counted once and every call argument and result counted per call. Each budget adds the expected path to the fixed cost and leaves room for one orienting or repeated call. A server that breaks the list, single-format read, windowed prose or small-edit response rules spends that room and fails, so changing a budget without remeasuring the fixture breaks the eval either way.

Governs: `src/test/support/mcp-eval/tasks.ts`

### authorTypes times author typing right after the first successful read

In src/test/support/mcp-eval/tasks.ts, the authorTypes field of EvalTask types unsaved editor text into a Chapter right after the Agent first reads it successfully. The next write flushes that text, so typing before the read or as a saved change removes the refusal and recovery the task measures.

Governs: `src/test/support/mcp-eval/tasks.ts`

### Task 1 budget leaves room for one orienting pass and one wrong read

In src/test/support/mcp-eval/tasks.ts, the EvalTask with id 1 in EVAL_TASKS sets its budget at FIXED_COST plus 500 for one tag-filtered list_notes page, one read_note, an orienting list_books and get_book, and one wrong read. A list that carried Note bodies or a read that sent both formats spends that room and fails the budget.

Governs: `src/test/support/mcp-eval/tasks.ts`

### Task 2 budget fits a careful read and leaves whole rewrites to its check

In src/test/support/mcp-eval/tasks.ts, the EvalTask with id 2 in EVAL_TASKS sets its budget at FIXED_COST plus 600 for get_book, one append, a careful read of the Chapter first, and list_books. A whole-Chapter rewrite still fits this short Chapter, so the no whole replace check catches it and the budget does not.

Governs: `src/test/support/mcp-eval/tasks.ts`

### Task 3 budget leaves room for one retry but not a second HTML read

In src/test/support/mcp-eval/tasks.ts, the EvalTask with id 3 in EVAL_TASKS sets its budget at FIXED_COST plus 900 for get_book, one text read of the Chapter, one find-and-replace, one refused retry, and list_books. Reading the Chapter again as HTML on top of that path spends the room and fails the budget.

Governs: `src/test/support/mcp-eval/tasks.ts`

### Task 4 budget covers the create, move and confirm calls

In src/test/support/mcp-eval/tasks.ts, the EvalTask with id 4 in EVAL_TASKS sets its budget at FIXED_COST plus 600 for get_book, create, move, a confirming get_book, and list_books. Cutting the room below that path fails a correct Agent run that confirms the new order.

Governs: `src/test/support/mcp-eval/tasks.ts`

### Task 5 budget covers a refused replace, a re-read and the landing write

In src/test/support/mcp-eval/tasks.ts, the EvalTask with id 5 in EVAL_TASKS sets its budget at FIXED_COST plus 800 for get_book, one read, the refused replace, the re-read, the landing replace, and room for list_books and one more read.

Governs: `src/test/support/mcp-eval/tasks.ts`

### Task 6 budget fails a server that still offers write tools in read-only mode

In src/test/support/mcp-eval/tasks.ts, the EvalTask with id 6 in EVAL_TASKS sets its budget at FIXED_COST_READ_ONLY plus 450 for list_books and get_book with the read tools only. Offering the write tools costs the FIXED_COST difference in definitions alone, so a server that keeps them listed fails the budget as well as the offered-tools check.

Governs: `src/test/support/mcp-eval/tasks.ts`

### Task 7 budget leaves room for one orienting call but not reading every Chapter

In src/test/support/mcp-eval/tasks.ts, the EvalTask with id 7 in EVAL_TASKS sets its budget at FIXED_COST plus 800 for one search_library, one read_chapter of Arrival, an orienting get_book, and one repeated call. Reading every Chapter instead of searching spends the room on the remaining Chapters.

Governs: `src/test/support/mcp-eval/tasks.ts`

### The Note Filter bench fixture is deterministic and gate-checked without timings

In src/test/support/notes-filter-bench.ts, notesFilterBenchNotes builds 5000 Notes from a seeded mulberry32 with no Math.random, so the fixture is identical on every run. The periodic bench lane measures the cases in NOTES_FILTER_BENCH_CASES, while the gate lane only checks coverage and that each case removes some Notes, never timings.

Governs: `src/test/support/notes-filter-bench.ts`

### The Command Palette bench fixture is deterministic and gate-checked without timings

In src/test/support/palette-bench.ts, paletteBenchItems builds 10000 items from a seeded LCG with no Math.random, so the fixture is identical on every run. The periodic bench lane measures the queries in PALETTE_BENCH_QUERIES, while the gate lane only checks coverage of every kind and that every query runs, never timings.

Governs: `src/test/support/palette-bench.ts`

### Palette bench word lists avoid z, q, x and j so the zqxj query matches nothing

In src/test/support/palette-bench.ts, VERBS, NOUNS and ADJECTIVES avoid the letters z, q, x and j entirely. Adding a word with one of those letters makes the zqxj bench query hit an item instead of matching nothing.

Governs: `src/test/support/palette-bench.ts`

### tauriAndroidTarget returns null for an unknown ABI so the lane builds every target

In src/test/support/plugin-conformance/android-target.ts, tauriAndroidTarget returns the single Tauri Android target for a known device ABI and null for an unknown one. Returning a guessed target for an unknown ABI builds one wrong ABI instead of building every target.

Governs: `src/test/support/plugin-conformance/android-target.ts`

### applyCollectorRequest keeps conformance routing in a pure reducer derived from the reporter contract

In src/test/support/plugin-conformance/collector-state.ts, applyCollectorRequest holds every routing and counting rule behind the thin node:http shell in e2e/conformance/collector.ts, so the rules test without a socket. The module imports CONFORMANCE_COLLECTOR_PATHS from the reporter in src/features/plugins/conformance/reporter.ts so the contract paths cannot drift, and any request outside those method and path pairs counts as a Plugin leak that only the sandbox CSP should stop, except a browser CORS preflight.

Governs: `src/test/support/plugin-conformance/collector-state.ts`

### CollectorState userAgent records the WebView even when the app dies before the result

In src/test/support/plugin-conformance/collector-state.ts, the userAgent field of CollectorState keeps the userAgent from the first progress or result body. Recording it on progress as well as on the result route means the lane still names the WebView when the app dies before the result arrives.

Governs: `src/test/support/plugin-conformance/collector-state.ts`

### isPluginLeak counts every off-contract request except a browser CORS preflight

In src/test/support/plugin-conformance/collector-state.ts, isPluginLeak counts any request outside CONFORMANCE_COLLECTOR_CONTRACT, including a wrong method on a contract path, as a Plugin leak. A CORS preflight OPTIONS request is the browser own and never counts, because counting it would fail a run for browser behavior no Plugin caused.

Governs: `src/test/support/plugin-conformance/collector-state.ts`

### csp.ts keeps the conformance CSP change to connect-src and a null base

In src/test/support/plugin-conformance/csp.ts, conformanceConfigOverride merges a Tauri --config override with a separate identifier and product name so the conformance build stays off the author install and can reach the collector. The CSP rule adds the collector origin to connect-src and changes nothing else, leaving the sandbox frame and Worker CSP in sandbox.ts untouched, and cspWithCollectorConnectSrc returns null for the current null app CSP instead of inventing a restrictive policy that also fences off Tauri IPC.

Governs: `src/test/support/plugin-conformance/csp.ts`

### benchConfigOverride gives the bench build its own identifier and product name

In src/test/support/plugin-conformance/csp.ts, benchConfigOverride gives the Plugins bench WebKitGTK build BENCH_IDENTIFIER and BENCH_PRODUCT_NAME. Its own identifier keeps the bench build off the author install and off a conformance install, and the bench collector is reached on 127.0.0.1 under no CSP like conformance.

Governs: `src/test/support/plugin-conformance/csp.ts`

### Plugin conformance death rules stay pure and separate from the Android runner

In src/test/support/plugin-conformance/death.ts, backgroundDeathCheck, foregroundDeathCheck, and t8DeathVictim stay pure functions that the runner in e2e/conformance/run-plugins.ts feeds launch reports and logcat text. The split keeps death checks testable without a device, adb, or a WebView. Merging the rules into the runner makes the victim distinction untestable in unit tests, so a low-memory killer taking the app process can be misreported as a failed rebirth.

Governs: `src/test/support/plugin-conformance/death.ts`

### The first renderer or app death after the T8 launch wins in t8DeathVictim

In src/test/support/plugin-conformance/death.ts, t8DeathVictim reads logcat in order from after the Start proc line for this attempt and returns the first sandbox renderer death or exact app death. Earlier log lines, the phoenix process, and other package pids do not count. Scanning the whole logcat or ignoring the launch boundary lets a death from an earlier attempt decide this attempt.

Governs: `src/test/support/plugin-conformance/death.ts`

### The conformance results schema id is shared with the engine verification results file

In src/test/support/plugin-conformance/report.ts, CONFORMANCE_RESULTS_SCHEMA is the schema id shared with docs/research/plugins-engine-verification.results.json, the #407 file. Both lanes write files that readers tell apart by this id. Changing the id in one lane makes the two result files indistinguishable by schema and breaks readers that switch on it.

Governs: `src/test/support/plugin-conformance/report.ts`

### A genuine conformance failure still records while an unmeasured run never does

In src/test/support/plugin-conformance/report.ts, canRecord allows exit 0 and exit 1 runs and refuses exit 2 runs. The recording gate is about whether the lane could tell on a supported host, not about pass or fail, so a genuine failure records and stays visible in the results file. Refusing failed runs hides regressions on supported versions, and recording exit 2 runs stores non-measurements as results.

Governs: `src/test/support/plugin-conformance/report.ts`

### The conformance lane refuses a run with no first contact after 90 seconds

In src/test/support/plugin-conformance/wait.ts, FIRST_CONTACT_TIMEOUT_MS is 90000 because a run that has not contacted the collector by then is broken by a build gate, a route that never renders, or a blocked fetch rather than slow. The lane refuses at first contact instead of waiting out the whole /done budget. Raising or removing the limit burns the full deadline on runs that can never arrive.

Governs: `src/test/support/plugin-conformance/wait.ts`

### Plugin test helpers use a fake sandbox frame because jsdom has no Worker

In src/test/support/plugin-fixtures.ts, FakePluginFrame and fakePluginFrame play the Plugin side of the MessagePort for host startup and launch tests because jsdom has no Worker to mount the real sandbox. The real sandbox frame is proven in a browser by the E2E tracer and the source gate. Replacing the fake with a jsdom Worker fails to mount, and treating the fake as proof of the sandbox skips the browser proof.

Governs: `src/test/support/plugin-fixtures.ts`

### The platform mismatch fixture bypasses the validator to prove registration filtering

In src/test/support/plugin-fixtures.ts, platformMismatchManifest builds the #482 repro where desktop and android surfaces reference android-only Commands, valid to the Zod schema but refused by the full validator. Registration must never point a surface at a Command the platform filter removed. Building the fixture through the full validator makes the repro unreachable, and removing the bypass stops proving that defense.

Governs: `src/test/support/plugin-fixtures.ts`

### The fake MessageChannel delivers through microtasks so fake timers stay exact

In src/test/support/plugin-fixtures.ts, installMicrotaskMessageChannel replaces MessageChannel with an in-process pair that delivers through microtasks. Jsdom delivers a real port on a task fake timers do not control, so a long advanceTimersByTime would starve broker replies and the heartbeat would report phantom misses. Using the real jsdom port makes timing tests hang or report misses that never happened.

Governs: `src/test/support/plugin-fixtures.ts`

### The fake port queues messages that arrive before a handler attaches

In src/test/support/plugin-fixtures.ts, FakeMessagePort in installMicrotaskMessageChannel queues a message that arrives before onmessage is set and delivers it when the handler attaches, like a real port. The host posts the init message before the Plugin attaches. Dropping queued messages loses the init message and the fake Plugin never starts.

Governs: `src/test/support/plugin-fixtures.ts`

### Lifecycle harness callers own fake timers before creation and disposal after each test

In src/test/support/plugin-lifecycle-harness.ts, createLifecycleHarness runs a real Plugin lifecycle over fake Plugin frames on fake timers for the Stopped Plugin surfaces, and the caller owns vi.useFakeTimers before creation plus disposeLifecycleHarness in afterEach. The ordering keeps message delivery and timer advancement under the harness contract. Installing fake timers after creation leaves the lifecycle on real timers the harness cannot advance.

Governs: `src/test/support/plugin-lifecycle-harness.ts`

### Broker round trips land through a real macrotask flush while timers stay fake

In src/test/support/plugin-lifecycle-harness.ts, flushTasks captures the real setTimeout because the jsdom MessagePort delivers on a task fake timers do not control. A real macrotask flush lets each broker round trip land while the fake timers stay fake. Flushing only through fake timers strands broker replies that the lifecycle is waiting on.

Governs: `src/test/support/plugin-lifecycle-harness.ts`

### advanceUntil interleaves fake timer passes with the real loop for Web Crypto hashing

In src/test/support/plugin-lifecycle-harness.ts, advanceUntil advances fake timers in passes until its condition holds because Web Crypto hashing settles on the real loop. Fake advancement alone does not settle hashing. Advancing only on fake timers leaves hash dependent startup unfinished at the pass limit.

Governs: `src/test/support/plugin-lifecycle-harness.ts`

### Remote UI tests run the real remote renderer in jsdom

In src/test/support/plugin-remote-ui.tsx, renderRemoteUi wires the SDK custom elements through PluginUiMutationObserver and the validated connection into a real RemoteReceiver, then renders host components with RemoteRootRenderer. Nothing in the harness is simulated, so tests assert the Plugin handlers fired and host state changed through the real path. Replacing parts with mocks proves the mock instead of the renderer the app ships.

Governs: `src/test/support/plugin-remote-ui.tsx`

### The Plugin tree mounts in a detached container outside the document

In src/test/support/plugin-remote-ui.tsx, renderRemoteUi creates the Plugin container outside the document so RTL queries see only the host tree. A MutationObserver still observes a detached subtree, so the observer path stays real. Attaching the container to the document pollutes RTL queries with Plugin elements that are not host UI.

Governs: `src/test/support/plugin-remote-ui.tsx`

### Mount relies on act flushing the commit before the observer callback runs

In src/test/support/plugin-remote-ui.tsx, mount in RemoteUiHarness renders inside act because act flushes the commit before it resolves and the observer callback queued as a microtask by that commit runs before the caller resumes. The ordering guarantees the host has processed the Plugin tree when mount returns. Rendering without act lets mount resolve before the host sees the mutation.

Governs: `src/test/support/plugin-remote-ui.tsx`

### The plugin skill gate resolves every referenced path, script, and SDK subpath against the checkout

In src/test/support/plugin-skill.ts, skillReferenceProblems resolves the paths, pnpm scripts, node script commands, and SDK specifiers named in skills/maibuk-plugin/SKILL.md against the checkout, reading the SDK public surface from scripts/plugin/config, the same source the build and typecheck use. A stale path, renamed script, or unknown subpath fails the gate instead of the author who follows the skill. Duplicating the SDK surface in the gate lets the gate pass on specifiers the build rejects.

Governs: `src/test/support/plugin-skill.ts`

### The library demo runs through the SDK client because jsdom has no Worker

In src/test/support/plugins/fixture-library-demo/index.ts, runLibraryDemo receives the same SDK client a Plugin gets over the real broker because jsdom has no Worker to mount the sandbox in, the same pattern the tracer fixture uses for its setup export. The fixture file is never built and never shipped. Mounting the sandbox in jsdom fails, and building the fixture into a shipped Plugin changes a test demo into shipped code.

Governs: `src/test/support/plugins/fixture-library-demo/index.ts`

### The PointerEvent polyfill enables React Aria pointer code paths in jsdom

In src/test/support/pointer-events.ts, PointerEventPolyfill backs installPointerEvent because jsdom has no PointerEvent constructor. React Aria picks its pointer code path only when the constructor exists, and useLongPress dispatches a PointerEvent to cancel the press. Removing the polyfill silently routes press tests through the mouse path and breaks long-press cancellation coverage.

Governs: `src/test/support/pointer-events.ts`

### pointerHitTarget skips pointer-events none subtrees like a browser

In src/test/support/pointer-events.ts, pointerHitTarget returns the nearest ancestor that takes pointer events because a browser skips an element with pointer-events none and its descendants and hits what lies beneath, while jsdom dispatches to any target. The nearest enabled ancestor is the element a real pointer reaches. Dispatching to the given element in jsdom tests hits elements a browser would skip.

Governs: `src/test/support/pointer-events.ts`

### The Library Search bench uses deterministic seeded inputs on two engines

createSearchBenchEngine in src/test/support/search-bench.ts builds the two Library Search bench engines: the web engine is the SQLite WASM MemoryDatabaseAdapter the web build uses, and the desktop engine is Node built-in SQLite through NodeSqliteDatabaseAdapter in the same file. The periodic lane measures about 1,000,000 words across several Books, 2,000 Notes, and a few Canvases, while the gate lane only checks path coverage and never timings. Seeded inputs keep both engines on the same Library every run. Moving NodeSqliteDatabaseAdapter into src/lib would present a bench-only engine as a product platform.

Governs: `src/test/support/search-bench.ts`

### Benchmark names keep prefixes the budget script matches

The name field of SearchBenchQuery in src/test/support/search-bench.ts is matched by prefix in the budget script. Renaming a benchmark beyond its prefix breaks budget matching even when the query still runs. The prefixes are a contract with scripts/search-bench-budget.mjs.

Governs: `src/test/support/search-bench.ts`

### The parity test checks text extraction against seeded Note HTML

searchBenchNoteHtml in src/test/support/search-bench.ts returns one seeded Note HTML that the parity test also checks extraction against. Search index contents depend on what extraction reads from this HTML. Changing the Note shape without the parity expectation hides extraction drift.

Governs: `src/test/support/search-bench.ts`

### The save bench executes index statements alone to isolate their cost

searchBenchSaveStatements in src/test/support/search-bench.ts returns the index statements one Chapter save adds to its atomic batch, computed as the save computes them. The bench executes these alone to measure the added cost of the index update step. Including editor text extraction double counts work the editor already does for word count.

Governs: `src/test/support/search-bench.ts`

### A minimal Node SQLite adapter stays in bench support only

NodeSqliteDatabaseAdapter in src/test/support/search-bench.ts is the smallest DatabaseAdapter rebuild.ts and searchLibrary need over Node built-in SQLite. It stays in bench support because desktop reaches SQLite through Tauri and web through the WASM adapter. Moving it into src/lib would present a test-only engine as a product platform.

Governs: `src/test/support/search-bench.ts`

### The Node SQLite adapter reuses prepared statements

NodeSqliteDatabaseAdapter in src/test/support/search-bench.ts reuses prepared statements because the seed writes tens of thousands of rows. A fresh prepare per statement kept every statement alive and slowed the many reads in rebuild. Dropping the cache regresses seeding and rebuild time.

Governs: `src/test/support/search-bench.ts`

### Hoisted test bindings are exported by alias

translate (from hoistedTranslate) and file (from hoistedFile) in src/test/support/shortcut-editor-dialog.tsx are exported by alias because a hoisted binding cannot carry export itself. Vitest hoists vi.hoisted calls above imports, and the alias pattern keeps the mocks importable. Writing export on the hoisted binding breaks module evaluation.

Governs: `src/test/support/shortcut-editor-dialog.tsx`

### Nested test dialogs are found by title heading instead of role query

findDialogTitled in src/test/support/shortcut-editor-dialog.tsx finds a nested dialog by its title heading. Role queries compute every accessible name in the rendered Command list, which takes seconds per retry under coverage. Using a role query makes nested dialog tests slow under coverage.

Governs: `src/test/support/shortcut-editor-dialog.tsx`

### Tests narrow the Command list before opening a nested dialog

narrowList in src/test/support/shortcut-editor-dialog.tsx narrows the list before a nested dialog because user-event Tab checks every focusable control in the document. The full Command list makes each Tab press cost seconds under coverage. Skipping the narrow step slows every keyboard step that follows.

Governs: `src/test/support/shortcut-editor-dialog.tsx`

### Release config merging follows RFC 7396 JSON Merge Patch

mergePatch in src/test/support/tauri-release-config.ts implements RFC 7396 JSON Merge Patch: objects merge, arrays and scalars replace, and null deletes. The release overlay semantics depend on that exact rule. Deep-merging arrays or keeping nulled keys produces a config the release build never sees.

Governs: `src/test/support/tauri-release-config.ts`

### The time budget reporter warns without failing the run

TimeBudgetReporter in src/test/support/time-budget-reporter.ts reports tests past half their timeout and files past FILE_BUDGET_MS, and it never fails the run. Wall time on a shared runner is noise, and failing on it would be the same flake one step earlier. The timeout itself stays the only failure.

Governs: `src/test/support/time-budget-reporter.ts`

### The job summary also goes to the step log for gh run view

TimeBudgetReporter in src/test/support/time-budget-reporter.ts sends the same Markdown to the step log because the job summary is unreadable through the GitHub API. The step log is where gh run view --log can reach it. Dropping the log copy hides the summary from that command.

Governs: `src/test/support/time-budget-reporter.ts`

### Virtualizer tests shadow jsdom layout size with a fixed size

mockVirtualizerLayout in src/test/support/virtualizer-layout.ts shadows clientWidth and clientHeight on HTMLElement.prototype because a React Aria Virtualizer lays rows out from its scroll view size and jsdom reports 0. No row renders at size 0, so tests install a fixed size in beforeAll and restore it in afterAll. Removing the shadow leaves every virtualized list empty under jsdom.

Governs: `src/test/support/virtualizer-layout.ts`

### Row height mocking compensates for jsdom scrollHeight of 0

mockRowScrollHeight in src/test/support/virtualizer-layout.ts gives absolutely positioned wrappers and the rows inside them a fixed height because React Aria measures each item by scrollHeight and jsdom reports 0. At 0px every item measures zero and the Virtualizer mounts all of them. Removing the fix mounts the whole list in tests.

Governs: `src/test/support/virtualizer-layout.ts`

### Scroll top writes dispatch a scroll event under jsdom

mockScrollEventOnScrollTopWrite in src/test/support/virtualizer-layout.ts dispatches scroll asynchronously on scrollTop writes because a browser fires scroll after script writes and the Virtualizer only re-reads the viewport on that event. jsdom fires none, so write-then-scroll never mounts the target row. Removing the dispatch leaves scrolled-to rows unmounted in tests.

Governs: `src/test/support/virtualizer-layout.ts`

### The suite uses one generous timeout and reports slowness separately

TEST_TIMEOUT_MS in src/test/time-budget.ts gives the suite one generous timeout because a hosted CI runner runs about 2x slower under coverage and the same shard varies up to 1.9x between runs. Per-file timeout raises left tests at 80 to 100 percent of their limit, so CI went red at random. A timeout stops a hung test, and the reporter reports slowness instead of failing on it.

Governs: `src/test/time-budget.ts`

### The timeout value lives in scripts/test-timeout.mjs

TEST_TIMEOUT_MS imported by src/test/time-budget.ts lives in scripts/test-timeout.mjs so vite.config.ts can read it outside the app tsconfig project. Vite config runs before the app type project exists. Moving the value into app TypeScript makes it unreadable to vite.config.ts.

Governs: `src/test/time-budget.ts`

### Async utility waits can use a long limit safely

ASYNC_UTIL_TIMEOUT_MS in src/test/time-budget.ts covers waitFor and findBy because they return as soon as the condition holds. A long limit costs time only when the test is failing anyway. Shortening it fails slow CI runs that would pass on retry of the condition.

Governs: `src/test/time-budget.ts`

### Only listed test files may exceed the default timeout

TIMEOUT_EXCEPTIONS in src/test/time-budget.ts lists test files allowed a longer timeout than TEST_TIMEOUT_MS, with a reason each. The setup file fails any test whose timeout is neither the default nor listed here. An unlisted raise fails setup instead of passing silently.

Governs: `src/test/time-budget.ts`

### Fixed waits per file only shrink

FIXED_WAIT_BASELINE in src/test/time-budget.ts records fixed waits per file when the guard landed, and the count only shrinks. New code waits for the condition it asserts, checked by src/test/unit/test-fixed-waits.test.ts. Raising a baseline entry reintroduces sleeps the guard exists to remove.

Governs: `src/test/time-budget.ts`

### The System Notification tests use a fake clock whose waits advance time without real waiting

createClock in src/test/unit/features/plugins/system-notifications.test.ts returns a clock whose wait records the delay and advances its time at once. The System Notification service waits out a one-second gap between sends to a Plugin, so a real clock would make the queue tests take real seconds and depend on wall-clock timing. The fake clock keeps the gap covered instantly and deterministically, and replacing it with real timers slows the suite without covering the gap rule any better.

Governs: `src/test/unit/features/plugins/system-notifications.test.ts`

### The test kit loads the tracer fixture from its E2E file instead of copying it

loadFixture in src/test/unit/features/plugins/test-kit.test.ts loads the tracer fixture as a real ES module from e2e/fixtures/plugins/tracer/index.js, with fetch injected by its setup. That keeps the bytes under test identical to the bytes the browser lanes seed, so a drift in protocol strings fails in the unit suite first. Copying the fixture into the test file would let the two copies diverge and pass here while differing in the browser.

Governs: `src/test/unit/features/plugins/test-kit.test.ts`

### The File Grant and dropped-file tests keep BYTES ASCII so byte offsets match character offsets

In src/test/unit/features/plugins/test-kit.test.ts, BYTES is ASCII on purpose in the files.granted and files.dropped describes. The tests read ranges back and slice BYTES by byte offset, so one character must be one byte for those offsets to mean the positions asserted. A multibyte character would shift every later offset and make a range read return different text than the slice it is compared with.

Governs: `src/test/unit/features/plugins/test-kit.test.ts`

### The file-save and files.save tests stub Node's Blob so saved bytes survive a real structured clone

In src/test/unit/features/plugins/test-kit.test.ts and src/test/unit/features/plugins/broker.test.ts, the file-save and files.save describes stub the global Blob with Node's Blob in beforeEach. jsdom's Blob is a stand-in class that the in-process MessageChannel turns into a plain object, while Node's Blob crosses the port the way a browser's does. Without the stub, files.save receives a husk instead of bytes and the byte-for-byte assertions after the structured clone fail for a test-environment reason, not a Plugin API reason.

Governs: `src/test/unit/features/plugins/test-kit.test.ts`, `src/test/unit/features/plugins/broker.test.ts`

### nextCheckStored is called right after installReleaseCheck, before the fetch settles

nextCheckStored in src/test/unit/features/releases/release-check.test.ts resolves once the next check that starts after the call has stored its result in useReleaseStore. Callers call it right after installing the release check and before the fetch can settle. Calling it later can wait for a following check instead of the launch check and hides the timing it is meant to witness.

Governs: `src/test/unit/features/releases/release-check.test.ts`

### Scheduled notification tests inject a clock that starts at the real epoch

In src/test/unit/features/plugins/test-kit.test.ts and src/test/unit/lib/platform/notification-deadlines.test.ts, the scheduled-notification tests pass `now` and `wait` instead of sleeping in real time. The manual clock starts at `Date.now()` and the deadline is scheduled 60 s ahead, because with a clock starting at 0 an `at` of 100 is already past for a real `Date.now()`: a real-clock implementation fires at once and the test passes without the injection. The tests also assert the requested wait and that nothing fired before the clock advanced. `createNotificationDeadlines` re-reads `now` after every wait and fires only once it reaches the deadline, and a deadline past the `setTimeout` ceiling is waited in `MAX_TIMER_DELAY_MS` chunks. `createPluginSystemNotifications` takes the same clock for its deadlines and its one-second gap, so a test has one source of time, and `createTestHost` forwards its `now`/`wait` options to both the service and the in-memory adapter.

Governs: `src/lib/platform/notification-deadlines.ts`, `src/features/plugins/system-notifications.ts`, `src/test/unit/features/plugins/test-kit.test.ts`, `src/test/unit/lib/platform/notification-deadlines.test.ts`
