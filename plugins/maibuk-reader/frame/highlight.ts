export type TokenKind = "comment" | "selector" | "property" | "value" | "punctuation" | "text";

export interface Token {
  kind: TokenKind;
  text: string;
}

export interface CodeMark {
  start: number;
  end: number;
}

export interface CodeLine {
  tokens: (Token & { removed: boolean })[];
  removed: boolean;
}

const GROUPING = /^@(?:media|supports|layer|container|scope|document|(?:-webkit-)?keyframes)\b/i;

function pushTo(tokens: Token[], kind: TokenKind, text: string) {
  if (text === "") return;
  const last = tokens[tokens.length - 1];
  if (last && last.kind === kind) last.text += text;
  else tokens.push({ kind, text });
}

export function highlightCss(source: string): Token[] {
  const tokens: Token[] = [];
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
      for (const part of text.matchAll(/("[^"]*"?|'[^']*'?)|(=)|(\s+)|([^\s="']+)/g)) {
        if (part[1]) pushTo(tokens, "value", part[1]);
        else if (part[4]) pushTo(tokens, "property", part[4]);
        else pushTo(tokens, "punctuation", part[0]);
      }
    } else pushTo(tokens, "text", text);
  }
  return tokens;
}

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
