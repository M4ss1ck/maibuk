import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSender } from "./sender";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function setup(snapshotMs = 0) {
  let edits = 0;
  const posted: number[] = [];
  const onError = vi.fn();
  const sender = createSender({
    snapshot: () => {
      vi.setSystemTime(Date.now() + snapshotMs);
      return edits;
    },
    post: (value) => posted.push(value),
    onError,
    now: Date.now,
  });
  const edit = () => {
    edits += 1;
    sender.changed();
  };
  return { sender, edit, posted, onError };
}

describe("createSender()", () => {
  it("sends the edits of one task once, in the next task", () => {
    const { edit, posted } = setup();
    edit();
    edit();
    expect(posted).toEqual([]);
    vi.advanceTimersByTime(0);
    expect(posted).toEqual([2]);
  });

  it("waits ten times as long as a slow snapshot took", () => {
    const { edit, posted } = setup(50);
    edit();
    vi.advanceTimersByTime(0);
    edit();
    vi.advanceTimersByTime(499);
    expect(posted).toEqual([1]);
    vi.advanceTimersByTime(1);
    expect(posted).toEqual([1, 2]);
  });

  it("flushes a waiting edit at once, and nothing when there is none", () => {
    const { sender, edit, posted } = setup(50);
    sender.flush();
    edit();
    sender.flush();
    vi.advanceTimersByTime(5000);
    expect(posted).toEqual([1]);
  });

  it("sends nothing after it stops", () => {
    const { sender, edit, posted } = setup();
    edit();
    sender.stop();
    sender.flush();
    vi.advanceTimersByTime(5000);
    expect(posted).toEqual([]);
  });

  it("reports a snapshot that throws", () => {
    const onError = vi.fn();
    const post = vi.fn();
    const sender = createSender({
      snapshot: () => {
        throw new Error("engine");
      },
      post,
      onError,
    });
    sender.changed();
    vi.advanceTimersByTime(0);
    expect(onError).toHaveBeenCalledOnce();
    expect(post).not.toHaveBeenCalled();
  });
});
