import type { ComponentType } from "react";
import {
  PLUGIN_COMMAND_RUN_REQUEST,
  PLUGIN_MIGRATE_DATA_REQUEST,
  type HostRequestHandler,
  type PluginClient,
} from "@/plugin-sdk";
import { SPREADSHEET_PAGE_ID, createSpreadsheetPage } from "./spreadsheet-page";
import { createSpreadsheetStore, migrateData, type LoadResult } from "./spreadsheets";
import { SPREADSHEETS_PAGE_ID, createSpreadsheetsPage } from "./spreadsheets-page";

export { SPREADSHEETS_PAGE_ID, SPREADSHEET_PAGE_ID };

export const OPEN_SPREADSHEETS = "openSpreadsheets";
export const OPEN_SPREADSHEET = "openSpreadsheet";

export type SpreadsheetsServe = (
  client: Pick<PluginClient, "onHostRequest">,
  options: {
    pages: Record<string, ComponentType>;
    onHostRequest?: HostRequestHandler;
  }
) => void;

export interface SpreadsheetsRuntime {
  currentId: string | null;
  openSpreadsheet(id: string): Promise<LoadResult["status"]>;
  backToList(): Promise<void>;
}

export function startSpreadsheets(
  client: PluginClient,
  serve: SpreadsheetsServe
): SpreadsheetsRuntime {
  const store = createSpreadsheetStore(client.storage);

  const runtime: SpreadsheetsRuntime = {
    currentId: null,

    async openSpreadsheet(id) {
      const { status } = await store.load(id);
      if (status !== "ok") return status;
      runtime.currentId = id;
      await client.navigation.openPage({ pageId: SPREADSHEET_PAGE_ID });
      return status;
    },

    async backToList() {
      runtime.currentId = null;
      await client.navigation.openPage({ pageId: SPREADSHEETS_PAGE_ID });
    },
  };

  async function runCommand(params: unknown): Promise<null> {
    const { id } = (params ?? {}) as { id?: unknown };
    if (id === OPEN_SPREADSHEETS) {
      await client.navigation.openPage({ pageId: SPREADSHEETS_PAGE_ID });
    } else if (id === OPEN_SPREADSHEET) {
      await client.navigation.openPage({ pageId: SPREADSHEET_PAGE_ID });
    }
    return null;
  }

  serve(client, {
    pages: {
      [SPREADSHEETS_PAGE_ID]: createSpreadsheetsPage({
        client,
        store,
        openSpreadsheet: runtime.openSpreadsheet,
      }),
      [SPREADSHEET_PAGE_ID]: createSpreadsheetPage({ client, store, runtime }),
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
