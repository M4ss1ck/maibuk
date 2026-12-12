import { describe, expect, it, vi } from "vitest";
import { createCodeViewFollower } from "./code-view-follow";
import type { CodeViewSource } from "./types";

function source(path: string): CodeViewSource {
  return {
    markupPath: path,
    stylesPath: path,
    markupFile: `<p>${path}</p>`,
    markupShown: `<p>${path}</p>`,
    stylesFile: "",
    stylesShown: "",
  };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flush(): Promise<void> {
  for (let tick = 0; tick < 5; tick++) await Promise.resolve();
}

describe("Code view follower", () => {
  it("replaces the previous section's source with unavailable when the current read fails", async () => {
    const follower = createCodeViewFollower();
    const publish = vi.fn();
    const sectionA = { id: "a" };
    const sectionB = { id: "b" };

    follower.follow(sectionA, () => Promise.resolve(source("a.xhtml")), publish);
    await flush();
    expect(follower.state()).toEqual({ kind: "source", source: source("a.xhtml") });

    follower.follow(sectionB, () => Promise.reject(new Error("unreadable")), publish);
    await flush();
    expect(follower.state()).toEqual({ kind: "unavailable" });
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it("clears unavailable when a later section reads successfully", async () => {
    const follower = createCodeViewFollower();
    const publish = vi.fn();

    follower.follow({ id: "a" }, () => Promise.reject(new Error("unreadable")), publish);
    await flush();
    expect(follower.state()).toEqual({ kind: "unavailable" });

    follower.follow({ id: "b" }, () => Promise.resolve(source("b.xhtml")), publish);
    await flush();
    expect(follower.state()).toEqual({ kind: "source", source: source("b.xhtml") });
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it("ignores a rejection that settles after navigating to another section", async () => {
    const follower = createCodeViewFollower();
    const publish = vi.fn();
    const pendingB = deferred<CodeViewSource | null>();

    follower.follow({ id: "a" }, () => Promise.resolve(source("a.xhtml")), publish);
    await flush();
    follower.follow({ id: "b" }, () => pendingB.promise, publish);
    follower.follow({ id: "c" }, () => Promise.resolve(source("c.xhtml")), publish);
    await flush();
    expect(follower.state()).toEqual({ kind: "source", source: source("c.xhtml") });

    const calls = publish.mock.calls.length;
    pendingB.reject(new Error("late failure"));
    await flush();
    expect(follower.state()).toEqual({ kind: "source", source: source("c.xhtml") });
    expect(publish).toHaveBeenCalledTimes(calls);
  });

  it("ignores a rejection that settles after the Code view closes", async () => {
    const follower = createCodeViewFollower();
    const publish = vi.fn();
    const pending = deferred<CodeViewSource | null>();

    follower.follow({ id: "a" }, () => pending.promise, publish);
    follower.reset();
    pending.reject(new Error("late failure"));
    await flush();
    expect(follower.state()).toBeNull();
    expect(publish).not.toHaveBeenCalled();
  });

  it("keeps a null read as not loaded, not unavailable", async () => {
    const follower = createCodeViewFollower();
    const publish = vi.fn();

    follower.follow({ id: "a" }, () => Promise.resolve(source("a.xhtml")), publish);
    await flush();
    follower.follow({ id: "b" }, () => Promise.resolve(null), publish);
    await flush();
    expect(follower.state()).toBeNull();
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it("starts one read for the same section state", async () => {
    const follower = createCodeViewFollower();
    const publish = vi.fn();
    const load = vi.fn(() => Promise.resolve(source("a.xhtml")));
    const section = { id: "a" };

    follower.follow(section, load, publish);
    follower.follow(section, load, publish);
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    expect(follower.state()).toEqual({ kind: "source", source: source("a.xhtml") });
  });
});
