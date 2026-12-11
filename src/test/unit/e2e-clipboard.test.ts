import { describe, expect, it } from "vitest";
import { CLIPBOARD_WRITE_RACE_MESSAGE, isClipboardWriteRace } from "../../../e2e/support/clipboard";

describe("isClipboardWriteRace", () => {
  it("matches Chromium's read-racing-a-write message", () => {
    expect(isClipboardWriteRace(new Error(CLIPBOARD_WRITE_RACE_MESSAGE))).toBe(true);
  });

  it("matches the message when Playwright wraps it with the evaluate call", () => {
    expect(isClipboardWriteRace(new Error(`page.evaluate: ${CLIPBOARD_WRITE_RACE_MESSAGE}`))).toBe(
      true
    );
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
    expect(isClipboardWriteRace(CLIPBOARD_WRITE_RACE_MESSAGE)).toBe(false);
    expect(isClipboardWriteRace(undefined)).toBe(false);
  });
});
