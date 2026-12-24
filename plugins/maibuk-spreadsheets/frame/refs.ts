export const LAST_ROW = 1_048_576;
export const LAST_COLUMN = 16_384;

export interface CellRange {
  r1: number;
  c1: number;
  r2: number;
  c2: number;
}

export type AxisEdit = { axis: "row" | "column"; at: number; count: number } & (
  | { kind: "insert" | "delete" }
  | { kind: "move"; delta: number }
);

type Span = [start: number, end: number];

function movedIndex(index: number, at: number, count: number, delta: number): number {
  const last = at + count - 1;
  if (index >= at && index <= last) return index + delta;
  if (index > last && index <= last + delta) return index - count;
  if (index < at && index >= at + delta) return index + count;
  return index;
}

function remapSpan([start, end]: Span, limit: number, edit: AxisEdit): Span | null {
  if (start === 1 && end === limit) return [start, end];
  const { at, count } = edit;
  if (edit.kind === "move") {
    const low = Math.min(at, at + edit.delta);
    const high = Math.max(at, at + edit.delta) + count - 1;
    if (start <= low && end >= high) return [start, end];
    const a = movedIndex(start, at, count, edit.delta);
    const b = movedIndex(end, at, count, edit.delta);
    return [Math.min(a, b), Math.max(a, b)];
  }
  if (edit.kind === "insert") {
    const nextStart = at <= start ? start + count : start;
    const nextEnd = at <= end ? end + count : end;
    return nextStart > limit ? null : [nextStart, Math.min(nextEnd, limit)];
  }
  const nextStart = start < at ? start : Math.max(at, start - count);
  const nextEnd = end < at ? end : Math.max(at - 1, end - count);
  return nextStart > nextEnd ? null : [nextStart, nextEnd];
}

export function remapRange(range: CellRange, edit: AxisEdit): CellRange | null {
  if (edit.axis === "row") {
    const span = remapSpan([range.r1, range.r2], LAST_ROW, edit);
    return span && { ...range, r1: span[0], r2: span[1] };
  }
  const span = remapSpan([range.c1, range.c2], LAST_COLUMN, edit);
  return span && { ...range, c1: span[0], c2: span[1] };
}

export function sameRange(a: CellRange, b: CellRange): boolean {
  return a.r1 === b.r1 && a.c1 === b.c1 && a.r2 === b.r2 && a.c2 === b.c2;
}

function columnNumber(letters: string): number {
  let value = 0;
  for (const letter of letters.toUpperCase()) value = value * 26 + letter.charCodeAt(0) - 64;
  return value;
}

function columnLetters(column: number): string {
  let letters = "";
  for (let rest = column; rest > 0; rest = Math.floor((rest - 1) / 26)) {
    letters = String.fromCharCode(65 + ((rest - 1) % 26)) + letters;
  }
  return letters;
}

const TARGET = /^(?:'((?:[^']|'')+)'|([^'!]+))!([^!]+)$/;
const CORNER = /^\$?([A-Z]{1,3})?\$?(\d{1,7})?$/i;

export function parseTarget(target: string): { sheet: string; range: CellRange } | null {
  const match = TARGET.exec(target.trim());
  if (!match) return null;
  const corners = match[3].split(":").map((corner) => CORNER.exec(corner));
  if (corners.length > 2) return null;
  const first = corners[0];
  const last = corners[corners.length - 1];
  if (!first || !last) return null;
  const hasColumn = first[1] !== undefined;
  const hasRow = first[2] !== undefined;
  if (hasColumn !== (last[1] !== undefined) || hasRow !== (last[2] !== undefined)) return null;
  if (!(hasColumn || hasRow) || (corners.length === 1 && !(hasColumn && hasRow))) return null;
  const columns = hasColumn ? [columnNumber(first[1]), columnNumber(last[1])] : [1, LAST_COLUMN];
  const rows = hasRow ? [Number(first[2]), Number(last[2])] : [1, LAST_ROW];
  const range = {
    r1: Math.min(...rows),
    c1: Math.min(...columns),
    r2: Math.max(...rows),
    c2: Math.max(...columns),
  };
  if (range.r1 < 1 || range.r2 > LAST_ROW || range.c2 > LAST_COLUMN) return null;
  return { sheet: match[1]?.replaceAll("''", "'") ?? match[2], range };
}

function quotedSheet(name: string): string {
  const plain = /^[A-Z_]\w*$/i.test(name);
  const looksLikeCell = /^(?:[A-Z]{1,3}\d+|R\d*C?\d*|C\d*)$/i.test(name);
  return plain && !looksLikeCell ? name : `'${name.replaceAll("'", "''")}'`;
}

export function formatTarget(sheet: string, { r1, c1, r2, c2 }: CellRange): string {
  const prefix = `${quotedSheet(sheet)}!`;
  const [left, right] = [`$${columnLetters(c1)}`, `$${columnLetters(c2)}`];
  if (r1 === 1 && r2 === LAST_ROW) return `${prefix}${left}:${right}`;
  if (c1 === 1 && c2 === LAST_COLUMN) return `${prefix}$${r1}:$${r2}`;
  const start = `${left}$${r1}`;
  const end = `${right}$${r2}`;
  return prefix + (start === end ? start : `${start}:${end}`);
}
