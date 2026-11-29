/* Highlights (#959): the five colors, how each is drawn, and the anchoring
   that keeps a Highlight on the same words. A Highlight is stored as
   character offsets into its section's text, counted over every text node in
   tree order (what Range.toString() counts), so a font size, a text setting,
   or a Reading Theme never moves it. Painting wraps the covered text in
   <mark> elements inside the section's shadow root; unpainting puts the text
   back exactly as it was. */

import type { Highlight, HighlightColor } from "./types";

export const HIGHLIGHT_COLORS: readonly HighlightColor[] = [
  "yellow",
  "green",
  "blue",
  "pink",
  "purple",
];

/** A color's fill on the page, in any Reading Theme (tokens.css). */
export function highlightFill(color: HighlightColor): string {
  return `var(--highlight-${color})`;
}

/** A color's swatch in the selection menu and the note editor (tokens.css). */
export function highlightSwatch(color: HighlightColor): string {
  return `var(--highlight-swatch-${color})`;
}

/**
 * The inline style a Highlight's marks carry: the fill always, and in E-ink
 * Mode the color's underline style too, so five Highlights stay apart on a
 * grayscale panel. The stored color never changes.
 */
export function highlightStyle(color: HighlightColor, eink: boolean): string {
  const base = `background-color:${highlightFill(color)};color:inherit;border-radius:2px;`;
  return eink
    ? `${base}text-decoration:underline var(--highlight-underline-${color});text-underline-offset:4px;`
    : base;
}

/** The offset of a boundary point in `root`'s text. */
function offsetOf(root: Node, node: Node, offset: number): number {
  const range = (root.ownerDocument ?? document).createRange();
  range.setStart(root, 0);
  range.setEnd(node, offset);
  return range.toString().length;
}

/** A range's character offsets in `root`'s text, or null when it leaves `root` or is empty. */
export function offsetsOf(root: Node, range: Range): { start: number; end: number } | null {
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  const start = offsetOf(root, range.startContainer, range.startOffset);
  const end = offsetOf(root, range.endContainer, range.endOffset);
  return end > start ? { start, end } : null;
}

/** A collapsed Range at character `offset` of `root`'s text, or null past its end. */
export function rangeAt(root: Node, offset: number): Range | null {
  let base = 0;
  for (const node of allText(root)) {
    if (offset <= base + node.data.length) {
      const range = (root.ownerDocument ?? document).createRange();
      range.setStart(node, offset - base);
      return range;
    }
    base += node.data.length;
  }
  return null;
}

/** Every text node under `root`, in tree order. */
function allText(root: Node): Text[] {
  const nodes: Text[] = [];
  const walker = (root.ownerDocument ?? document).createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
}

const XHTML = "http://www.w3.org/1999/xhtml";

/**
 * Wraps the text between `start` and `end` in marks for `highlight`, one per
 * text node it crosses, and puts the note dot after the last one. Text in an
 * SVG or MathML element is counted but never wrapped, since a <mark> there
 * would not draw.
 */
function paintOne(root: Node, highlight: Highlight, eink: boolean): void {
  const doc = root.ownerDocument ?? document;
  let base = 0;
  let last: HTMLElement | null = null;
  for (const node of allText(root)) {
    const length = node.data.length;
    const from = Math.max(highlight.start - base, 0);
    const to = Math.min(highlight.end - base, length);
    base += length;
    if (to <= from) {
      if (base >= highlight.end) break;
      continue;
    }
    const parent = node.parentElement;
    if (!parent || parent.namespaceURI !== XHTML) continue;
    let target = node;
    if (from > 0) target = target.splitText(from);
    if (to - from < target.data.length) target.splitText(to - from);
    const mark = doc.createElement("mark");
    mark.className = "reader-hl";
    mark.dataset.highlight = highlight.id;
    mark.dataset.color = highlight.color;
    mark.setAttribute("style", highlightStyle(highlight.color, eink));
    target.replaceWith(mark);
    mark.append(target);
    last = mark;
    if (base >= highlight.end) break;
  }
  if (last && highlight.note !== "") {
    const dot = doc.createElement("span");
    dot.className = "reader-hl-dot";
    dot.dataset.highlight = highlight.id;
    dot.setAttribute("aria-hidden", "true");
    dot.setAttribute(
      "style",
      "display:inline-block;width:6px;height:6px;margin:0 0 0 2px;border-radius:50%;" +
        "background:currentColor;vertical-align:super;"
    );
    last.after(dot);
  }
}

/** Removes every mark and note dot under `root`, leaving its text as it was. */
export function unpaintHighlights(root: ParentNode): void {
  for (const dot of Array.from(root.querySelectorAll(".reader-hl-dot"))) dot.remove();
  const parents = new Set<Node>();
  for (const mark of Array.from(root.querySelectorAll(".reader-hl"))) {
    const parent = mark.parentNode;
    if (!parent) continue;
    mark.replaceWith(...Array.from(mark.childNodes));
    parents.add(parent);
  }
  for (const parent of parents) parent.normalize();
}

/** Redraws the Highlights of `section` under `root`. */
export function paintHighlights(
  root: HTMLElement,
  highlights: readonly Highlight[],
  section: number,
  eink: boolean
): void {
  unpaintHighlights(root);
  for (const highlight of highlights) {
    if (highlight.section === section) paintOne(root, highlight, eink);
  }
}

/** The Highlight an exact or overlapping stretch of `section` falls in, or null. */
export function highlightAt(
  highlights: readonly Highlight[],
  section: number,
  start: number,
  end: number
): Highlight | null {
  return (
    highlights.find(
      (highlight) => highlight.section === section && highlight.start < end && start < highlight.end
    ) ?? null
  );
}
