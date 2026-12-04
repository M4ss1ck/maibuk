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
