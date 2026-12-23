// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_RECENT_SYMBOLS, useSymbolsStore } from "@/features/symbols/store";

describe("useSymbolsStore recents", () => {
  beforeEach(() => {
    useSymbolsStore.setState({ recentGlyphs: [] });
  });

  it("prepends newly used glyphs", () => {
    useSymbolsStore.getState().addRecentGlyph("—");
    useSymbolsStore.getState().addRecentGlyph("†");
    expect(useSymbolsStore.getState().recentGlyphs).toEqual(["†", "—"]);
  });

  it("dedupes, moving a reused glyph to the front", () => {
    useSymbolsStore.getState().addRecentGlyph("—");
    useSymbolsStore.getState().addRecentGlyph("†");
    useSymbolsStore.getState().addRecentGlyph("—");
    expect(useSymbolsStore.getState().recentGlyphs).toEqual(["—", "†"]);
  });

  it(`caps at ${MAX_RECENT_SYMBOLS}`, () => {
    for (let i = 0; i < MAX_RECENT_SYMBOLS + 5; i++) {
      useSymbolsStore.getState().addRecentGlyph(String.fromCodePoint(0x2600 + i));
    }
    expect(useSymbolsStore.getState().recentGlyphs).toHaveLength(MAX_RECENT_SYMBOLS);
  });

  it("persists under the maibuk-symbols key", () => {
    useSymbolsStore.getState().addRecentGlyph("—");
    expect(localStorage.getItem("maibuk-symbols")).toContain("—");
  });

  it("converts recent symbols saved with a redundant emoji variation selector, without duplicates", async () => {
    localStorage.setItem(
      "maibuk-symbols",
      JSON.stringify({
        state: { recentGlyphs: ["\u{1F44D}\uFE0F", "\u231A\uFE0F", "\u2763\uFE0F", "\u231A", "—"] },
        version: 0,
      })
    );
    await useSymbolsStore.persist.rehydrate();
    expect(useSymbolsStore.getState().recentGlyphs).toEqual([
      "\u{1F44D}",
      "\u231A",
      "\u2763\uFE0F",
      "—",
    ]);
  });
});
