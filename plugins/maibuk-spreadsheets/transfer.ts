import type { PluginClient } from "@/plugin-sdk";
import { PLUGIN_MESSAGE_MAX_BYTES } from "@/plugin-sdk/protocol";
import type { SheetChart } from "./charts";
import {
  MAX_CSV_BYTES,
  MAX_SHEET_COLUMNS,
  MAX_SHEET_ROWS,
  csvBytes,
  decodeCsv,
  parseCsv,
} from "./csv";
import { type SpreadsheetsKey, format, translate } from "./i18n";
import { RANGE_CHOICE, type SpreadsheetSession } from "./session";

const INSERT_ATTEMPTS = 10;
const INSERT_RETRY_MS = 200;
const READ_CHUNK_BYTES = 1024 * 1024;
const MAX_IMAGE_HTML_CHARS = PLUGIN_MESSAGE_MAX_BYTES - 64 * 1024;

export interface PlaceTarget {
  id: string;
  kind: "chapter" | "note";
  label: string;
}

export async function listPlaceTargets(client: PluginClient): Promise<PlaceTarget[]> {
  const books = await client.library.books.list();
  const titles = new Map(books.map((book) => [book.id, book.title]));
  const label = (title: string, bookId: string | null) => {
    const book = bookId === null ? undefined : titles.get(bookId);
    return (book === undefined ? title : `${book}: ${title}`).slice(0, 200);
  };
  const chapters = await Promise.all(
    books.map(async (book) =>
      (await client.library.chapters.list({ bookId: book.id })).map((chapter) => ({
        id: chapter.id,
        kind: "chapter" as const,
        label: label(chapter.title, book.id),
      }))
    )
  );
  const notes = await client.library.notes.list({});
  return [
    ...chapters.flat(),
    ...notes.map((note) => ({
      id: note.id,
      kind: "note" as const,
      label: label(note.title, note.bookId),
    })),
  ];
}

export function chartName(language: string, charts: readonly SheetChart[], chart: SheetChart) {
  const title = typeof chart.title === "string" ? chart.title.trim() : "";
  if (title !== "") return title;
  return format(translate(language, "insert.unnamedChart"), {
    number: charts.indexOf(chart) + 1,
  });
}

const fileName = (name: string) => name.replace(/[\\/:*?"<>|]+/g, " ").trim();

function dataUri(bytes: Uint8Array): string {
  let binary = "";
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

const escapeAttribute = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

export interface Transfer {
  importCsv(): Promise<void>;
  exportCsv(): Promise<void>;
  savePng(chartId: string): Promise<void>;
  /** choice is "range" or a Chart id. */
  insert(choice: string, target: PlaceTarget): Promise<void>;
  /** Saves the only Chart, or asks which one in the Insert dialog. */
  savePngCommand(): Promise<void>;
}

export function createTransfer(
  client: PluginClient,
  session: SpreadsheetSession,
  getLanguage: () => string
): Transfer {
  const t = (key: SpreadsheetsKey) => translate(getLanguage(), key);
  const notify = (variant: "success" | "error" | "info", message: string) =>
    client.notifications.show({ variant, message }).then(() => {});
  const fail = (key: SpreadsheetsKey) => notify("error", t(key));

  async function readGrant(grant: string, size: number): Promise<Uint8Array> {
    const bytes = new Uint8Array(size);
    let offset = 0;
    while (offset < size) {
      const length = Math.min(READ_CHUNK_BYTES, size - offset);
      const chunk = new Uint8Array(await client.files.read({ grant, offset, length }));
      if (chunk.length === 0) break;
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes.subarray(0, offset);
  }

  async function pngOf(chartId: string): Promise<{ bytes: Uint8Array; name: string }> {
    const charts = session.charts();
    const chart = charts.find((one) => one.id === chartId);
    const bytes = chart ? await session.chartPng(chartId) : null;
    if (!chart || bytes === null) throw new Error("no-image");
    return { bytes, name: chartName(getLanguage(), charts, chart) };
  }

  async function savePng(chartId: string): Promise<void> {
    try {
      const { bytes, name } = await pngOf(chartId);
      await client.files.save({
        name: `${fileName(name)}.png`,
        mimeType: "image/png",
        bytes: bytes,
      });
    } catch {
      await fail("image.failed");
    }
  }

  async function content(choice: string): Promise<string | SpreadsheetsKey> {
    if (choice === RANGE_CHOICE) {
      const table = await session.readRange();
      if (table.status === "ok") return table.html;
      return table.status === "empty" ? "insert.empty" : "insert.tooLarge";
    }
    const { bytes, name } = await pngOf(choice);
    const html = `<img src="${dataUri(bytes)}" alt="${escapeAttribute(name)}">`;
    return html.length > MAX_IMAGE_HTML_CHARS ? "insert.imageTooLarge" : html;
  }

  /** A reopened editor can remount after navigation resolves; "no-target" applied nothing. */
  async function insertWhenReady(html: string) {
    let outcome = await client.editor.insert({ content: { html } });
    for (let attempt = 1; outcome.status === "no-target" && attempt < INSERT_ATTEMPTS; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, INSERT_RETRY_MS));
      outcome = await client.editor.insert({ content: { html } });
    }
    return outcome;
  }

  return {
    async importCsv() {
      try {
        const picked = await client.files.pick({ extensions: ["csv", "tsv", "txt"] });
        if (picked === null || !("grant" in picked)) return;
        const { grant, name, size } = picked;
        let bytes: Uint8Array;
        try {
          if (size > MAX_CSV_BYTES) return await fail("import.tooBig");
          bytes = await readGrant(grant, size);
        } finally {
          await client.files.release({ grant });
        }
        const rows = parseCsv(decodeCsv(bytes));
        if (rows.length === 0) return await fail("import.empty");
        const isTooMany =
          rows.length > MAX_SHEET_ROWS || rows.some((row) => row.length > MAX_SHEET_COLUMNS);
        if (isTooMany) return await fail("import.tooMany");
        const sheetName = name.replace(/\.[^.]*$/, "");
        if (!(await session.importCsv(sheetName, rows))) return await fail("import.failed");
        await notify("success", format(t("import.done"), { file: name }));
      } catch {
        await fail("import.failed");
      }
    },

    async exportCsv() {
      try {
        const { sheet, text } = await session.exportCsv();
        await client.files.save({
          name: `${fileName(`${session.getState().title} - ${sheet}`)}.csv`,
          mimeType: "text/csv",
          bytes: csvBytes(text),
        });
      } catch {
        await fail("export.failed");
      }
    },

    savePng,

    async savePngCommand() {
      const charts = session.charts();
      if (charts.length === 0) return notify("info", t("image.noChart"));
      if (charts.length === 1) return savePng(charts[0].id);
      session.openInsertForm(charts[0].id);
    },

    async insert(choice, target) {
      try {
        const html = await content(choice);
        if (!html.startsWith("<")) return await fail(html as SpreadsheetsKey);
        await client.navigation.openEntity({ entity: { kind: target.kind, id: target.id } });
        const outcome = await insertWhenReady(html);
        if (outcome.status !== "applied") return await fail("insert.failed");
        await notify("success", format(t("insert.done"), { target: target.label }));
      } catch {
        await fail("insert.failed");
      }
    },
  };
}
