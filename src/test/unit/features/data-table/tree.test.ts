import { describe, expect, it } from "vitest";
import { emptyFilterModel } from "@/features/data-table/filter";
import { buildTree, flattenTree } from "@/features/data-table/hierarchy";
import type { TreeNode } from "@/features/data-table/hierarchy";
import type { DataTableColumn, FilterModel, SortState } from "@/features/data-table/types";

interface PageRow {
  id: string;
  parent?: string | null;
  title: string;
  words: number;
}

const columns: DataTableColumn<PageRow>[] = [
  { id: "title", kind: "text", value: (row) => row.title },
  { id: "words", kind: "number", value: (row) => row.words },
];

const noSort: SortState = [];
const noFilter: FilterModel = emptyFilterModel();

function build(rows: PageRow[], sort: SortState = noSort, filter: FilterModel = noFilter) {
  return buildTree(rows, {
    columns,
    getRowId: (row) => row.id,
    getParentId: (row) => row.parent,
    sort,
    filter,
    locale: "en",
  });
}

function outline(nodes: TreeNode<PageRow>[]): unknown {
  return nodes.map((node) => ({
    id: node.id,
    depth: node.depth,
    matchCount: node.matchCount,
    children: outline(node.children),
  }));
}

describe("buildTree", () => {
  it("sorts each level on its own with the Sort", () => {
    const rows: PageRow[] = [
      { id: "b", title: "Beta", words: 1 },
      { id: "a", title: "Alpha", words: 1 },
      { id: "b2", parent: "b", title: "Two", words: 1 },
      { id: "b1", parent: "b", title: "One", words: 1 },
      { id: "b1b", parent: "b1", title: "Grand B", words: 1 },
      { id: "b1a", parent: "b1", title: "Grand A", words: 1 },
    ];

    const tree = build(rows, [{ columnId: "title", direction: "asc" }]);

    expect(outline(tree)).toEqual([
      { id: "a", depth: 0, matchCount: 0, children: [] },
      {
        id: "b",
        depth: 0,
        matchCount: 0,
        children: [
          {
            id: "b1",
            depth: 1,
            matchCount: 0,
            children: [
              { id: "b1a", depth: 2, matchCount: 0, children: [] },
              { id: "b1b", depth: 2, matchCount: 0, children: [] },
            ],
          },
          { id: "b2", depth: 1, matchCount: 0, children: [] },
        ],
      },
    ]);
  });

  it("keeps a parent when only a loaded child passes the filter model and reports matchCount", () => {
    const rows: PageRow[] = [
      { id: "book", title: "Book", words: 100 },
      { id: "draft-1", parent: "book", title: "Draft one", words: 1 },
      { id: "draft-2", parent: "book", title: "Draft two", words: 2 },
      { id: "notes", parent: "book", title: "Notes", words: 3 },
      { id: "deep-draft", parent: "draft-1", title: "Deep draft", words: 1 },
    ];
    const filter: FilterModel = { search: "draft", columns: {} };

    const tree = build(rows, noSort, filter);

    expect(outline(tree)).toEqual([
      {
        id: "book",
        depth: 0,
        matchCount: 3,
        children: [
          {
            id: "draft-1",
            depth: 1,
            matchCount: 1,
            children: [{ id: "deep-draft", depth: 2, matchCount: 0, children: [] }],
          },
          { id: "draft-2", depth: 1, matchCount: 0, children: [] },
        ],
      },
    ]);
  });

  it("keeps a parent that passes the filter model itself with only its kept children", () => {
    const rows: PageRow[] = [
      { id: "draft-book", title: "Draft Book", words: 10 },
      { id: "draft-page", parent: "draft-book", title: "Draft page", words: 1 },
      { id: "appendix", parent: "draft-book", title: "Appendix", words: 2 },
      { id: "draft-note", title: "Draft note", words: 3 },
    ];
    const filter: FilterModel = { search: "draft", columns: {} };

    const tree = build(rows, noSort, filter);

    expect(outline(tree)).toEqual([
      {
        id: "draft-book",
        depth: 0,
        matchCount: 1,
        children: [{ id: "draft-page", depth: 1, matchCount: 0, children: [] }],
      },
      { id: "draft-note", depth: 0, matchCount: 0, children: [] },
    ]);
  });

  it("keeps every row with matchCount 0 when no filter is active", () => {
    const rows: PageRow[] = [
      { id: "book", title: "Book", words: 100 },
      { id: "chapter", parent: "book", title: "Chapter", words: 50 },
      { id: "scene", parent: "chapter", title: "Scene", words: 10 },
      { id: "other", title: "Other", words: 1 },
    ];

    const tree = build(rows);

    expect(outline(tree)).toEqual([
      {
        id: "book",
        depth: 0,
        matchCount: 0,
        children: [
          {
            id: "chapter",
            depth: 1,
            matchCount: 0,
            children: [{ id: "scene", depth: 2, matchCount: 0, children: [] }],
          },
        ],
      },
      { id: "other", depth: 0, matchCount: 0, children: [] },
    ]);
  });

  it("treats an orphan row as a root", () => {
    const rows: PageRow[] = [
      { id: "orphan", parent: "missing", title: "Orphan", words: 1 },
      { id: "no-parent", parent: null, title: "No parent", words: 2 },
      { id: "undefined-parent", title: "Undefined parent", words: 3 },
    ];

    const tree = build(rows);

    expect(outline(tree)).toEqual([
      { id: "orphan", depth: 0, matchCount: 0, children: [] },
      { id: "no-parent", depth: 0, matchCount: 0, children: [] },
      { id: "undefined-parent", depth: 0, matchCount: 0, children: [] },
    ]);
  });

  it("treats a row that is its own ancestor as a root without looping", () => {
    const rows: PageRow[] = [
      { id: "a", parent: "b", title: "A", words: 1 },
      { id: "b", parent: "a", title: "B", words: 2 },
      { id: "c", parent: "a", title: "C", words: 3 },
      { id: "self", parent: "self", title: "Self", words: 4 },
    ];

    const tree = build(rows);

    expect(outline(tree)).toEqual([
      {
        id: "a",
        depth: 0,
        matchCount: 0,
        children: [{ id: "c", depth: 1, matchCount: 0, children: [] }],
      },
      { id: "b", depth: 0, matchCount: 0, children: [] },
      { id: "self", depth: 0, matchCount: 0, children: [] },
    ]);
  });
});

describe("flattenTree", () => {
  const rows: PageRow[] = [
    { id: "book", title: "Book", words: 10 },
    { id: "chapter", parent: "book", title: "Chapter", words: 5 },
    { id: "scene", parent: "chapter", title: "Scene", words: 2 },
    { id: "other", title: "Other", words: 1 },
  ];

  it("lists rows in pre-order with depth and shows children only under expanded parents", () => {
    const tree = build(rows);

    expect(flattenTree(tree, new Set(["book"]))).toEqual([
      {
        id: "book",
        row: { id: "book", title: "Book", words: 10 },
        depth: 0,
        hasChildren: true,
        expanded: true,
        matchCount: 0,
      },
      {
        id: "chapter",
        row: { id: "chapter", parent: "book", title: "Chapter", words: 5 },
        depth: 1,
        hasChildren: true,
        expanded: false,
        matchCount: 0,
      },
      {
        id: "other",
        row: { id: "other", title: "Other", words: 1 },
        depth: 0,
        hasChildren: false,
        expanded: false,
        matchCount: 0,
      },
    ]);
  });

  it("shows grandchildren when their parent is also expanded", () => {
    const tree = build(rows);

    expect(flattenTree(tree, new Set(["book", "chapter"]))).toEqual([
      {
        id: "book",
        row: { id: "book", title: "Book", words: 10 },
        depth: 0,
        hasChildren: true,
        expanded: true,
        matchCount: 0,
      },
      {
        id: "chapter",
        row: { id: "chapter", parent: "book", title: "Chapter", words: 5 },
        depth: 1,
        hasChildren: true,
        expanded: true,
        matchCount: 0,
      },
      {
        id: "scene",
        row: { id: "scene", parent: "chapter", title: "Scene", words: 2 },
        depth: 2,
        hasChildren: false,
        expanded: false,
        matchCount: 0,
      },
      {
        id: "other",
        row: { id: "other", title: "Other", words: 1 },
        depth: 0,
        hasChildren: false,
        expanded: false,
        matchCount: 0,
      },
    ]);
  });

  it("shows only roots when nothing is expanded", () => {
    const tree = build(rows);

    expect(flattenTree(tree, new Set()).map((flatRow) => flatRow.id)).toEqual(["book", "other"]);
  });
});
