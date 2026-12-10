import { InputRule } from "@tiptap/core";
import Italic from "@tiptap/extension-italic";

const underscoreRegex = /(^|\s)(\\?)_(?!\s)([^_]*[^\s_])_(\W)$/;

const starRegex = /(^|\s)(\\?)\*(?!\s)([^*]+?)\*$/;

export const SmartItalic = Italic.extend({
  addInputRules() {
    const markType = this.type;

    return [
      new InputRule({
        find: underscoreRegex,
        handler: ({ state, range, match }) => {
          const lead = match[1] ?? "";
          const escaped = Boolean(match[2]);
          const inner = match[3];
          const boundary = match[4] ?? "";
          if (!inner) return null;

          const { tr } = state;
          const start = range.from + lead.length;
          const replacement = escaped ? `_${inner}_` : inner;

          tr.insertText(replacement + boundary, start, range.to);

          if (!escaped) {
            tr.addMark(start, start + inner.length, markType.create());
            tr.removeStoredMark(markType);
          }
        },
      }),
      new InputRule({
        find: starRegex,
        handler: ({ state, range, match }) => {
          const lead = match[1] ?? "";
          const escaped = Boolean(match[2]);
          const inner = match[3];
          if (!inner) return null;

          const { tr } = state;
          const start = range.from + lead.length;
          const replacement = escaped ? `*${inner}*` : inner;

          tr.insertText(replacement, start, range.to);

          if (!escaped) {
            tr.addMark(start, start + inner.length, markType.create());
            tr.removeStoredMark(markType);
          }
        },
      }),
    ];
  },
});
