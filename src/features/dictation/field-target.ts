import { appLanguage } from "@/features/settings/app-language";
import { dictationHub } from "@/features/dictation/hub";
import {
  dictationFieldKind,
  EMPTY_FIELD_HISTORY,
  FIELD_BEFORE_LIMIT,
  isVerbatimField,
  planFieldEdits,
  planFieldScratch,
  recordFieldInsert,
  type FieldHistory,
  type FieldKind,
} from "@/features/dictation/plain-text";
import type { DictationEdit } from "@/features/dictation/router";
import type { DictationTarget, ScratchOutcome } from "@/features/dictation/session";
import type { VoiceCommandRun, VoiceOutcome } from "@/features/dictation/voice-commands";
import { isOutsideLayer } from "@/lib/top-layer";

export function createFieldTarget(
  el: HTMLInputElement | HTMLTextAreaElement,
  kind: FieldKind
): DictationTarget {
  const id = crypto.randomUUID();
  const doc = el.ownerDocument;
  const multiline = kind === "multiline";
  const secret = kind === "secret";
  let history: FieldHistory = EMPTY_FIELD_HISTORY;

  function replaceRange(
    from: number,
    to: number,
    text: string,
    expected: string,
    caret: number
  ): void {
    let native = false;
    // deprecated-api: execCommand is the only edit that joins the field's native undo stack.
    if (el.selectionStart !== null && typeof doc.execCommand === "function") {
      el.setSelectionRange(from, to);
      const ok =
        // deprecated-api: execCommand is the only edit that joins the field's native undo stack.
        text === "" ? doc.execCommand("delete") : doc.execCommand("insertText", false, text);
      native = ok && el.value === expected;
    }
    if (!native) {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")?.set?.call(el, expected);
      el.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          inputType: text === "" ? "deleteContentBackward" : "insertText",
          data: text === "" ? null : text,
        })
      );
    }
    if (el.selectionStart !== null) el.setSelectionRange(caret, caret);
  }

  const target: DictationTarget = {
    id,
    language: () => appLanguage(),
    secret: kind === "secret",
    isAvailable: () =>
      el.isConnected &&
      doc.activeElement === el &&
      dictationFieldKind(el) === kind &&
      !isOutsideLayer(el),
    verbatim: () => isVerbatimField(el),
    showPartial: () => {},
    before: () => {
      const caret = el.selectionStart ?? el.value.length;
      return el.value.slice(Math.max(0, caret - FIELD_BEFORE_LIMIT), caret);
    },
    apply: (edits: DictationEdit[]) => {
      if (secret) return;
      const start = el.selectionStart ?? el.value.length;
      const end = el.selectionEnd ?? start;
      const plan = planFieldEdits(el.value, start, end, edits, multiline);
      if (!plan.changed) return plan.layoutIgnored ? "layout_ignored" : "applied";
      const valueBefore = el.value;
      replaceRange(plan.from, plan.to, plan.text, plan.value, plan.caret);
      history = recordFieldInsert(history, valueBefore, plan);
      return plan.layoutIgnored ? "layout_ignored" : "applied";
    },
    ...(!secret
      ? {
          voice: (run: VoiceCommandRun): VoiceOutcome => {
            if (run.id !== "common.undo" && run.id !== "common.redo") return "unavailable";
            const valueBefore = el.value;
            // deprecated-api: a text field's native undo and redo have no other API.
            if (run.id === "common.undo") doc.execCommand?.("undo");
            // deprecated-api: a text field's native undo and redo have no other API.
            else doc.execCommand?.("redo");
            return el.value !== valueBefore ? "ran" : "empty";
          },
        }
      : {}),
    scratch: (): ScratchOutcome => {
      if (secret) return "empty";
      const p = planFieldScratch(history, el.value);
      if (p.outcome !== "removed") return p.outcome;
      replaceRange(p.from, p.to, "", p.value, p.from);
      history = p.history;
      return "removed";
    },
    resetScratch: () => {
      history = EMPTY_FIELD_HISTORY;
    },
  };
  return target;
}

function asDictationField(
  el: Element | null
): { el: HTMLInputElement | HTMLTextAreaElement; kind: FieldKind } | null {
  const kind = dictationFieldKind(el);
  if (kind === null) return null;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return { el, kind };
  return null;
}

export function installDictationFieldTracker(doc: Document = document): () => void {
  let current: {
    el: HTMLInputElement | HTMLTextAreaElement;
    targetId: string;
    unregister: () => void;
  } | null = null;

  function track(el: HTMLInputElement | HTMLTextAreaElement, kind: FieldKind): void {
    if (current?.el === el) {
      dictationHub.focus(current.targetId);
      return;
    }
    const target = createFieldTarget(el, kind);
    const unregister = dictationHub.register(target);
    dictationHub.focus(target.id);
    current?.unregister();
    current = { el, targetId: target.id, unregister };
  }

  function onFocusIn(event: FocusEvent): void {
    const field = asDictationField(event.target as Element | null);
    if (field === null) return;
    track(field.el, field.kind);
  }

  doc.addEventListener("focusin", onFocusIn, true);
  const initial = asDictationField(doc.activeElement);
  if (initial !== null) {
    track(initial.el, initial.kind);
  }
  return () => {
    doc.removeEventListener("focusin", onFocusIn, true);
    current?.unregister();
    current = null;
  };
}
