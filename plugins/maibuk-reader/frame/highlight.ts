/* Syntax highlighting for CodeBlock (#956): CSS for Custom Style, HTML for
   Code view (#957). A small tokenizer rather than a library: the drawn token
   classes are five (comment, selector, property, value, punctuation), the
   source is the author's own stylesheet or one section, and the smallest
   maintained highlighters (Prism core with CSS and markup, about 8 KB gzipped,
   plus an editing layer) carry grammars and themes this Frame never draws. */

/** What a run of source text is, which picks its drawn color. */
export type TokenKind = "comment" | "selector" | "property" | "value" | "punctuation" | "text";

/** A run of source text of one kind. */
export interface Token {
  kind: TokenKind;
  text: string;
}

/** A source range drawn as removed (the sanitizer report's lines, #956). */
export interface CodeMark {
  start: number;
  end: number;
}

/** One drawn line: its tokens, and whether a removed range falls on it. */
export interface CodeLine {
  tokens: (Token & { removed: boolean })[];
  removed: boolean;
}

/** Grouping at-rules whose blocks hold rules, not declarations. */
const GROUPING = /^@(?:media|supports|layer|container|scope|document|(?:-webkit-)?keyframes)\b/i;

function pushTo(tokens: Token[], kind: TokenKind, text: string) {
  if (text === "") return;
  const last = tokens[tokens.length - 1];
  if (last && last.kind === kind) last.text += text;
  else tokens.push({ kind, text });
}

/** CSS as tokens: selectors and at-rule preludes, properties, values, comments. */
export function highlightCss(source: string): Token[] {
  const tokens: Token[] = [];
  /** For each open block, whether it holds declarations. */
  const blocks: boolean[] = [];
  let prelude = "";
  let inValue = false;
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    const declarations = blocks[blocks.length - 1] === true;
    const kind: TokenKind = declarations ? (inValue ? "value" : "property") : "selector";
    if (char === "/" && source[index + 1] === "*") {
      const close = source.indexOf("*/", index + 2);
      const stop = close === -1 ? source.length : close + 2;
      pushTo(tokens, "comment", source.slice(index, stop));
      index = stop - 1;
    } else if (char === '"' || char === "'") {
      let end = index + 1;
      while (end < source.length && source[end] !== char && source[end] !== "\n") {
        end += source[end] === "\\" ? 2 : 1;
      }
      const text = source.slice(index, end + 1);
      pushTo(tokens, kind, text);
      prelude += text;
      index = end;
    } else if (char === "{") {
      blocks.push(!GROUPING.test(prelude.trim()));
      pushTo(tokens, "punctuation", char);
      prelude = "";
      inValue = false;
    } else if (char === "}" || char === ";") {
      if (char === "}") blocks.pop();
      pushTo(tokens, "punctuation", char);
      prelude = "";
      inValue = false;
    } else if (char === ":" && declarations && !inValue) {
      pushTo(tokens, "punctuation", char);
      inValue = true;
    } else if (/\s/.test(char)) {
      pushTo(tokens, "punctuation", char);
      prelude += char;
    } else {
      pushTo(tokens, kind, char);
      prelude += char;
    }
  }
  return tokens;
}

/** HTML as tokens: tags as selectors, attributes as properties, their values, comments. */
export function highlightHtml(source: string): Token[] {
  const tokens: Token[] = [];
  const pattern = /<!--[\s\S]*?(?:-->|$)|<\/?[A-Za-z][^\s/>]*|\/?>|[^<>]+|</g;
  let inTag = false;
  for (const match of source.matchAll(pattern)) {
    const text = match[0];
    if (text.startsWith("<!--")) pushTo(tokens, "comment", text);
    else if (/^<\/?[A-Za-z]/.test(text)) {
      const open = text.startsWith("</") ? 2 : 1;
      pushTo(tokens, "punctuation", text.slice(0, open));
      pushTo(tokens, "selector", text.slice(open));
      inTag = true;
    } else if (inTag && /^\/?>$/.test(text)) {
      pushTo(tokens, "punctuation", text);
      inTag = false;
    } else if (inTag) {
      // Attributes: name = "value", the rest is whitespace.
      for (const part of text.matchAll(/("[^"]*"?|'[^']*'?)|(=)|(\s+)|([^\s="']+)/g)) {
        if (part[1]) pushTo(tokens, "value", part[1]);
        else if (part[4]) pushTo(tokens, "property", part[4]);
        else pushTo(tokens, "punctuation", part[0]);
      }
    } else pushTo(tokens, "text", text);
  }
  return tokens;
}

/**
 * The tokens cut into lines, each run inside a mark flagged removed and each
 * line holding one flagged as removed. A final newline leaves an empty last
 * line, as an editor shows it.
 */
export function toLines(tokens: Token[], marks: readonly CodeMark[] = []): CodeLine[] {
  const lines: CodeLine[] = [{ tokens: [], removed: false }];
  const inMark = (offset: number) =>
    marks.some((mark) => offset >= mark.start && offset < mark.end);
  const edges = new Set<number>();
  for (const mark of marks) edges.add(mark.start).add(mark.end);
  let offset = 0;
  for (const token of tokens) {
    let piece = "";
    let pieceRemoved = inMark(offset);
    const flush = () => {
      if (piece === "") return;
      const line = lines[lines.length - 1];
      line.tokens.push({ kind: token.kind, text: piece, removed: pieceRemoved });
      if (pieceRemoved) line.removed = true;
      piece = "";
    };
    for (const char of token.text) {
      if (edges.has(offset)) {
        flush();
        pieceRemoved = inMark(offset);
      }
      if (char === "\n") {
        flush();
        lines.push({ tokens: [], removed: false });
      } else piece += char;
      offset += char.length;
    }
    flush();
  }
  return lines;
}
