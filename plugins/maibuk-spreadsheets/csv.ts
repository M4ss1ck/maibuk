export const MAX_CSV_BYTES = 5 * 1024 * 1024;
export const MAX_SHEET_ROWS = 1_048_576;
export const MAX_SHEET_COLUMNS = 16_384;

export type Decimal = "." | ",";

export interface CsvFile {
  rows: string[][];
  decimal: Decimal;
}

export interface NumberFormat {
  decimal: string;
  group: string;
}

const DELIMITERS = ["\t", ";", ","] as const;
type Delimiter = (typeof DELIMITERS)[number];

const SAMPLE_LINES = 50;
const NUMERIC =
  /^(\s*[+-]?\s*[$€£¥]?\s*[+-]?)(\d[\d.,]*|[.,]\d[\d.,]*)((?:e[+-]?\d+)?\s*[%$€£¥]?\s*)$/i;
const NUMBER_IN: Readonly<Record<Decimal, RegExp>> = {
  ".": /^(?:[1-9]\d{0,2}(?:,\d{3})+|\d+)?(?:\.\d+)?$/,
  ",": /^(?:[1-9]\d{0,2}(?:\.\d{3})+|\d+)?(?:,\d+)?$/,
};
const DOTTED_DATE = /^\s*\d{1,4}\.\d{1,2}\.\d{1,4}\s*$/;
const LEADING_ZERO = /^[+-]?0\d/;

function sampleLines(text: string): string[] {
  const lines: string[] = [];
  let line = "";
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (char !== "\n" && char !== "\r") line += char;
    else {
      if (line !== "") lines.push(line);
      line = "";
      if (lines.length === SAMPLE_LINES) return lines;
    }
  }
  if (line !== "") lines.push(line);
  return lines;
}

function detectDelimiter(text: string): Delimiter {
  const lines = sampleLines(text);
  if (lines.length === 0) return ",";
  const count = (line: string, delimiter: Delimiter) => line.split(delimiter).length - 1;
  const regular = DELIMITERS.find((delimiter) => {
    const first = count(lines[0], delimiter);
    return first > 0 && lines.every((line) => count(line, delimiter) === first);
  });
  if (regular !== undefined && regular !== ",") return regular;
  const header = lines[0].replace(/(\d),(?=\d)/g, "$1");
  return DELIMITERS.reduce<Delimiter>(
    (best, delimiter) => (count(header, delimiter) > count(header, best) ? delimiter : best),
    ","
  );
}

function detectDecimal(rows: readonly (readonly string[])[], delimiter: Delimiter): Decimal {
  let commas = 0;
  let points = 0;
  for (const value of rows.flat()) {
    const body = LEADING_ZERO.test(value) ? undefined : NUMERIC.exec(value)?.[2];
    if (body === undefined) continue;
    const isComma = NUMBER_IN[","].test(body);
    const isPoint = NUMBER_IN["."].test(body);
    if (isComma && !isPoint) commas += 1;
    if (isPoint && !isComma) points += 1;
  }
  if (commas !== points) return commas > points ? "," : ".";
  return delimiter === ";" ? "," : ".";
}

export function numberFormat(locale: string): NumberFormat {
  const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return { decimal: read("decimal"), group: read("group") };
}

export function convertNumber(value: string, from: Decimal, to: NumberFormat): string | null {
  const [, before, body, after] = NUMERIC.exec(value) ?? [];
  if (body === undefined || !/[.,]/.test(body) || DOTTED_DATE.test(value)) return value;
  if (!NUMBER_IN[from].test(body)) return null;
  const written = body.replace(/[.,]/g, (mark) => (mark === from ? to.decimal : to.group));
  return before + written + after;
}

export function parseCsv(input: string): CsvFile {
  const text = input.startsWith("\uFEFF") ? input.slice(1) : input;
  if (text === "") return { rows: [], decimal: "." };
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let at = 0;
  for (;;) {
    let field = "";
    if (text[at] === '"') {
      at += 1;
      for (;;) {
        const quote = text.indexOf('"', at);
        const end = quote < 0 ? text.length : quote;
        field += text.slice(at, end);
        at = end + 1;
        if (text[at] !== '"') break;
        field += '"';
        at += 1;
      }
    }
    const start = at;
    while (at < text.length && text[at] !== delimiter && text[at] !== "\n" && text[at] !== "\r") {
      at += 1;
    }
    row.push(field + text.slice(start, at));
    if (text[at] === delimiter) {
      at += 1;
      continue;
    }
    rows.push(row);
    row = [];
    if (text[at] === "\r" && text[at + 1] === "\n") at += 1;
    at += 1;
    if (at >= text.length) return { rows, decimal: detectDecimal(rows, delimiter) };
  }
}

export function toCsv(rows: readonly (readonly string[])[], decimal: Decimal = "."): string {
  const delimiter = decimal === "," ? ";" : ",";
  const needsQuotes = decimal === "," ? /[";\t\r\n]/ : /[",;\t\r\n]/;
  const field = (value: string) =>
    needsQuotes.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  const line = (row: readonly string[]) => {
    const isAlone = row.length === 1 && delimiter === ";";
    return row.map(field).join(delimiter) + (isAlone ? delimiter : "");
  };
  return rows.map((row) => `${line(row)}\r\n`).join("");
}

export function csvBytes(text: string): Uint8Array {
  return new TextEncoder().encode(`\uFEFF${text}`);
}

export function decodeCsv(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
