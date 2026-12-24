const TOOLBAR = ".ic-toolbar-wrapper";
const TOOLBAR_CONTROL = `${TOOLBAR} :is(button, input, [tabindex="0"]):not(:disabled)`;
const SHEET_BAR = ".ic-sheet-tab-bar-container";
const CURRENT_SHEET = `${SHEET_BAR} [aria-current="true"]`;
const SHEET_NAME_FIELD = ".ic-sheet-tab-input";
const TO_SHEETS = "F9";
const POPUP = '[role="menu"], [role="listbox"], [role="dialog"], [class*="picker"]';
export const SHEET = ".ic-worksheet-sheet-container";
export const CHART = ".chart";
const CELL_EDITOR = ".ic-worksheet-wrapper textarea";

export interface GridKeys {
  commitEdit(): void;
  focusGrid(): void;
  redraw(): void;
  remove(): void;
}

export function installGridKeys(grid: HTMLElement): GridKeys {
  const focusGrid = () => HTMLElement.prototype.focus.call(grid, { preventScroll: true });
  let hasCutRange = false;
  let isPointing = false;
  let isRedrawing = false;

  grid.tabIndex = -1;
  grid.focus = () => {
    if ((isPointing || document.hasFocus()) && !document.activeElement?.closest(CHART)) focusGrid();
  };

  const onCut = () => {
    hasCutRange = true;
  };
  const onPaste = () => {
    hasCutRange = false;
  };

  const onPointerDown = (event: PointerEvent) => {
    isPointing = true;
    const isEnteringCells =
      !document.hasFocus() &&
      event.target instanceof Element &&
      event.target.closest(SHEET) !== null;
    setTimeout(() => {
      isPointing = false;
      if (isEnteringCells && !document.hasFocus()) focusGrid();
    });
  };
  const onEnter = () => {
    if (isPointing || document.activeElement !== document.body) return;
    setTimeout(focusGrid);
  };

  function isCancelling(): boolean {
    const cursor = grid.querySelector<HTMLElement>(SHEET)?.style.cursor ?? "";
    return hasCutRange || (cursor !== "" && cursor !== "auto");
  }

  function redraw(): void {
    isRedrawing = true;
    grid.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })
    );
    isRedrawing = false;
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (isRedrawing) return;
    if (event.target === grid && event.altKey && /^Arrow(Up|Down)$/.test(event.key)) {
      setTimeout(redraw);
      return;
    }
    if (event.key === TO_SHEETS && event.target === grid) {
      event.preventDefault();
      event.stopPropagation();
      grid.querySelector<HTMLElement>(CURRENT_SHEET)?.focus();
      return;
    }
    if (event.key !== "Escape" || event.isComposing) return;
    if (event.target === grid) {
      const isLeaving = !isCancelling();
      hasCutRange = false;
      if (isLeaving) {
        setTimeout(() => grid.querySelector<HTMLElement>(TOOLBAR_CONTROL)?.focus());
      }
    } else if (
      event.target instanceof Element &&
      event.target.closest(`${TOOLBAR}, ${SHEET_BAR}`) !== null &&
      !event.target.matches(SHEET_NAME_FIELD) &&
      document.querySelector(POPUP) === null
    ) {
      event.preventDefault();
      event.stopPropagation();
      focusGrid();
    }
  }

  document.addEventListener("cut", onCut, true);
  document.addEventListener("paste", onPaste, true);
  document.addEventListener("keydown", onKeyDown, true);
  document.addEventListener("pointerdown", onPointerDown, true);
  window.addEventListener("focus", onEnter);

  return {
    focusGrid,
    redraw,
    commitEdit() {
      const editor = grid.querySelector<HTMLTextAreaElement>(CELL_EDITOR);
      editor?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true })
      );
    },
    remove() {
      document.removeEventListener("cut", onCut, true);
      document.removeEventListener("paste", onPaste, true);
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("focus", onEnter);
    },
  };
}
