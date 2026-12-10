export function findBlockOffsetInHtml(
  html: string,
  blockIndex: number
): { from: number; to: number } | null {
  const blockTags = new Set([
    "p",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "ul",
    "ol",
    "li",
    "blockquote",
    "table",
    "tr",
    "td",
    "th",
    "thead",
    "tbody",
    "tfoot",
    "div",
    "section",
    "article",
    "pre",
    "figure",
    "figcaption",
    "details",
    "summary",
    "dl",
    "dt",
    "dd",
    "nav",
    "aside",
    "main",
    "header",
    "footer",
  ]);

  const tagRegex = /<([a-zA-Z][a-zA-Z0-9]*)[^>]*>/g;
  let match = tagRegex.exec(html);
  let count = 0;

  while (match !== null) {
    const tagName = match[1].toLowerCase();
    if (blockTags.has(tagName)) {
      count++;
      if (count === blockIndex) {
        const closeTag = `</${tagName}>`;
        const closeIdx = html.indexOf(closeTag, match.index);
        const to = closeIdx !== -1 ? closeIdx + closeTag.length : match.index + match[0].length;
        return { from: match.index, to };
      }
    }
    match = tagRegex.exec(html);
  }

  return null;
}
