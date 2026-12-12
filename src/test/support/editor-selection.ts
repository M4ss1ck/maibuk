import { act } from "@testing-library/react";

function textNodesIn(root: HTMLElement): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current = walker.nextNode();
  while (current) {
    nodes.push(current as Text);
    current = walker.nextNode();
  }
  return nodes;
}

function locate(nodes: Text[], offset: number): { node: Text; offset: number } {
  let remaining = offset;
  for (const node of nodes) {
    if (remaining <= node.textContent.length) {
      return { node, offset: remaining };
    }
    remaining -= node.textContent.length;
  }
  const last = nodes[nodes.length - 1];
  if (!last) {
    throw new Error("selectEditorTextRange: no text to select");
  }
  return { node: last, offset: last.textContent.length };
}

export function selectEditorTextRange(editor: HTMLElement, start: number, end: number): void {
  const nodes = textNodesIn(editor);
  const total = nodes.reduce((sum, node) => sum + node.textContent.length, 0);
  if (start < 0 || end < start || end > total) {
    throw new Error(`selectEditorTextRange: [${start}, ${end}) outside 0..${total}`);
  }
  const from = locate(nodes, start);
  const to = locate(nodes, end);
  act(() => {
    document.getSelection()?.setBaseAndExtent(from.node, from.offset, to.node, to.offset);
    document.dispatchEvent(new Event("selectionchange"));
  });
}
