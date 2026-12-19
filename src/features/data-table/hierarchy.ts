import { cellValue } from "@/features/data-table/columns";
import { activeFilterCount, filterRows } from "@/features/data-table/filter";
import { compareValues, sortRows } from "@/features/data-table/sort";
import type { DataTableColumn, FilterModel, RowId, SortState } from "@/features/data-table/types";

export type AggregationFn = "sum" | "avg" | "min" | "max" | "count";

export interface AggregationSpec {
  columnId: string;
  fn: AggregationFn;
}

export interface TreeNode<Row> {
  id: RowId;
  row: Row;
  depth: number;
  children: TreeNode<Row>[];
  matchCount: number;
}

export interface FlatRow<Row> {
  id: RowId;
  row: Row;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  matchCount: number;
}

export interface GroupNode<Row> {
  key: string;
  value: unknown;
  rows: Row[];
  count: number;
  aggregates: Record<string, number | undefined>;
}

export type GroupFlatRow<Row> =
  | {
      type: "group";
      key: string;
      count: number;
      aggregates: Record<string, number | undefined>;
      expanded: boolean;
    }
  | { type: "row"; id: RowId; row: Row; groupKey: string };

export interface BuildTreeOptions<Row> {
  columns: DataTableColumn<Row>[];
  getRowId: (row: Row) => RowId;
  getParentId: (row: Row) => RowId | null | undefined;
  sort: SortState;
  filter: FilterModel;
  locale: string;
}

export interface BuildGroupsOptions<Row> {
  columns: DataTableColumn<Row>[];
  groupBy: string;
  aggregations?: AggregationSpec[];
  sort: SortState;
  filter: FilterModel;
  locale: string;
}

export function resolveHierarchy(input: {
  tree?: unknown;
  groupBy?: unknown;
}): "flat" | "tree" | "group" {
  const hasTree = Boolean(input.tree);
  const hasGroups = Boolean(input.groupBy);
  if (hasTree && hasGroups) {
    throw new Error("A Data Table has tree rows or groups, not both");
  }
  if (hasTree) return "tree";
  if (hasGroups) return "group";
  return "flat";
}

export function buildTree<Row>(rows: Row[], options: BuildTreeOptions<Row>): TreeNode<Row>[] {
  const { columns, getRowId, getParentId, sort, filter, locale } = options;
  const sortedRows = sortRows(rows, columns, sort, locale);
  const nodeById = new Map<RowId, TreeNode<Row>>();
  const parentById = new Map<RowId, RowId | null>();
  for (const row of sortedRows) {
    const id = getRowId(row);
    parentById.set(id, getParentId(row) ?? null);
    nodeById.set(id, { id, row, depth: 0, children: [], matchCount: 0 });
  }

  const roots: TreeNode<Row>[] = [];
  for (const row of sortedRows) {
    const id = getRowId(row);
    const node = nodeById.get(id);
    if (node === undefined) continue;
    const parentId = parentById.get(id) ?? null;
    const parent = parentId === null ? undefined : nodeById.get(parentId);
    if (parent === undefined || isOwnAncestor(id, parentById)) {
      roots.push(node);
      continue;
    }
    parent.children.push(node);
  }

  const active = activeFilterCount(filter) > 0;
  const passingIds = active
    ? new Set(filterRows(rows, columns, filter).map((row) => getRowId(row)))
    : null;

  const visit = (node: TreeNode<Row>, depth: number): boolean => {
    node.depth = depth;
    const keptChildren: TreeNode<Row>[] = [];
    let matchCount = 0;
    for (const child of node.children) {
      const kept = visit(child, depth + 1);
      if (!kept) continue;
      keptChildren.push(child);
      if (passingIds !== null) {
        matchCount += child.matchCount + (passingIds.has(child.id) ? 1 : 0);
      }
    }
    node.children = keptChildren;
    node.matchCount = matchCount;
    if (passingIds === null) return true;
    return passingIds.has(node.id) || keptChildren.length > 0;
  };

  return roots.filter((root) => visit(root, 0));
}

export function flattenTree<Row>(
  nodes: TreeNode<Row>[],
  expandedIds: ReadonlySet<RowId>
): FlatRow<Row>[] {
  const flat: FlatRow<Row>[] = [];
  const walk = (node: TreeNode<Row>) => {
    const expanded = expandedIds.has(node.id);
    flat.push({
      id: node.id,
      row: node.row,
      depth: node.depth,
      hasChildren: node.children.length > 0,
      expanded,
      matchCount: node.matchCount,
    });
    if (!expanded) return;
    for (const child of node.children) walk(child);
  };
  for (const node of nodes) walk(node);
  return flat;
}

export function buildGroups<Row>(rows: Row[], options: BuildGroupsOptions<Row>): GroupNode<Row>[] {
  const { columns, groupBy, aggregations = [], sort, filter, locale } = options;
  const columnsById = new Map(columns.map((column) => [column.id, column]));
  const groupColumn = columnsById.get(groupBy);
  if (groupColumn === undefined) throw new Error(`Unknown column: ${groupBy}`);
  for (const aggregation of aggregations) {
    if (!columnsById.has(aggregation.columnId)) {
      throw new Error(`Unknown column: ${aggregation.columnId}`);
    }
  }

  const filteredRows = filterRows(rows, columns, filter);
  const buckets = new Map<string, { value: unknown; rows: Row[] }>();
  for (const row of filteredRows) {
    const rawValue = cellValue(groupColumn, row);
    const key = rawValue === null || rawValue === undefined ? "" : String(rawValue);
    let bucket = buckets.get(key);
    if (bucket === undefined) {
      bucket = { value: rawValue === null || rawValue === undefined ? null : rawValue, rows: [] };
      buckets.set(key, bucket);
    }
    bucket.rows.push(row);
  }

  const groups: GroupNode<Row>[] = [];
  for (const [key, bucket] of buckets) {
    groups.push({
      key,
      value: bucket.value,
      rows: sortRows(bucket.rows, columns, sort, locale),
      count: bucket.rows.length,
      aggregates: aggregateRows(bucket.rows, columnsById, aggregations),
    });
  }
  groups.sort((left, right) => compareValues(left.value, right.value, groupColumn.kind, locale));
  return groups;
}

export function flattenGroups<Row>(
  groups: GroupNode<Row>[],
  expandedKeys: ReadonlySet<string>,
  getRowId: (row: Row) => RowId
): GroupFlatRow<Row>[] {
  const flat: GroupFlatRow<Row>[] = [];
  for (const group of groups) {
    const expanded = expandedKeys.has(group.key);
    flat.push({
      type: "group",
      key: group.key,
      count: group.count,
      aggregates: group.aggregates,
      expanded,
    });
    if (!expanded) continue;
    for (const row of group.rows) {
      flat.push({ type: "row", id: getRowId(row), row, groupKey: group.key });
    }
  }
  return flat;
}

function isOwnAncestor(id: RowId, parentById: Map<RowId, RowId | null>): boolean {
  let current: RowId | null = parentById.get(id) ?? null;
  const visited = new Set<RowId>();
  while (current !== null) {
    if (current === id) return true;
    if (visited.has(current)) return false;
    visited.add(current);
    const parent = parentById.get(current);
    if (parent === undefined) return false;
    current = parent;
  }
  return false;
}

function aggregateRows<Row>(
  rows: Row[],
  columnsById: Map<string, DataTableColumn<Row>>,
  aggregations: AggregationSpec[]
): Record<string, number | undefined> {
  const aggregates: Record<string, number | undefined> = {};
  for (const { columnId, fn } of aggregations) {
    const column = columnsById.get(columnId);
    if (column === undefined) continue;
    const values = rows.map((row) => cellValue(column, row));
    aggregates[`${columnId}:${fn}`] = aggregateColumn(values, fn);
  }
  return aggregates;
}

function aggregateColumn(values: unknown[], fn: AggregationFn): number | undefined {
  if (fn === "count") {
    return values.filter((value) => value !== null && value !== undefined).length;
  }
  const numbers: number[] = [];
  for (const value of values) {
    if (typeof value === "number" && !Number.isNaN(value)) numbers.push(value);
  }
  if (numbers.length === 0) return undefined;
  switch (fn) {
    case "sum":
      return numbers.reduce((total, number) => total + number, 0);
    case "avg":
      return numbers.reduce((total, number) => total + number, 0) / numbers.length;
    case "min":
      return numbers.reduce((lowest, number) => (number < lowest ? number : lowest));
    case "max":
      return numbers.reduce((highest, number) => (number > highest ? number : highest));
  }
}
