import type { Highlight } from "./types";

export interface HighlightItem {
  highlight: Highlight;
  spot: string;
}

export interface HighlightGroup {
  title: string;
  items: HighlightItem[];
}

function spotOf(where: string, chapter: string): string {
  if (chapter === "") return where;
  if (where === chapter) return "";
  const lead = `${chapter} · `;
  return where.startsWith(lead) ? where.slice(lead.length) : where;
}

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
