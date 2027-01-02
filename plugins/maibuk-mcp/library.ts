import type { CallToolResult } from "@modelcontextprotocol/server";

export function isLibraryUnavailable(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "library-unavailable"
  );
}

export const LIBRARY_UNAVAILABLE_TEXT =
  "The Library is unavailable while the Tutorial runs; try again when it ends.";

function libraryUnavailableResult(): CallToolResult {
  return { content: [{ type: "text", text: LIBRARY_UNAVAILABLE_TEXT }], isError: true };
}

export const READ_ONLY_TEXT =
  "The author made this Plugin read-only, so it cannot change the Library or anything else in Maibuk; use the tools that read.";

function readOnlyResult(): CallToolResult {
  return { content: [{ type: "text", text: READ_ONLY_TEXT }], isError: true };
}

export function isWritePermissionDenied(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "permission-denied" &&
    (error as { permission?: unknown }).permission === "library:write"
  );
}

export function isConflict(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && (error as { code?: unknown }).code === "conflict"
  );
}

function errorResult(text: string): CallToolResult {
  return { content: [{ type: "text", text }], isError: true };
}

export function isoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export async function libraryCall(fn: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await fn();
  } catch (error) {
    if (isLibraryUnavailable(error)) return libraryUnavailableResult();
    if (isWritePermissionDenied(error)) return readOnlyResult();
    throw error;
  }
}

export function shortId(id: string, siblings: readonly string[]): string {
  if (id.length < 8) return id;
  for (let length = 8; length <= id.length; length += 1) {
    const prefix = id.slice(0, length);
    const clash = siblings.some((other) => other !== id && other.startsWith(prefix));
    if (!clash) return prefix;
  }
  return id;
}

function titleOrUntitled(title: string): string {
  return title === "" ? "Untitled" : title;
}

export function excerptOf(text: string): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  if (collapsed.length <= 150) return collapsed;
  let end = 150;
  const code = collapsed.charCodeAt(149);
  if (code >= 0xd800 && code <= 0xdbff) end = 149;
  return `${collapsed.slice(0, end)}…`;
}

export async function pageLines<T>(options: {
  rows: T[];
  cursor?: string;
  limit?: number;
  noun: string;
  tool: string;
  lines: (row: T) => Promise<string[]> | string[];
}): Promise<CallToolResult> {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);

  const invalidCursor = errorResult(
    `The cursor is not valid; call ${options.tool} without a cursor to start again.`
  );

  let offset = 0;
  if (options.cursor !== undefined) {
    let decoded: string;
    try {
      decoded = atob(options.cursor);
    } catch {
      return invalidCursor;
    }
    if (!/^\d+$/.test(decoded)) {
      return invalidCursor;
    }
    const n = Number(decoded);
    if (!Number.isInteger(n) || n < 0) {
      return invalidCursor;
    }
    const total = options.rows.length;
    if (total === 0) {
      if (n !== 0) {
        return invalidCursor;
      }
    } else if (n >= total) {
      return invalidCursor;
    }
    offset = n;
  }

  const total = options.rows.length;
  if (total === 0) {
    return { content: [{ type: "text", text: `No ${options.noun} match.` }] };
  }

  const page = options.rows.slice(offset, offset + limit);
  const from = offset + 1;
  const to = offset + page.length;
  const lines: string[] = [`${options.noun} ${from}-${to} of ${total}`];
  for (const row of page) {
    const produced = await options.lines(row);
    for (const line of produced) lines.push(line);
  }
  const moreRemain = offset + limit < total;
  if (moreRemain) {
    lines.push(`More: call ${options.tool} with cursor "${btoa(String(offset + limit))}"`);
  }
  return { content: [{ type: "text", text: lines.join("\n") }] };
}

export function resolveRef<T extends { id: string }>(options: {
  ref: string;
  rows: T[];
  noun: string;
  listTool: string;
  tool: string;
  line: (row: T) => string;
}): { row: T } | { result: CallToolResult } {
  const ref = options.ref.trim();

  if (ref.length < 8) {
    return {
      result: errorResult(
        `Use at least 8 characters of a ${options.noun} id; call ${options.listTool} to see them.`
      ),
    };
  }

  const exact = options.rows.find((row) => row.id === ref);
  if (exact) return { row: exact };

  const matches = options.rows.filter((row) => row.id.startsWith(ref));
  if (matches.length === 0) {
    return {
      result: errorResult(
        `No ${options.noun} has the id ${ref}; call ${options.listTool} to see the ${options.noun}s.`
      ),
    };
  }
  if (matches.length === 1) return { row: matches[0] };

  const lines: string[] = [
    `The id ${ref} matches several ${options.noun}s; call ${options.tool} again with one of these ids:`,
  ];
  for (const match of matches) lines.push(options.line(match));
  return { result: errorResult(lines.join("\n")) };
}

export function readWindow(
  content: string,
  offset?: number,
  length?: number
):
  | { window: string; start: number; end: number; total: number; nextOffset: number | null }
  | { pastEnd: true; total: number } {
  const total = content.length;
  const start = offset ?? 0;
  if (start > total) return { pastEnd: true, total };
  const clamped = Math.min(Math.max(length ?? 20000, 1), 50000);
  let end = Math.min(start + clamped, total);
  if (end < total && end - 1 > start) {
    const code = content.charCodeAt(end - 1);
    if (code >= 0xd800 && code <= 0xdbff) end -= 1;
  }
  return {
    window: content.slice(start, end),
    start,
    end,
    total,
    nextOffset: end < total ? end : null,
  };
}

export function positionRefusal(position: number | undefined, max: number): CallToolResult | null {
  if (position === undefined) return null;
  if (Number.isInteger(position) && position >= 1 && position <= max) return null;
  return errorResult(
    `Position must be a whole number from 1 to ${max}; call get_book to see the Chapter order.`
  );
}

export { errorResult, libraryUnavailableResult, readOnlyResult, titleOrUntitled };
