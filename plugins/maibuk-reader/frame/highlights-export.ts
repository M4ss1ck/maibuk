/*
 * The Highlights list and its two exports (#961). One grouping feeds the side
 * panel's list, the Markdown file, and the Note: the Document title, the
 * author, then each chapter with its Highlights in Document order and each
 * note after its quote.
 */

import type { Highlight } from "./types";

export interface HighlightItem {
  highlight: Highlight;
  /** Where in the chapter, such as "p. 3" or "12%"; "" when unknown. */
  spot: string;
}

export interface HighlightGroup {
  /** The chapter title; "" before the first chapter or in a Document with none. */
  title: string;
  items: HighlightItem[];
}

/** The part of a Highlight's `where` after its chapter title. */
function spotOf(where: string, chapter: string): string {
  if (chapter === "") return where;
  if (where === chapter) return "";
  const lead = `${chapter} · `;
  return where.startsWith(lead) ? where.slice(lead.length) : where;
}

/** Highlights in Document order, one group per run of the same chapter. */
export function groupHighlights(
  highlights: readonly Highlight[],
  chapterOf: (section: number) => string
): HighlightGroup[] {
  const ordered = [...highlights].sort((a, b) => a.section - b.section || a.start - b.start);
  const groups: HighlightGroup[] = [];
  for (const highlight of ordered) {
    const title = chapterOf(highlight.section);
    let group = groups.at(-1);
    if (!group || group.title !== title) {
      group = { title, items: [] };
      groups.push(group);
    }
    group.items.push({ highlight, spot: spotOf(highlight.where, title) });
  }
  return groups;
}

/** The Markdown file: `# title`, the author, `## chapter`, `> quote`, then the note. */
export function highlightsMarkdown(
  title: string,
  author: string,
  groups: readonly HighlightGroup[]
): string {
  const blocks = [`# ${title}`];
  if (author !== "") blocks.push(author);
  for (const group of groups) {
    if (group.title !== "") blocks.push(`## ${group.title}`);
    for (const { highlight } of group.items) {
      blocks.push(
        highlight.text
          .split("\n")
          .map((line) => `> ${line}`.trimEnd())
          .join("\n")
      );
      if (highlight.note !== "") blocks.push(highlight.note);
    }
  }
  return `${blocks.join("\n\n")}\n`;
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const lines = (text: string) => escapeHtml(text).replace(/\n/g, "<br>");

/** The same structure as HTML, for the Note that Send to Note creates. */
export function highlightsHtml(
  title: string,
  author: string,
  groups: readonly HighlightGroup[]
): string {
  let html = `<h1>${escapeHtml(title)}</h1>`;
  if (author !== "") html += `<p>${escapeHtml(author)}</p>`;
  for (const group of groups) {
    if (group.title !== "") html += `<h2>${escapeHtml(group.title)}</h2>`;
    for (const { highlight } of group.items) {
      html += `<blockquote><p>${lines(highlight.text)}</p></blockquote>`;
      if (highlight.note !== "") html += `<p>${lines(highlight.note)}</p>`;
    }
  }
  return html;
}
