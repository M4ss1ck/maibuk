import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

export type OutlineKind = "heading" | "sceneBreak";

export interface OutlineItem {
  pos: number;
  type: OutlineKind;
  level: number;
  text: string;
}

type BuildItem = (node: ProseMirrorNode, pos: number) => OutlineItem;

// Adding a kind is one new entry here; the walker below stays the same.
const builders: Record<OutlineKind, BuildItem> = {
  heading: (node, pos) => ({
    pos,
    type: "heading",
    level: typeof node.attrs.level === "number" ? node.attrs.level : 1,
    text: node.textContent.trim(),
  }),
  sceneBreak: (_node, pos) => ({ pos, type: "sceneBreak", level: 0, text: "" }),
};

export function buildOutline(doc: ProseMirrorNode, kinds: readonly OutlineKind[]): OutlineItem[] {
  const items: OutlineItem[] = [];
  doc.forEach((node, offset) => {
    for (const kind of kinds) {
      if (node.type.name === kind) {
        items.push(builders[kind](node, offset));
        break;
      }
    }
  });
  return items;
}

export const RAIL_WIDTH = 24;
export const RAIL_GAP = 12;
export const RAIL_ROW_IDEAL = 10;
export const RAIL_ROW_MIN = 4;

export function railLineWidth(level: number): number {
  return Math.max(8, RAIL_WIDTH - (level - 1) * 6);
}

export function railPlacement(pageLeft: number, textLeft: number): number | null {
  if (pageLeft >= RAIL_WIDTH + RAIL_GAP) return pageLeft - RAIL_GAP - RAIL_WIDTH;
  const padding = textLeft - pageLeft;
  if (padding >= RAIL_WIDTH + 4) return pageLeft + Math.floor((padding - RAIL_WIDTH) / 2);
  return null;
}

export function findCurrentIndex(tops: readonly (number | null)[], viewTop: number): number {
  let index = -1;
  for (let i = 0; i < tops.length; i++) {
    const top = tops[i];
    if (top !== null && top <= viewTop + 1) index = i;
  }
  return index;
}

export function railRowHeight(
  count: number,
  available: number
): { rowHeight: number; overflows: boolean } {
  const ideal = count > 0 ? available / count : RAIL_ROW_IDEAL;
  const rowHeight = Math.min(RAIL_ROW_IDEAL, Math.max(RAIL_ROW_MIN, ideal));
  return { rowHeight, overflows: count * rowHeight > available };
}
