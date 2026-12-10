import type { EditorState } from "@tiptap/pm/state";

export function hasActiveSuggestion(state: EditorState): boolean {
  for (const plugin of state.plugins) {
    const pluginState = plugin.getState(state);
    if (
      pluginState !== null &&
      typeof pluginState === "object" &&
      (pluginState as { active?: unknown }).active === true &&
      "range" in pluginState
    ) {
      return true;
    }
  }
  return false;
}
