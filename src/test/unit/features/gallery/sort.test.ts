import { describe, expect, it } from "vitest";
import {
  BOOKS_SORTS,
  CANVAS_SORTS,
  NOTES_SORTS,
  PRESENTATIONS_SORTS,
  gallerySortFromState,
  gallerySortState,
  normalizeGallerySort,
  sortGallery,
  type GallerySort,
  type GallerySortField,
  type GallerySortReader,
} from "@/features/gallery";
import { BOOK_STATUSES, type BookStatus } from "@/features/books/types";

interface Item {
  id: string;
  title: string;
  date: number;
  words: number;
  status: BookStatus;
  book: string | null;
  slides: number;
  nodes: number;
  edges: number;
  size: number;
  pinned: boolean;
  order: number;
}

function item(id: string, overrides: Partial<Item> = {}): Item {
  return {
    id,
    title: id,
    date: 0,
    words: 0,
    status: "draft",
    book: null,
    slides: 0,
    nodes: 0,
    edges: 0,
    size: 0,
    pinned: false,
    order: 0,
    ...overrides,
  };
}

function reader(language = "en", withDefault = true): GallerySortReader<Item> {
  return {
    language,
    read: {
      title: (i) => i.title,
      date: (i) => i.date,
      words: (i) => i.words,
      status: (i) => BOOK_STATUSES.indexOf(i.status),
      book: (i) => i.book,
      slides: (i) => i.slides,
      nodes: (i) => i.nodes,
      edges: (i) => i.edges,
      size: (i) => i.size,
    },
    isPinned: (i) => i.pinned,
    ...(withDefault ? { byDefault: (a: Item, b: Item) => a.order - b.order } : {}),
  };
}

function ids(items: readonly Item[]): string[] {
  return items.map((i) => i.id);
}

const FIXTURE: Item[] = [
  item("b", {
    title: "Beta",
    date: 200,
    words: 300,
    status: "completed",
    book: "Zeta",
    slides: 3,
    nodes: 20,
    edges: 5,
    size: 2000,
    order: 2,
  }),
  item("a", {
    title: "Alpha",
    date: 100,
    words: 100,
    status: "draft",
    book: "Alpha Book",
    slides: 1,
    nodes: 10,
    edges: 9,
    size: 1000,
    order: 1,
  }),
  item("c", {
    title: "Gamma",
    date: 300,
    words: 200,
    status: "archived",
    book: "Mid",
    slides: 2,
    nodes: 30,
    edges: 1,
    size: 3000,
    order: 3,
  }),
];

const ASC_BY_FIELD: Record<GallerySortField, string[]> = {
  title: ["a", "b", "c"],
  date: ["a", "b", "c"],
  words: ["a", "c", "b"],
  status: ["a", "b", "c"],
  book: ["a", "c", "b"],
  slides: ["a", "c", "b"],
  nodes: ["a", "b", "c"],
  edges: ["c", "b", "a"],
  size: ["a", "b", "c"],
};

const ALL_SORTS: GallerySort[] = [
  ...BOOKS_SORTS,
  ...NOTES_SORTS,
  ...CANVAS_SORTS,
  ...PRESENTATIONS_SORTS,
];

describe("sortGallery field orders", () => {
  it.each(
    (Object.keys(ASC_BY_FIELD) as GallerySortField[]).flatMap((field) => [
      [`${field}-asc`, ASC_BY_FIELD[field]] as const,
      [`${field}-desc`, [...ASC_BY_FIELD[field]].reverse()] as const,
    ])
  )("%s orders the fixture", (sort, expected) => {
    expect(ids(sortGallery(FIXTURE, sort, reader()))).toEqual(expected);
  });

  it("gives every Sort in the four lists its field order, in both directions", () => {
    for (const sort of ALL_SORTS) {
      const entry = gallerySortState(sort)[0];
      if (entry === undefined) continue;
      const asc = ASC_BY_FIELD[entry.columnId as GallerySortField];
      const expected = entry.direction === "asc" ? asc : [...asc].reverse();
      expect(ids(sortGallery(FIXTURE, sort, reader())), sort).toEqual(expected);
    }
  });

  it("opened-desc keeps the input order when nothing is pinned and there is no default order", () => {
    const items = [item("x"), item("y", { date: 9 }), item("z", { date: 1 })];
    expect(ids(sortGallery(items, "opened-desc", reader("en", false)))).toEqual(["x", "y", "z"]);
  });
});

describe("pinned items", () => {
  const items = [
    item("Alpha"),
    item("Yankee", { title: "Yankee", pinned: true }),
    item("Mike", { title: "Mike" }),
    item("Zulu", { title: "Zulu", pinned: true }),
  ];

  it("keeps pinned first when ascending, each part sorted on its own", () => {
    expect(ids(sortGallery(items, "title-asc", reader()))).toEqual([
      "Yankee",
      "Zulu",
      "Alpha",
      "Mike",
    ]);
  });

  it("keeps pinned first when descending, each part sorted on its own", () => {
    expect(ids(sortGallery(items, "title-desc", reader()))).toEqual([
      "Zulu",
      "Yankee",
      "Mike",
      "Alpha",
    ]);
  });
});

describe("ties", () => {
  const items = [
    item("x", { date: 1, order: 2 }),
    item("y", { date: 1, order: 1 }),
    item("z", { date: 0, order: 3 }),
  ];

  it("keeps the byDefault order for ties when ascending", () => {
    expect(ids(sortGallery(items, "date-asc", reader()))).toEqual(["z", "y", "x"]);
  });

  it("keeps the byDefault order for ties when descending", () => {
    expect(ids(sortGallery(items, "date-desc", reader()))).toEqual(["y", "x", "z"]);
  });

  it("keeps the input order for ties without a byDefault, ascending", () => {
    expect(ids(sortGallery(items, "date-asc", reader("en", false)))).toEqual(["z", "x", "y"]);
  });

  it("keeps the input order for ties without a byDefault, descending", () => {
    expect(ids(sortGallery(items, "date-desc", reader("en", false)))).toEqual(["x", "y", "z"]);
  });
});

describe("values", () => {
  it("sorts zero words as a number, before a positive count", () => {
    const items = [
      item("five", { words: 5 }),
      item("zero", { words: 0 }),
      item("three", { words: 3 }),
    ];
    expect(ids(sortGallery(items, "words-asc", reader()))).toEqual(["zero", "three", "five"]);
    expect(ids(sortGallery(items, "words-desc", reader()))).toEqual(["five", "three", "zero"]);
  });

  it.each([
    ["book-asc", ["pinned", "alpha", "omega", "none1", "none2"]],
    ["book-desc", ["pinned", "none1", "none2", "omega", "alpha"]],
  ] as const)("puts items with no Book after Z, so %s follows its direction", (sort, expected) => {
    const items = [
      item("none2", { book: null, order: 2 }),
      item("alpha", { book: "Alpha" }),
      item("none1", { book: null, order: 1 }),
      item("omega", { book: "Omega" }),
      item("pinned", { book: "Mid", pinned: true }),
    ];
    expect(ids(sortGallery(items, sort, reader()))).toEqual(expected);
  });

  it.each(["title-asc", "title-desc"] as const)(
    "puts untitled and whitespace-only titles first in %s",
    (sort) => {
      const items = [
        item("beta", { title: "Beta" }),
        item("u1", { title: "", order: 1 }),
        item("alpha", { title: "Alpha" }),
        item("u2", { title: "   ", order: 2 }),
      ];
      const ordered = ids(sortGallery(items, sort, reader()));
      expect(ordered.slice(0, 2)).toEqual(["u1", "u2"]);
    }
  );

  it("sorts accented Spanish titles with the Spanish collation", () => {
    const items = ["Zorro", "Ñandú", "abeto", "Nube", "Árbol"].map((title) =>
      item(title, { title })
    );
    expect(ids(sortGallery(items, "title-asc", reader("es")))).toEqual([
      "abeto",
      "Árbol",
      "Nube",
      "Ñandú",
      "Zorro",
    ]);
  });

  it("sorts numbers inside titles by value", () => {
    const items = [item("Part 10", { title: "Part 10" }), item("Part 2", { title: "Part 2" })];
    expect(ids(sortGallery(items, "title-asc", reader()))).toEqual(["Part 2", "Part 10"]);
  });

  it("does not mutate the input array", () => {
    const items = [...FIXTURE];
    const before = ids(items);
    sortGallery(items, "title-desc", reader());
    expect(ids(items)).toEqual(before);
  });
});

describe("Sort state", () => {
  it.each([
    ["BOOKS_SORTS", BOOKS_SORTS],
    ["NOTES_SORTS", NOTES_SORTS],
    ["CANVAS_SORTS", CANVAS_SORTS],
    ["PRESENTATIONS_SORTS", PRESENTATIONS_SORTS],
  ] as const)("round-trips every value of %s", (_name, sorts) => {
    for (const sort of sorts) {
      if (sort === "opened-desc") {
        expect(gallerySortState(sort)).toEqual([]);
        expect(gallerySortFromState([], sorts)).toBeUndefined();
        continue;
      }
      expect(gallerySortFromState(gallerySortState(sort), sorts), sort).toBe(sort);
    }
  });

  it("gives a column that is not in the Gallery's list undefined", () => {
    expect(gallerySortFromState(gallerySortState("nodes-asc"), NOTES_SORTS)).toBeUndefined();
    expect(gallerySortFromState([{ columnId: "words", direction: "desc" }], NOTES_SORTS)).toBe(
      undefined
    );
  });

  it("keeps a stored Sort only when the Gallery lists it", () => {
    expect(normalizeGallerySort("title-asc", CANVAS_SORTS, "date-desc")).toBe("title-asc");
    expect(normalizeGallerySort("book-asc", CANVAS_SORTS, "date-desc")).toBe("date-desc");
    expect(normalizeGallerySort(42, CANVAS_SORTS, "date-desc")).toBe("date-desc");
  });
});
