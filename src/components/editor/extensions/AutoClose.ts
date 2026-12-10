import { combineTransactionSteps, Extension, getChangedRanges } from "@tiptap/core";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { quotesFor } from "@/components/editor/extensions/WritingQuotes";

const PAIRS: Record<string, { open: string; close: string }> = {
  "(": { open: "(", close: ")" },
  "[": { open: "[", close: "]" },
  "{": { open: "{", close: "}" },
  "`": { open: "`", close: "`" },
};

const SKIP_OVER: Record<string, readonly string[]> = {
  ")": [")"],
  "]": ["]"],
  "}": ["}"],
  "`": ["`"],
};

function tryAutoclose(
  view: EditorView,
  from: number,
  to: number,
  text: string,
  getLanguage: () => string
): boolean {
  const { state } = view;
  const { $from } = state.selection;

  for (let depth = $from.depth; depth >= 0; depth -= 1) {
    if ($from.node(depth).type.spec.code) return false;
  }

  const quotes = quotesFor(getLanguage());

  const skip = text === '"' ? [quotes.close, '"'] : SKIP_OVER[text];
  if (skip) {
    for (const candidate of skip) {
      const end = Math.min(to + candidate.length, state.doc.content.size);
      if (state.doc.textBetween(to, end) === candidate) {
        view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(end))));
        return true;
      }
    }
  }

  const pair = text === '"' ? quotes : PAIRS[text];
  if (!pair) return false;

  const before = from > 1 ? state.doc.textBetween(from - 1, from) : "";
  if (before === "\\") return false;

  if (text === "`" && from >= 3) {
    const twoBefore = state.doc.textBetween(from - 2, from);
    if (twoBefore === "``") return false;
  }

  if (!state.selection.empty) {
    const tr = state.tr
      .insert(to, state.schema.text(pair.close))
      .insert(from, state.schema.text(pair.open));
    tr.setSelection(TextSelection.near(tr.doc.resolve(to + pair.open.length + pair.close.length)));
    view.dispatch(tr);
    return true;
  }

  const tr = state.tr.insertText(pair.open + pair.close, from, to);
  tr.setSelection(TextSelection.near(tr.doc.resolve(from + pair.open.length)));
  view.dispatch(tr);
  return true;
}

interface ComposedQuoteState {
  pending: boolean;
  quoteEnd: number | null;
}

const autoClosePluginKey = new PluginKey("autoClose");

function pendingMeta(tr: Transaction): boolean | undefined {
  const meta = tr.getMeta(autoClosePluginKey);
  return typeof meta === "boolean" ? meta : undefined;
}

function isCompositionTr(tr: Transaction): boolean {
  return tr.getMeta("composition") !== undefined;
}

function landedQuoteEnd(
  oldState: EditorState,
  newState: EditorState,
  tr: Transaction
): number | null {
  const transform = combineTransactionSteps(oldState.doc, [tr]);
  for (const { newRange } of getChangedRanges(transform)) {
    if (newRange.to <= newRange.from) continue;
    if (newState.doc.textBetween(newRange.to - 1, newRange.to) === '"') return newRange.to;
  }
  return null;
}

function composedQuotePairTr(state: EditorState, getLanguage: () => string): Transaction | null {
  const { $from, empty, from } = state.selection;

  if (!empty || from <= 1) return null;

  for (let depth = $from.depth; depth >= 0; depth -= 1) {
    if ($from.node(depth).type.spec.code) return null;
  }

  const quotes = quotesFor(getLanguage());

  const before = state.doc.textBetween(from - 1, from);
  const escaped = from > 2 && state.doc.textBetween(from - 2, from - 1) === "\\";
  const after = state.doc.textBetween(
    from,
    Math.min(from + quotes.close.length, state.doc.content.size)
  );
  if (before !== '"' || escaped || after === quotes.close) return null;

  const tr = state.tr.insertText(quotes.open + quotes.close, from - 1, from);
  tr.setSelection(TextSelection.near(tr.doc.resolve(from - 1 + quotes.open.length)));
  return tr;
}

export const AutoClose = Extension.create<{
  getLanguage: () => string;
}>({
  name: "autoClose",

  addOptions() {
    return { getLanguage: () => "en" };
  },

  addProseMirrorPlugins() {
    const { getLanguage } = this.options;
    return [
      new Plugin({
        key: autoClosePluginKey,
        state: {
          init: (): ComposedQuoteState => ({ pending: false, quoteEnd: null }),
          apply(tr, value: ComposedQuoteState, oldState, newState) {
            const meta = pendingMeta(tr);
            if (meta === false) return { pending: false, quoteEnd: null };

            let quoteEnd = value.quoteEnd;
            if (quoteEnd !== null && tr.docChanged) quoteEnd = tr.mapping.map(quoteEnd, -1);
            if (isCompositionTr(tr) && tr.docChanged) {
              quoteEnd = landedQuoteEnd(oldState, newState, tr) ?? quoteEnd;
            }

            return { pending: meta ?? value.pending, quoteEnd };
          },
        },

        appendTransaction(transactions, _oldState, newState) {
          const pluginState = autoClosePluginKey.getState(newState);
          if (!pluginState?.pending) return null;

          const announcementInBatch = transactions.some((tr) => pendingMeta(tr) === true);
          const { quoteEnd } = pluginState;
          const { empty, from } = newState.selection;

          if (quoteEnd !== null && empty && from === quoteEnd) {
            const tr = composedQuotePairTr(newState, getLanguage);
            return (tr ?? newState.tr).setMeta(autoClosePluginKey, false);
          }

          if (
            !announcementInBatch &&
            quoteEnd === null &&
            transactions.some((tr) => isCompositionTr(tr) && tr.docChanged)
          ) {
            return newState.tr.setMeta(autoClosePluginKey, false);
          }

          return null;
        },

        props: {
          handleTextInput(view, from, to, text) {
            const handled = tryAutoclose(view, from, to, text, getLanguage);
            if (handled && text === '"' && autoClosePluginKey.getState(view.state)?.pending) {
              view.dispatch(view.state.tr.setMeta(autoClosePluginKey, false));
            }
            return handled;
          },

          handleDOMEvents: {
            compositionstart(view) {
              const pluginState = autoClosePluginKey.getState(view.state);
              if (pluginState?.pending || pluginState?.quoteEnd !== null) {
                view.dispatch(view.state.tr.setMeta(autoClosePluginKey, false));
              }
              return false;
            },

            compositionend(view, event) {
              if ((event as CompositionEvent).data !== '"') return false;

              view.dispatch(view.state.tr.setMeta(autoClosePluginKey, true));
              return false;
            },

            beforeinput(view, event) {
              const inputEvent = event as InputEvent;
              if (
                inputEvent.inputType !== "insertText" ||
                !inputEvent.data ||
                inputEvent.data.length !== 1 ||
                inputEvent.isComposing
              ) {
                return false;
              }

              const { state } = view;
              const { from, to } = state.selection;
              const handled = tryAutoclose(view, from, to, inputEvent.data, getLanguage);

              if (handled) {
                event.preventDefault();
                return true;
              }

              return false;
            },
          },
        },
      }),
    ];
  },
});
