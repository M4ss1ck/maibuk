import { type SpreadsheetsKey, translate } from "../i18n";

const MENU_ANCHOR = "div[aria-haspopup][aria-expanded]";
const TOOLBAR = ".ic-toolbar-wrapper";
const TABS = ".ic-sheet-tab-bar-sheet-inner";
const TAB = ".ic-sheet-tab";
const TAB_NAME = ".ic-sheet-tab-name";
const TAB_ATTRIBUTES = ["role", "tabindex", "aria-selected"];
const EDITOR_LABELS: readonly (readonly [string, SpreadsheetsKey])[] = [
  [".ic-formula-bar-editor-wrapper textarea", "grid.formulaBar"],
  [".ic-worksheet-wrapper textarea", "grid.cellEditor"],
];

export interface GridAccess {
  setLanguage(language: string): void;
  remove(): void;
}

function write(element: Element, attribute: string, value: string): void {
  if (element.getAttribute(attribute) !== value) element.setAttribute(attribute, value);
}

function moveMenuState(anchor: HTMLElement): void {
  const button = anchor.querySelector("button");
  if (button === null) return;
  write(button, "aria-haspopup", anchor.getAttribute("aria-haspopup") ?? "menu");
  write(button, "aria-expanded", anchor.getAttribute("aria-expanded") ?? "false");
  anchor.removeAttribute("aria-expanded");
}

function describeTab(tab: HTMLElement): void {
  for (const attribute of TAB_ATTRIBUTES) tab.removeAttribute(attribute);
  const name = tab.querySelector<HTMLElement>(TAB_NAME);
  if (name === null) return;
  write(name, "role", "button");
  write(name, "tabindex", "0");
  if (tab.classList.contains("ic-sheet-tab--selected")) write(name, "aria-current", "true");
  else name.removeAttribute("aria-current");
}

export function installGridAccess(grid: HTMLElement, initialLanguage: string): GridAccess {
  let language = initialLanguage;

  function labelEditors(): void {
    for (const [selector, key] of EDITOR_LABELS) {
      for (const editor of grid.querySelectorAll(selector)) {
        write(editor, "aria-label", translate(language, key));
      }
    }
  }

  function apply(): void {
    grid.querySelectorAll<HTMLElement>(MENU_ANCHOR).forEach(moveMenuState);
    grid.querySelectorAll<HTMLElement>(TAB).forEach(describeTab);
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (!(event.target instanceof HTMLElement) || !event.target.matches(TAB_NAME)) return;
    event.preventDefault();
    event.stopPropagation();
    event.target.click();
  }

  const observer = new MutationObserver(apply);
  observer.observe(grid, { subtree: true, attributeFilter: ["aria-expanded"] });
  const toolbar = grid.querySelector(TOOLBAR);
  if (toolbar !== null) {
    observer.observe(toolbar, {
      subtree: true,
      childList: true,
      attributeFilter: ["aria-expanded"],
    });
  }
  const tabs = grid.querySelector(TABS);
  if (tabs !== null) {
    observer.observe(tabs, {
      subtree: true,
      childList: true,
      attributeFilter: ["class", ...TAB_ATTRIBUTES],
    });
  }
  grid.addEventListener("focusin", labelEditors);
  grid.addEventListener("keydown", onKeyDown, true);
  apply();
  labelEditors();

  return {
    setLanguage(next) {
      language = next;
      labelEditors();
    },
    remove() {
      observer.disconnect();
      grid.removeEventListener("focusin", labelEditors);
      grid.removeEventListener("keydown", onKeyDown, true);
    },
  };
}
