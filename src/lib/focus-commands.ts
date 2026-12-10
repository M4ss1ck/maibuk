import { useEffect } from "react";
import { getFocusableTreeWalker } from "react-aria/private/focus/FocusScope";
import { useBoundShortcutIds } from "@/lib/bound-shortcuts";
import { registerCommandSource, type RunnableBinding } from "@/lib/command-runner";
import { isOutsideLayer, topmostLayer } from "@/lib/top-layer";

export type FocusPressKey =
  | "ArrowUp"
  | "ArrowDown"
  | "ArrowLeft"
  | "ArrowRight"
  | "Home"
  | "End"
  | "Enter"
  | " "
  | "Escape";

function codeFor(key: FocusPressKey): string {
  return key === " " ? "Space" : key;
}

export function pressKey(key: FocusPressKey): void {
  const target = document.activeElement ?? document.body;
  const code = codeFor(key);
  const down = new KeyboardEvent("keydown", {
    key,
    code,
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  target.dispatchEvent(down);
  target.dispatchEvent(
    new KeyboardEvent("keyup", { key, code, bubbles: true, cancelable: true, composed: true })
  );
  if (down.defaultPrevented) return;
  if (!(target instanceof HTMLElement)) return;
  if (key === "Enter") {
    if (target instanceof HTMLButtonElement && !target.disabled) target.click();
    else if (target instanceof HTMLAnchorElement && target.hasAttribute("href")) target.click();
    else if (target instanceof HTMLInputElement) submitImplicitly(target);
  } else if (key === " ") {
    if (target instanceof HTMLButtonElement && !target.disabled) target.click();
    else if (
      target instanceof HTMLInputElement &&
      !target.disabled &&
      (target.type === "checkbox" || target.type === "radio")
    ) {
      target.click();
    }
  }
}

const NO_IMPLICIT_SUBMISSION = new Set([
  "button",
  "checkbox",
  "color",
  "file",
  "hidden",
  "image",
  "radio",
  "range",
  "reset",
  "submit",
]);

function submitImplicitly(field: HTMLInputElement): void {
  const form = field.form;
  if (!form || field.disabled || NO_IMPLICIT_SUBMISSION.has(field.type)) return;
  const defaultButton = Array.from(form.elements).find(
    (element): element is HTMLButtonElement | HTMLInputElement =>
      (element instanceof HTMLButtonElement && element.type === "submit") ||
      (element instanceof HTMLInputElement &&
        (element.type === "submit" || element.type === "image"))
  );
  if (defaultButton) {
    if (!defaultButton.disabled) defaultButton.click();
    return;
  }
  form.requestSubmit();
}

export function moveFocus(direction: 1 | -1): void {
  const root = topmostLayer();
  const walker = getFocusableTreeWalker(root, { tabbable: true });
  walker.currentNode = root;
  const stops: HTMLElement[] = [];
  let node = walker.nextNode();
  while (node) {
    if (node instanceof HTMLElement && !isOutsideLayer(node)) stops.push(node);
    node = walker.nextNode();
  }
  if (stops.length === 0) return;
  const active = document.activeElement;
  const index = active instanceof Element ? stops.indexOf(active as HTMLElement) : -1;
  if (index === -1) {
    (direction === 1 ? stops[0] : stops[stops.length - 1]).focus();
    return;
  }
  stops[(index + direction + stops.length) % stops.length].focus();
}

export const FOCUS_COMMAND_IDS = [
  "focus.next",
  "focus.previous",
  "focus.up",
  "focus.down",
  "focus.left",
  "focus.right",
  "focus.first",
  "focus.last",
  "focus.activate",
  "focus.toggle",
  "focus.escape",
] as const;

export function focusCommandBindings(): RunnableBinding[] {
  return [
    { id: "focus.next", onTrigger: () => moveFocus(1) },
    { id: "focus.previous", onTrigger: () => moveFocus(-1) },
    { id: "focus.up", onTrigger: () => pressKey("ArrowUp") },
    { id: "focus.down", onTrigger: () => pressKey("ArrowDown") },
    { id: "focus.left", onTrigger: () => pressKey("ArrowLeft") },
    { id: "focus.right", onTrigger: () => pressKey("ArrowRight") },
    { id: "focus.first", onTrigger: () => pressKey("Home") },
    { id: "focus.last", onTrigger: () => pressKey("End") },
    { id: "focus.activate", onTrigger: () => pressKey("Enter") },
    { id: "focus.toggle", onTrigger: () => pressKey(" ") },
    { id: "focus.escape", onTrigger: () => pressKey("Escape") },
  ];
}

export function useFocusCommands(): void {
  useBoundShortcutIds(FOCUS_COMMAND_IDS);
  useEffect(() => registerCommandSource(() => focusCommandBindings()), []);
}
