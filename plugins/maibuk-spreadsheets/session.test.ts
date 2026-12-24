import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PluginFrame } from "@/plugin-sdk";
import { AUTOSAVE_DELAY_MS, RETRY_FIRST_MS } from "./autosave";
import { FLUSH_TIMEOUT_MS, REQUEST_TIMEOUT_MS, createSession } from "./session";
import type { SpreadsheetStore } from "./spreadsheets";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const first = new Uint8Array([1]);
const second = new Uint8Array([2]);

function setup() {
  const save = vi.fn<SpreadsheetStore["save"]>().mockResolvedValue(undefined);
  const rename = vi.fn<SpreadsheetStore["rename"]>();
  const store = { save, rename } as unknown as SpreadsheetStore;
  const session = createSession({
    store,
    doc: { id: "s1", title: "Stats", bytes: first, charts: [] },
    language: "en",
  });
  function mount() {
    const toFrame = vi.fn();
    const port = { onmessage: null, start: () => {}, postMessage: toFrame };
    session.attach({ port } as unknown as PluginFrame);
    const receive = port.onmessage as unknown as (event: { data: unknown }) => void;
    return { toFrame, send: (data: unknown) => receive({ data }) };
  }
  const edit = (bytes: Uint8Array, id = "s1") => ({ kind: "changed", id, bytes, charts: [] });
  return { session, save, rename, mount, edit };
}

describe("Spreadsheet session", () => {
  it("loads the stored document when the Frame is ready, and the latest one after a remount", () => {
    const { mount, edit } = setup();
    const frame = mount();
    expect(frame.toFrame).not.toHaveBeenCalled();
    frame.send({ kind: "ready" });
    expect(frame.toFrame).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "load", id: "s1", bytes: first })
    );
    frame.send(edit(second));

    const next = mount();
    next.send({ kind: "ready" });
    expect(next.toFrame).toHaveBeenCalledWith(expect.objectContaining({ bytes: second }));
  });

  it("saves edits after a pause and says so", async () => {
    const { session, save, mount, edit } = setup();
    mount().send(edit(second));
    expect(session.getState().save).toBe("saving");
    await vi.advanceTimersByTimeAsync(AUTOSAVE_DELAY_MS);
    expect(save).toHaveBeenCalledExactlyOnceWith("s1", { bytes: second, charts: [] });
    expect(session.getState().save).toBe("saved");
  });

  it("never saves after the Frame reports the document unreadable", async () => {
    const { session, save, mount, edit } = setup();
    const frame = mount();
    frame.send({ kind: "ready" });
    frame.send({ kind: "failed", id: "s1", reason: "unreadable" });
    frame.send(edit(second));
    await session.leave();
    expect(session.getState().failure).toBe("unreadable");
    expect(save).not.toHaveBeenCalled();
  });

  it("ignores a document that belongs to another Spreadsheet", async () => {
    const { session, save, mount, edit } = setup();
    mount().send(edit(second, "s2"));
    await session.save();
    expect(save).not.toHaveBeenCalled();
  });

  it("collects the Frame's last edit before it leaves", async () => {
    const { session, save, mount, edit } = setup();
    const frame = mount();
    frame.send({ kind: "ready" });
    const left = session.leave();
    expect(frame.toFrame).toHaveBeenLastCalledWith({ kind: "flush" });
    frame.send(edit(second));
    frame.send({ kind: "flushed" });
    await left;
    expect(save).toHaveBeenCalledOnce();
  });

  it("leaves after a moment when the Frame does not answer", async () => {
    const { session, mount } = setup();
    mount().send({ kind: "ready" });
    const left = session.leave();
    await vi.advanceTimersByTimeAsync(FLUSH_TIMEOUT_MS);
    await expect(left).resolves.toBeUndefined();
  });

  it("keeps a document that could not be saved and saves it on the next try", async () => {
    const { session, save, mount, edit } = setup();
    save.mockRejectedValueOnce(new Error("full"));
    mount().send(edit(second));
    await session.save();
    expect(session.getState().save).toBe("failed");
    expect(session.hasPending).toBe(true);

    await session.save();
    expect(save).toHaveBeenLastCalledWith("s1", { bytes: second, charts: [] });
    expect(session.getState().save).toBe("saved");
  });

  it("says a Spreadsheet was deleted, never that it is saved", async () => {
    const { session, save, mount, edit } = setup();
    save.mockRejectedValue(new Error("not-found"));
    const said: string[] = [];
    session.subscribe(() => said.push(session.getState().save));
    const frame = mount();
    frame.send({ kind: "ready" });
    frame.send(edit(second));
    await session.save();
    expect(session.getState().failure).toBe("deleted");
    expect(said).not.toContain("saved");
    expect(session.hasPending).toBe(false);

    frame.send(edit(first));
    await session.leave();
    expect(save).toHaveBeenCalledOnce();
  });

  it("says it was deleted when a rename does not find it", async () => {
    const { session, rename } = setup();
    rename.mockRejectedValue(new Error("not-found"));
    await expect(session.rename("New")).rejects.toThrow("not-found");
    expect(session.getState().failure).toBe("deleted");
  });

  it("tries a failed save again by itself and then says saved", async () => {
    const { session, save, mount, edit } = setup();
    save.mockRejectedValueOnce(new Error("full"));
    mount().send(edit(second));
    await session.save();
    expect(session.getState().save).toBe("failed");
    await vi.advanceTimersByTimeAsync(RETRY_FIRST_MS);
    expect(session.getState().save).toBe("saved");
  });
});

describe("Spreadsheet session requests", () => {
  const png = new Uint8Array([9]);

  it("answers a PNG request and rejects one the Frame leaves unanswered", async () => {
    const { session, mount } = setup();
    const frame = mount();
    frame.send({ kind: "ready" });
    const picture = session.chartPng("c1");
    const { requestId } = (frame.toFrame.mock.lastCall ?? [{}])[0] as { requestId: string };
    frame.send({ kind: "chart-png", id: "s1", requestId, bytes: png });
    await expect(picture).resolves.toBe(png);

    const silent = expect(session.chartPng("c1")).rejects.toThrow("timeout");
    await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
    await silent;
  });

  it("rejects a waiting request when the Frame changes or the page is left", async () => {
    const { session, mount } = setup();
    mount().send({ kind: "ready" });
    const replaced = expect(session.requestChart()).rejects.toThrow("frame-gone");
    mount().send({ kind: "ready" });
    await replaced;

    const left = expect(session.requestChart()).rejects.toThrow("frame-gone");
    const leaving = session.leave();
    await vi.advanceTimersByTimeAsync(FLUSH_TIMEOUT_MS);
    await Promise.all([left, leaving]);
  });
});
