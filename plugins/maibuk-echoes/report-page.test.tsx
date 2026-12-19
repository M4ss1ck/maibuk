import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import "@/i18n";
import { useDataTableViewStore } from "@/features/data-table";
import { registerPluginContributions } from "@/features/plugins/contributions";
import { resetPluginContributionsForTests } from "@/features/plugins/contributions-registry";
import { createTestHost } from "@/features/plugins/test-kit";
import type {
  PluginLifecycle,
  PluginRuntime,
  TestChapter,
  TestHost,
} from "@/features/plugins/types";
import { createPluginClient } from "@/plugin-sdk";
import { PLUGIN_COMMAND_RUN_REQUEST } from "@/plugin-sdk/protocol";
import { servePluginUi } from "@/plugin-sdk/ui-serve";
import { pluginFolder } from "@/test/support/plugin-fixtures";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";
import { DEFAULT_ECHO_SETTINGS, findEchoes } from "./find-echoes";
import { format } from "./i18n";
import manifestEn from "./locales/en.json";
import en from "./locales/runtime/en.json";
import es from "./locales/runtime/es.json";
import { buildReport, occurrenceContext } from "./report";
import { FIND_ECHOES, IGNORE_ECHO, REPORT_PAGE_ID, startEchoes } from "./runtime";
import { ECHOES_SETTINGS_KEY } from "./settings";
import { echoesManifest, settingsStorage, tabTo, type User } from "./test-support";

let activeHost: TestHost | null = null;

const lifecycleStub = {
  installed: () => [{ pluginId: "maibuk-echoes", manifest: { warmStart: undefined } }],
  state: (pluginId: string) =>
    pluginId === "maibuk-echoes" ? { status: "ready", startReason: "launch" } : null,
  runtime: (pluginId: string) =>
    pluginId === "maibuk-echoes" && activeHost !== null
      ? ({ broker: activeHost.broker, stop: () => {} } as unknown as PluginRuntime)
      : null,
  subscribe: () => () => {},
  surfaceReached: () => {},
  surfaceLeft: () => {},
} as unknown as PluginLifecycle;

vi.mock("@/hooks/usePluginSurface", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/hooks/usePluginSurface")>();
  return {
    ...mod,
    useInstalledPluginLifecycle: () => lifecycleStub,
    usePluginLifecycleRevision: () => 0,
    usePluginSurface: () => undefined,
  };
});

const ROW_HEIGHT = 44;
let restoreVirtualizer = () => {};
let unregisterContributions = () => {};

beforeAll(() => {
  restoreVirtualizer = mockVirtualizer({ rowHeight: ROW_HEIGHT, height: 30_000, width: 1_200 });
});

afterAll(() => {
  restoreVirtualizer();
});

beforeEach(() => {
  useDataTableViewStore.setState({ views: {} });
  const manifest = echoesManifest();
  unregisterContributions = registerPluginContributions({
    manifest,
    folder: pluginFolder({}, manifest),
  });
});

afterEach(() => {
  unregisterContributions();
  resetPluginContributionsForTests();
  activeHost = null;
  useDataTableViewStore.setState({ views: {} });
});

const HARBOR =
  "The harbor was calm. The harbor was empty. The harbor was quiet. We left the harbor at dawn.";
const SHORE = "The shore was far. The shore was cold. The shore was ours.";
const GARDEN = "The garden was still. The garden was green. The garden was ours.";

function book(id: string, title: string) {
  return {
    id,
    title,
    subtitle: null,
    authorName: "Maibuk",
    genre: null,
    language: "en",
    wordCount: 0,
    targetWordCount: null,
    status: "draft" as const,
    updatedAt: 0,
  };
}

function chapter(
  id: string,
  bookId: string,
  title: string,
  order: number,
  text: string
): TestChapter {
  return {
    id,
    bookId,
    title,
    order,
    parentId: null,
    wordCount: text.split(/\s+/).length,
    chapterType: "chapter",
    status: "draft",
    updatedAt: 0,
    content: { text, html: `<p>${text}</p>` },
  };
}

const BOOKS = [book("b1", "Dune"), book("b2", "Emma")];
const CHAPTERS = [
  chapter("c1", "b1", "Chapter One", 0, HARBOR),
  chapter("c2", "b1", "Chapter Two", 1, SHORE),
  chapter("c3", "b2", "Chapter One", 0, GARDEN),
];

function reportHost(storage = settingsStorage()) {
  const host = createTestHost({
    manifest: echoesManifest(),
    library: { books: BOOKS, chapters: CHAPTERS },
    storage,
  });
  activeHost = host;
  startEchoes(createPluginClient(host.port), servePluginUi);
  return host;
}

async function pickOption(user: User, label: string, option: string): Promise<void> {
  const trigger = screen.getByLabelText(label);
  await tabTo(user, trigger);
  await user.keyboard("{Enter}");
  const listbox = await screen.findByRole("listbox");
  const target = within(listbox).getByRole("option", { name: option });
  while (document.activeElement !== target) await user.keyboard("{ArrowDown}");
  await user.keyboard("{Enter}");
}

function gridBodyRows(): HTMLElement[] {
  const grid = screen.queryByRole("grid");
  if (grid === null) return [];
  return within(grid)
    .getAllByRole("row")
    .filter((row) => row.getAttribute("aria-rowindex") !== "1")
    .sort(
      (left, right) =>
        Number(left.getAttribute("aria-rowindex")) - Number(right.getAttribute("aria-rowindex"))
    );
}

function showMoreRow(row: HTMLElement): boolean {
  return row.querySelector('[role="gridcell"][aria-colspan]') !== null;
}

function dataRows(): HTMLElement[] {
  return gridBodyRows().filter((row) => !showMoreRow(row));
}

function rowsMatching(pattern: RegExp): HTMLElement[] {
  return dataRows().filter((row) => pattern.test(row.textContent ?? ""));
}

async function waitForRow(pattern: RegExp): Promise<HTMLElement> {
  return waitFor(() => {
    const row = rowsMatching(pattern)[0];
    if (row === undefined) throw new Error(`No row matching ${pattern}`);
    return row;
  });
}

function rowNamed(text: string): HTMLElement {
  const row = dataRows().find((candidate) => candidate.textContent?.trim() === text);
  if (row === undefined) throw new Error(`No row with the text ${text}`);
  return row;
}

async function focusGridBody(user: User): Promise<HTMLElement> {
  for (let attempt = 0; attempt < 60; attempt++) {
    await user.tab();
    const active = document.activeElement;
    if (active instanceof Element && active.closest('[role="grid"]') !== null) {
      return active as HTMLElement;
    }
  }
  throw new Error("Tab never reached the report grid");
}

function focusedRow(): HTMLElement | null {
  const active = document.activeElement;
  if (!(active instanceof Element)) return null;
  const row = active.closest('[role="row"]');
  return row instanceof HTMLElement ? row : null;
}

async function focusRow(user: User, row: HTMLElement, max = 120): Promise<void> {
  for (let step = 0; step < max && focusedRow() !== row; step++) {
    await user.keyboard("{ArrowDown}");
  }
  expect(focusedRow()).toBe(row);
}

function showMoreButton(): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>("button")].find((button) =>
    /left\)$/.test(button.textContent?.trim() ?? "")
  );
}

const CODE_LETTERS = "bcdfghjklmnpqrtvwxz";
function codeWord(index: number): string {
  let rest = index;
  let word = "";
  for (let place = 0; place < 4; place++) {
    word += CODE_LETTERS[rest % CODE_LETTERS.length];
    rest = Math.floor(rest / CODE_LETTERS.length);
  }
  return word;
}

const SPREAD = Array.from({ length: 250 }, (_, index) => {
  const word = codeWord(index);
  return `${word} zq ${word} vk`;
}).join(" ");
const HARBOR_RUN = Array.from({ length: 450 }, () => "harbor door").join(" ");

function widePage(): { books: ReturnType<typeof book>[]; chapters: TestChapter[] } {
  return {
    books: [book("b5", "Atlas"), book("b2", "Emma")],
    chapters: [
      chapter("w1", "b5", "Chapter One", 0, SPREAD),
      chapter("w2", "b5", "Chapter Two", 1, HARBOR_RUN),
      CHAPTERS[2],
    ],
  };
}

function wideHost() {
  const { books, chapters } = widePage();
  const host = createTestHost({
    manifest: echoesManifest(),
    library: { books, chapters },
    storage: settingsStorage(),
  });
  activeHost = host;
  startEchoes(createPluginClient(host.port), servePluginUi);
  return host;
}

function countedReportHost(storage = settingsStorage()) {
  const host = createTestHost({
    manifest: echoesManifest(),
    library: { books: BOOKS, chapters: CHAPTERS },
    storage,
  });
  activeHost = host;
  const client = createPluginClient(host.port);
  const read = client.library.chapters.get.bind(client.library.chapters);
  const reads = vi.spyOn(client.library.chapters, "get");
  startEchoes(client, servePluginUi);
  return { host, reads, read };
}

const WIDE_REPORT = buildReport(findEchoes([SPREAD, HARBOR_RUN], "en", DEFAULT_ECHO_SETTINGS), [
  SPREAD,
  HARBOR_RUN,
]);

describe("Echoes report page", () => {
  it("opens on the first Book, Whole Book scope, with the detected rows", async () => {
    const host = reportHost();
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);

      await screen.findByRole("tab", { name: en["tab.nearby"] });
      expect(screen.getByLabelText(en["report.book"])).toHaveTextContent("Dune");
      expect(screen.getByLabelText(en["report.scope"])).toHaveTextContent(en.wholeBook);

      const grid = await screen.findByRole("grid", { name: en["tab.nearby"] });
      expect(
        within(grid).getByRole("columnheader", { name: en["report.column.echo"] })
      ).toBeInTheDocument();
      expect(
        within(grid).getByRole("columnheader", { name: en["report.column.count"] })
      ).toBeInTheDocument();
      expect(
        within(grid).getByRole("columnheader", { name: en["report.column.chapters"] })
      ).toBeInTheDocument();

      await waitFor(() => expect(dataRows()).toHaveLength(2));
      expect(dataRows().map((row) => row.textContent)).toEqual([
        expect.stringContaining("harbor"),
        expect.stringContaining("shore"),
      ]);

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("shows one row per word, so no two rows share a name in a tab", async () => {
    const host = createTestHost({
      manifest: echoesManifest(),
      library: {
        books: [book("b1", "Dune")],
        chapters: [
          chapter("c1", "b1", "Chapter One", 0, "The harbor was calm. The harbor was empty."),
          chapter("c2", "b1", "Chapter Two", 1, "The harbor was far. The harbor was cold."),
        ],
      },
    });
    activeHost = host;
    startEchoes(createPluginClient(host.port), servePluginUi);
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();

      await waitFor(() => expect(dataRows()).toHaveLength(1));
      const harborRows = rowsMatching(/^harbor/);
      expect(harborRows).toHaveLength(1);
      expect(harborRows[0]).toHaveTextContent("4 times");
      expect(harborRows[0]).toHaveTextContent("Chapter One, Chapter Two");

      const names = () => dataRows().map((row) => row.textContent);
      expect(new Set(names()).size).toBe(names().length);

      const nearby = screen.getByRole("tab", { name: en["tab.nearby"] });
      await tabTo(user, nearby);
      expect(nearby).toHaveFocus();
      await user.keyboard("{ArrowRight}");
      await screen.findByText(en["empty.overused"]);
      await user.keyboard("{ArrowRight}");
      await waitForRow(/The harbor was/);
      expect(new Set(names()).size).toBe(names().length);

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("switches tabs with the arrow keys, each on its own table", async () => {
    const host = reportHost();
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();

      const nearby = await screen.findByRole("tab", { name: en["tab.nearby"] });
      await screen.findByRole("grid", { name: en["tab.nearby"] });
      await tabTo(user, nearby);
      expect(nearby).toHaveFocus();

      await user.keyboard("{ArrowRight}");
      await screen.findByText(en["empty.overused"]);
      expect(rowsMatching(/harbor/)).toHaveLength(0);
      expect(screen.queryByRole("grid")).not.toBeInTheDocument();

      await user.keyboard("{ArrowRight}");
      await screen.findByRole("grid", { name: en["tab.phrase"] });
      await waitForRow(/The harbor was/);
      expect(screen.queryByText(en["empty.overused"])).not.toBeInTheDocument();

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("changes rows when the Book or the scope changes", async () => {
    const host = reportHost();
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();
      await waitForRow(/harbor/);

      await pickOption(user, en["report.scope"], "Chapter One");
      await waitFor(() => expect(rowsMatching(/shore/)).toHaveLength(0));
      expect(rowsMatching(/harbor/)).toHaveLength(1);

      await pickOption(user, en["report.book"], "Emma");
      await waitForRow(/garden/);

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("expands a row with the keyboard and opens an occurrence's Chapter", async () => {
    const host = reportHost();
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();

      await waitForRow(/harbor/);
      await focusGridBody(user);
      await user.keyboard("{ArrowRight}");

      await waitFor(() => expect(rowsMatching(/The harbor was/).length).toBeGreaterThan(0));
      await user.keyboard("{ArrowDown}");
      await user.keyboard("{Enter}");

      const expected = buildReport(findEchoes([HARBOR, SHORE], "en", DEFAULT_ECHO_SETTINGS), [
        HARBOR,
        SHORE,
      ]).nearby[0].occurrences[0];
      await waitFor(() =>
        expect(host.navigations).toEqual([
          {
            entity: { kind: "chapter", id: "c1" },
            reveal: { from: expected.from, to: expected.to },
          },
        ])
      );

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("keeps each expanded row's occurrences while another expands", async () => {
    const host = reportHost();
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();

      const harbor = await waitForRow(/^harbor/);
      await focusGridBody(user);
      await focusRow(user, harbor);
      await user.keyboard("{ArrowRight}");
      await waitFor(() => expect(rowsMatching(/The harbor was/).length).toBeGreaterThan(0));

      const shore = await waitForRow(/^shore/);
      await focusRow(user, shore);
      await user.keyboard("{ArrowRight}");

      const report = buildReport(findEchoes([HARBOR, SHORE], "en", DEFAULT_ECHO_SETTINGS), [
        HARBOR,
        SHORE,
      ]);
      const harborOccurrences = report.nearby[0].occurrences;
      const shoreOccurrences = report.nearby[1].occurrences;
      await waitFor(() =>
        expect(dataRows()).toHaveLength(2 + harborOccurrences.length + shoreOccurrences.length)
      );
      expect(rowsMatching(/The harbor was/).length).toBeGreaterThan(0);
      expect(rowsMatching(/The shore was/)).toHaveLength(shoreOccurrences.length);

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("labels an occurrence with its context and describes it with the Chapter title", async () => {
    const host = reportHost();
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();

      await waitForRow(/harbor/);
      await focusGridBody(user);
      await user.keyboard("{ArrowRight}");

      const occurrences = buildReport(findEchoes([HARBOR, SHORE], "en", DEFAULT_ECHO_SETTINGS), [
        HARBOR,
        SHORE,
      ]).nearby[0].occurrences;
      await waitFor(() => expect(dataRows().length).toBeGreaterThan(occurrences.length));
      const rows = dataRows().slice(1, 1 + occurrences.length);
      expect(rows).toHaveLength(occurrences.length);
      occurrences.forEach((occurrence, index) => {
        expect(rows[index]).toHaveTextContent(occurrenceContext(HARBOR, occurrence));
        expect(rows[index]).toHaveTextContent("Chapter One");
      });

      const names = dataRows().map((row) => row.textContent);
      expect(new Set(names).size).toBe(names.length);

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("keeps a row that echoes across many long-titled Chapters inside the host's limits", async () => {
    const many = Array.from({ length: 60 }, (_, index) =>
      chapter(
        `m${index}`,
        "b3",
        `A rather long working title for planning chapter number ${index + 1}`,
        index,
        "The lantern swung. The lantern dimmed. The lantern went out."
      )
    );
    const host = createTestHost({
      manifest: echoesManifest(),
      library: { books: [book("b3", "Notebook")], chapters: many },
      storage: settingsStorage(),
    });
    activeHost = host;
    startEchoes(createPluginClient(host.port), servePluginUi);
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);

      const row = await waitForRow(/lantern/);
      expect(page.violations).toEqual([]);
      expect(row).toHaveTextContent(
        "180 times · A rather long working title for planning chapter number 1,"
      );
      expect(row).toHaveTextContent(/, \+\d+ more$/);

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("lists every Chapter of a 250-Chapter Book in the scope picker", async () => {
    const long = Array.from({ length: 250 }, (_, index) =>
      chapter(`d${index}`, "b4", `Day ${index + 1}`, index, "The kettle sang. The kettle cooled.")
    );
    const host = createTestHost({
      manifest: echoesManifest(),
      library: { books: [book("b4", "Journal")], chapters: long },
      storage: settingsStorage(),
    });
    activeHost = host;
    startEchoes(createPluginClient(host.port), servePluginUi);
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();

      await waitForRow(/kettle/);
      expect(rowsMatching(/kettle/)).toHaveLength(1);
      expect(page.violations).toEqual([]);

      const trigger = screen.getByLabelText(en["report.scope"]);
      await tabTo(user, trigger);
      await user.keyboard("{Enter}");
      const listbox = await screen.findByRole("listbox");
      expect(within(listbox).getAllByRole("option")).toHaveLength(251);
      expect(within(listbox).getByRole("option", { name: "Day 250" })).toBeInTheDocument();

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("ignores a word from the row Item Menu with the keyboard and removes the row", async () => {
    const storage = settingsStorage();
    const host = reportHost(storage);
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();

      await waitForRow(/harbor/);
      await focusGridBody(user);
      await user.keyboard("{End}");
      await user.keyboard("{Enter}");

      const item = await screen.findByRole("menuitem", {
        name: manifestEn["commands.ignoreEcho.label"],
      });
      expect(item).toHaveFocus();
      await user.keyboard("{Enter}");

      await waitFor(() =>
        expect(storage.get(ECHOES_SETTINGS_KEY)).toMatchObject({ ignore: ["harbor"] })
      );
      await waitFor(() => expect(rowsMatching(/harbor/)).toHaveLength(0));

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("ignores only parent echo rows, so a target on an occurrence or more row is a no-op", async () => {
    const storage = settingsStorage();
    const host = reportHost(storage);
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      await waitForRow(/harbor/);

      for (const id of ["nearby:harbor:0", "nearby:harbor:more"]) {
        await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, {
          id: IGNORE_ECHO,
          target: { kind: "plugin.maibuk-echoes.echo", id },
        });
      }
      expect(storage.get(ECHOES_SETTINGS_KEY)).toBeUndefined();
      expect(rowsMatching(/harbor/)).toHaveLength(1);

      await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, {
        id: IGNORE_ECHO,
        target: { kind: "plugin.maibuk-echoes.echo", id: "nearby:harbor" },
      });
      await waitFor(() =>
        expect(storage.get(ECHOES_SETTINGS_KEY)).toMatchObject({ ignore: ["harbor"] })
      );
      await waitFor(() => expect(rowsMatching(/harbor/)).toHaveLength(0));

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("marks the report out of date on a touching change, keeps its rows, and recomputes on Refresh", async () => {
    const host = reportHost();
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();
      await waitFor(() => expect(dataRows()).toHaveLength(2));
      const before = dataRows().map((row) => row.textContent);

      await waitFor(() =>
        expect(
          host.broker.emit("library.changed", {
            entity: "book",
            id: "b1",
            origin: "local",
            kind: "content",
          })
        ).toBe(true)
      );

      await screen.findByText(en.stale);
      expect(dataRows().map((row) => row.textContent)).toEqual(before);

      const refresh = screen.getByRole("button", { name: en.refresh });
      await tabTo(user, refresh);
      await user.keyboard("{Enter}");
      await waitFor(() => expect(screen.queryByText(en.stale)).not.toBeInTheDocument());

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("does not mark the report out of date for another Book", async () => {
    const host = reportHost();
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      await waitForRow(/harbor/);

      await waitFor(() =>
        expect(
          host.broker.emit("library.changed", {
            entity: "book",
            id: "b2",
            origin: "local",
            kind: "content",
          })
        ).toBe(true)
      );
      expect(screen.queryByText(en.stale)).not.toBeInTheDocument();

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("lands on a Chapter's scope when Find echoes was run on it", async () => {
    const host = reportHost();
    try {
      await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, {
        id: FIND_ECHOES,
        target: { kind: "chapter", id: "c1" },
      });
      const page = await host.renderPage(REPORT_PAGE_ID);

      await waitFor(() =>
        expect(screen.getByLabelText(en["report.scope"])).toHaveTextContent("Chapter One")
      );
      await waitForRow(/harbor/);
      expect(rowsMatching(/shore/)).toHaveLength(0);

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("keeps every kind tab and says a disabled kind is off in Settings", async () => {
    const storage = settingsStorage();
    storage.set(ECHOES_SETTINGS_KEY, { phrases: false });
    const host = reportHost(storage);
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();

      const nearby = await screen.findByRole("tab", { name: en["tab.nearby"] });
      const phrase = screen.getByRole("tab", { name: en["tab.phrase"] });
      expect(screen.getByRole("tab", { name: en["tab.overused"] })).toBeInTheDocument();

      await tabTo(user, nearby);
      await user.keyboard("{ArrowRight}");
      await user.keyboard("{ArrowRight}");
      expect(phrase).toHaveFocus();

      await screen.findByText(en["kind.off"]);

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("claims limited support only for a Book language without stop words or a stemmer", async () => {
    for (const language of ["en", "es"]) {
      const host = createTestHost({
        manifest: echoesManifest(),
        library: {
          books: [{ ...book("b1", "Dune"), language }],
          chapters: [chapter("c1", "b1", "Chapter One", 0, HARBOR)],
        },
      });
      activeHost = host;
      startEchoes(createPluginClient(host.port), servePluginUi);
      try {
        const page = await host.renderPage(REPORT_PAGE_ID);
        await waitForRow(/harbor/);
        expect(screen.queryByText(/Limited support/)).not.toBeInTheDocument();
        await page.unmount();
      } finally {
        await host.stop();
      }
    }

    const host = createTestHost({
      manifest: echoesManifest(),
      library: {
        books: [{ ...book("b1", "Dune"), language: "fr" }],
        chapters: [chapter("c1", "b1", "Chapter One", 0, HARBOR)],
      },
    });
    activeHost = host;
    startEchoes(createPluginClient(host.port), servePluginUi);
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      await screen.findByText("Limited support for fr");
      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("honours the stored ignore list", async () => {
    const storage = settingsStorage();
    storage.set(ECHOES_SETTINGS_KEY, { ignore: ["harbor"] });
    const host = reportHost(storage);
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);

      await waitForRow(/shore/);
      expect(rowsMatching(/harbor/)).toHaveLength(0);

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("renders the tab names in the app language after a switch", async () => {
    const host = createTestHost({
      manifest: echoesManifest(),
      library: { books: BOOKS, chapters: CHAPTERS },
      language: "en",
    });
    activeHost = host;
    startEchoes(createPluginClient(host.port), servePluginUi);
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      await screen.findByRole("tab", { name: en["tab.nearby"] });
      await screen.findByRole("grid", { name: en["tab.nearby"] });

      await waitFor(() => host.setLanguage("es"));
      await screen.findByRole("tab", { name: es["tab.nearby"] });
      await screen.findByRole("grid", { name: es["tab.nearby"] });

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("shows the first 200 rows and adds 200 more with the keyboard", async () => {
    const total = WIDE_REPORT.nearby.length;
    expect(total).toBeGreaterThan(200);
    const host = wideHost();
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();

      await waitFor(() => expect(dataRows()).toHaveLength(200));
      const left = total - 200;
      const more = await screen.findByRole("button", {
        name: format(en["report.showMore"], { count: Math.min(200, left), left }),
      });
      expect(more).toHaveTextContent(`(${left} left)`);

      await focusGridBody(user);
      await user.keyboard("{Control>}{End}{/Control}");
      expect(focusedRow()).not.toBeNull();
      expect(showMoreRow(focusedRow() as HTMLElement)).toBe(true);
      await user.keyboard("{Enter}");

      await waitFor(() => expect(dataRows()).toHaveLength(Math.min(400, total)));
      expect(screen.queryByRole("button", { name: /left\)$/ })).not.toBeInTheDocument();

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("caps an expanded row's occurrences and shows more with the keyboard", async () => {
    const harbor = WIDE_REPORT.nearby.find((row) => row.label === "harbor");
    expect(harbor).toBeDefined();
    const occurrences = harbor?.occurrences.length ?? 0;
    expect(occurrences).toBeGreaterThan(100);
    const host = wideHost();
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();

      await waitFor(() => expect(dataRows()).toHaveLength(200));
      const harborRow = await waitForRow(/^harbor/);
      await focusGridBody(user);
      await focusRow(user, harborRow);
      await user.keyboard("{ArrowRight}");

      const firstMore = format(en["report.showMoreOccurrences"], {
        count: 50,
        left: occurrences - 50,
      });
      await waitFor(() => expect(dataRows()).toHaveLength(251));
      const more = rowNamed(firstMore);
      await focusRow(user, more, 110);
      await user.keyboard("{Enter}");

      const secondMore = format(en["report.showMoreOccurrences"], {
        count: 50,
        left: occurrences - 100,
      });
      await waitFor(() => expect(dataRows()).toHaveLength(301));
      expect(rowNamed(secondMore)).toBeInTheDocument();

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("resets the shown rows when the Book changes", async () => {
    const host = wideHost();
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();

      await waitFor(() => expect(dataRows()).toHaveLength(200));
      const more = showMoreButton();
      expect(more).toBeDefined();
      await focusGridBody(user);
      await user.keyboard("{Control>}{End}{/Control}");
      expect(focusedRow()).not.toBeNull();
      expect(showMoreRow(focusedRow() as HTMLElement)).toBe(true);
      await user.keyboard("{Enter}");
      await waitFor(() => expect(dataRows()).toHaveLength(WIDE_REPORT.nearby.length));

      await pickOption(user, en["report.book"], "Emma");
      await waitForRow(/garden/);
      expect(rowsMatching(/garden/)).toHaveLength(1);
      await tabTo(user, screen.getByLabelText(en["report.book"]));
      await user.keyboard("{Enter}");
      const atlas = await screen.findByRole("option", { name: "Atlas" });
      for (let step = 0; step < 5 && document.activeElement !== atlas; step++) {
        await user.keyboard("{ArrowUp}");
      }
      expect(atlas).toHaveFocus();
      await user.keyboard("{Enter}");
      await waitFor(() => expect(dataRows()).toHaveLength(200));
      expect(showMoreButton()).toBeDefined();

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("shows the kept report on a revisit without recomputing", async () => {
    const { host, reads } = countedReportHost();
    try {
      const first = await host.renderPage(REPORT_PAGE_ID);
      await waitFor(() => expect(dataRows()).toHaveLength(2));
      const before = dataRows().map((row) => row.textContent);
      const computedReads = reads.mock.calls.length;
      expect(computedReads).toBeGreaterThan(0);
      await first.unmount();

      const second = await host.renderPage(REPORT_PAGE_ID);
      await waitFor(() => expect(dataRows()).toHaveLength(2));
      expect(dataRows().map((row) => row.textContent)).toEqual(before);
      expect(screen.queryByText(en.stale)).not.toBeInTheDocument();
      expect(reads.mock.calls.length).toBe(computedReads);

      await second.unmount();
    } finally {
      await host.stop();
    }
  });

  it("marks a kept report out of date after a change while the page was closed, and recomputes on Refresh", async () => {
    const { host, reads } = countedReportHost();
    try {
      const first = await host.renderPage(REPORT_PAGE_ID);
      await waitForRow(/harbor/);
      const computedReads = reads.mock.calls.length;
      await first.unmount();

      await waitFor(() =>
        expect(
          host.broker.emit("library.changed", {
            entity: "book",
            id: "b1",
            origin: "local",
            kind: "content",
          })
        ).toBe(true)
      );

      const second = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();
      await screen.findByText(en.stale);
      expect(rowsMatching(/harbor/)).toHaveLength(1);
      expect(reads.mock.calls.length).toBe(computedReads);

      const refresh = screen.getByRole("button", { name: en.refresh });
      await tabTo(user, refresh);
      await user.keyboard("{Enter}");
      await waitFor(() => expect(screen.queryByText(en.stale)).not.toBeInTheDocument());
      await waitFor(() => expect(reads.mock.calls.length).toBeGreaterThan(computedReads));
      await waitForRow(/harbor/);

      await second.unmount();
    } finally {
      await host.stop();
    }
  });

  it("keeps a report out of date when a change lands while it is still computing", async () => {
    const { host, reads, read } = countedReportHost();
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    reads.mockImplementationOnce(async (...args) => {
      await held;
      return read(...args);
    });
    try {
      const first = await host.renderPage(REPORT_PAGE_ID);
      await waitFor(() => expect(reads).toHaveBeenCalled());
      await waitFor(() =>
        expect(
          host.broker.emit("library.changed", {
            entity: "book",
            id: "b1",
            origin: "local",
            kind: "content",
          })
        ).toBe(true)
      );
      release();
      await waitForRow(/harbor/);
      await first.unmount();

      const second = await host.renderPage(REPORT_PAGE_ID);
      await screen.findByText(en.stale);
      await second.unmount();
    } finally {
      await host.stop();
    }
  });

  it("keeps the report after ignoring a word, so a revisit still omits the row without recomputing", async () => {
    const storage = settingsStorage();
    const { host, reads } = countedReportHost(storage);
    try {
      const first = await host.renderPage(REPORT_PAGE_ID);
      const user = userEvent.setup();

      await waitForRow(/harbor/);
      await focusGridBody(user);
      await user.keyboard("{End}");
      await user.keyboard("{Enter}");
      const item = await screen.findByRole("menuitem", {
        name: manifestEn["commands.ignoreEcho.label"],
      });
      await user.keyboard("{Enter}");
      await waitFor(() =>
        expect(storage.get(ECHOES_SETTINGS_KEY)).toMatchObject({ ignore: ["harbor"] })
      );
      expect(item).not.toBeInTheDocument();
      const readsAfterIgnore = reads.mock.calls.length;
      await first.unmount();

      const second = await host.renderPage(REPORT_PAGE_ID);
      await waitForRow(/shore/);
      expect(rowsMatching(/harbor/)).toHaveLength(0);
      expect(reads.mock.calls.length).toBe(readsAfterIgnore);

      await second.unmount();
    } finally {
      await host.stop();
    }
  });

  it("paints the kept report on the first frame of a revisit, with no loading screen and no recompute", async () => {
    const { host, reads } = countedReportHost();
    let observer: MutationObserver | null = null;
    try {
      const first = await host.renderPage(REPORT_PAGE_ID);
      await waitFor(() => expect(dataRows()).toHaveLength(2));
      const before = dataRows().map((row) => row.textContent);
      const computedReads = reads.mock.calls.length;
      await first.unmount();

      const frames: string[] = [];
      observer = new MutationObserver(() => {
        const text = document.body.textContent ?? "";
        if (text.trim() !== "") frames.push(text);
      });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });

      const second = await host.renderPage(REPORT_PAGE_ID);
      await waitForRow(/harbor/);
      observer.disconnect();

      expect(frames[0]).toContain("harbor");
      expect(frames.some((frame) => frame.includes(en["report.loading"]))).toBe(false);
      expect(frames.some((frame) => frame.includes(en["report.computing"]))).toBe(false);
      expect(dataRows().map((row) => row.textContent)).toEqual(before);
      expect(reads.mock.calls.length).toBe(computedReads);

      await second.unmount();
    } finally {
      observer?.disconnect();
      await host.stop();
    }
  });

  it("applies a Find echoes scope run since the last visit on the next mount", async () => {
    const host = reportHost();
    try {
      const first = await host.renderPage(REPORT_PAGE_ID);
      await waitForRow(/harbor/);
      await first.unmount();

      await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, {
        id: FIND_ECHOES,
        target: { kind: "chapter", id: "c1" },
      });

      const second = await host.renderPage(REPORT_PAGE_ID);
      await waitFor(() =>
        expect(screen.getByLabelText(en["report.scope"])).toHaveTextContent("Chapter One")
      );
      await waitForRow(/harbor/);
      expect(rowsMatching(/shore/)).toHaveLength(0);

      await second.unmount();
    } finally {
      await host.stop();
    }
  });

  it("recomputes with settings changed while the page was away", async () => {
    const storage = settingsStorage();
    const { host, reads } = countedReportHost(storage);
    try {
      const first = await host.renderPage(REPORT_PAGE_ID);
      await waitForRow(/harbor/);
      const computedReads = reads.mock.calls.length;
      await first.unmount();

      storage.set(ECHOES_SETTINGS_KEY, { ignore: ["harbor"] });

      const second = await host.renderPage(REPORT_PAGE_ID);
      await waitForRow(/shore/);
      await waitFor(() => expect(rowsMatching(/harbor/)).toHaveLength(0));
      expect(reads.mock.calls.length).toBeGreaterThan(computedReads);

      await second.unmount();
    } finally {
      await host.stop();
    }
  });

  it("falls back to the first Book when the remembered Book is gone", async () => {
    const host = createTestHost({
      manifest: echoesManifest(),
      library: { books: BOOKS, chapters: CHAPTERS },
      storage: settingsStorage(),
    });
    activeHost = host;
    const client = createPluginClient(host.port);
    const list = client.library.books.list.bind(client.library.books);
    let calls = 0;
    vi.spyOn(client.library.books, "list").mockImplementation(async () => {
      calls += 1;
      const books = await list();
      return calls >= 2 ? books.filter((book) => book.id !== "b1") : books;
    });
    startEchoes(client, servePluginUi);
    try {
      const first = await host.renderPage(REPORT_PAGE_ID);
      await waitForRow(/harbor/);
      expect(screen.getByLabelText(en["report.book"])).toHaveTextContent("Dune");
      await first.unmount();

      const second = await host.renderPage(REPORT_PAGE_ID);
      await waitFor(() =>
        expect(screen.getByLabelText(en["report.book"])).toHaveTextContent("Emma")
      );
      await waitForRow(/garden/);

      await second.unmount();
    } finally {
      await host.stop();
    }
  });

  it("shows a Book renamed while the page was away under its new title", async () => {
    const host = createTestHost({
      manifest: echoesManifest(),
      library: { books: BOOKS, chapters: CHAPTERS },
      storage: settingsStorage(),
    });
    activeHost = host;
    const client = createPluginClient(host.port);
    const list = client.library.books.list.bind(client.library.books);
    let calls = 0;
    vi.spyOn(client.library.books, "list").mockImplementation(async () => {
      calls += 1;
      const books = await list();
      return calls >= 2
        ? books.map((book) => (book.id === "b1" ? { ...book, title: "Dune Messiah" } : book))
        : books;
    });
    startEchoes(client, servePluginUi);
    try {
      const first = await host.renderPage(REPORT_PAGE_ID);
      await waitForRow(/harbor/);
      await first.unmount();

      const second = await host.renderPage(REPORT_PAGE_ID);
      await waitFor(() =>
        expect(screen.getByLabelText(en["report.book"])).toHaveTextContent("Dune Messiah")
      );
      await second.unmount();
    } finally {
      await host.stop();
    }
  });

  it("draws the page with a determinate bar while the first report computes", async () => {
    const { host, reads, read } = countedReportHost();
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    reads.mockImplementationOnce(async (...args) => {
      await held;
      return read(...args);
    });
    try {
      const page = await host.renderPage(REPORT_PAGE_ID);

      await screen.findByText(en["report.computing"]);
      expect(screen.getByLabelText(en["report.book"])).toBeInTheDocument();
      expect(screen.queryByText(en["report.loading"])).not.toBeInTheDocument();

      release();
      await waitForRow(/harbor/);
      await page.unmount();
    } finally {
      await host.stop();
    }
  });
});
