// @vitest-environment jsdom

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { highlightStyle, offsetsOf, paintHighlights, unpaintHighlights } from "./highlights";
import type { Highlight } from "./types";

const highlight = (over: Partial<Highlight> = {}): Highlight => ({
  id: "h1",
  section: 0,
  start: 4,
  end: 14,
  color: "yellow",
  note: "",
  text: "",
  where: "",
  createdAt: 1,
  ...over,
});

function page(html: string): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = html;
  return root;
}

describe("Highlight drawing (#959)", () => {
  it("adds each color's E-ink underline style to the fill, and only the fill otherwise", () => {
    const tokens = readFileSync(join(__dirname, "../assets/ui/tokens.css"), "utf8");
    const lines = {
      yellow: "2px solid",
      green: "2px dashed",
      blue: "2px dotted",
      pink: "3px double",
      purple: "2px wavy",
    } as const;
    for (const [color, line] of Object.entries(lines) as [keyof typeof lines, string][]) {
      expect(tokens).toContain(`--highlight-underline-${color}: ${line};`);
      expect(highlightStyle(color, true)).toContain(
        `text-decoration:underline var(--highlight-underline-${color})`
      );
      expect(highlightStyle(color, true)).toContain(`background-color:var(--highlight-${color})`);
      expect(highlightStyle(color, false)).toBe(
        `background-color:var(--highlight-${color});color:inherit;border-radius:2px;`
      );
    }
    expect(tokens).toContain("--highlight-yellow: rgba(250, 204, 21, 0.42);");
  });

  it("marks the same words across elements, and unpainting restores the text exactly", () => {
    const root = page("<p>One <em>two three</em> four</p><p>five</p>");
    const before = root.innerHTML;
    paintHighlights(root, [highlight({ note: "Mine" })], 0, false);
    const marks = Array.from(root.querySelectorAll<HTMLElement>(".reader-hl"));
    expect(marks.map((mark) => mark.textContent).join("")).toBe("two three ");
    // The note dot follows the last highlighted character.
    expect(marks.at(-1)?.nextElementSibling?.className).toBe("reader-hl-dot");
    expect(root.textContent).toBe("One two three fourfive");
    unpaintHighlights(root);
    expect(root.innerHTML).toBe(before);
  });

  it("reads a range back as the offsets it was painted from", () => {
    const root = page("<p>One <em>two three</em> four</p>");
    document.body.append(root);
    paintHighlights(root, [highlight({ start: 0, end: 3 })], 0, false);
    const range = document.createRange();
    const em = root.querySelector("em") as HTMLElement;
    range.setStart(em.firstChild as Text, 4);
    range.setEnd(root.querySelector("p")?.lastChild as Text, 3);
    expect(offsetsOf(root, range)).toEqual({ start: 8, end: 16 });
    expect(range.toString()).toBe("three fo");
    root.remove();
  });

  it("skips Highlights of other sections", () => {
    const root = page("<p>One two</p>");
    paintHighlights(root, [highlight({ section: 1, start: 0, end: 3 })], 0, false);
    expect(root.querySelector(".reader-hl")).toBeNull();
  });
});
