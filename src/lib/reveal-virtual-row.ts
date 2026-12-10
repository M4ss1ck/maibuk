export const REVEAL_VIRTUAL_ROW_FRAMES = 3;

export interface RevealVirtualRowOptions {
  getScroll: () => HTMLElement | null;
  findRow: (id: string) => HTMLElement | null;
  estimatedTop: (id: string) => number | null;
  id: string;
  onRow: (row: HTMLElement) => void;
  onMissing?: () => void;
  frames?: number;
}

export function revealVirtualRow({
  getScroll,
  findRow,
  estimatedTop,
  id,
  onRow,
  onMissing,
  frames = REVEAL_VIRTUAL_ROW_FRAMES,
}: RevealVirtualRowOptions): () => void {
  let pending: number | null = null;
  let cancelled = false;

  const attempt = (framesLeft: number): void => {
    pending = null;
    if (cancelled) return;
    const row = findRow(id);
    if (row) {
      row.scrollIntoView({ block: "nearest" });
      onRow(row);
      return;
    }
    const scroll = getScroll();
    const top = estimatedTop(id);
    if (!scroll || top === null || framesLeft === 0) {
      onMissing?.();
      return;
    }
    scroll.scrollTop = top;
    pending = requestAnimationFrame(() => attempt(framesLeft - 1));
  };

  attempt(frames);

  return () => {
    cancelled = true;
    if (pending !== null) cancelAnimationFrame(pending);
  };
}
