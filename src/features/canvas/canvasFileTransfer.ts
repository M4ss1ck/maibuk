import {
  parseCanvasFile,
  serializeCanvasFile,
  type CanvasFileRefusal,
} from "@/features/canvas/canvasFile";
import { canvasWriteQueue } from "@/features/canvas/store";
import type { CanvasDoc, CreateCanvasInput } from "@/features/canvas/types";
import { readStoredCanvasForExport } from "@/features/canvas/write";
import { errorFields, recordDiagnostic } from "@/features/diagnostics";
import type { CanvasFileDiagnosticEvent } from "@/features/diagnostics/types";
import { saveBinaryFile, exportFilename } from "@/features/export/save-binary-file";
import { IS_WEB, getDialog, getFileSystem, getWebDialog } from "@/lib/platform";

export type CanvasFileExportOutcome = "saved" | "cancelled" | "failed";

type NothingImported =
  | { status: "cancelled" }
  | { status: "refused"; reason: CanvasFileRefusal["reason"] | "failed" };

export type CanvasFilePickOutcome =
  | { status: "picked"; title: string; doc: CanvasDoc }
  | NothingImported;

export type CanvasFileImportOutcome =
  | { status: "created"; id: string; hasWidgets: boolean }
  | NothingImported;

const JSON_FILTER = { name: "JSON", extensions: ["json"] };
const CANVAS_FILE_EXTENSION = "canvas.json";

function recordCanvasFile(event: Omit<CanvasFileDiagnosticEvent, "kind">): void {
  void recordDiagnostic({ kind: "canvas-file", ...event });
}

export async function exportCanvasFile(
  title: string,
  doc: unknown
): Promise<CanvasFileExportOutcome> {
  try {
    const bytes = new TextEncoder().encode(serializeCanvasFile(title, doc));
    const saved = await saveBinaryFile(
      exportFilename(title, CANVAS_FILE_EXTENSION),
      bytes,
      "application/json",
      JSON_FILTER
    );
    return saved ? "saved" : "cancelled";
  } catch (error) {
    recordCanvasFile({ operation: "export", reason: "failed", ...errorFields(error) });
    return "failed";
  }
}

export async function exportStoredCanvasFile(id: string): Promise<CanvasFileExportOutcome> {
  let stored: Awaited<ReturnType<typeof readStoredCanvasForExport>>;
  try {
    stored = await canvasWriteQueue.enqueue(() => readStoredCanvasForExport(id));
  } catch (error) {
    recordCanvasFile({ operation: "export", reason: "failed", ...errorFields(error) });
    return "failed";
  }
  if (stored === null) {
    recordCanvasFile({ operation: "export", reason: "failed" });
    return "failed";
  }
  return exportCanvasFile(stored.title, stored.doc);
}

async function readPickedBytes(): Promise<Uint8Array | null> {
  if (IS_WEB) {
    const dialog = await getWebDialog();
    const picked = await dialog.openWithData({ filters: [JSON_FILTER] });
    return picked?.data ?? null;
  }
  const dialog = await getDialog();
  const path = await dialog.open({ filters: [JSON_FILTER] });
  if (!path) return null;
  return (await getFileSystem()).readFile(path);
}

export async function pickCanvasFile(): Promise<CanvasFilePickOutcome> {
  let bytes: Uint8Array | null;
  try {
    bytes = await readPickedBytes();
  } catch (error) {
    recordCanvasFile({ operation: "import", reason: "failed", ...errorFields(error) });
    return { status: "refused", reason: "failed" };
  }
  if (bytes === null) return { status: "cancelled" };

  const parsed = parseCanvasFile(new TextDecoder().decode(bytes));
  if (!parsed.ok) {
    recordCanvasFile({
      operation: "import",
      reason: parsed.reason,
      sizeBytes: bytes.length,
      ...(parsed.schemaVersion === undefined ? {} : { schemaVersion: parsed.schemaVersion }),
      ...(parsed.unreadable === undefined ? {} : { unreadable: parsed.unreadable }),
    });
    return { status: "refused", reason: parsed.reason };
  }
  return { status: "picked", title: parsed.title, doc: parsed.doc };
}

export async function importCanvasFile(
  createCanvas: (input: CreateCanvasInput) => Promise<{ id: string }>
): Promise<CanvasFileImportOutcome> {
  const picked = await pickCanvasFile();
  if (picked.status !== "picked") return picked;
  try {
    const { id } = await createCanvas({ title: picked.title, doc: picked.doc });
    return {
      status: "created",
      id,
      hasWidgets: picked.doc.nodes.some((node) => node.kind === "widget"),
    };
  } catch (error) {
    recordCanvasFile({ operation: "import", reason: "failed", ...errorFields(error) });
    return { status: "refused", reason: "failed" };
  }
}
