import { readFileSync } from "node:fs";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parsePluginManifest } from "@/features/plugins/manifest-validate";
import { createTestHost } from "@/features/plugins/test-kit";
import type { TestHost } from "@/features/plugins/types";
import { PLUGIN_COMMAND_RUN_REQUEST, createPluginClient } from "@/plugin-sdk";
import { servePluginUi } from "@/plugin-sdk/ui-serve";
import en from "./locales/runtime/en.json";
import type { Chart } from "./charts";
import { format } from "./i18n";
import {
  EXPORT_CSV,
  INSERT_CHART,
  REDO,
  SPREADSHEETS_PAGE_ID,
  SPREADSHEET_PAGE_ID,
  UNDO,
  startSpreadsheets,
} from "./runtime";
import { SPREADSHEET_FRAME_SRC } from "./spreadsheet-page";
import { INDEX_KEY, OPEN_KEY, documentKey, type SpreadsheetIndexEntry } from "./spreadsheets";

type User = ReturnType<typeof userEvent.setup>;

const hosts: TestHost[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const host of hosts.splice(0)) await host.stop();
});

const LIBRARY = {
  books: [{ id: "b1", title: "Saga" }],
  chapters: [{ id: "c1", bookId: "b1", title: "Chapter One" }],
  notes: [],
};

function hostFor(storage: Map<string, unknown>) {
  const parsed = parsePluginManifest(readFileSync(join(__dirname, "manifest.json"), "utf8"), {
    builtIn: true,
  });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems));
  const host = createTestHost({
    manifest: parsed.manifest,
    library: LIBRARY as never,
    storage,
    language: "en",
  });
  hosts.push(host);
  const client = createPluginClient(host.port);
  const insert = vi.spyOn(client.editor, "insert").mockResolvedValue({ status: "applied" });
  const save = vi.spyOn(client.files, "save").mockResolvedValue({ status: "saved" });
  const runtime = startSpreadsheets(client, servePluginUi);
  return { host, runtime, insert, save };
}

function seeded(title = "Stats"): Map<string, unknown> {
  const row = { id: "s1", title, createdAt: 1, updatedAt: 1 };
  return new Map<string, unknown>([
    [INDEX_KEY, [row]],
    [documentKey("s1"), { ...row, charts: [], ext: { ironcalc: null } }],
  ]);
}

function titles(storage: Map<string, unknown>): string[] {
  return ((storage.get(INDEX_KEY) ?? []) as SpreadsheetIndexEntry[]).map((row) => row.title);
}

async function tabTo(user: User, element: HTMLElement): Promise<void> {
  for (let i = 0; i < 30 && document.activeElement !== element; i++) await user.tab();
  expect(element).toHaveFocus();
}

async function press(user: User, element: HTMLElement): Promise<void> {
  await tabTo(user, element);
  await user.keyboard("{Enter}");
}

async function chooseAction(user: User, title: string, action: string): Promise<void> {
  const trigger = await screen.findByRole("button", {
    name: format(en["list.actions"], { title }),
  });
  await press(user, trigger);
  await press(user, await screen.findByRole("button", { name: action }));
}

describe("Spreadsheets page", () => {
  it("creates a Spreadsheet by keyboard alone and opens it", async () => {
    const storage = new Map<string, unknown>();
    const { host, runtime } = hostFor(storage);
    const list = await host.renderPage(SPREADSHEETS_PAGE_ID);
    await screen.findByText(en["list.emptyTitle"]);
    const user = userEvent.setup({ delay: null });

    await press(user, screen.getByRole("button", { name: en["list.new"] }));
    const dialog = await screen.findByRole("dialog", { name: en["create.title"] });
    expect(await within(dialog).findByRole("textbox", { name: en["create.name"] })).toHaveFocus();
    await user.keyboard("Levels");
    await press(user, await within(dialog).findByRole("button", { name: en["create.submit"] }));
    await waitFor(() => expect(titles(storage)).toEqual(["Levels"]));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await press(user, await screen.findByRole("button", { name: /Levels.*Edited/ }));
    await waitFor(() =>
      expect(host.pageNavigations).toEqual([
        expect.objectContaining({ pageId: SPREADSHEET_PAGE_ID }),
      ])
    );
    expect(runtime.currentId).not.toBeNull();
    await list.unmount();

    const editor = await host.renderPage(SPREADSHEET_PAGE_ID);
    expect(await screen.findByRole("textbox", { name: en["editor.name"] })).toHaveValue("Levels");
    await press(user, screen.getByRole("button", { name: en["editor.back"] }));
    await waitFor(() => expect(runtime.currentId).toBeNull());
    await editor.unmount();
  });

  it("keeps the dialog open with an error when the title is empty", async () => {
    const storage = new Map<string, unknown>();
    const { host } = hostFor(storage);
    const page = await host.renderPage(SPREADSHEETS_PAGE_ID);
    const user = userEvent.setup({ delay: null });

    await press(user, await screen.findByRole("button", { name: en["list.new"] }));
    const dialog = await screen.findByRole("dialog");
    await press(user, await within(dialog).findByRole("button", { name: en["create.submit"] }));
    await within(dialog).findByText(en["dialog.emptyName"]);
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(storage.has(INDEX_KEY)).toBe(false);
    await page.unmount();
  });

  it("renames, duplicates, and deletes by keyboard alone", async () => {
    const storage = seeded();
    const { host } = hostFor(storage);
    const page = await host.renderPage(SPREADSHEETS_PAGE_ID);
    const user = userEvent.setup({ delay: null });

    await chooseAction(user, "Stats", en["list.rename"]);
    await screen.findByRole("dialog", { name: en["rename.title"] });
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: format(en["list.actions"], { title: "Stats" }) })
      ).toHaveFocus()
    );

    await chooseAction(user, "Stats", en["list.rename"]);
    const dialog = await screen.findByRole("dialog", { name: en["rename.title"] });
    const field = await within(dialog).findByRole("textbox", { name: en["create.name"] });
    await waitFor(() => expect(field).toHaveFocus());
    await user.keyboard("{Control>}a{/Control}Currencies");
    await press(user, await within(dialog).findByRole("button", { name: en["rename.submit"] }));
    await waitFor(() => expect(titles(storage)).toEqual(["Currencies"]));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await chooseAction(user, "Currencies", en["list.duplicate"]);
    await waitFor(() => expect(titles(storage)).toContain("Currencies (copy)"));

    await chooseAction(user, "Currencies (copy)", en["list.delete"]);
    const confirm = await screen.findByRole("alertdialog");
    await press(user, await within(confirm).findByRole("button", { name: en["delete.confirm"] }));
    await waitFor(() => expect(titles(storage)).toEqual(["Currencies"]));
    await page.unmount();
  });

  it("says a damaged Spreadsheet cannot be opened and leaves it as it is", async () => {
    const storage = seeded();
    storage.set(documentKey("s1"), { id: "s1" });
    const { host } = hostFor(storage);
    const page = await host.renderPage(SPREADSHEETS_PAGE_ID);
    const user = userEvent.setup({ delay: null });

    await press(user, await screen.findByRole("button", { name: /Stats.*Edited/ }));

    await screen.findByText(en["list.damaged"]);
    expect(host.pageNavigations).toEqual([]);
    expect(storage.get(documentKey("s1"))).toEqual({ id: "s1" });
    await page.unmount();
  });

  it("shows a load error instead of an empty list", async () => {
    const { host } = hostFor(new Map<string, unknown>([[INDEX_KEY, "broken"]]));
    const page = await host.renderPage(SPREADSHEETS_PAGE_ID);

    await screen.findByText(en["list.loadFailed"]);
    expect(screen.queryByText(en["list.emptyTitle"])).toBeNull();
    await page.unmount();
  });
});

describe("Spreadsheet page", () => {
  const edit = { kind: "changed", id: "s1", bytes: new Uint8Array([7]), charts: [] };

  async function openEditor(storage: Map<string, unknown>) {
    const { host, runtime } = hostFor(storage);
    await runtime.openSpreadsheet("s1");
    const page = await host.renderPage(SPREADSHEET_PAGE_ID);
    const frame = host.mountFrame(SPREADSHEET_FRAME_SRC);
    frame.send({ kind: "ready" });
    await waitFor(() =>
      expect(frame.messages).toContainEqual(expect.objectContaining({ kind: "load", id: "s1" }))
    );
    return { host, runtime, page, frame, user: userEvent.setup({ delay: null }) };
  }

  function savedChunks(storage: Map<string, unknown>): string[] {
    return [...storage.keys()].filter((key) => key.startsWith(`${documentKey("s1")}:`));
  }

  it("renames in place by keyboard, and keeps the title when it is empty", async () => {
    const storage = seeded();
    const { user, page } = await openEditor(storage);
    const field = await screen.findByRole("textbox", { name: en["editor.name"] });
    await tabTo(user, field);
    await user.keyboard("{Control>}a{/Control}Currencies{Enter}");
    await waitFor(() => expect(titles(storage)).toEqual(["Currencies"]));

    const steadyUser = userEvent.setup({ delay: 20 });
    await steadyUser.keyboard("{Control>}a{/Control}{Backspace}{Enter}");
    await waitFor(() => expect(field).toHaveValue("Currencies"));
    expect(titles(storage)).toEqual(["Currencies"]);
    await page.unmount();
  });

  it("saves a waiting edit when the page closes", async () => {
    const storage = seeded();
    const { page, frame } = await openEditor(storage);
    frame.send(edit);
    await screen.findByText(en["editor.saving"]);
    await page.unmount();
    await waitFor(() => expect(savedChunks(storage)).toHaveLength(1), { timeout: 400 });
  });

  it("says a save failed, keeps the edit, and saves it on a retry", async () => {
    const storage = seeded();
    const { host, page, frame, user } = await openEditor(storage);
    const write = storage.set.bind(storage);
    storage.set = () => {
      throw new Error("full");
    };
    const pagesOpened = host.pageNavigations.length;
    frame.send(edit);
    await screen.findByText(en["editor.saveFailed"], {}, { timeout: 3000 });

    storage.set = write;
    await press(user, screen.getByRole("button", { name: en["editor.retry"] }));
    await screen.findByText(en["editor.saved"]);
    expect(savedChunks(storage)).toHaveLength(1);
    expect(host.pageNavigations).toHaveLength(pagesOpened);
    await page.unmount();
  });

  it("shows an error notification when the save on leaving the page fails", async () => {
    const storage = seeded();
    const { host, page, frame } = await openEditor(storage);
    storage.set = () => {
      throw new Error("full");
    };
    frame.send(edit);
    await screen.findByText(en["editor.saving"]);
    await page.unmount();
    await waitFor(() =>
      expect(host.notifications).toContainEqual({
        variant: "error",
        message: format(en["editor.leaveFailed"], { title: "Stats" }),
      })
    );
  });

  it("says the Spreadsheet was deleted and goes to the list by keyboard", async () => {
    const storage = seeded();
    const { host, runtime, page, frame, user } = await openEditor(storage);
    storage.delete(documentKey("s1"));
    storage.set(INDEX_KEY, []);
    frame.send(edit);
    await screen.findByText(en["editor.deleted"], {}, { timeout: 3000 });
    expect(screen.queryByText(en["editor.saved"])).toBeNull();

    await press(
      user,
      screen.getAllByRole("button", { name: en["editor.back"] }).at(-1) as HTMLElement
    );
    await waitFor(() =>
      expect(host.pageNavigations.at(-1)).toMatchObject({ pageId: SPREADSHEETS_PAGE_ID })
    );
    expect(runtime.currentId).toBeNull();
    expect(savedChunks(storage)).toEqual([]);
    await page.unmount();
  });

  it("runs undo and redo as Commands on the Frame, once each", async () => {
    const { host, page, frame } = await openEditor(seeded());
    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: UNDO });
    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: REDO });
    await waitFor(() =>
      expect(frame.messages.slice(-2)).toEqual([
        { kind: "command", command: "undo" },
        { kind: "command", command: "redo" },
      ])
    );
    await page.unmount();
  });

  it("says a document the engine cannot read is damaged and leaves it as it is", async () => {
    const storage = seeded();
    const before = structuredClone(storage.get(documentKey("s1")));
    const { page, frame } = await openEditor(storage);
    frame.send({ kind: "failed", id: "s1", reason: "unreadable" });
    await screen.findByText(en["editor.unreadable"]);
    frame.send(edit);
    await page.unmount();
    expect(storage.get(documentKey("s1"))).toEqual(before);
    expect(savedChunks(storage)).toEqual([]);
  });

  it("offers the list when no Spreadsheet is open", async () => {
    const { host } = hostFor(seeded());
    const page = await host.renderPage(SPREADSHEET_PAGE_ID);
    await screen.findByText(en["editor.none"]);
    await press(
      userEvent.setup({ delay: null }),
      screen.getByRole("button", { name: en["editor.back"] })
    );
    await waitFor(() =>
      expect(host.pageNavigations.at(-1)).toMatchObject({ pageId: SPREADSHEETS_PAGE_ID })
    );
    await page.unmount();
  });

  const draft = {
    id: "c1",
    sheetId: 1,
    range: { sheetId: 1, r1: 1, c1: 1, r2: 3, c2: 2 },
    type: "line",
    title: "",
    x: 0,
    y: 0,
    w: 300,
    h: 200,
    headerRow: true,
    headerColumn: true,
    orientation: "columns",
    horizontal: false,
    stacked: false,
    thresholds: [],
  };
  const view = {
    kind: "view",
    id: "s1",
    sheet: "Sheet1",
    sheets: [{ id: 1, name: "Sheet1" }],
    selection: "A1",
    canUndo: false,
    canRedo: false,
  };
  const sent = (frame: { messages: unknown[] }, kind: string) =>
    (frame.messages as { kind: string; requestId: string; chart: Chart }[]).filter(
      (message) => message.kind === kind
    );

  async function openChartForm() {
    vi.spyOn(crypto, "randomUUID").mockImplementation(() => {
      throw new TypeError("crypto.randomUUID is not a function");
    });
    const editor = await openEditor(seeded());
    editor.frame.send(view);
    const button = screen.getByRole("button", { name: en["editor.chart"] });
    await waitFor(() => expect(button).toBeEnabled());
    await press(editor.user, button);
    await waitFor(() => expect(sent(editor.frame, "suggest-chart")).toHaveLength(1));
    const { requestId } = sent(editor.frame, "suggest-chart")[0];
    editor.frame.send({ kind: "suggest-chart", id: "s1", requestId, chart: draft });
    const dialog = await screen.findByRole("dialog", { name: en["chartForm.insertTitle"] });
    const field = (name: string) => within(dialog).findByRole("textbox", { name });
    return { ...editor, button, dialog, field };
  }

  it("adds a Chart with a Threshold by keyboard, only on confirm", async () => {
    const { user, frame, button, dialog, field, page } = await openChartForm();
    const range = await field(en["chartForm.range"]);
    expect(range).toHaveValue("A1:B3");
    await press(
      user,
      await within(dialog).findByRole("button", { name: en["chartForm.addThreshold"] })
    );
    const label = await field(format(en["chartForm.label"], { number: 1 }));
    await waitFor(() => expect(label).toHaveFocus());
    await user.keyboard("Max");
    await user.tab();
    await user.keyboard("2.5");
    expect(sent(frame, "chart-put")).toHaveLength(0);

    await press(user, await within(dialog).findByRole("button", { name: en["chartForm.add"] }));
    await waitFor(() => expect(sent(frame, "chart-put")).toHaveLength(1));
    expect(sent(frame, "chart-put")[0].chart).toMatchObject({
      range: draft.range,
      thresholds: [{ label: "Max", value: 2.5 }],
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(button).toHaveFocus());
    await page.unmount();
  });

  it("shows errors and moves focus to the first bad field", async () => {
    const { user, frame, dialog, field, page } = await openChartForm();
    const range = await field(en["chartForm.range"]);
    await tabTo(user, range);
    await user.keyboard("{Control>}a{/Control}nope");
    await user.tab();
    await within(dialog).findByText(en["chartForm.rangeInvalid"]);

    await press(user, await within(dialog).findByRole("button", { name: en["chartForm.add"] }));
    await waitFor(async () => expect(await field(en["chartForm.range"])).toHaveFocus());
    expect(sent(frame, "chart-put")).toHaveLength(0);

    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await page.unmount();
  });

  it("explains a deleted range and deletes the Chart from the edit form", async () => {
    const storage = seeded();
    const stored = storage.get(documentKey("s1")) as { charts: unknown[] };
    stored.charts = [{ ...draft, range: null }];
    const { user, frame, page } = await openEditor(storage);
    frame.send(view);
    frame.send({ kind: "chart-edit", id: "s1", chartId: "c1" });
    const dialog = await screen.findByRole("dialog", { name: en["chartForm.editTitle"] });
    await within(dialog).findByText(en["chartForm.rangeDeleted"]);
    expect(await within(dialog).findByRole("textbox", { name: en["chartForm.range"] })).toHaveValue(
      ""
    );
    await press(user, await within(dialog).findByRole("button", { name: en["chartForm.delete"] }));
    await waitFor(() =>
      expect(frame.messages).toContainEqual({ kind: "chart-remove", chartId: "c1" })
    );
    await page.unmount();
  });

  it("opens the form from the Insert chart Command", async () => {
    const { host, frame, page } = await openEditor(seeded());
    frame.send(view);
    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: INSERT_CHART });
    await waitFor(() => expect(sent(frame, "suggest-chart")).toHaveLength(1));
    await page.unmount();
  });
});

describe("CSV, PNG and inserting", () => {
  const CHART = {
    id: "c9",
    sheetId: 1,
    range: { sheetId: 1, r1: 1, c1: 1, r2: 3, c2: 2 },
    type: "line",
    title: "Levels",
    x: 0,
    y: 0,
    w: 300,
    h: 200,
    orientation: "columns",
    headerRow: true,
    headerColumn: true,
    horizontal: false,
    stacked: false,
    thresholds: [],
  };

  async function openEditor(storage = seeded()) {
    const { host, runtime, insert, save } = hostFor(storage);
    await runtime.openSpreadsheet("s1");
    const page = await host.renderPage(SPREADSHEET_PAGE_ID);
    const frame = host.mountFrame(SPREADSHEET_FRAME_SRC);
    frame.send({ kind: "ready" });
    frame.send({
      kind: "view",
      id: "s1",
      sheet: "Sheet1",
      sheets: [{ id: 1, name: "Sheet1" }],
      selection: "A1:B3",
      canUndo: false,
      canRedo: false,
    });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: en["editor.insert"] })).toBeEnabled()
    );
    return { host, insert, save, page, frame, user: userEvent.setup({ delay: null }) };
  }

  type Frame = Awaited<ReturnType<typeof openEditor>>["frame"];

  async function answer(frame: Frame, kind: string, reply: Record<string, unknown>) {
    const find = () =>
      frame.messages.find((message) => (message as { kind: string }).kind === kind);
    await waitFor(() => expect(find()).toBeDefined());
    const { requestId } = find() as { requestId: string };
    frame.send({ kind, id: "s1", requestId, ...reply });
  }

  const withChart = () => {
    const storage = seeded();
    const doc = storage.get(documentKey("s1")) as Record<string, unknown>;
    storage.set(documentKey("s1"), { ...doc, charts: [CHART] });
    return storage;
  };

  const bytes = (text: string) => new TextEncoder().encode(text);

  it("imports a CSV file by keyboard into a Sheet named after it", async () => {
    const { host, page, frame, user } = await openEditor();
    host.files.queuePick({ name: "levels.csv", bytes: bytes("Id;HP\r\n007;=A1\r\n") });
    await press(user, screen.getByRole("button", { name: en["editor.import"] }));
    await answer(frame, "import-csv", { imported: true });

    expect(frame.messages).toContainEqual(
      expect.objectContaining({
        kind: "import-csv",
        name: "levels",
        rows: [
          ["Id", "HP"],
          ["007", "=A1"],
        ],
        decimal: ",",
      })
    );
    await waitFor(() =>
      expect(host.notifications).toContainEqual({
        variant: "success",
        message: format(en["import.done"], { file: "levels.csv" }),
      })
    );
    await page.unmount();
  });

  it("refuses a CSV file over 5 MB", async () => {
    const { host, page, frame, user } = await openEditor();
    host.files.queuePick({ name: "big.csv", bytes: new Uint8Array(5 * 1024 * 1024 + 1) });
    await press(user, screen.getByRole("button", { name: en["editor.import"] }));
    await waitFor(() =>
      expect(host.notifications).toContainEqual({ variant: "error", message: en["import.tooBig"] })
    );
    expect(frame.messages).not.toContainEqual(expect.objectContaining({ kind: "import-csv" }));
    await page.unmount();
  });

  it("exports the current Sheet as CSV with a BOM from the Command", async () => {
    const { host, save, page, frame } = await openEditor();
    await host.broker.request(PLUGIN_COMMAND_RUN_REQUEST, { id: EXPORT_CSV });
    await answer(frame, "export-csv", { sheet: "Sheet1", text: "=1,a\r\n" });
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const [sent] = save.mock.calls[0];
    expect([sent.name, sent.mimeType]).toEqual(["Stats - Sheet1.csv", "text/csv"]);
    expect([...(sent.bytes as Uint8Array)]).toEqual([0xef, 0xbb, 0xbf, ...bytes("=1,a\r\n")]);
    await page.unmount();
  });

  async function openInsert(user: User) {
    await press(user, screen.getByRole("button", { name: en["editor.insert"] }));
    const dialog = await screen.findByRole("dialog", { name: en["insert.title"] });
    await within(dialog).findByLabelText(en["insert.target"]);
    return dialog;
  }

  async function submit(user: User, dialog: HTMLElement) {
    await press(user, await within(dialog).findByRole("button", { name: en["insert.submit"] }));
  }

  it("inserts the selected cells into a Chapter by keyboard", async () => {
    const { host, insert, page, frame, user } = await openEditor();
    await submit(user, await openInsert(user));
    await answer(frame, "read-range", { table: { status: "ok", html: "<table></table>" } });

    await waitFor(() =>
      expect(insert).toHaveBeenCalledWith({ content: { html: "<table></table>" } })
    );
    expect(host.navigations).toEqual([{ entity: { kind: "chapter", id: "c1" } }]);
    await waitFor(() =>
      expect(host.notifications).toContainEqual(expect.objectContaining({ variant: "success" }))
    );
    await page.unmount();
  });

  it("inserts once when the reopened editor is not ready at first", async () => {
    const { host, insert, page, frame, user } = await openEditor();
    insert.mockResolvedValueOnce({ status: "no-target" });
    await submit(user, await openInsert(user));
    await answer(frame, "read-range", { table: { status: "ok", html: "<table></table>" } });
    await waitFor(() =>
      expect(host.notifications).toContainEqual(expect.objectContaining({ variant: "success" }))
    );
    expect(insert).toHaveBeenCalledTimes(2);
    await page.unmount();
  });

  it("says a table is too large and leaves the Spreadsheet on screen", async () => {
    const { host, insert, page, frame, user } = await openEditor();
    await submit(user, await openInsert(user));
    await answer(frame, "read-range", { table: { status: "too-large" } });
    await waitFor(() =>
      expect(host.notifications).toContainEqual({
        variant: "error",
        message: en["insert.tooLarge"],
      })
    );
    expect(host.navigations).toEqual([]);
    expect(insert).not.toHaveBeenCalled();
    await page.unmount();
  });

  it("inserts a Chart picked by title as a PNG image", async () => {
    const { insert, page, frame, user } = await openEditor(withChart());
    const dialog = await openInsert(user);
    const what = await within(dialog).findByLabelText(en["insert.what"]);
    await tabTo(user, what);
    await user.keyboard("{Enter}");
    await screen.findByRole("listbox");
    await user.keyboard("{End}{Enter}");
    await submit(user, dialog);
    await answer(frame, "chart-png", { bytes: new Uint8Array([1, 2, 3]) });
    await waitFor(() =>
      expect(insert).toHaveBeenCalledWith({
        content: { html: '<img src="data:image/png;base64,AQID" alt="Levels">' },
      })
    );
    await page.unmount();
  });

  it("saves a Chart as PNG from the Edit chart form", async () => {
    const { save, page, frame, user } = await openEditor(withChart());
    frame.send({ kind: "chart-edit", id: "s1", chartId: "c9" });
    const dialog = await screen.findByRole("dialog", { name: en["chartForm.editTitle"] });
    await press(user, await within(dialog).findByRole("button", { name: en["insert.savePng"] }));
    await answer(frame, "chart-png", { bytes: new Uint8Array([1, 2, 3]) });
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        name: "Levels.png",
        mimeType: "image/png",
        bytes: expect.anything(),
      })
    );
    await page.unmount();
  });
});

describe("coming back after the Worker stopped", () => {
  async function openedThenRestarted(storage: Map<string, unknown>) {
    const first = hostFor(storage);
    await first.runtime.openSpreadsheet("s1");
    return hostFor(storage);
  }

  it("reopens the Spreadsheet that was open", async () => {
    const storage = seeded();
    const { host, runtime } = await openedThenRestarted(storage);
    const page = await host.renderPage(SPREADSHEET_PAGE_ID);
    expect(await screen.findByRole("textbox", { name: en["editor.name"] })).toHaveValue("Stats");
    expect(runtime.currentId).toBe("s1");
    await page.unmount();
  });

  it("forgets it after Back to the list", async () => {
    const storage = seeded();
    const { host, runtime } = hostFor(storage);
    await runtime.openSpreadsheet("s1");
    await runtime.backToList();
    expect(storage.has(OPEN_KEY)).toBe(false);
    const page = await host.renderPage(SPREADSHEET_PAGE_ID);
    await screen.findByText(en["editor.none"]);
    await page.unmount();
  });

  it("forgets it when it is deleted", async () => {
    const storage = seeded();
    const { host, runtime } = hostFor(storage);
    await runtime.openSpreadsheet("s1");
    const page = await host.renderPage(SPREADSHEETS_PAGE_ID);
    const user = userEvent.setup({ delay: null });
    await chooseAction(user, "Stats", en["list.delete"]);
    const confirm = await screen.findByRole("alertdialog");
    await press(user, await within(confirm).findByRole("button", { name: en["delete.confirm"] }));
    await waitFor(() => expect(storage.has(OPEN_KEY)).toBe(false));
    await waitFor(() => expect(runtime.currentId).toBeNull());
    await page.unmount();
  });

  it.each([
    ["missing", undefined],
    ["damaged", { id: "s1" }],
  ])("offers the list when the remembered Spreadsheet is %s", async (_, envelope) => {
    const storage = seeded();
    storage.set(OPEN_KEY, "s1");
    if (envelope === undefined) storage.delete(documentKey("s1"));
    else storage.set(documentKey("s1"), envelope);
    const { host } = hostFor(storage);
    const page = await host.renderPage(SPREADSHEET_PAGE_ID);
    const back = await screen.findByRole("button", { name: en["editor.back"] });
    expect(screen.getByText(en["editor.none"])).toBeInTheDocument();
    const user = userEvent.setup({ delay: null });
    await press(user, back);
    await waitFor(() => expect(host.pageNavigations).not.toHaveLength(0));
    await page.unmount();
  });
});
