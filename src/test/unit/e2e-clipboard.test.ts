import type { Page } from "@playwright/test";
import { describe, expect, it } from "vitest";
import { clipboardText, isClipboardWriteRace } from "../../../e2e/support/clipboard";

const RACE = "Clipboard data has changed";

function stubPage(read: () => Promise<{ text: string; html: string | null }>): Page {
  return { evaluate: read } as unknown as Page;
}

describe("isClipboardWriteRace", () => {
  it("matches Chromium's read-racing-a-write message", () => {
    expect(isClipboardWriteRace(new Error(RACE))).toBe(true);
  });

  it("matches the message when Playwright wraps it with the evaluate call", () => {
    expect(isClipboardWriteRace(new Error(`page.evaluate: ${RACE}`))).toBe(true);
  });

  it("does not match a clipboard permission denial", () => {
    expect(isClipboardWriteRace(new Error("Read permission denied."))).toBe(false);
  });

  it("does not match a missing clipboard API", () => {
    expect(
      isClipboardWriteRace(new TypeError("Cannot read properties of undefined (reading 'read')"))
    ).toBe(false);
  });

  it("does not match a page that closed mid-read", () => {
    expect(isClipboardWriteRace(new Error("Target page, context or browser has been closed"))).toBe(
      false
    );
  });

  it("does not match a thrown non-Error value", () => {
    expect(isClipboardWriteRace(RACE)).toBe(false);
    expect(isClipboardWriteRace(undefined)).toBe(false);
  });
});

describe("clipboardText", () => {
  it("returns the text a successful read yields", async () => {
    const page = stubPage(async () => ({ text: "copied snippet", html: null }));
    await expect(clipboardText(page)).resolves.toBe("copied snippet");
  });

  it("returns an empty string while Chromium's read races a write", async () => {
    const page = stubPage(async () => {
      throw new Error(RACE);
    });
    await expect(clipboardText(page)).resolves.toBe("");
  });

  it("rethrows a permission denial with its message", async () => {
    const page = stubPage(async () => {
      throw new Error("Read permission denied.");
    });
    await expect(clipboardText(page)).rejects.toThrow("Read permission denied.");
  });

  it("rethrows a closed page with its message", async () => {
    const page = stubPage(async () => {
      throw new Error("Target page, context or browser has been closed");
    });
    await expect(clipboardText(page)).rejects.toThrow(
      "Target page, context or browser has been closed"
    );
  });
});
