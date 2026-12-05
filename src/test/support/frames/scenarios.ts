// The frame-rate lane's scenarios (issue #372): the interactions authors
// actually perform, each against a named seed Library. Data only; the
// drivers that perform them live in e2e/frames/drivers.ts, and every id here
// has a budget entry in budget.ts and a driver there (frame-scenarios.test.ts).

export type FrameSource = "chromium" | "probe" | "android" | "desktop";

export const FRAME_SOURCES: readonly FrameSource[] = ["chromium", "probe", "android", "desktop"];

/**
 * A fixture Plugin the scenario's device seeds before the app boots, and the
 * Plugin Permissions its approval record grants. Seeding a Plugin writes the web
 * Plugin Directory (OPFS), which the `probe` (Playwright WebKit in an ephemeral
 * context) and `android` sources lack, so every scenario with `plugins` skips
 * `probe`, `android`, and `desktop` (see `skip`). The desktop source launches
 * with an empty Plugin Directory.
 */
export interface FrameScenarioPlugin {
  /** The Plugin fixture id (a `PluginSeed` in e2e/support/storage.ts). */
  id: string;
  /** The Plugin Permissions every seeded Plugin is approved for. */
  granted: readonly string[];
  /**
   * Whether the fixture is seeded as a Built-in Plugin (`builtInPlugins`),
   * which the E2E/bench builds compile in. A `maibuk-` id (Echoes) only parses
   * under the Built-in manifest schema, so it must be seeded this way.
   */
  builtIn?: boolean;
}

export interface FrameScenario {
  id: string;
  title: string;
  /** A name in SEED_LIBRARIES (e2e/support/seed/libraries.ts). */
  seed: string;
  /** What runs before measuring, so lazy loading and first paint stay out. */
  warmUp: string;
  /** What the measured window does. */
  measured: string;
  /** Default repetitions; `--repeat` overrides. */
  repetitions: number;
  /** Whether keystroke-to-next-frame is recorded. */
  recordsInput: boolean;
  /** Fixture Plugins the device seeds; needs the OPFS Plugin Directory. */
  plugins?: readonly FrameScenarioPlugin[];
  /** Sources that do not run this scenario, each with why. */
  skip?: Partial<Record<FrameSource, string>>;
}

export const FRAME_SCENARIOS: readonly FrameScenario[] = [
  {
    id: "typing",
    title: "Typing burst in a long Chapter",
    seed: "perfLongChapter",
    warmUp:
      "Open the long Chapter, put the caret a dozen screens above its end, type one sentence.",
    measured: "Type 120 characters at 12 per second, the pace of a fast typist.",
    repetitions: 3,
    recordsInput: true,
  },
  {
    id: "scroll",
    title: "Scrolling a long Chapter",
    seed: "perfLongChapter",
    warmUp: "Open the long Chapter and wheel once down and back.",
    measured: "Wheel down 4,000 px in 100 px ticks, one per frame, then back up.",
    repetitions: 3,
    recordsInput: false,
  },
  {
    id: "canvas",
    title: "Canvas pan and zoom on a dense Canvas",
    seed: "perfDenseCanvas",
    warmUp: "Open the dense Canvas and wait for its first Text Node to render.",
    measured: "Drag the pane to pan and back at 125 Hz, then wheel-zoom out and back in.",
    repetitions: 3,
    recordsInput: false,
  },
  {
    id: "canvas-widgets",
    title: "Canvas pan on a map with live Widgets",
    seed: "perfWidgetCanvas",
    warmUp: "Open the Widget map and wait for its Widgets to load.",
    measured: "Drag the pane to pan and back at 125 Hz.",
    repetitions: 3,
    recordsInput: false,
  },
  {
    id: "settings-outline",
    title: "Settings outline motion",
    seed: "empty",
    warmUp: "Open Settings and jump to General from the outline by keyboard.",
    measured:
      "Wheel the Settings page to the bottom and back; every section becomes current in turn and the outline moves.",
    repetitions: 3,
    recordsInput: false,
    skip: {
      android: "the outline only renders from a 58rem panel; a phone gets the section menu bar",
    },
  },
  {
    id: "sidebar-resize",
    title: "Sidebar resize",
    seed: "bookShelf",
    warmUp: "Open the Books gallery and drag the sidebar edge once.",
    measured: "Drag the sidebar edge 240 px right and back at 125 Hz, a mouse's report rate.",
    repetitions: 3,
    recordsInput: false,
    skip: {
      android: "phones have no resizable sidebar (it is a menu drawer below md)",
    },
  },
  {
    id: "chapter-list-resize",
    title: "Chapter list resize beside a long Chapter",
    seed: "perfLongChapter",
    warmUp: "Open the long Chapter and drag the Chapter list edge once.",
    measured:
      "Drag the Chapter list edge 200 px right and back at 125 Hz while the long Chapter is open.",
    repetitions: 3,
    recordsInput: false,
    skip: {
      android: "phones have no resizable Chapter list (it is a drawer below md)",
    },
  },
  {
    id: "chapter-reorder",
    title: "Keyboard Chapter reorder",
    seed: "perfLongChapter",
    warmUp:
      "Open the Book and start and cancel one keyboard reorder; each run starts on Log 1's Reorder button.",
    measured: "Start a keyboard reorder, ArrowDown past twenty Chapters and back up, Escape.",
    repetitions: 3,
    recordsInput: false,
  },
  {
    id: "palette",
    title: "Command Palette open and query",
    seed: "perfLongChapter",
    warmUp: "Open and close the Command Palette once.",
    measured: "Open the Command Palette, type a query letter by letter, clear it, close.",
    repetitions: 3,
    recordsInput: true,
  },
  {
    id: "arrow-leave-notes",
    title: "Arrow leave from a long Notes list",
    seed: "perfManyNotes",
    warmUp:
      "Open a Note from the Notes Gallery, Shift+F6 to the Notes list and ArrowRight past the row's buttons into the note's text.",
    measured:
      "Twenty times: Shift+F6 back to the Notes list (it lands on the last-used row button), then ArrowRight out of the row into the note's text. Each arrow that moves focus is timed in the page.",
    repetitions: 3,
    recordsInput: true,
    skip: {
      android:
        "a phone shows one Pane at a time (the lists are a drawer below md), so there is no Pane to cross into",
    },
  },
  {
    id: "arrow-leave-chapters",
    title: "Arrow leave from a long Chapter list",
    seed: "perfManyChapters",
    warmUp:
      "Open the Book of 100 Chapters, Shift+F6 to the Chapter list and ArrowRight past the row's buttons into the Chapter's text.",
    measured:
      "Twenty times: Shift+F6 back to the Chapter list (it lands on the last-used row button), then ArrowRight out of the row into the Chapter's text. Each arrow that moves focus is timed in the page.",
    repetitions: 3,
    recordsInput: true,
    skip: {
      android:
        "a phone shows one Pane at a time (the lists are a drawer below md), so there is no Pane to cross into",
    },
  },
  {
    id: "arrow-leave-notes-tree",
    title: "Arrow leave from the Notes tree view",
    seed: "perfManyNotes",
    warmUp:
      "Open a Note from the Notes Gallery, switch the Notes sidebar to the tree view, Shift+F6 to it and ArrowRight past the row's buttons into the note's text.",
    measured:
      "Twenty times: Shift+F6 back to the tree (it lands on the last-used row button), then ArrowRight out of the row into the note's text. Each arrow that moves focus is timed in the page.",
    repetitions: 3,
    recordsInput: true,
    skip: {
      android:
        "a phone shows one Pane at a time (the lists are a drawer below md), so there is no Pane to cross into",
    },
  },
  {
    id: "notes-filter-toggle",
    title: "Note Filter toggle in the Notes list",
    seed: "perfTaggedNotes",
    warmUp:
      "Open a Note from the Notes Gallery, Tab to the Notes list's Filters button, Enter to open the Popover, and Tab to the task checkbox in the exclude-Tags list.",
    measured:
      "Ten times: Space excludes the task Tag (a third of the 2,000 Notes leave the list), Space again brings them back.",
    repetitions: 3,
    recordsInput: false,
    skip: {
      android:
        "below md the Notes list is hidden while a Note is open, so its Filters button is not on screen beside the Note",
    },
  },
  {
    id: "notes-gallery-arrows",
    title: "Arrow moves across the Notes Gallery",
    seed: "perfManyNotes",
    warmUp: "Open the Notes Gallery, F6 into the card grid and move across a few cards.",
    measured:
      "F6 into the Gallery, then twenty arrow-key moves: repeated ArrowDown scrolls past the Virtualizer's overscan, with Right/Left pairs inside a row.",
    repetitions: 3,
    recordsInput: false,
    skip: {
      android: "a phone shows the Gallery on its own, with no Pane cycle to F6 into",
    },
  },
  {
    id: "pane-slide",
    title: "Pane frame slide on F6",
    seed: "perfManyChapters",
    warmUp: "Open the Book of 100 Chapters and press F6 through every Pane once.",
    measured:
      "Press F6 24 times, 250 ms apart: each press slides the Pane frame (about 180 ms) to the next Pane and shows the badge.",
    repetitions: 3,
    recordsInput: false,
    skip: {
      android:
        "a phone shows one Pane at a time (the lists are a drawer below md), so there is no Pane to cross into",
    },
  },
  {
    id: "plugin-remote-ui",
    title: "Plugin Remote UI: rendering 1,000 rows while scrolling",
    seed: "empty",
    warmUp:
      "Install the fixture-bench Plugin, open its echo page once so its Worker is running, then leave the page by keyboard to the Books gallery.",
    measured:
      "Open the fixture-bench echo page from the sidebar, wait for its 1,000 rows, then wheel the table from its top to the last row and back in 100 px ticks, one per frame. Keystroke echo through the Plugin is measured by bench:plugins (remoteUiEcho, remoteUiBurst), not here.",
    repetitions: 3,
    recordsInput: false,
    plugins: [{ id: "fixture-bench", granted: ["editor:read", "editor:decorate"] }],
    skip: {
      probe:
        "seeding the Plugin Directory needs OPFS, which the pinned Playwright WebKit (the probe engine) lacks",
      android:
        "the Android WebView seeds no web Plugin Directory, so the echo page has no Plugin to open",
      desktop:
        "the desktop source launches with an empty Plugin Directory; the real-engine Plugin numbers are bench:plugins' (--engine webkitgtk)",
    },
  },
  {
    id: "typing-with-highlights",
    title: "Typing in a long Chapter with Plugin highlight decorations",
    seed: "perfLongChapter",
    warmUp:
      "Install the fixture-bench Plugin, open its echo page first (its highlight subscription is not replayed), then open the long Chapter, wait for the highlight decorations, and type one sentence.",
    measured:
      "Type 120 characters at 12 per second while the fixture-bench Plugin maps highlights on every content change, refreshing them 300 ms after each edit.",
    repetitions: 3,
    recordsInput: true,
    plugins: [{ id: "fixture-bench", granted: ["editor:read", "editor:decorate"] }],
    skip: {
      probe:
        "seeding the Plugin Directory needs OPFS, which the pinned Playwright WebKit (the probe engine) lacks",
      android:
        "the Android WebView seeds no web Plugin Directory, so the Chapter gets no Plugin highlights",
      desktop:
        "the desktop source launches with an empty Plugin Directory; the real-engine Plugin numbers are bench:plugins' (--engine webkitgtk)",
    },
  },
  {
    id: "typing-with-echoes",
    title: "Typing in a long Chapter with spell check and Echoes highlights",
    seed: "perfLongChapter",
    warmUp:
      "Install the Echoes Plugin, open the long Chapter, wait for Echoes' Commands to be live, toggle its nearby highlights on with Alt+F7, wait for the highlight decorations, and type one sentence.",
    measured:
      "Type 120 characters at 12 per second while spell check and Echoes' nearby highlights both refresh 300 ms after each edit (Echoes recomputes in its Worker and re-sends at most 2,000 ranges around the caret).",
    repetitions: 3,
    recordsInput: true,
    plugins: [
      {
        id: "maibuk-echoes",
        granted: ["library:read", "editor:read", "editor:decorate"],
        builtIn: true,
      },
    ],
    skip: {
      probe:
        "seeding the Plugin Directory needs OPFS, which the pinned Playwright WebKit (the probe engine) lacks",
      android:
        "the Android WebView seeds no web Plugin Directory, so the Chapter gets no Echoes highlights",
      desktop:
        "the desktop source launches with an empty Plugin Directory; the real-engine Plugin numbers are bench:plugins' (--engine webkitgtk)",
    },
  },
];

export function scenariosFor(source: FrameSource, only?: string[]): FrameScenario[] {
  const unknown = (only ?? []).filter((id) => !FRAME_SCENARIOS.some((s) => s.id === id));
  if (unknown.length > 0) {
    throw new Error(
      `unknown scenario ${unknown.join(", ")}; known: ${FRAME_SCENARIOS.map((s) => s.id).join(", ")}`
    );
  }
  return FRAME_SCENARIOS.filter(
    (scenario) => !scenario.skip?.[source] && (!only?.length || only.includes(scenario.id))
  );
}
