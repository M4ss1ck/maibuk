import PoissonDiskSampling from "poisson-disk-sampling";
import { pointsBounds, seededRandom } from "./geometry";
import type { MapPoint } from "./maps";

const SCATTER_TRIES = 10;

export const DEFAULT_SCATTER_SPACING_MM = 8;
export const MIN_SCATTER_SPACING_MM = 3;
export const MAX_SCATTER_SPACING_MM = 30;

export function newScatterSeed(): number {
  const bytes = new Uint8Array(4);
  crypto.getRandomValues(bytes);
  const value = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  return (value % 0x7fff_ffff) + 1;
}

function insideRings(rings: readonly (readonly MapPoint[])[], point: MapPoint): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let index = 0; index < ring.length; index++) {
      const a = ring[index];
      const b = ring[(index + 1) % ring.length];
      const startsAbove = a[1] > point[1];
      const endsAbove = b[1] > point[1];
      if (startsAbove === endsAbove) continue;
      if (point[0] < a[0] + ((point[1] - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) inside = !inside;
    }
  }
  return inside;
}

export function scatterPoints(
  rings: readonly (readonly MapPoint[])[],
  spacingMm: number,
  seed: number,
  pageWidthMm: number,
  pageHeightMm: number
): MapPoint[] {
  if (!Number.isFinite(spacingMm) || spacingMm <= 0) return [];
  if (!(pageWidthMm > 0) || !(pageHeightMm > 0)) return [];
  const area = rings.filter((ring) => ring.length >= 3);
  const bounds = pointsBounds(area.flat());
  if (bounds === null || bounds.minX === bounds.maxX || bounds.minY === bounds.maxY) return [];
  const sampler = new PoissonDiskSampling(
    {
      shape: [pageWidthMm, pageHeightMm],
      minDistance: spacingMm,
      tries: SCATTER_TRIES,
    },
    seededRandom(seed)
  );
  return sampler
    .fill()
    .map(([x, y]): MapPoint => [x, y])
    .filter((point) => insideRings(area, point));
}
