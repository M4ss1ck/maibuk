import { setInteractionModality } from "react-aria/private/interactions/useFocusVisible";

export function installFocusReturn(): () => void {
  let lastFocused: EventTarget | null = null;
  let leftFrom: EventTarget | null = null;

  const onFocus = (event: FocusEvent) => {
    if (leftFrom !== null && event.target === leftFrom) {
      setInteractionModality("pointer");
      return;
    }
    leftFrom = null;
    lastFocused = event.target;
  };
  const onWindowBlur = (event: FocusEvent) => {
    if (event.target instanceof Node) return;
    leftFrom =
      document.activeElement instanceof HTMLIFrameElement ? document.activeElement : lastFocused;
  };
  const onUserInput = () => {
    leftFrom = null;
  };

  document.addEventListener("focus", onFocus, true);
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("keydown", onUserInput, true);
  window.addEventListener("pointerdown", onUserInput, true);
  return () => {
    document.removeEventListener("focus", onFocus, true);
    window.removeEventListener("blur", onWindowBlur);
    window.removeEventListener("keydown", onUserInput, true);
    window.removeEventListener("pointerdown", onUserInput, true);
  };
}
