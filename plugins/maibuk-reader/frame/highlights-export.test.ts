import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { groupHighlights, highlightsHtml, highlightsMarkdown } from "./highlights-export";
import type { Highlight } from "./types";

let next = 0;
const highlight = (over: Partial<Highlight>): Highlight => ({
  id: `h${next++}`,
  section: 0,
  start: 0,
  end: 1,
  color: "yellow",
  note: "",
  text: "",
  where: "",
  createdAt: 1,
  ...over,
});

const chapters = ["Prelude", "Chapter I", "Chapter I"];
const chapterOf = (section: number) => chapters[section] ?? "";

// Stored out of order: the export follows the Document, not the store.
const fixture: Highlight[] = [
  highlight({
    section: 2,
    start: 5,
    color: "blue",
    text: "a man nearly sixty, of acquiescent temper, miscellaneous opinions, and uncertain vote.",
    where: "Chapter I · p. 4",
  }),
  highlight({
    section: 1,
    start: 90,
    color: "green",
    text: "She was usually spoken of as being\nremarkably clever",
    where: "Chapter I · p. 3",
  }),
  highlight({
    section: 0,
    start: 3,
    color: "purple",
    text: "Here and there is born a Saint Theresa, foundress of nothing",
    note: "The whole book in one line.",
    where: "Prelude · p. 1",
  }),
  highlight({
    section: 1,
    start: 10,
    text: "Miss Brooke had that kind of beauty which seems to be thrown into relief by poor dress.",
    note: "Dorothea's plainness as a moral position, not poverty.",
    where: "Chapter I · p. 3",
  }),
];

describe("Highlights export (#961)", () => {
  it("writes the golden Markdown: title, author, chapters, quotes in Document order, notes", () => {
    const golden = readFileSync(join(__dirname, "__golden__/highlights.md"), "utf8");
    const groups = groupHighlights(fixture, chapterOf);
    expect(highlightsMarkdown("Middlemarch", "George Eliot", groups)).toBe(golden);
  });

  it("groups by chapter in Document order and keeps only the spot after the chapter", () => {
    const groups = groupHighlights(fixture, chapterOf);
    expect(groups.map((group) => group.title)).toEqual(["Prelude", "Chapter I"]);
    expect(groups[1].items.map((item) => item.spot)).toEqual(["p. 3", "p. 3", "p. 4"]);
  });

  it("leaves out the author line and the chapter heading when there is none", () => {
    const groups = groupHighlights([highlight({ text: "Alone", where: "12%" })], () => "");
    expect(groups[0].items[0].spot).toBe("12%");
    expect(highlightsMarkdown("Notes", "", groups)).toBe("# Notes\n\n> Alone\n");
  });

  it("writes the same structure as HTML for a Note, escaped", () => {
    const groups = groupHighlights(
      [highlight({ text: "a <b> & c", note: "x\ny" })],
      () => "Chapter <1>"
    );
    expect(highlightsHtml("T & U", "Ann", groups)).toBe(
      "<h1>T &amp; U</h1><p>Ann</p><h2>Chapter &lt;1&gt;</h2>" +
        "<blockquote><p>a &lt;b&gt; &amp; c</p></blockquote><p>x<br>y</p>"
    );
  });
});
