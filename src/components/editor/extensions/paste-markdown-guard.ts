import type { EditorState } from "@tiptap/pm/state";

function isInCodeBlock(state: EditorState): boolean {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth >= 0; depth--) {
    if ($from.node(depth).type.spec.code) return true;
  }
  return false;
}

export function shouldPromptMarkdownPaste(
  state: EditorState,
  options: { plainPaste: boolean }
): boolean {
  if (options.plainPaste) return false;
  return !isInCodeBlock(state);
}
