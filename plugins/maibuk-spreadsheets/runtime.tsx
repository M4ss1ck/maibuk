import type { ComponentType } from "react";
import {
  PLUGIN_COMMAND_RUN_REQUEST,
  PLUGIN_MIGRATE_DATA_REQUEST,
  type HostRequestHandler,
  type PluginClient,
} from "@/plugin-sdk";
import { format, translate } from "./i18n";
import { SPREADSHEET_PAGE_ID, createSpreadsheetPage } from "./spreadsheet-page";
import { type SpreadsheetSession, createSession } from "./session";
import { type Transfer, createTransfer } from "./transfer";
import {
  OPEN_KEY,
  createSpreadsheetStore,
  migrateData,
  type LoadResult,
  type Spreadsheet,
} from "./spreadsheets";
import { SPREADSHEETS_PAGE_ID, createSpreadsheetsPage } from "./spreadsheets-page";

export { SPREADSHEETS_PAGE_ID, SPREADSHEET_PAGE_ID };

export const OPEN_SPREADSHEETS = "openSpreadsheets";
export const OPEN_SPREADSHEET = "openSpreadsheet";
export const UNDO = "undo";
export const REDO = "redo";
export const INSERT_CHART = "insertChart";
export const IMPORT_CSV = "importCsv";
export const EXPORT_CSV = "exportCsv";
export const INSERT_INTO_CHAPTER = "insertIntoChapter";
export const SAVE_CHART_PNG = "saveChartPng";

export type SpreadsheetsServe = (
  client: Pick<PluginClient, "onHostRequest">,
  options: {
    pages: Record<string, ComponentType>;
    onHostRequest?: HostRequestHandler;
  }
) => void;

export interface SpreadsheetsRuntime {
  readonly currentId: string | null;
  readonly session: SpreadsheetSession | null;
  readonly transfer: Transfer | null;
  openSpreadsheet(id: string): Promise<LoadResult["status"]>;
  reopen(): Promise<void>;
  backToList(): Promise<void>;
  saveOnLeave(left: SpreadsheetSession): Promise<void>;
  removeSpreadsheet(id: string): Promise<void>;
}

export function startSpreadsheets(
  client: PluginClient,
  serve: SpreadsheetsServe
): SpreadsheetsRuntime {
  const store = createSpreadsheetStore(client.storage);
  let session: SpreadsheetSession | null = null;
  let transfer: Transfer | null = null;
  let language = "en";

  function applyLanguage(next: string): void {
    language = next;
    session?.setLanguage(next);
  }

  void client.language
    .get()
    .then((value) => applyLanguage(value.language))
    .catch(() => {});
  void client.on("language.changed", (payload) => applyLanguage(payload.language)).catch(() => {});

  client.onFrame((frame) => session?.attach(frame));

  function begin(doc: Spreadsheet): void {
    session = createSession({ store, doc, language });
    transfer = createTransfer(client, session, () => language);
  }

  function end(): void {
    session = null;
    transfer = null;
  }

  const runtime: SpreadsheetsRuntime = {
    get currentId() {
      return session?.id ?? null;
    },

    get session() {
      return session;
    },

    get transfer() {
      return transfer;
    },

    async openSpreadsheet(id) {
      await session?.save();
      if (session?.hasPending) {
        if (session.id !== id) throw new Error("unsaved");
      } else {
        const result = await store.load(id);
        if (result.status !== "ok") return result.status;
        begin(result.doc);
      }
      await client.storage.set({ key: OPEN_KEY, value: id }).catch(() => {});
      await client.navigation.openPage({ pageId: SPREADSHEET_PAGE_ID });
      return "ok";
    },

    async reopen() {
      const id = await client.storage.get({ key: OPEN_KEY });
      if (session !== null || typeof id !== "string") return;
      const result = await store.load(id);
      if (result.status === "ok" && session === null) begin(result.doc);
    },

    async backToList() {
      await session?.leave();
      if (session?.hasPending) return;
      end();
      await client.storage.delete({ key: OPEN_KEY }).catch(() => {});
      await client.navigation.openPage({ pageId: SPREADSHEETS_PAGE_ID });
    },

    async saveOnLeave(left) {
      await left.save();
      const { save, title } = left.getState();
      if (save !== "failed" || !left.hasPending) return;
      const message = format(translate(language, "editor.leaveFailed"), { title });
      await client.notifications.show({ variant: "error", message }).catch(() => {});
    },

    async removeSpreadsheet(id) {
      await store.remove(id);
      if (session?.id === id) end();
    },
  };

  async function runCommand(params: unknown): Promise<null> {
    const { id } = (params ?? {}) as { id?: unknown };
    if (id === OPEN_SPREADSHEETS) {
      await client.navigation.openPage({ pageId: SPREADSHEETS_PAGE_ID });
    } else if (id === OPEN_SPREADSHEET) {
      await client.navigation.openPage({ pageId: SPREADSHEET_PAGE_ID });
    } else if (id === UNDO || id === REDO) {
      session?.run(id);
    } else if (id === INSERT_CHART) {
      void session?.insertChart();
    } else if (id === IMPORT_CSV) {
      void transfer?.importCsv();
    } else if (id === EXPORT_CSV) {
      void transfer?.exportCsv();
    } else if (id === INSERT_INTO_CHAPTER) {
      session?.openInsertForm("range");
    } else if (id === SAVE_CHART_PNG) {
      void transfer?.savePngCommand();
    }
    return null;
  }

  serve(client, {
    pages: {
      [SPREADSHEETS_PAGE_ID]: createSpreadsheetsPage({
        client,
        store,
        openSpreadsheet: runtime.openSpreadsheet,
        removeSpreadsheet: runtime.removeSpreadsheet,
      }),
      [SPREADSHEET_PAGE_ID]: createSpreadsheetPage({ client, runtime }),
    },
    onHostRequest: async (method, params) => {
      if (method === "health.check") return "pong";
      if (method === PLUGIN_COMMAND_RUN_REQUEST) return runCommand(params);
      if (method === PLUGIN_MIGRATE_DATA_REQUEST) {
        await migrateData(client.storage, (params as { from: number }).from);
        return null;
      }
      throw new Error(`No handler for ${method}`);
    },
  });

  return runtime;
}
