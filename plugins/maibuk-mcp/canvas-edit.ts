import type { CallToolResult } from "@modelcontextprotocol/server";
import type { PluginClient } from "@/plugin-sdk";
import { canvasBodyLines, nodeShortId } from "./canvas";
import { chapterCandidate } from "./chapters";
import { applyEdit, changedSinceMessage, editModeOf, type EditTerms } from "./edits";
import {
  errorResult,
  isoDate,
  isConflict,
  isLibraryUnavailable,
  isWritePermissionDenied,
  libraryCall,
  resolveRef,
  shortId,
  titleOrUntitled,
} from "./library";

const CANVAS_TERMS: EditTerms = { noun: "Canvas", readTool: "read_canvas" };
const TEXT_BOX_TERMS: EditTerms = { noun: "Text Box", readTool: "read_canvas" };
const NETWORK_REFUSAL_MESSAGE =
  "Only the author can turn Network on, in the app; the Plugin holds no network: Permission.";

type ReferenceTargetKind = "note" | "book" | "chapter" | "canvas";
const REFERENCE_TARGET_KINDS: readonly ReferenceTargetKind[] = [
  "note",
  "book",
  "chapter",
  "canvas",
];

export type CanvasEditAction =
  | "add_node"
  | "update_node"
  | "remove_node"
  | "add_connection"
  | "update_connection"
  | "remove_connection";

export interface EditCanvasArgs {
  canvas?: string;
  action?: CanvasEditAction;
  expectedLastEdited?: string;
  node?: string;
  connection?: string;
  kind?: string;
  text?: string;
  html?: string;
  textColor?: string;
  backgroundColor?: string;
  width?: number;
  height?: number;
  font?: string;
  size?: number;
  color?: string;
  weight?: "normal" | "bold";
  align?: "left" | "center" | "right";
  sizing?: "auto" | "fixed";
  bend?: number;
  rotation?: number;
  targetKind?: ReferenceTargetKind;
  target?: string;
  imageBase64?: string;
  alt?: string;
  fileName?: string;
  live?: boolean;
  fitLimits?: { minWidth: number; maxWidth: number; minHeight: number; maxHeight: number };
  permissions?: {
    network?: boolean;
    forms?: boolean;
    modals?: boolean;
    popups?: boolean;
    downloads?: boolean;
  };
  x?: number;
  y?: number;
  from?: string;
  to?: string;
  sourceHandle?: string;
  targetHandle?: string;
  label?: string;
  directed?: boolean;
  thickness?: 1 | 2 | 4 | 6;
  lineStyle?: "solid" | "dashed" | "dotted";
  find?: string;
  replace?: string;
  append?: string;
  format?: "text" | "html";
}

type CanvasContent = NonNullable<Awaited<ReturnType<PluginClient["library"]["canvases"]["get"]>>>;
type CanvasNode = CanvasContent["nodes"][number];
type CanvasEdge = CanvasContent["edges"][number];
type CanvasAddNodeInput = NonNullable<
  Parameters<PluginClient["library"]["canvases"]["nodes"]["add"]>[0]
>;
type CanvasUpdateNodeInput = Parameters<PluginClient["library"]["canvases"]["nodes"]["update"]>[0];
type CanvasAddEdgeInput = Parameters<PluginClient["library"]["canvases"]["edges"]["add"]>[0];
type CanvasUpdateEdgeInput = Parameters<PluginClient["library"]["canvases"]["edges"]["update"]>[0];

const FULL_ISO_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function validateToken(value: string | undefined): { value: string } | { result: CallToolResult } {
  if (value === undefined || value.trim() === "") {
    return {
      result: errorResult(
        "Give expectedLastEdited from read_canvas; call read_canvas first to get Last Edited."
      ),
    };
  }
  const token = value.trim();
  if (!FULL_ISO_PATTERN.test(token) || Number.isNaN(Date.parse(token))) {
    return {
      result: errorResult(
        "expectedLastEdited must be the full ISO Last Edited that read_canvas prints; call read_canvas first to get Last Edited."
      ),
    };
  }
  return { value: token };
}

async function resolveCanvas(
  client: PluginClient,
  ref: string,
  tool: string
): Promise<{ full: CanvasContent; allCanvasIds: string[] } | { result: CallToolResult }> {
  const canvases = await client.library.canvases.list();
  const allCanvasIds = canvases.map((canvas) => canvas.id);

  if (
    ref.length >= 8 &&
    !canvases.some((canvas) => canvas.id === ref || canvas.id.startsWith(ref))
  ) {
    return {
      result: errorResult(`No Canvas has the id ${ref}; call search_library to find one.`),
    };
  }

  const resolved = resolveRef({
    ref,
    rows: canvases,
    noun: "Canvas",
    listTool: "search_library",
    tool,
    line: (canvas) =>
      `${shortId(canvas.id, allCanvasIds)}  ${titleOrUntitled(canvas.title)}  ${isoDate(canvas.updatedAt)}`,
  });
  if ("result" in resolved) return resolved;

  const full = await client.library.canvases.get({ canvasId: resolved.row.id });
  if (!full) {
    return {
      result: errorResult(`No Canvas has the id ${ref}; call search_library to find one.`),
    };
  }
  return { full, allCanvasIds };
}

function resolveNode(
  full: CanvasContent,
  ref: string
): { node: CanvasNode; short: string } | { result: CallToolResult } {
  const allNodeIds = full.nodes.map((node) => node.id);
  const resolved = resolveRef({
    ref: ref.trim(),
    rows: full.nodes,
    noun: "Node",
    listTool: "read_canvas",
    tool: "edit_canvas",
    line: (node) =>
      `${nodeShortId(node.id, allNodeIds)} at (${node.position.x},${node.position.y})`,
  });
  if ("result" in resolved) return resolved;
  return { node: resolved.row, short: nodeShortId(resolved.row.id, allNodeIds) };
}

function resolveEdge(
  full: CanvasContent,
  ref: string
): { edge: CanvasEdge; short: string } | { result: CallToolResult } {
  const allNodeIds = full.nodes.map((node) => node.id);
  const allEdgeIds = full.edges.map((edge) => edge.id);
  const resolved = resolveRef({
    ref: ref.trim(),
    rows: full.edges,
    noun: "Connection",
    listTool: "read_canvas",
    tool: "edit_canvas",
    line: (edge) =>
      `${shortId(edge.id, allEdgeIds)} from ${nodeShortId(edge.source, allNodeIds)} to ${nodeShortId(edge.target, allNodeIds)}`,
  });
  if ("result" in resolved) return resolved;
  return { edge: resolved.row, short: shortId(resolved.row.id, allEdgeIds) };
}

function lockedNodeMessage(short: string): CallToolResult {
  return errorResult(
    `Node ${short} is locked, so it cannot be changed; call read_canvas again to see the Canvas.`
  );
}

function isLockedMessage(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as { message?: unknown }).message === "string" &&
    (error as { message: string }).message.toLowerCase().includes("locked")
  );
}

async function writeConflict(
  client: PluginClient,
  canvasId: string,
  fallbackUpdatedAt: number,
  error: unknown,
  lockedShort?: string
): Promise<CallToolResult> {
  if (!isConflict(error)) throw error;
  if (lockedShort !== undefined && isLockedMessage(error)) {
    return lockedNodeMessage(lockedShort);
  }
  const fresh = await client.library.canvases.get({ canvasId });
  const lastEdited = new Date((fresh ?? { updatedAt: fallbackUpdatedAt }).updatedAt).toISOString();
  return errorResult(changedSinceMessage(lastEdited, CANVAS_TERMS));
}

function successResult(sentence: string, updatedAt: number): CallToolResult {
  return {
    content: [
      {
        type: "text",
        text: `${sentence}\nLast Edited: ${new Date(updatedAt).toISOString()}`,
      },
    ],
  };
}

function textBoxLines(text: string, width: number | undefined): number {
  const perLine = Math.max(1, Math.floor((width ?? 280) / 8));
  let lines = 0;
  for (const line of text.split("\n")) {
    lines += Math.max(1, Math.ceil(line.length / perLine));
  }
  return Math.max(1, lines);
}

function estimatedHeight(node: CanvasNode): number {
  switch (node.kind) {
    case "image":
      return node.height;
    case "widget":
      return node.height;
    case "label":
      return node.size * 2;
    case "reference":
      return 160;
    case "text":
      return 48 + 24 * textBoxLines(node.text, node.width);
  }
}

function placementOf(
  full: CanvasContent,
  x: number | undefined,
  y: number | undefined
): { x: number; y: number } {
  if (full.nodes.length === 0) return { x: x ?? 0, y: y ?? 0 };
  const smallestX = Math.min(...full.nodes.map((node) => node.position.x));
  const lowestBottom = Math.max(
    ...full.nodes.map((node) => node.position.y + estimatedHeight(node))
  );
  return { x: x ?? smallestX, y: y ?? lowestBottom + 40 };
}

function nounOfKind(kind: string): string {
  switch (kind) {
    case "text":
      return "Text Box";
    case "label":
      return "Canvas Label";
    case "reference":
      return "Canvas Reference";
    case "image":
      return "Canvas Image";
    case "widget":
      return "Canvas Widget";
    default:
      return "Node";
  }
}

function nodeNoun(node: CanvasNode): string {
  return nounOfKind(node.kind);
}

function isReferenceTargetKind(value: string): value is ReferenceTargetKind {
  return (REFERENCE_TARGET_KINDS as readonly string[]).includes(value);
}

function referenceTargetNeededMessage(): CallToolResult {
  return errorResult(
    "Give targetKind (note, book, chapter, or canvas) and target, an id of at least 8 characters, to point a Canvas Reference at a Library item; call read_canvas to see the Canvas."
  );
}

async function resolveReferenceTarget(
  client: PluginClient,
  targetKind: ReferenceTargetKind,
  ref: string
): Promise<{ id: string } | { result: CallToolResult }> {
  if (targetKind === "note") {
    const notes = await client.library.notes.list();
    const allIds = notes.map((row) => row.id);
    const resolved = resolveRef({
      ref: ref.trim(),
      rows: notes,
      noun: "Note",
      listTool: "list_notes",
      tool: "edit_canvas",
      line: (row) => `${shortId(row.id, allIds)}  ${titleOrUntitled(row.title)}`,
    });
    if ("result" in resolved) return resolved;
    return { id: resolved.row.id };
  }
  if (targetKind === "book") {
    const books = await client.library.books.list();
    const allIds = books.map((row) => row.id);
    const resolved = resolveRef({
      ref: ref.trim(),
      rows: books,
      noun: "Book",
      listTool: "list_books",
      tool: "edit_canvas",
      line: (row) =>
        `${shortId(row.id, allIds)}  ${titleOrUntitled(row.title)}  ${isoDate(row.updatedAt)}`,
    });
    if ("result" in resolved) return resolved;
    return { id: resolved.row.id };
  }
  if (targetKind === "canvas") {
    const canvases = await client.library.canvases.list();
    const allIds = canvases.map((row) => row.id);
    const resolved = resolveRef({
      ref: ref.trim(),
      rows: canvases,
      noun: "Canvas",
      listTool: "search_library",
      tool: "edit_canvas",
      line: (row) =>
        `${shortId(row.id, allIds)}  ${titleOrUntitled(row.title)}  ${isoDate(row.updatedAt)}`,
    });
    if ("result" in resolved) return resolved;
    return { id: resolved.row.id };
  }

  const books = await client.library.books.list();
  const booksById = new Map(books.map((book) => [book.id, book]));
  const allChapters: Awaited<ReturnType<PluginClient["library"]["chapters"]["list"]>> = [];
  for (const book of books) {
    allChapters.push(...(await client.library.chapters.list({ bookId: book.id })));
  }
  const allChapterIds = allChapters.map((chapter) => chapter.id);
  const resolved = resolveRef({
    ref: ref.trim(),
    rows: allChapters,
    noun: "Chapter",
    listTool: "get_book",
    tool: "edit_canvas",
    line: (chapter) => chapterCandidate(chapter, booksById, allChapterIds),
  });
  if ("result" in resolved) return resolved;
  return { id: resolved.row.id };
}

function decodeImageBase64(value: string): { bytes: ArrayBuffer } | { result: CallToolResult } {
  const trimmed = value.trim();
  const raw = trimmed.startsWith("data:") ? trimmed.slice(trimmed.indexOf(",") + 1) : trimmed;
  let binary: string;
  try {
    binary = atob(raw);
  } catch {
    return {
      result: errorResult(
        "imageBase64 is not valid base64; give the image file's bytes as base64 and try again."
      ),
    };
  }
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return { bytes: bytes.buffer };
}

function isNetworkPermissionDenied(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === "permission-denied" &&
    typeof (error as { message?: unknown }).message === "string" &&
    (error as { message: string }).message.toLowerCase().includes("network")
  );
}

async function nodeWriteFailure(
  client: PluginClient,
  canvasId: string,
  fallbackUpdatedAt: number,
  error: unknown,
  lockedShort?: string
): Promise<CallToolResult> {
  if (isConflict(error)) {
    return writeConflict(client, canvasId, fallbackUpdatedAt, error, lockedShort);
  }
  if (isLibraryUnavailable(error) || isWritePermissionDenied(error)) throw error;
  if (isNetworkPermissionDenied(error)) return errorResult(NETWORK_REFUSAL_MESSAGE);
  const message =
    typeof error === "object" &&
    error !== null &&
    typeof (error as { message?: unknown }).message === "string"
      ? (error as { message: string }).message
      : "";
  if (message.trim() !== "") return errorResult(message);
  throw error;
}

async function addNode(
  client: PluginClient,
  full: CanvasContent,
  args: EditCanvasArgs
): Promise<CallToolResult> {
  const kind = args.kind;
  if (kind === undefined || kind.trim() === "") {
    return errorResult(
      "Give kind: text, label, reference, image, or widget, to add a node; call read_canvas to see the Canvas."
    );
  }
  if (
    kind !== "text" &&
    kind !== "label" &&
    kind !== "reference" &&
    kind !== "image" &&
    kind !== "widget"
  ) {
    return errorResult(
      `Canvas nodes of kind ${kind} are not supported; give text, label, reference, image, or widget; call read_canvas to see the Canvas.`
    );
  }

  const position = placementOf(full, args.x, args.y);
  const allNodeIds = full.nodes.map((node) => node.id);

  let input: CanvasAddNodeInput;
  if (kind === "text") {
    if (args.text !== undefined && args.html !== undefined) {
      return errorResult(
        "Give the Text Box's content as text or html, not both; call read_canvas to see the Canvas."
      );
    }
    if (args.text === undefined && args.html === undefined) {
      return errorResult(
        "Give the Text Box's content as text or html; call read_canvas to see the Canvas."
      );
    }
    const content: { text: string } | { html: string } =
      args.text !== undefined ? { text: args.text } : { html: args.html as string };
    input = {
      canvasId: full.id,
      expectedUpdatedAt: full.updatedAt,
      position,
      kind: "text",
      content,
      ...(args.textColor === undefined ? {} : { textColor: args.textColor }),
      ...(args.backgroundColor === undefined ? {} : { backgroundColor: args.backgroundColor }),
      ...(args.width === undefined ? {} : { width: args.width }),
    };
  } else if (kind === "label") {
    if (args.text === undefined) {
      return errorResult("Give the Canvas Label's text; call read_canvas to see the Canvas.");
    }
    input = {
      canvasId: full.id,
      expectedUpdatedAt: full.updatedAt,
      position,
      kind: "label",
      text: args.text,
      ...(args.font === undefined ? {} : { font: args.font }),
      ...(args.size === undefined ? {} : { size: args.size }),
      ...(args.color === undefined ? {} : { color: args.color }),
      ...(args.weight === undefined ? {} : { weight: args.weight }),
      ...(args.align === undefined ? {} : { align: args.align }),
      ...(args.sizing === undefined ? {} : { sizing: args.sizing }),
      ...(args.width === undefined ? {} : { width: args.width }),
      ...(args.bend === undefined ? {} : { bend: args.bend }),
      ...(args.rotation === undefined ? {} : { rotation: args.rotation }),
    };
  } else if (kind === "reference") {
    if (args.targetKind === undefined || args.target === undefined || args.target.trim() === "") {
      return referenceTargetNeededMessage();
    }
    if (!isReferenceTargetKind(args.targetKind)) {
      return errorResult(
        "targetKind must be note, book, chapter, or canvas; call read_canvas to see the Canvas."
      );
    }
    const resolvedTarget = await resolveReferenceTarget(client, args.targetKind, args.target);
    if ("result" in resolvedTarget) return resolvedTarget.result;
    input = {
      canvasId: full.id,
      expectedUpdatedAt: full.updatedAt,
      position,
      kind: "reference",
      source: args.targetKind,
      targetId: resolvedTarget.id,
      ...(args.label === undefined ? {} : { label: args.label }),
    };
  } else if (kind === "image") {
    if (args.imageBase64 === undefined || args.imageBase64.trim() === "") {
      return errorResult(
        "Give imageBase64, the image file as base64, to add a Canvas Image; call read_canvas to see the Canvas."
      );
    }
    const decoded = decodeImageBase64(args.imageBase64);
    if ("result" in decoded) return decoded.result;
    input = {
      canvasId: full.id,
      expectedUpdatedAt: full.updatedAt,
      position,
      kind: "image",
      bytes: decoded.bytes,
      ...(args.alt === undefined ? {} : { alt: args.alt }),
      ...(args.fileName === undefined ? {} : { fileName: args.fileName }),
    };
  } else {
    if (args.html === undefined) {
      return errorResult(
        "Give the Canvas Widget's html to add a Canvas Widget; call read_canvas to see the Canvas."
      );
    }
    input = {
      canvasId: full.id,
      expectedUpdatedAt: full.updatedAt,
      position,
      kind: "widget",
      html: args.html,
      ...(args.width === undefined ? {} : { width: args.width }),
      ...(args.height === undefined ? {} : { height: args.height }),
      ...(args.live === undefined ? {} : { live: args.live }),
      ...(args.fitLimits === undefined ? {} : { fitLimits: args.fitLimits }),
      ...(args.permissions === undefined ? {} : { permissions: args.permissions }),
    };
  }

  try {
    const written = await client.library.canvases.nodes.add(input);
    const allAfter = [...allNodeIds, written.id];
    return successResult(
      `Added ${nounOfKind(kind)} ${shortId(written.id, allAfter)}.`,
      written.updatedAt
    );
  } catch (error) {
    return nodeWriteFailure(client, full.id, full.updatedAt, error);
  }
}

async function updateNode(
  client: PluginClient,
  full: CanvasContent,
  args: EditCanvasArgs
): Promise<CallToolResult> {
  if (args.node === undefined || args.node.trim() === "") {
    return errorResult(
      "Give node, the short id read_canvas prints, to update a node; call read_canvas to see the Canvas."
    );
  }
  const resolved = resolveNode(full, args.node);
  if ("result" in resolved) return resolved.result;
  const { node, short } = resolved;

  if (node.locked) return lockedNodeMessage(short);

  if (args.kind !== undefined && args.kind !== node.kind) {
    return errorResult(
      `Node ${short} is a ${node.kind}, not a ${args.kind}; call read_canvas to see the Canvas.`
    );
  }

  const allNodeIds = full.nodes.map((entry) => entry.id);
  const position =
    args.x === undefined && args.y === undefined
      ? undefined
      : { x: args.x ?? node.position.x, y: args.y ?? node.position.y };
  let patch: CanvasUpdateNodeInput["patch"];
  let sentence = `Updated ${nodeNoun(node)} ${nodeShortId(node.id, allNodeIds)}.`;

  if (node.kind === "text") {
    const editRequested =
      args.find !== undefined ||
      args.replace !== undefined ||
      args.append !== undefined ||
      args.format !== undefined;
    if (editRequested) {
      if (args.text !== undefined || args.html !== undefined) {
        return errorResult(
          "Give find and replace or append, or text or html, not both; call read_canvas to see the Text Box."
        );
      }
      const mode = editModeOf(args, TEXT_BOX_TERMS);
      if ("result" in mode) return mode.result;
      const edited = applyEdit(node.html, node.text, mode, short, TEXT_BOX_TERMS);
      if ("result" in edited) return edited.result;
      sentence = edited.sentence;
      patch = {
        kind: "text",
        ...(position === undefined ? {} : { position }),
        content: { html: edited.html },
        ...(args.textColor === undefined ? {} : { textColor: args.textColor }),
        ...(args.backgroundColor === undefined ? {} : { backgroundColor: args.backgroundColor }),
        ...(args.width === undefined ? {} : { width: args.width }),
      };
    } else {
      if (args.text !== undefined && args.html !== undefined) {
        return errorResult(
          "Give the Text Box's content as text or html, not both; call read_canvas to see the Canvas."
        );
      }
      const hasChange =
        args.text !== undefined ||
        args.html !== undefined ||
        args.textColor !== undefined ||
        args.backgroundColor !== undefined ||
        args.width !== undefined ||
        position !== undefined;
      if (!hasChange) {
        return errorResult(
          "Give text, html, find and replace, append, textColor, backgroundColor, width, x, or y to change the Text Box; call read_canvas to see it."
        );
      }
      const content: { text: string } | { html: string } | undefined =
        args.text !== undefined
          ? { text: args.text }
          : args.html !== undefined
            ? { html: args.html }
            : undefined;
      patch = {
        kind: "text",
        ...(position === undefined ? {} : { position }),
        ...(content === undefined ? {} : { content }),
        ...(args.textColor === undefined ? {} : { textColor: args.textColor }),
        ...(args.backgroundColor === undefined ? {} : { backgroundColor: args.backgroundColor }),
        ...(args.width === undefined ? {} : { width: args.width }),
      };
    }
  } else if (node.kind === "label") {
    const hasChange =
      args.text !== undefined ||
      args.font !== undefined ||
      args.size !== undefined ||
      args.color !== undefined ||
      args.weight !== undefined ||
      args.align !== undefined ||
      args.sizing !== undefined ||
      args.width !== undefined ||
      args.bend !== undefined ||
      args.rotation !== undefined ||
      position !== undefined;
    if (!hasChange) {
      return errorResult(
        "Give at least one Canvas Label field to change; call read_canvas to see it."
      );
    }
    patch = {
      kind: "label",
      ...(position === undefined ? {} : { position }),
      ...(args.text === undefined ? {} : { text: args.text }),
      ...(args.font === undefined ? {} : { font: args.font }),
      ...(args.size === undefined ? {} : { size: args.size }),
      ...(args.color === undefined ? {} : { color: args.color }),
      ...(args.weight === undefined ? {} : { weight: args.weight }),
      ...(args.align === undefined ? {} : { align: args.align }),
      ...(args.sizing === undefined ? {} : { sizing: args.sizing }),
      ...(args.width === undefined ? {} : { width: args.width }),
      ...(args.bend === undefined ? {} : { bend: args.bend }),
      ...(args.rotation === undefined ? {} : { rotation: args.rotation }),
    };
  } else if (node.kind === "reference") {
    if ((args.targetKind === undefined) !== (args.target === undefined)) {
      return errorResult(
        "Give targetKind and target together to change a Canvas Reference's target; call read_canvas to see the Canvas."
      );
    }
    let source: ReferenceTargetKind | undefined;
    let targetId: string | undefined;
    if (args.targetKind !== undefined && args.target !== undefined) {
      if (args.target.trim() === "") return referenceTargetNeededMessage();
      if (!isReferenceTargetKind(args.targetKind)) {
        return errorResult(
          "targetKind must be note, book, chapter, or canvas; call read_canvas to see the Canvas."
        );
      }
      const resolvedTarget = await resolveReferenceTarget(client, args.targetKind, args.target);
      if ("result" in resolvedTarget) return resolvedTarget.result;
      source = args.targetKind;
      targetId = resolvedTarget.id;
    }
    const hasChange =
      source !== undefined ||
      targetId !== undefined ||
      args.label !== undefined ||
      position !== undefined;
    if (!hasChange) {
      return errorResult(
        "Give targetKind and target, label, x, or y to change the Canvas Reference; call read_canvas to see it."
      );
    }
    patch = {
      kind: "reference",
      ...(position === undefined ? {} : { position }),
      ...(source === undefined ? {} : { source }),
      ...(targetId === undefined ? {} : { targetId }),
      ...(args.label === undefined ? {} : { label: args.label }),
    };
  } else if (node.kind === "image") {
    const hasChange =
      args.imageBase64 !== undefined ||
      args.alt !== undefined ||
      args.fileName !== undefined ||
      position !== undefined;
    if (!hasChange) {
      return errorResult(
        "Give imageBase64, alt, fileName, x, or y to change the Canvas Image; call read_canvas to see it."
      );
    }
    let bytes: ArrayBuffer | undefined;
    if (args.imageBase64 !== undefined) {
      if (args.imageBase64.trim() === "") {
        return errorResult(
          "Give imageBase64, the image file as base64, to change a Canvas Image's bytes; call read_canvas to see the Canvas."
        );
      }
      const decoded = decodeImageBase64(args.imageBase64);
      if ("result" in decoded) return decoded.result;
      bytes = decoded.bytes;
    }
    patch = {
      kind: "image",
      ...(position === undefined ? {} : { position }),
      ...(bytes === undefined ? {} : { bytes }),
      ...(args.alt === undefined ? {} : { alt: args.alt }),
      ...(args.fileName === undefined ? {} : { fileName: args.fileName }),
    };
  } else {
    const hasChange =
      args.html !== undefined ||
      args.width !== undefined ||
      args.height !== undefined ||
      args.live !== undefined ||
      args.fitLimits !== undefined ||
      args.permissions !== undefined ||
      position !== undefined;
    if (!hasChange) {
      return errorResult(
        "Give html, width, height, live, permissions, fitLimits, x, or y to change the Canvas Widget; call read_canvas to see it."
      );
    }
    patch = {
      kind: "widget",
      ...(position === undefined ? {} : { position }),
      ...(args.html === undefined ? {} : { html: args.html }),
      ...(args.width === undefined ? {} : { width: args.width }),
      ...(args.height === undefined ? {} : { height: args.height }),
      ...(args.live === undefined ? {} : { live: args.live }),
      ...(args.fitLimits === undefined ? {} : { fitLimits: args.fitLimits }),
      ...(args.permissions === undefined ? {} : { permissions: args.permissions }),
    };
  }

  try {
    const written = await client.library.canvases.nodes.update({
      canvasId: full.id,
      expectedUpdatedAt: full.updatedAt,
      nodeId: node.id,
      patch,
    });
    return successResult(sentence, written.updatedAt);
  } catch (error) {
    return nodeWriteFailure(client, full.id, full.updatedAt, error, short);
  }
}

async function removeNode(
  client: PluginClient,
  full: CanvasContent,
  args: EditCanvasArgs
): Promise<CallToolResult> {
  if (args.node === undefined || args.node.trim() === "") {
    return errorResult(
      "Give node, the short id read_canvas prints, to remove a node; call read_canvas to see the Canvas."
    );
  }
  const resolved = resolveNode(full, args.node);
  if ("result" in resolved) return resolved.result;
  const { node, short } = resolved;

  if (node.locked) return lockedNodeMessage(short);

  try {
    const written = await client.library.canvases.nodes.remove({
      canvasId: full.id,
      expectedUpdatedAt: full.updatedAt,
      nodeId: node.id,
    });
    return successResult(`Removed ${nodeNoun(node)} ${short}.`, written.updatedAt);
  } catch (error) {
    return nodeWriteFailure(client, full.id, full.updatedAt, error, short);
  }
}

async function addConnection(
  client: PluginClient,
  full: CanvasContent,
  args: EditCanvasArgs
): Promise<CallToolResult> {
  if (
    args.from === undefined ||
    args.from.trim() === "" ||
    args.to === undefined ||
    args.to.trim() === ""
  ) {
    return errorResult(
      "Give from and to node short ids to add a Connection; call read_canvas to see the Canvas."
    );
  }
  const from = resolveNode(full, args.from);
  if ("result" in from) return from.result;
  const to = resolveNode(full, args.to);
  if ("result" in to) return to.result;

  const allEdgeIds = full.edges.map((edge) => edge.id);
  const input: CanvasAddEdgeInput = {
    canvasId: full.id,
    expectedUpdatedAt: full.updatedAt,
    source: from.node.id,
    target: to.node.id,
    ...(args.sourceHandle === undefined ? {} : { sourceHandle: args.sourceHandle }),
    ...(args.targetHandle === undefined ? {} : { targetHandle: args.targetHandle }),
    ...(args.label === undefined ? {} : { label: args.label }),
    ...(args.directed === undefined ? {} : { directed: args.directed }),
    ...(args.color === undefined ? {} : { color: args.color }),
    ...(args.thickness === undefined ? {} : { width: args.thickness }),
    ...(args.lineStyle === undefined ? {} : { lineStyle: args.lineStyle }),
  };

  try {
    const written = await client.library.canvases.edges.add(input);
    const allAfter = [...allEdgeIds, written.id];
    return successResult(`Added Connection ${shortId(written.id, allAfter)}.`, written.updatedAt);
  } catch (error) {
    return writeConflict(client, full.id, full.updatedAt, error);
  }
}

async function updateConnection(
  client: PluginClient,
  full: CanvasContent,
  args: EditCanvasArgs
): Promise<CallToolResult> {
  if (args.connection === undefined || args.connection.trim() === "") {
    return errorResult(
      "Give connection, the short id read_canvas prints, to update a Connection; call read_canvas to see the Canvas."
    );
  }
  const resolved = resolveEdge(full, args.connection);
  if ("result" in resolved) return resolved.result;
  const { edge, short } = resolved;

  let sourceId: string | undefined;
  if (args.from !== undefined) {
    const from = resolveNode(full, args.from);
    if ("result" in from) return from.result;
    sourceId = from.node.id;
  }
  let targetId: string | undefined;
  if (args.to !== undefined) {
    const to = resolveNode(full, args.to);
    if ("result" in to) return to.result;
    targetId = to.node.id;
  }

  const hasChange =
    args.from !== undefined ||
    args.to !== undefined ||
    args.sourceHandle !== undefined ||
    args.targetHandle !== undefined ||
    args.label !== undefined ||
    args.directed !== undefined ||
    args.color !== undefined ||
    args.thickness !== undefined ||
    args.lineStyle !== undefined;
  if (!hasChange) {
    return errorResult("Give at least one Connection field to change; call read_canvas to see it.");
  }

  const patch: CanvasUpdateEdgeInput["patch"] = {
    ...(sourceId === undefined ? {} : { source: sourceId }),
    ...(targetId === undefined ? {} : { target: targetId }),
    ...(args.sourceHandle === undefined ? {} : { sourceHandle: args.sourceHandle }),
    ...(args.targetHandle === undefined ? {} : { targetHandle: args.targetHandle }),
    ...(args.label === undefined ? {} : { label: args.label }),
    ...(args.directed === undefined ? {} : { directed: args.directed }),
    ...(args.color === undefined ? {} : { color: args.color }),
    ...(args.thickness === undefined ? {} : { width: args.thickness }),
    ...(args.lineStyle === undefined ? {} : { lineStyle: args.lineStyle }),
  };

  try {
    const written = await client.library.canvases.edges.update({
      canvasId: full.id,
      expectedUpdatedAt: full.updatedAt,
      edgeId: edge.id,
      patch,
    });
    return successResult(`Updated Connection ${short}.`, written.updatedAt);
  } catch (error) {
    return writeConflict(client, full.id, full.updatedAt, error);
  }
}

async function removeConnection(
  client: PluginClient,
  full: CanvasContent,
  args: EditCanvasArgs
): Promise<CallToolResult> {
  if (args.connection === undefined || args.connection.trim() === "") {
    return errorResult(
      "Give connection, the short id read_canvas prints, to remove a Connection; call read_canvas to see the Canvas."
    );
  }
  const resolved = resolveEdge(full, args.connection);
  if ("result" in resolved) return resolved.result;
  const { edge, short } = resolved;

  try {
    const written = await client.library.canvases.edges.remove({
      canvasId: full.id,
      expectedUpdatedAt: full.updatedAt,
      edgeId: edge.id,
    });
    return successResult(`Removed Connection ${short}.`, written.updatedAt);
  } catch (error) {
    return writeConflict(client, full.id, full.updatedAt, error);
  }
}

export interface CreateCanvasArgs {
  title?: string;
}

export interface RenameCanvasArgs {
  canvas: string;
  expectedLastEdited?: string;
  title: string;
}

export async function renameCanvas(
  client: PluginClient,
  args: RenameCanvasArgs
): Promise<CallToolResult> {
  const title = args.title.trim();
  if (title === "") {
    return errorResult(
      "Give a title of at least one character; call read_canvas to see the Canvas's current title."
    );
  }
  const token = validateToken(args.expectedLastEdited);
  if ("result" in token) return token.result;

  return libraryCall(async () => {
    const resolved = await resolveCanvas(client, args.canvas.trim(), "rename_canvas");
    if ("result" in resolved) return resolved.result;
    const full = resolved.full;

    const current = new Date(full.updatedAt).toISOString();
    if (token.value !== current) {
      return errorResult(changedSinceMessage(current, CANVAS_TERMS));
    }

    try {
      const updated = await client.library.canvases.update({
        canvasId: full.id,
        expectedUpdatedAt: full.updatedAt,
        title,
      });
      return successResult(`Renamed Canvas ${titleOrUntitled(title)}.`, updated.updatedAt);
    } catch (error) {
      return writeConflict(client, full.id, full.updatedAt, error);
    }
  });
}

export async function createCanvas(
  client: PluginClient,
  args: CreateCanvasArgs
): Promise<CallToolResult> {
  const title = args.title ?? "";
  return libraryCall(async () => {
    const created = await client.library.canvases.create(
      args.title === undefined ? {} : { title: args.title }
    );
    return successResult(
      `Created Canvas ${titleOrUntitled(title)}; its id is ${created.id}.`,
      created.updatedAt
    );
  });
}

export interface DeleteCanvasArgs {
  canvas: string;
  expectedLastEdited?: string;
  includeWidgetHtml?: boolean;
  includeImageSrc?: boolean;
}

const DELETE_CANVAS_NOTICE =
  "Deleted through the normal Delete path: a Synced Item is confirmed in Deletion Review before a sync carries it. A Canvas cannot be restored from Version history. Drawings, the viewport and Widget storage are not in this output and cannot be rebuilt. Nodes and Connections can be rebuilt with create_canvas then edit_canvas. Canvas Widget HTML appears only with includeWidgetHtml, and Canvas Image src appears only with includeImageSrc; otherwise Canvas Images show by file name and alt.";

export async function deleteCanvas(
  client: PluginClient,
  args: DeleteCanvasArgs
): Promise<CallToolResult> {
  const token = validateToken(args.expectedLastEdited);
  if ("result" in token) return token.result;

  return libraryCall(async () => {
    const resolved = await resolveCanvas(client, args.canvas.trim(), "delete_canvas");
    if ("result" in resolved) return resolved.result;
    const { full, allCanvasIds } = resolved;

    const current = new Date(full.updatedAt).toISOString();
    if (token.value !== current) {
      return errorResult(changedSinceMessage(current, CANVAS_TERMS));
    }

    const includeImageSrc = args.includeImageSrc === true;
    let content = full;
    if (includeImageSrc) {
      const withSrc = await client.library.canvases.get({
        canvasId: full.id,
        includeImageSrc: true,
      });
      if (!withSrc) {
        return errorResult(
          `No Canvas has the id ${args.canvas.trim()}; call search_library to find one.`
        );
      }
      content = withSrc;
    }

    try {
      await client.library.canvases.delete({
        canvasId: full.id,
        expectedUpdatedAt: full.updatedAt,
      });
    } catch (error) {
      return writeConflict(client, full.id, full.updatedAt, error);
    }

    const header = [
      `Canvas ${shortId(full.id, allCanvasIds)}: ${titleOrUntitled(full.title)}`,
      `Last Edited: ${current}`,
      `Nodes: ${full.nodes.length}`,
      `Connections: ${full.edges.length}`,
    ];
    const bodyLines = canvasBodyLines(content, args.includeWidgetHtml === true, includeImageSrc);
    return {
      content: [{ type: "text", text: [...header, ...bodyLines, DELETE_CANVAS_NOTICE].join("\n") }],
    };
  });
}

export async function editCanvas(
  client: PluginClient,
  args: EditCanvasArgs
): Promise<CallToolResult> {
  const ref = (args.canvas ?? "").trim();
  const token = validateToken(args.expectedLastEdited);
  if ("result" in token) return token.result;

  const action = args.action;
  if (action === undefined) {
    return errorResult(
      "Give action: add_node, update_node, remove_node, add_connection, update_connection, or remove_connection; call read_canvas to see the Canvas."
    );
  }

  return libraryCall(async () => {
    const resolved = await resolveCanvas(client, ref, "edit_canvas");
    if ("result" in resolved) return resolved.result;
    const full = resolved.full;

    const current = new Date(full.updatedAt).toISOString();
    if (token.value !== current) {
      return errorResult(changedSinceMessage(current, CANVAS_TERMS));
    }

    switch (action) {
      case "add_node":
        return addNode(client, full, args);
      case "update_node":
        return updateNode(client, full, args);
      case "remove_node":
        return removeNode(client, full, args);
      case "add_connection":
        return addConnection(client, full, args);
      case "update_connection":
        return updateConnection(client, full, args);
      case "remove_connection":
        return removeConnection(client, full, args);
    }
  });
}
