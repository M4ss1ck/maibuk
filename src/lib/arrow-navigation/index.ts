import { topmostLayer } from "@/lib/top-layer";
import { pickInDirection, pickPane } from "@/lib/arrow-navigation/geometry";
import { installPaneMemory, landInPane, paneOf, visiblePanes } from "@/lib/arrow-navigation/panes";
import {
  type ArrowKey,
  type BeforeFocus,
  arrowOutcome,
  DIRECTION,
  isTextEntry,
  landOn,
  ownsArrows,
  stopsIn,
  widgetOf,
} from "@/lib/arrow-navigation/stops";

export {
  cyclePanes,
  landInPane,
  PANE_CYCLED_EVENT,
  PANE_SELECTOR,
  visiblePanes,
} from "@/lib/arrow-navigation/panes";
export {
  keepFocusRestoreInRowForm,
  keepRowFromActing,
  keepTabInRowForm,
  rowFormProps,
} from "@/lib/arrow-navigation/row-form";

function isArrowKey(key: string): key is ArrowKey {
  return key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight";
}

function hasArea(el: Element): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

function enterScope(scope: Element, key: ArrowKey, beforeFocus?: BeforeFocus): boolean {
  const forward = key === "ArrowDown" || key === "ArrowRight";
  const entry = forward ? scope.querySelector("[data-focus-pane-entry]") : null;
  if (entry) {
    landOn(entry, beforeFocus);
    return true;
  }
  const stops = stopsIn(scope).filter(hasArea);
  const stop = forward ? stops[0] : stops[stops.length - 1];
  if (!stop) return false;
  landOn(stop, beforeFocus);
  return true;
}

function leave(
  active: HTMLElement,
  key: ArrowKey,
  layer: HTMLElement,
  beforeFocus?: BeforeFocus
): boolean {
  const dir = DIRECTION[key];
  const inDialog = layer !== document.body;
  const panes = inDialog ? [] : visiblePanes();
  const pane = inDialog ? layer : (paneOf(active, panes) ?? layer);
  const widget = widgetOf(active);
  const from = active.getBoundingClientRect();
  const candidates = stopsIn(pane)
    .filter((stop) => stop !== widget && !stop.contains(active))
    .map((stop) => ({ rect: stop.getBoundingClientRect(), id: stop }));
  const target = pickInDirection(from, candidates, dir);
  if (target) {
    landOn(target, beforeFocus);
    return true;
  }
  if (inDialog || pane === layer) return false;
  const others = panes
    .filter((other) => !other.contains(pane) && !pane.contains(other))
    .map((other) => ({ rect: other.getBoundingClientRect(), id: other }));
  const next = pickPane(from, pane.getBoundingClientRect(), others, dir);
  if (!next) return false;
  landInPane(next, undefined, beforeFocus);
  return true;
}

declare global {
  interface Window {
    __maibukArrowLeaveMs?: number[];
  }
}

export function handleArrowKey(event: KeyboardEvent): void {
  const samples = window.__maibukArrowLeaveMs;
  if (!samples) {
    routeArrowKey(event);
    return;
  }
  const handledBefore = event.defaultPrevented;
  const start = performance.now();
  let decidedAt: number | undefined;
  const beforeFocus = () => {
    if (decidedAt === undefined) decidedAt = performance.now();
  };
  routeArrowKey(event, beforeFocus);
  if (!handledBefore && event.defaultPrevented) {
    samples.push((decidedAt ?? performance.now()) - start);
  }
}

function routeArrowKey(event: KeyboardEvent, beforeFocus?: BeforeFocus): void {
  if (!isArrowKey(event.key)) return;
  const active = document.activeElement;
  if (active instanceof HTMLElement && isTextEntry(active) && active.closest('[role="row"]')) {
    event.stopPropagation();
    return;
  }
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.isComposing || event.defaultPrevented) return;
  if (active instanceof SVGElement && ownsArrows(active)) return;
  const key = event.key;
  const layer = topmostLayer();

  if (!(active instanceof HTMLElement) || active === document.body || active === layer) {
    if (
      enterScope(
        layer === document.body ? (document.querySelector("main") ?? layer) : layer,
        key,
        beforeFocus
      )
    ) {
      event.preventDefault();
      event.stopPropagation();
    }
    return;
  }
  if (!layer.contains(active)) return;
  if (active.matches("[data-focus-pane]")) {
    if (enterScope(active, key, beforeFocus)) {
      event.preventDefault();
      event.stopPropagation();
    }
    return;
  }
  if (ownsArrows(active)) return;

  const outcome = arrowOutcome(active, key);
  if (outcome.kind === "inside") return;
  if (outcome.kind === "move") {
    beforeFocus?.();
    outcome.to.focus();
  } else if (!leave(active, key, layer, beforeFocus)) {
    if ((key === "ArrowLeft" || key === "ArrowRight") && active.closest('[role="row"]')) {
      event.stopPropagation();
    }
    return;
  }
  event.preventDefault();
  event.stopPropagation();
}

export function installArrowNavigation(): () => void {
  window.addEventListener("keydown", handleArrowKey, true);
  const uninstallMemory = installPaneMemory();
  return () => {
    window.removeEventListener("keydown", handleArrowKey, true);
    uninstallMemory();
  };
}
