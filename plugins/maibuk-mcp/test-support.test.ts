// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import { waitForStoredKey } from "./test-support";

describe("waitForStoredKey", () => {
  it("resolves with a Key stored after it starts waiting", async () => {
    const storage = new Map<string, unknown>();
    const waiting = waitForStoredKey(storage);
    storage.set("key", "stored-key");
    await expect(waiting).resolves.toBe("stored-key");
  });

  it("ignores an empty Key", async () => {
    const storage = new Map<string, unknown>([["key", ""]]);
    const waiting = waitForStoredKey(storage);
    storage.set("key", "stored-key");
    await expect(waiting).resolves.toBe("stored-key");
  });

  it("fails with a clear error when no Key is stored", async () => {
    vi.useFakeTimers();
    try {
      const waiting = waitForStoredKey(new Map<string, unknown>());
      const failed = expect(waiting).rejects.toThrow("The MCP Key was not stored");
      await vi.advanceTimersByTimeAsync(10_000);
      await failed;
    } finally {
      vi.useRealTimers();
    }
  });
});
