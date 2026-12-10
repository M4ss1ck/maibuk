const NO_RELEASE = () => {};

let lastInputWasKeyboard = false;
if (typeof document !== "undefined") {
  document.addEventListener("keydown", () => (lastInputWasKeyboard = true), true);
  document.addEventListener("pointerdown", () => (lastInputWasKeyboard = false), true);
}

export function dragStartedByKeyboard(): boolean {
  return lastInputWasKeyboard;
}

export function inertEditorOutside(list: Element): () => void {
  const editor = document.querySelector(".ProseMirror");
  if (!editor || editor.contains(list) || editor.closest("[inert]")) return NO_RELEASE;

  let shield: Element = editor;
  while (
    shield.parentElement &&
    shield.parentElement !== document.body &&
    !shield.parentElement.contains(list)
  ) {
    shield = shield.parentElement;
  }

  shield.setAttribute("inert", "");
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (shield.isConnected) shield.removeAttribute("inert");
  };
}
