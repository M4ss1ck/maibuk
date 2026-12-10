import type { KeyboardEvent } from "react";
import { focusablesIn } from "@/lib/arrow-navigation/stops";

export function keepTabInRowForm(event: KeyboardEvent<HTMLElement>): void {
  if (event.key !== "Tab" || event.altKey || event.ctrlKey || event.metaKey) return;
  const controls = focusablesIn(event.currentTarget, true);
  const index = controls.indexOf(event.target as HTMLElement);
  if (index < 0) return;
  const atEdge = event.shiftKey ? index === 0 : index === controls.length - 1;
  if (!atEdge) event.stopPropagation();
}

const RESTORE_FOCUS_EVENT = "react-aria-focus-scope-restore";
const stopRestoreFocus = (event: Event) => event.stopPropagation();

export function keepFocusRestoreInRowForm(form: HTMLElement | null): (() => void) | undefined {
  if (!form) return;
  form.addEventListener(RESTORE_FOCUS_EVENT, stopRestoreFocus);
  return () => form.removeEventListener(RESTORE_FOCUS_EVENT, stopRestoreFocus);
}

export function keepRowFromActing(event: KeyboardEvent<HTMLElement>): void {
  if (event.key === "Enter" || event.key === " ") event.stopPropagation();
}

export const rowFormProps = {
  ref: keepFocusRestoreInRowForm,
  onKeyDown: keepTabInRowForm,
};
