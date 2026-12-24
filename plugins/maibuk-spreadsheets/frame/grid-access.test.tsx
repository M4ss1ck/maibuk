import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installGridAccess } from "./grid-access";
import { installGridKeys } from "./grid-keys";

const tab = (name: string, isSelected: boolean) => `
  <div class="ic-sheet-tab${isSelected ? " ic-sheet-tab--selected" : ""}" role="tab" tabindex="${isSelected ? 0 : -1}" aria-selected="${isSelected}">
    <div class="ic-sheet-tab-name">${name}</div>
    <button type="button" class="ic-sheet-tab-menu-button" aria-label="Open menu"></button>
  </div>`;

const settle = () => new Promise((resolve) => setTimeout(resolve));
const query = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector) as T;
const names = () => [...document.querySelectorAll<HTMLElement>(".ic-sheet-tab-name")];

let access: ReturnType<typeof installGridAccess>;

beforeEach(() => {
  document.body.innerHTML = `
    <div id="grid">
      <div class="ic-toolbar-menu-anchor" aria-haspopup="menu" aria-expanded="false">
        <button type="button" aria-label="Merge cells"></button>
      </div>
      <div class="ic-formula-bar-editor-wrapper"><textarea></textarea></div>
      <div class="ic-worksheet-wrapper"><textarea></textarea></div>
      <div class="ic-sheet-tab-bar-container"><div class="ic-sheet-tab-bar-sheet-inner">${tab("Sheet1", true)}${tab("Sheet2", false)}</div></div>
    </div>`;
  access = installGridAccess(query("#grid"), "en");
});
afterEach(() => access.remove());

describe("installGridAccess", () => {
  it("reports an open toolbar menu on its button, not on the wrapper", async () => {
    const anchor = query(".ic-toolbar-menu-anchor");
    const button = query('[aria-label="Merge cells"]');
    expect(anchor).not.toHaveAttribute("aria-expanded");
    expect(button).toHaveAttribute("aria-haspopup", "menu");
    expect(button).toHaveAttribute("aria-expanded", "false");
    anchor.setAttribute("aria-expanded", "true");
    await settle();
    expect(anchor).not.toHaveAttribute("aria-expanded");
    expect(button).toHaveAttribute("aria-expanded", "true");
  });

  it("names both editors in the author's language", () => {
    const [formula, cell] = document.querySelectorAll("textarea");
    expect(formula).toHaveAccessibleName("Formula bar");
    expect(cell).toHaveAccessibleName("Cell editor");
    access.setLanguage("es");
    expect(formula).toHaveAccessibleName("Barra de fórmulas");
    expect(cell).toHaveAccessibleName("Editor de celda");
  });

  it("reaches every Sheet with Tab and opens it with Enter or Space", async () => {
    const opened = vi.fn();
    for (const element of document.querySelectorAll(".ic-sheet-tab")) {
      element.addEventListener("click", () => opened(element.textContent?.trim()));
      expect(element).not.toHaveAttribute("role");
      expect(element).not.toHaveAttribute("tabindex");
      expect(element).not.toHaveAttribute("aria-selected");
    }
    expect(names()[0]).toHaveAttribute("aria-current", "true");
    expect(names()[1]).not.toHaveAttribute("aria-current");
    const user = userEvent.setup();
    names()[0].focus();
    await user.tab();
    await user.tab();
    expect(names()[1]).toHaveFocus();
    await user.keyboard("{Enter}");
    await user.keyboard(" ");
    expect(opened.mock.calls).toEqual([["Sheet2"], ["Sheet2"]]);
  });

  it("follows the engine when another Sheet is selected, added or renamed", async () => {
    const [first, second] = document.querySelectorAll(".ic-sheet-tab");
    first.classList.remove("ic-sheet-tab--selected");
    second.classList.add("ic-sheet-tab--selected");
    first.setAttribute("aria-selected", "false");
    first.setAttribute("tabindex", "-1");
    second.setAttribute("aria-selected", "true");
    second.setAttribute("tabindex", "0");
    query(".ic-sheet-tab-bar-sheet-inner").insertAdjacentHTML("beforeend", tab("Sheet3", false));
    first.innerHTML = '<div class="ic-sheet-tab-name">Renamed</div>';
    await settle();
    expect(names().map((name) => name.getAttribute("aria-current"))).toEqual([null, "true", null]);
    expect(names().every((name) => name.tabIndex === 0)).toBe(true);
    expect(document.querySelectorAll("[role=tab], .ic-sheet-tab[tabindex]")).toHaveLength(0);
  });

  it("goes from the cells to the current Sheet with F9 and back with Escape", async () => {
    const grid = query("#grid");
    const keys = installGridKeys(grid);
    const user = userEvent.setup();
    keys.focusGrid();
    await user.keyboard("{F9}");
    expect(names()[0]).toHaveFocus();
    await user.keyboard("{Escape}");
    expect(grid).toHaveFocus();
    keys.remove();
  });

  it("leaves Escape to the field that renames a Sheet", async () => {
    const keys = installGridKeys(query("#grid"));
    names()[0].outerHTML = '<input class="ic-sheet-tab-input" aria-label="Rename">';
    const field = query<HTMLInputElement>(".ic-sheet-tab-input");
    field.focus();
    await userEvent.setup().keyboard("{Escape}");
    expect(field).toHaveFocus();
    keys.remove();
  });
});
