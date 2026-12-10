import { getFocusableTreeWalker } from "react-aria/private/focus/FocusScope";
import { isTabbable } from "react-aria/private/utils/isFocusable";
import { isOutsideLayer } from "@/lib/top-layer";
import { type Direction, pickInDirection } from "@/lib/arrow-navigation/geometry";

export type ArrowKey = "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight";

export const DIRECTION: Record<ArrowKey, Direction> = {
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
};

const COMPOSITE =
  '[role="grid"], [role="listbox"], [role="tree"], [role="treegrid"], [role="toolbar"], [role="tablist"], [role="radiogroup"], [role="menubar"]';

const ROVING_ITEM = ["row", "option", "tab", "treeitem", "gridcell", "radio"]
  .map((role) => `[role="${role}"][tabindex="0"]`)
  .join(", ");

const OWNER_ROLES = new Set(["slider", "spinbutton", "combobox", "separator"]);

const NON_TEXT_INPUTS = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "image",
  "radio",
  "reset",
  "submit",
]);

export function isTextEntry(el: Element): boolean {
  if (el instanceof HTMLElement && el.isContentEditable) return true;
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(el.type);
  return el.closest('[contenteditable="true"]') !== null;
}

export function ownsArrows(el: Element): boolean {
  if (isTextEntry(el)) return true;
  const role = el.getAttribute("role");
  if (role && OWNER_ROLES.has(role)) return true;
  if (el.getAttribute("aria-haspopup") === "listbox") return true;
  return el.closest('[data-owns-arrows], [role="menu"], [data-trigger]') !== null;
}

export function widgetOf(el: Element): Element {
  return el.closest(COMPOSITE) ?? el;
}

function orientation(widget: Element): "horizontal" | "vertical" {
  const explicit = widget.getAttribute("aria-orientation");
  if (explicit === "horizontal" || explicit === "vertical") return explicit;
  const role = widget.getAttribute("role");
  return role === "toolbar" || role === "tablist" || role === "menubar" ? "horizontal" : "vertical";
}

function isVerticalKey(key: ArrowKey): boolean {
  return key === "ArrowUp" || key === "ArrowDown";
}

export function focusablesIn(root: Element, tabbable: boolean): HTMLElement[] {
  const walker = getFocusableTreeWalker(root, { tabbable });
  walker.currentNode = root;
  const found: HTMLElement[] = [];
  let node = walker.nextNode();
  while (node) {
    if (node instanceof HTMLElement) found.push(node);
    node = walker.nextNode();
  }
  return found;
}

function isTwoDimensional(widget: Element): boolean {
  return widget.getAttribute("data-layout") === "grid";
}

export type ArrowOutcome =
  | { kind: "inside" }
  | { kind: "edge" }
  | { kind: "move"; to: HTMLElement };

export function arrowOutcome(el: HTMLElement, key: ArrowKey): ArrowOutcome {
  const widget = widgetOf(el);
  if (widget === el && !el.matches(COMPOSITE)) return { kind: "edge" };
  const role = widget.getAttribute("role");
  const vertical = isVerticalKey(key);

  if (role === "radiogroup" || role === "menubar") return { kind: "inside" };

  if (role === "toolbar") {
    if (vertical === (orientation(widget) === "vertical")) {
      const row = vertical ? widget.parentElement?.closest('[role="row"]') : null;
      return row instanceof HTMLElement ? nestedOutcome(el, widget, row, key) : { kind: "inside" };
    }
    const items = focusablesIn(widget, false);
    const to = pickInDirection(
      el.getBoundingClientRect(),
      items
        .filter((item) => item !== el)
        .map((item) => ({ rect: item.getBoundingClientRect(), id: item })),
      DIRECTION[key]
    );
    return to ? { kind: "move", to } : { kind: "edge" };
  }

  if (role === "tablist") {
    return vertical === (orientation(widget) === "vertical")
      ? { kind: "inside" }
      : { kind: "edge" };
  }

  if (role === "tree" || role === "treegrid") {
    if (vertical) return { kind: "inside" };
    const row = el.closest('[role="row"], [role="treeitem"]');
    if (!row) return { kind: "edge" };
    const expanded = row.getAttribute("aria-expanded");
    if (key === "ArrowRight") return expanded === "false" ? { kind: "inside" } : { kind: "edge" };
    const topLevel = (row.getAttribute("aria-level") ?? "1") === "1";
    const collapsible = expanded === "true" && !row.hasAttribute("data-keeps-open");
    return !collapsible && topLevel && row === el ? { kind: "edge" } : { kind: "inside" };
  }

  if (isWrappedRow(widget)) return wrappedRowOutcome(el, widget, key);

  if (vertical) return { kind: "inside" };
  if (isTwoDimensional(widget)) return gridOutcome(el, widget, key);
  if (orientation(widget) === "horizontal") return { kind: "inside" };
  const row = el.closest('[role="row"]');
  if (!row) return { kind: "edge" };
  if (key === "ArrowLeft") return row === el ? { kind: "edge" } : { kind: "inside" };
  const children = focusablesIn(row, false);
  return children.length === 0 || children[children.length - 1] === el
    ? { kind: "edge" }
    : { kind: "inside" };
}

function isWrappedRow(widget: Element): boolean {
  return (
    widget.getAttribute("role") === "listbox" &&
    isTwoDimensional(widget) &&
    widget.getAttribute("aria-orientation") === "horizontal"
  );
}

function wrappedRowOutcome(el: HTMLElement, widget: Element, key: ArrowKey): ArrowOutcome {
  const item = el.closest('[role="option"]');
  if (!item || !widget.contains(item)) return { kind: "edge" };
  if (el !== item) return { kind: "inside" };
  const items = [...widget.querySelectorAll<HTMLElement>('[role="option"]')].filter(
    (option) => option.getAttribute("aria-disabled") !== "true"
  );
  if (!isVerticalKey(key)) {
    const to = items[items.indexOf(el) + (key === "ArrowRight" ? 1 : -1)];
    return to ? { kind: "move", to } : { kind: "edge" };
  }
  const to = pickInDirection(
    el.getBoundingClientRect(),
    items
      .filter((option) => option !== el)
      .map((option) => ({ rect: option.getBoundingClientRect(), id: option })),
    DIRECTION[key]
  );
  return to ? { kind: "move", to } : { kind: "edge" };
}

function nestedOutcome(
  el: HTMLElement,
  widget: Element,
  row: HTMLElement,
  key: ArrowKey
): ArrowOutcome {
  const items = focusablesIn(widget, false);
  const forward = key === "ArrowDown";
  const to = items[items.indexOf(el) + (forward ? 1 : -1)];
  if (to) return { kind: "move", to };
  return forward ? { kind: "inside" } : { kind: "move", to: row };
}

function gridOutcome(el: HTMLElement, widget: Element, key: ArrowKey): ArrowOutcome {
  const item = el.closest('[role="row"], [role="option"]');
  if (!item || !widget.contains(item)) return { kind: "edge" };
  if (el !== item) return { kind: "inside" };
  const items = gridRows(widget);
  const beside = items[items.indexOf(item) + (key === "ArrowRight" ? 1 : -1)];
  if (!(beside instanceof HTMLElement)) {
    if (!hasUnmountedNeighbor(widget, item, key)) return { kind: "edge" };
    return sharesVisualRow(item, items) ? { kind: "edge" } : { kind: "inside" };
  }
  const from = item.getBoundingClientRect();
  const to = beside.getBoundingClientRect();
  const sameRow = Math.min(to.bottom, from.bottom) > Math.max(to.top, from.top);
  return sameRow ? { kind: "move", to: beside } : { kind: "edge" };
}

function gridRows(widget: Element): Element[] {
  const rows = [...widget.querySelectorAll('[role="row"], [role="option"]')];
  const indexed = rows.map((row) => ({ row, index: Number(row.getAttribute("aria-rowindex")) }));
  if (!indexed.every(({ index }) => Number.isInteger(index) && index >= 1)) return rows;
  return indexed.sort((a, b) => a.index - b.index).map(({ row }) => row);
}

function sharesVisualRow(item: Element, items: Element[]): boolean {
  const from = item.getBoundingClientRect();
  return items.some((other) => {
    if (other === item) return false;
    const to = other.getBoundingClientRect();
    return Math.min(to.bottom, from.bottom) > Math.max(to.top, from.top);
  });
}

function hasUnmountedNeighbor(widget: Element, item: Element, key: ArrowKey): boolean {
  const index = Number(item.getAttribute("aria-rowindex"));
  const count = Number(widget.getAttribute("aria-rowcount"));
  if (!Number.isInteger(index) || !Number.isInteger(count) || index < 1) return false;
  return key === "ArrowRight" ? index < count : index > 1;
}

const TABBABLE_CANDIDATE =
  "input, select, textarea, button, a[href], area[href], summary, iframe, object, embed, audio[controls], video[controls], [contenteditable], permission, [tabindex]";

function isStopNode(node: Element): boolean {
  return isTabbable(node) && !isOutsideLayer(node) && !ownsArrows(node);
}

function firstStopNode(widget: Element): Element | null {
  const walker = document.createTreeWalker(widget, NodeFilter.SHOW_ELEMENT, {
    acceptNode: (node) =>
      (node as Element).matches(COMPOSITE)
        ? NodeFilter.FILTER_REJECT
        : (node as Element).matches(TABBABLE_CANDIDATE)
          ? NodeFilter.FILTER_ACCEPT
          : NodeFilter.FILTER_SKIP,
  });
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (isStopNode(node as Element)) return node as Element;
  }
  return null;
}

export function stopsIn(scope: Element): Element[] {
  const found: { stop: Element; at: Element }[] = [];
  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      const el = node as Element;
      if (el.matches(COMPOSITE)) {
        const own = isStopNode(el) ? el : firstStopNode(el);
        if (own) found.push({ stop: el, at: own });
        for (const toolbar of el.querySelectorAll('[role="toolbar"]')) {
          const at = firstStopNode(toolbar);
          if (at) found.push({ stop: toolbar, at });
        }
        return NodeFilter.FILTER_REJECT;
      }
      if (el.matches(TABBABLE_CANDIDATE)) {
        if (isTextEntry(el)) return NodeFilter.FILTER_REJECT;
        if (isStopNode(el)) found.push({ stop: el, at: el });
      }
      return NodeFilter.FILTER_SKIP;
    },
  });
  walker.nextNode();
  found.sort((a, b) =>
    a.at.compareDocumentPosition(b.at) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
  );
  return found.map(({ stop }) => stop);
}

export type BeforeFocus = () => void;

export function landOn(stop: Element, beforeFocus?: BeforeFocus): void {
  if (!(stop instanceof HTMLElement)) return;
  if (!stop.matches(COMPOSITE)) {
    beforeFocus?.();
    stop.focus();
    return;
  }
  if (stop.getAttribute("role") === "toolbar") {
    const first = focusablesIn(stop, false)[0] ?? stop;
    beforeFocus?.();
    first.focus();
    return;
  }
  const roving = stop.querySelector<HTMLElement>(ROVING_ITEM) ?? stop;
  beforeFocus?.();
  roving.focus();
}
