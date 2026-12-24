import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { act, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type Ref, useImperativeHandle, useReducer } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Model } from "@ironcalc/wasm";
import type { FrameInbound, FrameOutbound } from "../frame-protocol";
import en from "../locales/runtime/en.json";
import { startFrame } from "./app";

const grid = vi.hoisted(() => ({ model: null as unknown }));

vi.mock("@ironcalc/workbook", async () => {
  const wasm = await vi.importActual<typeof import("@ironcalc/wasm")>("@ironcalc/wasm");
  function IronCalc({ model, ref }: { model: Model; ref: Ref<unknown> }) {
    const [, redraw] = useReducer((count: number) => count + 1, 0);
    grid.model = model;
    useImperativeHandle(ref, () => ({
      setLanguage: (tag: string) => model.setLanguage(tag.split("-")[0]),
    }));
    return (
      <div
        className="ic-workbook-container"
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.ctrlKey && event.key === "z") model.undo();
          if (event.ctrlKey && event.key === "y") model.redo();
          event.preventDefault();
          redraw();
        }}
      >
        <div className="ic-toolbar-wrapper">
          <button type="button" disabled={!model.canUndo()}>
            Undo
          </button>
          <button type="button">Bold</button>
        </div>
        <div className="ic-worksheet-wrapper">
          <textarea aria-label="cell" />
        </div>
      </div>
    );
  }
  return { IronCalc, Model: wasm.Model, init: wasm.default };
});

const wasm = readFileSync(createRequire(import.meta.url).resolve("@ironcalc/wasm/wasm_bg.wasm"));

let sent: FrameOutbound[];
let port: { onmessage: ((event: MessageEvent) => void) | null };
let live: HTMLElement;

const kinds = () => sent.map((message) => message.kind);
const changes = () => sent.filter((message) => message.kind === "changed");
const model = () => grid.model as Model;
const container = () => document.querySelector<HTMLElement>(".ic-workbook-container");

async function tell(message: FrameInbound): Promise<void> {
  await act(async () => port.onmessage?.({ data: message } as MessageEvent));
}

function open(bytes: Uint8Array | null = null, language = "en"): Promise<void> {
  return tell({ kind: "load", id: "s1", bytes, charts: [], language, readOnly: false });
}

async function type(row: number, value: string): Promise<void> {
  await act(async () => model().setUserInput(0, row, 1, value));
}

beforeEach(async () => {
  document.body.innerHTML = `<div id="grid"></div><div id="live"></div>`;
  sent = [];
  const fake = {
    onmessage: null,
    start: () => {},
    postMessage: (message: FrameOutbound) => sent.push(message),
  };
  port = fake;
  live = document.getElementById("live") as HTMLElement;
  await startFrame({
    port: fake as unknown as MessagePort,
    wasm,
    mount: document.getElementById("grid") as HTMLElement,
    live,
  });
});
afterEach(async () => {
  await open(new Uint8Array([0]));
});

describe("Spreadsheet Frame", () => {
  it("sends the whole document after an edit, and it opens again", async () => {
    await open();
    expect(kinds()).toEqual(["ready", "view"]);

    await type(1, "Level 1");
    await waitFor(() => expect(changes()).toHaveLength(1));
    const [change] = changes();
    await open(change.bytes);

    expect(model().getCellContent(0, 1, 1)).toBe("Level 1");
    expect(changes()).toHaveLength(1);
  });

  it("reports unreadable bytes, shows no grid, and never sends a document", async () => {
    await open(new Uint8Array([1, 2, 3]));
    await tell({ kind: "command", command: "undo" });
    await tell({ kind: "flush" });

    expect(kinds()).toEqual(["ready", "failed", "flushed"]);
    expect(container()).toBeNull();
  });

  it("answers a flush after the waiting edit", async () => {
    await open();
    await type(1, "1");
    await tell({ kind: "flush" });
    expect(kinds().slice(-2)).toEqual(["changed", "flushed"]);
  });

  it("undoes and redoes one step for each Command", async () => {
    await open();
    await type(1, "a");
    await type(1, "b");
    await tell({ kind: "command", command: "undo" });
    expect(model().getCellContent(0, 1, 1)).toBe("a");
    await tell({ kind: "command", command: "redo" });
    expect(model().getCellContent(0, 1, 1)).toBe("b");
  });

  it("leaves undo to the field while the author types in it", async () => {
    await open();
    await type(1, "a");
    document.querySelector("textarea")?.focus();
    await tell({ kind: "command", command: "undo" });
    expect(model().getCellContent(0, 1, 1)).toBe("a");
  });

  it("announces the selected cell: address, value, and formula", async () => {
    await open();
    expect(live).toHaveTextContent(`A1, ${en["grid.emptyCell"]}`);
    await type(1, "=1+2");
    expect(live).toHaveTextContent("A1, 3, =1+2");
    await act(async () => model().setSelectedRange(1, 1, 3, 2));
    expect(live).toHaveTextContent("A1:B3, 3, =1+2");
  });

  it("follows a language change, function names included", async () => {
    await open();
    await type(1, "=SUM(1,2)");
    await tell({ kind: "language", language: "es-CU" });
    expect(live).toHaveTextContent("A1, 3, =SUMA(1,2)");
    expect(document.documentElement.lang).toBe("es");
  });

  it("goes from the cells to the toolbar and back with Escape", async () => {
    const user = userEvent.setup();
    await open();
    container()?.focus();

    await user.keyboard("{Escape}");
    await waitFor(() => expect(document.activeElement).toHaveTextContent("Bold"));
    await user.keyboard("{Escape}");
    expect(container()).toHaveFocus();
  });

  it("keeps the cells focused when Escape cancels a cut", async () => {
    const user = userEvent.setup();
    await open();
    container()?.focus();
    document.dispatchEvent(new Event("cut"));

    await user.keyboard("{Escape}{Shift}{Shift}");
    expect(container()).toHaveFocus();
  });
});
