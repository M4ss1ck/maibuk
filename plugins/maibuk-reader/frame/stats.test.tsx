/** @jsxImportSource preact */
/**
 * The Stats tab's By Document table, rendered through a real Preact tree in
 * jsdom with the shipped `shelf.css`: every cell has to stay a table cell, or
 * it drops out of the row's height and draws its bottom border mid-row.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StatsView } from "./stats";
import type { FrameShelfEntry } from "./types";

const shelfCss = readFileSync(join(__dirname, "..", "assets", "ui", "shelf.css"), "utf8");

function entry(id: string, title: string): FrameShelfEntry {
  return {
    id,
    title,
    author: "Frank Herbert",
    format: "epub",
    state: "ok",
    progressText: "42%",
    progressPercent: 42,
    statusText: null,
    sizeText: null,
    timeLeftText: null,
    tone: 0,
    status: "reading",
    lastReadAt: 0,
    addedAt: 0,
    progress: 0.42,
  };
}

let host: HTMLElement | null = null;

afterEach(() => {
  // Unmount inside act: outside it Preact 11 runs effect cleanups on a timer,
  // and when the file ends first that timer fires against a torn-down jsdom
  // window (CI: "frameWindow.removeEventListener is not a function").
  const removed = vi.spyOn(window, "removeEventListener");
  const target = host;
  if (target) act(() => render(null, target));
  if (target) expect(removed).toHaveBeenCalledWith("resize", expect.any(Function));
  removed.mockRestore();
  document.body.innerHTML = "";
  document.head.innerHTML = "";
  host = null;
});

describe("By Document table", () => {
  it("keeps the Finished column a table cell in every row", () => {
    const style = document.createElement("style");
    style.textContent = shelfCss;
    document.head.append(style);
    host = document.createElement("div");
    document.body.append(host);
    const now = new Date(2026, 10, 30).getTime();
    act(() => {
      render(
        <StatsView
          stats={{
            days: {},
            documents: {
              "doc-1": { ms: 3_600_000, sessions: 3, read: 1 },
              "doc-2": { ms: 1_800_000, sessions: 2, read: 1, finishedAt: now },
              "doc-3": { ms: 600_000, sessions: 1, read: 1 },
            },
            sessions: [],
          }}
          entries={[entry("doc-1", "Dune"), entry("doc-2", "Emma"), entry("doc-3", "Ulysses")]}
          labels={{}}
          language="en"
          tabs={null}
          onOpenDocument={() => {}}
          now={now}
        />,
        host as HTMLElement
      );
    });

    const rows = [...document.querySelectorAll(".stats-table tbody tr")];
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      const cells = [...row.children];
      expect(cells).toHaveLength(6);
      // A `display: block` cell sizes to its own text, not the row: it ends
      // short of the row and its border lands above the row's.
      expect(cells.map((cell) => getComputedStyle(cell).display)).toEqual(
        cells.map(() => "table-cell")
      );
    }
  });
});
