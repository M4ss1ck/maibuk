// @vitest-environment jsdom
/**
 * The words the Frame counts on a page for words per minute (#964): Maibuk's
 * own word rule over text, and the words a page's markup shows.
 */

import { describe, expect, it } from "vitest";
import { countWords, shownWords } from "./reading-time";

describe("countWords()", () => {
  it("counts whitespace tokens in English and Spanish, punctuation and accents attached", () => {
    expect(countWords("The spice must flow across Arrakis.")).toBe(6);
    expect(countWords("  ¿Dónde está   el\nniño?  ")).toBe(4);
    expect(countWords("It's a well-known fact, isn't it?")).toBe(6);
  });

  it("counts numbers and leaves lone punctuation and ornaments out", () => {
    expect(countWords("Chapter 12 — the end … * * *")).toBe(4);
    expect(countWords("")).toBe(0);
    expect(countWords(" \n\t ")).toBe(0);
  });

  it("counts every Han and kana letter as a word, as Maibuk's word count does", () => {
    expect(countWords("東京へ行きました。")).toBe(8);
    expect(countWords("Tokyo 東京")).toBe(3);
  });
});

describe("shownWords()", () => {
  function body(html: string): HTMLElement {
    const doc = document.implementation.createHTMLDocument("Title words");
    doc.body.innerHTML = html;
    return doc.body;
  }

  it("breaks words at block edges and line breaks, never inside inline markup", () => {
    expect(shownWords(body("<p>end.</p><p>Next</p>"))).toBe(2);
    expect(shownWords(body("<p><span>T</span>he <em>spice</em></p>"))).toBe(2);
    expect(shownWords(body("<div><p>one</p>two</div>"))).toBe(2);
    expect(shownWords(body("line<br>next"))).toBe(2);
  });

  it("reads no script, style, or alt text", () => {
    expect(
      shownWords(
        body(
          '<style>p { color: red }</style><p>Shown words</p><script>var x = 1;</script><img alt="A figure">'
        )
      )
    ).toBe(2);
  });
});
