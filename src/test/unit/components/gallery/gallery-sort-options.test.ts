import { describe, expect, it } from "vitest";
import en from "@/locales/en.json";
import es from "@/locales/es.json";
import { gallerySortOptions } from "@/components/gallery/gallery-sort-options";
import {
  BOOKS_SORTS,
  CANVAS_SORTS,
  NOTES_SORTS,
  PRESENTATIONS_SORTS,
  type GallerySort,
} from "@/features/gallery";

const EVERY_SORT: GallerySort[] = [
  ...new Set<GallerySort>([
    ...BOOKS_SORTS,
    ...NOTES_SORTS,
    ...CANVAS_SORTS,
    ...PRESENTATIONS_SORTS,
  ]),
];

describe("gallerySortOptions", () => {
  it("returns the options in the order of the list it is given", () => {
    const options = gallerySortOptions((key: string) => key, CANVAS_SORTS);
    expect(options.map((option) => option.value)).toEqual([...CANVAS_SORTS]);
    expect(options[0]?.label).toBe("gallery.sort.title-asc");
  });

  it.each([
    ["en", en],
    ["es", es],
  ] as const)("has a non-empty label for every Sort in %s", (_lang, dictionary) => {
    for (const sort of EVERY_SORT) {
      expect(dictionary.gallery.sort[sort], sort).toEqual(expect.any(String));
      expect(dictionary.gallery.sort[sort].length, sort).toBeGreaterThan(0);
    }
  });
});
