export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number {
  const sample = (a: number, b: number, s: number) => {
    const u = 1 - s;
    return 3 * u * u * s * a + 3 * u * s * s * b + s * s * s;
  };
  const slope = (a: number, b: number, s: number) => {
    const u = 1 - s;
    return 3 * u * u * a + 6 * u * s * (b - a) + 3 * s * s * (1 - b);
  };
  return (t: number) => {
    const x = Math.min(1, Math.max(0, t));
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let s = x;
    for (let i = 0; i < 8; i++) {
      const error = sample(x1, x2, s) - x;
      if (Math.abs(error) < 1e-6) break;
      const derivative = slope(x1, x2, s);
      if (Math.abs(derivative) < 1e-6) break;
      s -= error / derivative;
      if (s < 0) s = 0;
      else if (s > 1) s = 1;
    }
    let low = 0;
    let high = 1;
    for (let i = 0; i < 32; i++) {
      const value = sample(x1, x2, s) - x;
      if (Math.abs(value) < 1e-6) break;
      if (value < 0) low = s;
      else high = s;
      s = (low + high) / 2;
    }
    return sample(y1, y2, s);
  };
}

export const OUTLINE_EDGE_SAMPLES = 16;

export function edgeKeyframes(
  naturals: readonly number[],
  from: number,
  to: number,
  ease: (t: number) => number,
  samples = OUTLINE_EDGE_SAMPLES
): { offset: number; heights: number[] }[] {
  const tops: number[] = [];
  let top = 0;
  for (const natural of naturals) {
    tops.push(top);
    top += natural;
  }
  const stackBottom = top;

  const uniforms: number[] = [];
  for (let k = 0; k <= samples; k++) {
    uniforms.push(k / samples);
  }

  const lowEdge = Math.min(from, to);
  const highEdge = Math.max(from, to);
  const crossings: number[] = [];
  for (const boundary of [...tops, stackBottom]) {
    if (boundary <= lowEdge || boundary >= highEdge) continue;
    const target = (boundary - from) / (to - from);
    let low = 0;
    let high = 1;
    for (let i = 0; i < 40; i++) {
      const mid = (low + high) / 2;
      if (ease(mid) < target) low = mid;
      else high = mid;
    }
    crossings.push((low + high) / 2);
  }

  crossings.sort((a, b) => a - b);
  const merged = uniforms.sort((a, b) => a - b);
  for (const crossing of crossings) {
    const duplicate = merged.some((offset) => Math.abs(offset - crossing) <= 1e-6);
    if (!duplicate) merged.push(crossing);
  }
  merged.sort((a, b) => a - b);
  merged[0] = 0;
  merged[merged.length - 1] = 1;

  return merged.map((offset) => {
    const edge = from + (to - from) * ease(offset);
    const heights = naturals.map((natural, i) => Math.min(natural, Math.max(0, edge - tops[i])));
    return { offset, heights };
  });
}
