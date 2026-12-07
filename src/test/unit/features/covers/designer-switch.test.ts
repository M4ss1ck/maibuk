// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COVER_DESIGNER_SWITCH_KEY, isSvgCoverDesigner } from "@/features/covers/designer-switch";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("isSvgCoverDesigner()", () => {
  it("is off when the switch is missing", () => {
    expect(isSvgCoverDesigner()).toBe(false);
  });

  it("is on when the switch is svg", () => {
    localStorage.setItem(COVER_DESIGNER_SWITCH_KEY, "svg");
    expect(isSvgCoverDesigner()).toBe(true);
  });

  it("is off when the switch holds another value", () => {
    localStorage.setItem(COVER_DESIGNER_SWITCH_KEY, "fabric");
    expect(isSvgCoverDesigner()).toBe(false);
  });

  it("is off when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    expect(isSvgCoverDesigner()).toBe(false);
  });
});
