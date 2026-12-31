import { describe, expect, it } from "vitest";
import {
  GALLERY_IDS,
  GALLERY_LAYOUTS,
  normalizeGalleryLayouts,
  stepGalleryLayout,
} from "@/features/gallery";

describe("Gallery layout", () => {
  it("lists the layouts from the densest to the sparsest and the four Galleries", () => {
    expect(GALLERY_LAYOUTS).toEqual(["cards", "small", "list"]);
    expect(GALLERY_IDS).toEqual(["books", "notes", "canvas", "presentations"]);
  });

  it("steps one layout at a time towards list with 1 and back with -1", () => {
    expect(stepGalleryLayout("cards", 1)).toBe("small");
    expect(stepGalleryLayout("small", 1)).toBe("list");
    expect(stepGalleryLayout("list", -1)).toBe("small");
    expect(stepGalleryLayout("small", -1)).toBe("cards");
  });

  it("stays put at both ends", () => {
    expect(stepGalleryLayout("list", 1)).toBe("list");
    expect(stepGalleryLayout("cards", -1)).toBe("cards");
  });

  it("keeps valid stored layouts and turns unknown or missing values into cards", () => {
    expect(
      normalizeGalleryLayouts({ books: "list", notes: "small", canvas: "bogus", presentations: 3 })
    ).toEqual({ books: "list", notes: "small", canvas: "cards", presentations: "cards" });
  });

  it("falls back to cards for every Gallery when the stored value is not an object", () => {
    const all = { books: "cards", notes: "cards", canvas: "cards", presentations: "cards" };
    expect(normalizeGalleryLayouts(undefined)).toEqual(all);
    expect(normalizeGalleryLayouts("list")).toEqual(all);
    expect(normalizeGalleryLayouts(null)).toEqual(all);
  });
});
