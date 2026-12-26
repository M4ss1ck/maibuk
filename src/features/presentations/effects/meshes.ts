import type { LetterCell } from "@/features/presentations/effects/letters";

export type MeshKind = "sheet" | "tiles" | "shards" | "hexagons" | "letters";

export const VERTEX_FLOATS = 8;

type Point = readonly [number, number];

export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

export function gridFor(pieces: number, aspect: number): { columns: number; rows: number } {
  const along = (ratio: number) => Math.max(1, Math.round(pieces * Math.min(1, ratio)));
  return { columns: along(aspect), rows: along(1 / aspect) };
}

class Mesh {
  readonly floats: number[] = [];
  private readonly random = seededRandom(7);

  piece(corners: readonly Point[], centre?: Point, order?: number): void {
    const mean = (axis: 0 | 1) =>
      corners.reduce((sum, corner) => sum + corner[axis], 0) / corners.length;
    const [x, y] = centre ?? [mean(0), mean(1)];
    const random = [order ?? this.random(), this.random(), this.random(), this.random()];
    for (let index = 1; index < corners.length - 1; index += 1) {
      for (const corner of [corners[0], corners[index], corners[index + 1]]) {
        this.floats.push(corner[0], corner[1], x, y, ...random);
      }
    }
  }
}

function tiles(mesh: Mesh, columns: number, rows: number): void {
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const [left, right] = [column / columns, (column + 1) / columns];
      const [bottom, top] = [row / rows, (row + 1) / rows];
      const corners: Point[] = [
        [left, bottom],
        [right, bottom],
        [right, top],
        [left, top],
      ];
      const splitsUpward = column < columns / 2 === row >= rows / 2;
      mesh.piece(splitsUpward ? corners : [...corners.slice(1), corners[0]]);
    }
  }
}

function shards(mesh: Mesh, columns: number, rows: number): void {
  const random = seededRandom(11);
  const jitter = (at: number, count: number) =>
    at === 0 || at === count ? at / count : (at + (random() - 0.5) * 0.8) / count;
  const points: Point[][] = [];
  for (let row = 0; row <= rows; row += 1) {
    points.push([]);
    for (let column = 0; column <= columns; column += 1) {
      points[row].push([jitter(column, columns), jitter(row, rows)]);
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const [a, b] = [points[row][column], points[row][column + 1]];
      const [d, c] = [points[row + 1][column], points[row + 1][column + 1]];
      const split = random() < 0.5;
      mesh.piece(split ? [a, b, c] : [a, b, d]);
      mesh.piece(split ? [a, c, d] : [b, c, d]);
    }
  }
}

function hexagons(mesh: Mesh, columns: number, aspect: number): void {
  const radius = 1 / (columns * Math.sqrt(3));
  const rows = Math.ceil(1 / aspect / (radius * 1.5)) + 1;
  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      const x = (column + (row % 2 ? 0.5 : 0)) / columns;
      const y = row * radius * 1.5;
      const corners = Array.from({ length: 6 }, (_, side): Point => {
        const angle = ((side + 0.5) * Math.PI) / 3;
        return [x + Math.cos(angle) * radius, (y + Math.sin(angle) * radius) * aspect];
      });
      mesh.piece(corners, [x, y * aspect]);
    }
  }
}

export function buildLetterMesh(cells: readonly LetterCell[]): Float32Array {
  const mesh = new Mesh();
  for (const [index, { left, top, right, bottom }] of cells.entries()) {
    const corners: Point[] = [
      [left, 1 - bottom],
      [right, 1 - bottom],
      [right, 1 - top],
      [left, 1 - top],
    ];
    mesh.piece(corners, undefined, (index + 1) / cells.length);
  }
  return new Float32Array(mesh.floats);
}

export function buildMesh(
  kind: MeshKind,
  columns: number,
  rows: number,
  aspect: number
): Float32Array {
  const mesh = new Mesh();
  if (kind === "shards") shards(mesh, columns, rows);
  else if (kind === "hexagons") hexagons(mesh, columns, aspect);
  else tiles(mesh, columns, rows);
  return new Float32Array(mesh.floats);
}
