import { getFocusableTreeWalker } from "react-aria/private/focus/FocusScope";
import { isOutsideLayer } from "@/lib/top-layer";
import { type BeforeFocus, landOn, stopsIn } from "@/lib/arrow-navigation/stops";

export const PANE_SELECTOR = "[data-focus-pane]";

function isVisiblePane(pane: HTMLElement): boolean {
  if (pane.closest('[hidden], [inert], [aria-hidden="true"], [data-closed]')) return false;
  const style = window.getComputedStyle(pane);
  return style.display !== "none" && style.visibility !== "hidden";
}

const isNested = (pane: HTMLElement) => pane.hasAttribute("data-focus-pane-nested");

export function visiblePanes(): HTMLElement[] {
  const visible = [...document.querySelectorAll<HTMLElement>(PANE_SELECTOR)].filter(isVisiblePane);
  return visible.filter(
    (pane) =>
      isNested(pane) ||
      !visible.some((other) => other !== pane && !isNested(other) && pane.contains(other))
  );
}

export function paneOf(el: Element | null, panes = visiblePanes()): HTMLElement | null {
  if (!el) return null;
  let found: HTMLElement | null = null;
  for (const pane of panes) if (pane === el || pane.contains(el)) found = pane;
  if (found) return found;
  if (el instanceof HTMLElement && el.matches(PANE_SELECTOR)) {
    return panes.find((pane) => el.contains(pane)) ?? null;
  }
  return null;
}

const lastFocused = new WeakMap<HTMLElement, HTMLElement>();

function remember(event: FocusEvent): void {
  const target = event.target;
  if (!(target instanceof HTMLElement) || target.matches(PANE_SELECTOR)) return;
  for (let pane = target.closest<HTMLElement>(PANE_SELECTOR); pane; ) {
    lastFocused.set(pane, target);
    if (isNested(pane)) break;
    pane = pane.parentElement?.closest<HTMLElement>(PANE_SELECTOR) ?? null;
  }
}

function isOwnedBy(el: Element, pane: HTMLElement): boolean {
  const nested = el.closest<HTMLElement>("[data-focus-pane-nested]");
  return !nested || nested === pane || !pane.contains(nested);
}

export function installPaneMemory(): () => void {
  document.addEventListener("focusin", remember, true);
  return () => document.removeEventListener("focusin", remember, true);
}

function tryFocus(
  el: HTMLElement | undefined,
  pane: HTMLElement,
  beforeFocus?: BeforeFocus
): boolean {
  if (!el || !el.isConnected || !pane.contains(el) || isOutsideLayer(el)) return false;
  beforeFocus?.();
  el.focus();
  return document.activeElement === el;
}

export function landInPane(
  pane: HTMLElement,
  except?: HTMLElement,
  beforeFocus?: BeforeFocus
): void {
  const allowed = (candidate: Element) => candidate !== except && isOwnedBy(candidate, pane);
  const last = lastFocused.get(pane);
  if (last !== except && tryFocus(last, pane, beforeFocus)) return;
  const entry = [...pane.querySelectorAll<HTMLElement>("[data-focus-pane-entry]")].find(
    (candidate) => allowed(candidate) && !isOutsideLayer(candidate)
  );
  if (entry) {
    landOn(entry, beforeFocus);
    return;
  }
  const stop = stopsIn(pane).find(allowed);
  if (stop) {
    landOn(stop, beforeFocus);
    return;
  }
  const walker = getFocusableTreeWalker(pane, { tabbable: true });
  walker.currentNode = pane;
  let first = walker.nextNode();
  while (first && !allowed(first as Element)) first = walker.nextNode();
  beforeFocus?.();
  (first instanceof HTMLElement ? first : pane).focus();
}

export const PANE_CYCLED_EVENT = "maibuk:pane-cycled";

export function cyclePanes(forward: boolean): HTMLElement | null {
  const panes = visiblePanes();
  if (panes.length === 0) return null;
  const current = paneOf(document.activeElement, panes);
  const index = current ? panes.indexOf(current) : -1;
  const next =
    index < 0
      ? forward
        ? panes[0]
        : panes[panes.length - 1]
      : panes[(index + (forward ? 1 : -1) + panes.length) % panes.length];
  landInPane(next);
  document.dispatchEvent(new CustomEvent<HTMLElement>(PANE_CYCLED_EVENT, { detail: next }));
  return next;
}
