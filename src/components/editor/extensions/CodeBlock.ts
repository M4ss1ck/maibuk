import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { ReactNodeViewRenderer } from "@tiptap/react";
import { TextSelection } from "@tiptap/pm/state";
import { CodeBlockView } from "@/components/editor/CodeBlockView";
import { lowlight } from "@/lib/lowlight";

export { lowlight };

export const CodeBlockWithCopy = CodeBlockLowlight.extend({
  addNodeView() {
    return ReactNodeViewRenderer(CodeBlockView);
  },

  addCommands() {
    const parentCommands = this.parent?.() ?? {};
    const name = this.name;

    return {
      ...parentCommands,
      toggleCodeBlock:
        (attributes) =>
        ({ editor, state, tr, dispatch, commands }) => {
          if (editor.isActive(name)) {
            return commands.toggleNode(name, "paragraph", attributes);
          }

          const { $from, $to } = state.selection;
          const range = $from.blockRange($to);
          if (!range) return false;

          const lines: string[] = [];
          state.doc.nodesBetween(range.start, range.end, (node) => {
            if (node.isTextblock) {
              lines.push(node.textContent);
              return false;
            }
            return true;
          });

          if (lines.length <= 1) {
            return commands.toggleNode(name, "paragraph", attributes);
          }

          if (dispatch) {
            const codeBlockType = state.schema.nodes[name];
            const text = lines.join("\n");
            const node = text.length
              ? codeBlockType.create(attributes, state.schema.text(text))
              : codeBlockType.create(attributes);

            tr.replaceRangeWith(range.start, range.end, node);
            const caret = Math.min(range.start + node.nodeSize - 1, tr.doc.content.size);
            tr.setSelection(TextSelection.create(tr.doc, caret));
            tr.scrollIntoView();
          }

          return true;
        },
    };
  },
}).configure({ lowlight });
