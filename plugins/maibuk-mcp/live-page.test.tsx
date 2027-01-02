import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import "@/i18n";
import { useDataTableViewStore } from "@/features/data-table";
import { createTestHost } from "@/features/plugins/test-kit";
import { createPluginClient } from "@/plugin-sdk";
import { servePluginUi } from "@/plugin-sdk/ui-serve";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";
import { ACTIVITY_LIMIT, recordActivity } from "./activity";
import { RELATIVE_TICK_MS } from "./connections-panel";
import en from "./locales/runtime/en.json";
import es from "./locales/runtime/es.json";
import { CONNECT_PAGE_ID } from "./page";
import { CONNECTION_IDLE_MS, startMcp } from "./plugin";
import {
  makeNote,
  mcpManifest,
  mcpRequest,
  modernHeaders,
  modernParams,
  tabTo,
  waitForStoredKey,
} from "./test-support";

const PORT = 51_790;

const START = Date.UTC(2026, 9, 20, 9, 0, 0);

function liveLibrary() {
  const books = [
    {
      id: "bookalpha1",
      title: "The Book",
      subtitle: null,
      authorName: "Author",
      genre: null,
      language: "en",
      wordCount: 100,
      targetWordCount: null,
      status: "draft" as const,
      updatedAt: 1000,
    },
  ];
  const chapters = [
    {
      id: "chapteralpha",
      bookId: "bookalpha1",
      title: "Chapter One",
      order: 1,
      parentId: null,
      chapterType: "chapter" as const,
      wordCount: 10,
      status: "draft" as const,
      updatedAt: Date.UTC(2026, 0, 1),
      content: { html: "<p>Alpha body.</p>", text: "Alpha body." },
    },
  ];
  const notes = [makeNote("notealpha1", "bookalpha1", "The Note")];
  return { books, chapters, notes } as any;
}

function pageHost(options: { language?: string; library?: unknown } = {}) {
  const storage = new Map<string, unknown>();
  const host = createTestHost({
    manifest: mcpManifest(),
    storage,
    ...(options.language === undefined ? {} : { language: options.language }),
    ...(options.library === undefined ? {} : { library: options.library as any }),
  });
  host.setEndpointAddress(PORT);
  startMcp(createPluginClient(host.port), servePluginUi);
  return { host, storage };
}

function initializeFrom(name: string, id: unknown = 1) {
  return {
    jsonrpc: "2.0",
    id,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name, version: "0.0.0" },
    },
  };
}

function toolsListBody(id: unknown = 1) {
  return { jsonrpc: "2.0", id, method: "tools/list", params: {} };
}

function toolsCall(name: string, args: unknown, id: unknown = 2) {
  return {
    jsonrpc: "2.0",
    id,
    method: "tools/call",
    params: { name: "call_tool", arguments: { name, input: args } },
  };
}

function freezeClock(at: number): void {
  vi.useFakeTimers({
    now: at,
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
  });
}

function relativeLabel(value: number, unit: Intl.RelativeTimeFormatUnit): string {
  return new Intl.RelativeTimeFormat("en", { numeric: "auto" }).format(value, unit);
}

async function untilVisible(check: () => void): Promise<void> {
  // time-budget: the Remote UI mount paints slower than vi.waitFor's one-second default.
  await vi.waitFor(check, { timeout: 5_000 });
}

function bodyRows(grid: HTMLElement): HTMLElement[] {
  return within(grid)
    .getAllByRole("row")
    .filter((row) => within(row).queryAllByRole("gridcell").length > 0);
}

function activityGrid(): HTMLElement {
  return screen.getByRole("grid", { name: en.activityLabel });
}

async function tabToActivityGrid(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    await user.tab();
    const active = document.activeElement;
    if (
      active instanceof Element &&
      active.closest('[role="grid"]')?.getAttribute("aria-label") === en.activityLabel
    ) {
      return;
    }
  }
  throw new Error("Tab never reached the activity data table");
}

describe("MCP Server live page", () => {
  let restoreVirtualizer = () => {};

  beforeAll(() => {
    restoreVirtualizer = mockVirtualizer({ rowHeight: 44, height: 24_000, width: 1_200 });
  });

  afterAll(() => {
    restoreVirtualizer();
  });

  afterEach(() => {
    vi.useRealTimers();
    useDataTableViewStore.setState({ views: {} });
  });

  it("shows a named Agent while its Connection is live and none after the idle timeout", async () => {
    const { host, storage } = pageHost({ library: liveLibrary() });
    try {
      const key = await waitForStoredKey(storage);
      const page = await host.renderPage(CONNECT_PAGE_ID);

      await screen.findByText(en.noConnections);
      expect(screen.getByText(en.connectionsEmpty)).toBeInTheDocument();

      freezeClock(START);
      await mcpRequest(host, key, initializeFrom("Claude Code"));

      await untilVisible(() => {
        const connections = screen.getByRole("table", { name: en.connectionsLabel });
        expect(within(connections).getByText("Claude Code")).toBeInTheDocument();
        expect(screen.getByText(en.connectedOne)).toBeInTheDocument();
      });
      expect(screen.queryByText(en.connectionsEmpty)).toBeNull();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(CONNECTION_IDLE_MS + 1_000);
      });
      await untilVisible(() => {
        expect(screen.queryByRole("table", { name: en.connectionsLabel })).toBeNull();
        expect(screen.getByText(en.noConnections)).toBeInTheDocument();
      });
      expect(screen.getByText(en.connectionsEmpty)).toBeInTheDocument();

      vi.useRealTimers();
      await page.unmount();
    } finally {
      vi.useRealTimers();
      await host.stop();
    }
  });

  it("repaints the last-activity duration while the panel stays mounted", async () => {
    const { host, storage } = pageHost({ library: liveLibrary() });
    try {
      const key = await waitForStoredKey(storage);
      freezeClock(START);
      const page = await host.renderPage(CONNECT_PAGE_ID);
      await mcpRequest(host, key, initializeFrom("Claude Code"));

      await untilVisible(() => {
        const connections = screen.getByRole("table", { name: en.connectionsLabel });
        expect(within(connections).getByText(relativeLabel(0, "second"))).toBeInTheDocument();
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(RELATIVE_TICK_MS * 2);
      });
      await untilVisible(() => {
        const connections = screen.getByRole("table", { name: en.connectionsLabel });
        expect(within(connections).getByText(relativeLabel(-1, "minute"))).toBeInTheDocument();
        expect(within(connections).queryByText(relativeLabel(0, "second"))).toBeNull();
      });

      vi.useRealTimers();
      await page.unmount();
    } finally {
      vi.useRealTimers();
      await host.stop();
    }
  });

  it("never puts an Agent's last activity in the future when it connects between repaints", async () => {
    const { host, storage } = pageHost({ library: liveLibrary() });
    try {
      const key = await waitForStoredKey(storage);
      freezeClock(START);
      const page = await host.renderPage(CONNECT_PAGE_ID);
      await untilVisible(() => {
        expect(screen.getByText(en.noConnections)).toBeInTheDocument();
      });

      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });
      await mcpRequest(host, key, initializeFrom("Claude Code"));

      await untilVisible(() => {
        const connections = screen.getByRole("table", { name: en.connectionsLabel });
        expect(within(connections).getByText(relativeLabel(0, "second"))).toBeInTheDocument();
      });
      expect(screen.queryByText(relativeLabel(5, "second"))).toBeNull();

      vi.useRealTimers();
      await page.unmount();
    } finally {
      vi.useRealTimers();
      await host.stop();
    }
  });

  it("lists a tool call with its tool, item, and result, under the Agent that made it", async () => {
    const { host, storage } = pageHost({ library: liveLibrary() });
    try {
      const key = await waitForStoredKey(storage);
      const page = await host.renderPage(CONNECT_PAGE_ID);

      await mcpRequest(host, key, initializeFrom("Claude Code"));
      await mcpRequest(host, key, toolsCall("read_note", { note: "notealpha1" }, 2));

      const log = await screen.findByRole("grid", { name: en.activityLabel });
      await within(log).findByText("read_note");
      expect(within(log).getByText("notealpha1")).toBeInTheDocument();
      expect(within(log).getByText(en.resultOk)).toBeInTheDocument();
      expect(within(log).getByText("Claude Code")).toBeInTheDocument();

      const second = await mcpRequest(host, key, initializeFrom("Codex", 3));
      expect(second.status).toBe(200);
      await mcpRequest(host, key, toolsCall("list_books", {}, 4));
      await untilVisible(() => {
        const fresh = screen.getByRole("grid", { name: en.activityLabel });
        expect(within(fresh).getByText("Codex")).toBeInTheDocument();
        expect(screen.getByText(en.connectedMany.replace("{count}", "2"))).toBeInTheDocument();
      });

      await mcpRequest(host, key, toolsCall("read_note", { note: "missingnote" }, 5));
      const fresh = screen.getByRole("grid", { name: en.activityLabel });
      await within(fresh).findByText(en.resultError);
      expect(within(fresh).getAllByText("missingnote")).toHaveLength(1);
      const rows = bodyRows(fresh);
      expect(rows[0]?.textContent).toContain("missingnote");
      expect(rows[rows.length - 1]?.textContent).toContain("read_note");

      await mcpRequest(
        host,
        key,
        {
          jsonrpc: "2.0",
          id: 6,
          method: "tools/call",
          params: modernParams({ name: "call_tool", arguments: { name: "list_books", input: {} } }),
        },
        modernHeaders("tools/call", { "mcp-name": "call_tool" })
      );
      const unnamed = await within(fresh).findByText(en.unnamedAgent);
      expect(unnamed.closest('[role="row"]')?.textContent).toContain(en.emptyValue);

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("renders the full five-hundred-entry log within the host's node limit", async () => {
    const { host, storage } = pageHost({ library: liveLibrary() });
    try {
      const key = await waitForStoredKey(storage);
      await mcpRequest(host, key, toolsListBody());
      for (let index = 0; index < ACTIVITY_LIMIT; index += 1) {
        recordActivity({
          at: START + index,
          agent: "Claude Code",
          tool: `tool_${index}`,
          item: null,
          result: index % 2 === 0 ? "ok" : "error",
        });
      }

      const page = await host.renderPage(CONNECT_PAGE_ID);
      await untilVisible(() => {
        expect(page.container.querySelectorAll('[role="rowgroup"] [role="row"]')).toHaveLength(
          ACTIVITY_LIMIT
        );
      });
      expect(screen.getAllByRole("grid", { name: en.activityLabel })).toHaveLength(1);
      const rows = [...page.container.querySelectorAll('[role="rowgroup"] [role="row"]')];
      expect(rows).toHaveLength(ACTIVITY_LIMIT);
      expect(rows[0]?.textContent).toContain(`tool_${ACTIVITY_LIMIT - 1}`);
      expect(rows[ACTIVITY_LIMIT - 1]?.textContent).toContain("tool_0");
      expect(page.violations.filter((violation) => violation.code === "too-many-nodes")).toEqual(
        []
      );

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("never renders the Chapter text an Agent wrote", async () => {
    const { host, storage } = pageHost({ library: liveLibrary() });
    try {
      const key = await waitForStoredKey(storage);
      const page = await host.renderPage(CONNECT_PAGE_ID);

      await mcpRequest(host, key, initializeFrom("Claude Code"));
      await mcpRequest(
        host,
        key,
        toolsCall(
          "write_chapter",
          {
            book: "bookalpha1",
            title: "ZEBRA-TITLE-SENTINEL",
            text: "ZEBRA-SENTINEL-TEXT",
          },
          2
        )
      );

      const log = await screen.findByRole("grid", { name: en.activityLabel });
      await within(log).findByText("write_chapter");
      expect(page.container.textContent).not.toContain("ZEBRA-SENTINEL-TEXT");
      expect(page.container.textContent).not.toContain("ZEBRA-TITLE-SENTINEL");

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("renders the activity log with Time, Agent, Tool, Item, and Result columns", async () => {
    const { host, storage } = pageHost({ library: liveLibrary() });
    try {
      const key = await waitForStoredKey(storage);
      const page = await host.renderPage(CONNECT_PAGE_ID);

      await mcpRequest(host, key, initializeFrom("Claude Code"));
      await mcpRequest(host, key, toolsCall("read_note", { note: "notealpha1" }, 2));

      const log = await screen.findByRole("grid", { name: en.activityLabel });
      await untilVisible(() => {
        expect(bodyRows(activityGrid())).toHaveLength(1);
      });

      expect(
        within(log)
          .getAllByRole("columnheader")
          .map((header) => header.textContent)
      ).toEqual([en.timeColumn, en.agentColumn, en.toolColumn, en.itemColumn, en.resultColumn]);
      const rows = bodyRows(log);
      expect(within(rows[0]!).getAllByRole("gridcell")).toHaveLength(5);
      expect(within(rows[0]!).getByText("Claude Code")).toBeInTheDocument();
      expect(within(rows[0]!).getByText("read_note")).toBeInTheDocument();
      expect(within(rows[0]!).getByText("notealpha1")).toBeInTheDocument();
      expect(within(rows[0]!).getByText(en.resultOk)).toBeInTheDocument();

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("sorts the activity log by Tool from the keyboard", async () => {
    const { host, storage } = pageHost({ library: liveLibrary() });
    try {
      const key = await waitForStoredKey(storage);
      const page = await host.renderPage(CONNECT_PAGE_ID);

      await mcpRequest(host, key, initializeFrom("Claude Code"));
      await mcpRequest(host, key, toolsCall("list_books", {}, 2));
      await mcpRequest(host, key, toolsCall("read_note", { note: "notealpha1" }, 3));

      await screen.findByRole("grid", { name: en.activityLabel });
      await untilVisible(() => {
        const rows = bodyRows(activityGrid());
        expect(rows).toHaveLength(2);
        expect(rows[0]?.textContent).toContain("read_note");
        expect(rows[1]?.textContent).toContain("list_books");
      });

      const user = userEvent.setup();
      await tabToActivityGrid(user);
      await user.keyboard("{ArrowUp}");
      await user.keyboard("{ArrowRight}{ArrowRight}");
      await user.keyboard("{Enter}");

      await untilVisible(() => {
        const rows = bodyRows(activityGrid());
        expect(rows[0]?.textContent).toContain("list_books");
        expect(rows[1]?.textContent).toContain("read_note");
      });

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("filters the activity log by Result to errors from the keyboard", async () => {
    const { host, storage } = pageHost({ library: liveLibrary() });
    try {
      const key = await waitForStoredKey(storage);
      const page = await host.renderPage(CONNECT_PAGE_ID);

      await mcpRequest(host, key, initializeFrom("Claude Code"));
      await mcpRequest(host, key, toolsCall("read_note", { note: "notealpha1" }, 2));
      await mcpRequest(host, key, toolsCall("read_note", { note: "missingnote" }, 3));

      await screen.findByRole("grid", { name: en.activityLabel });
      await untilVisible(() => {
        expect(bodyRows(activityGrid())).toHaveLength(2);
      });

      const user = userEvent.setup();
      const filters = screen.getByRole("button", { name: "Filters" });
      await tabTo(user, filters);
      expect(document.activeElement).toBe(filters);
      await user.keyboard("{Enter}");

      const resultFilter = await screen.findByRole("textbox", { name: "Filter by Result" });
      await tabTo(user, resultFilter);
      expect(document.activeElement).toBe(resultFilter);
      await user.type(resultFilter, "Error");
      await user.keyboard("{Escape}");
      await screen.findByRole("grid", { name: en.activityLabel });

      await untilVisible(() => {
        const grid = activityGrid();
        const rows = bodyRows(grid);
        expect(rows).toHaveLength(1);
        expect(rows[0]?.textContent).toContain("missingnote");
        expect(rows[0]?.textContent).toContain(en.resultError);
        expect(within(grid).queryByText(en.resultOk)).toBeNull();
      });

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("renders the new strings in Spanish", async () => {
    const { host, storage } = pageHost({ language: "es", library: liveLibrary() });
    try {
      const key = await waitForStoredKey(storage);
      const page = await host.renderPage(CONNECT_PAGE_ID);

      await screen.findByText(es.noConnections);
      expect(screen.getByRole("heading", { name: es.connectionsHeading })).toBeInTheDocument();
      expect(screen.getByText(es.connectionsEmpty)).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: es.activityHeading })).toBeInTheDocument();
      expect(screen.getByText(es.activityEmpty)).toBeInTheDocument();

      await mcpRequest(host, key, initializeFrom("Claude Code"));
      await mcpRequest(host, key, toolsCall("read_note", { note: "notealpha1" }, 2));

      await screen.findByText(es.connectedOne);
      const log = await screen.findByRole("grid", { name: es.activityLabel });
      expect(within(log).getByText(es.toolColumn)).toBeInTheDocument();
      expect(within(log).getByText(es.agentColumn)).toBeInTheDocument();
      expect(within(log).getByText(es.resultColumn)).toBeInTheDocument();
      expect(within(log).getByText(es.resultOk)).toBeInTheDocument();

      await page.unmount();
    } finally {
      await host.stop();
    }
  });
});
