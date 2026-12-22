import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  exportCanvasFile,
  exportStoredCanvasFile,
  importCanvasFile,
  pickCanvasFile,
} from "@/features/canvas/canvasFileTransfer";
import { canvasWriteQueue } from "@/features/canvas/store";
import { createDefaultCanvasDoc, type CanvasDoc } from "@/features/canvas/types";
import { WIDGET_NO_PERMISSIONS } from "@/features/canvas/widget";
import type { DiagnosticEvent } from "@/features/diagnostics/types";

const platform = vi.hoisted(() => ({
  web: true,
  dialog: {
    save: vi.fn<(options: { defaultPath: string }) => Promise<string | null>>(),
    open: vi.fn<(options: unknown) => Promise<string | null>>(),
  },
  webDialog: {
    openWithData: vi.fn<(options: unknown) => Promise<{ name: string; data: Uint8Array } | null>>(),
  },
  fs: {
    writeFile: vi.fn<(path: string, bytes: Uint8Array) => Promise<void>>(),
    readFile: vi.fn<(path: string) => Promise<Uint8Array>>(),
    downloadFile: vi.fn<(name: string, bytes: Uint8Array, mime: string) => void>(),
  },
}));

vi.mock("@/lib/platform", () => ({
  get IS_WEB() {
    return platform.web;
  },
  getDialog: async () => platform.dialog,
  getWebDialog: async () => platform.webDialog,
  getFileSystem: async () => platform.fs,
}));

const diagnostics = vi.hoisted(() => ({
  record: vi.fn<(event: DiagnosticEvent) => Promise<void>>(async () => {}),
}));

vi.mock("@/features/diagnostics", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/diagnostics")>()),
  recordDiagnostic: diagnostics.record,
}));

const stored = vi.hoisted(() => ({
  read: vi.fn<(id: string) => Promise<{ title: string; doc: unknown } | null>>(),
}));

vi.mock("@/features/canvas/write", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/canvas/write")>()),
  readStoredCanvasForExport: stored.read,
}));

const TITLE = "Secret Zebra Plan";
const FILE_NAME = "secret-zebra-plan.canvas.json";

function sampleDoc(): CanvasDoc {
  const doc = createDefaultCanvasDoc();
  return {
    ...doc,
    nodes: [
      {
        id: "text-1",
        kind: "text",
        position: { x: 10, y: 20 },
        html: "<p>Idea</p>",
        textColor: "#111111",
        backgroundColor: "#eeeeee",
        width: 300,
      },
    ],
  };
}

function lastSavedBytes(): Uint8Array {
  const call = platform.fs.downloadFile.mock.calls.at(-1);
  if (!call) throw new Error("nothing was downloaded");
  return call[1];
}

function withBom(bytes: Uint8Array): Uint8Array {
  const out = new Uint8Array(bytes.length + 3);
  out.set([0xef, 0xbb, 0xbf], 0);
  out.set(bytes, 3);
  return out;
}

function encode(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

function pickWeb(bytes: Uint8Array): void {
  platform.webDialog.openWithData.mockResolvedValue({ name: FILE_NAME, data: bytes });
}

function recordedEvents(): DiagnosticEvent[] {
  return diagnostics.record.mock.calls.map(([event]) => event);
}

beforeEach(() => {
  vi.clearAllMocks();
  platform.web = true;
  platform.dialog.save.mockResolvedValue("/home/user/out.canvas.json");
  platform.dialog.open.mockResolvedValue(null);
  platform.webDialog.openWithData.mockResolvedValue(null);
  platform.fs.writeFile.mockResolvedValue(undefined);
  platform.fs.readFile.mockResolvedValue(new Uint8Array());
  stored.read.mockResolvedValue(null);
});

describe("exportCanvasFile", () => {
  it("downloads the file on web and reports saved", async () => {
    await expect(exportCanvasFile(TITLE, sampleDoc())).resolves.toBe("saved");

    expect(platform.fs.downloadFile).toHaveBeenCalledTimes(1);
    const [name, , mime] = platform.fs.downloadFile.mock.calls[0];
    expect(name).toBe(FILE_NAME);
    expect(mime).toBe("application/json");
    expect(recordedEvents()).toEqual([]);
  });

  it("saves through the native save dialog and writes the bytes", async () => {
    platform.web = false;

    await expect(exportCanvasFile(TITLE, sampleDoc())).resolves.toBe("saved");

    expect(platform.dialog.save).toHaveBeenCalledWith(
      expect.objectContaining({
        defaultPath: FILE_NAME,
        filters: [{ name: "JSON", extensions: ["json"] }],
      })
    );
    expect(platform.fs.writeFile).toHaveBeenCalledWith(
      "/home/user/out.canvas.json",
      expect.any(Uint8Array)
    );
    expect(platform.fs.downloadFile).not.toHaveBeenCalled();
  });

  it("reports cancelled when the native save dialog is dismissed", async () => {
    platform.web = false;
    platform.dialog.save.mockResolvedValue(null);

    await expect(exportCanvasFile(TITLE, sampleDoc())).resolves.toBe("cancelled");

    expect(platform.fs.writeFile).not.toHaveBeenCalled();
    expect(recordedEvents()).toEqual([]);
  });

  it("records a failed export with only the error class and code", async () => {
    platform.web = false;
    const error = Object.assign(new Error(`disk full at ${TITLE}`), {
      name: "QuotaExceededError",
      code: "ENOSPC",
    });
    platform.fs.writeFile.mockRejectedValue(error);

    await expect(exportCanvasFile(TITLE, sampleDoc())).resolves.toBe("failed");

    expect(recordedEvents()).toEqual([
      {
        kind: "canvas-file",
        operation: "export",
        reason: "failed",
        errorClass: "QuotaExceededError",
        errorCode: "ENOSPC",
      },
    ]);
  });

  it("records a failed export when the document cannot be serialized", async () => {
    await expect(exportCanvasFile(TITLE, null)).resolves.toBe("failed");

    expect(platform.fs.downloadFile).not.toHaveBeenCalled();
    expect(recordedEvents()).toEqual([
      { kind: "canvas-file", operation: "export", reason: "failed", errorClass: "Error" },
    ]);
  });

  it("names an untitled Canvas untitled.canvas.json", async () => {
    await exportCanvasFile("   ", sampleDoc());

    expect(platform.fs.downloadFile.mock.calls[0][0]).toBe("untitled.canvas.json");
  });

  it("does not block the outcome on the diagnostics write", async () => {
    diagnostics.record.mockReturnValueOnce(new Promise<void>(() => {}));
    platform.web = false;
    platform.dialog.save.mockRejectedValue(new Error("boom"));

    await expect(exportCanvasFile(TITLE, sampleDoc())).resolves.toBe("failed");
  });
});

describe("exportStoredCanvasFile", () => {
  it("exports the stored Canvas with its title", async () => {
    stored.read.mockResolvedValue({ title: TITLE, doc: sampleDoc() });

    await expect(exportStoredCanvasFile("canvas-1")).resolves.toBe("saved");

    expect(stored.read).toHaveBeenCalledWith("canvas-1");
    expect(platform.fs.downloadFile.mock.calls[0][0]).toBe(FILE_NAME);
  });

  it("waits for a save that is still being written, so the file holds the last edit", async () => {
    let finishSave!: () => void;
    const save = canvasWriteQueue.enqueue(
      () =>
        new Promise<void>((resolve) => {
          finishSave = () => {
            stored.read.mockResolvedValue({ title: TITLE, doc: sampleDoc() });
            resolve();
          };
        })
    );

    const exported = exportStoredCanvasFile("canvas-1");
    await Promise.resolve();
    expect(stored.read).not.toHaveBeenCalled();

    finishSave();
    await save;
    await expect(exported).resolves.toBe("saved");
    expect(new TextDecoder().decode(lastSavedBytes())).toContain("<p>Idea</p>");
  });

  it("records once and reports failed when the Canvas row is missing", async () => {
    stored.read.mockResolvedValue(null);

    await expect(exportStoredCanvasFile("gone")).resolves.toBe("failed");

    expect(platform.fs.downloadFile).not.toHaveBeenCalled();
    expect(recordedEvents()).toEqual([
      { kind: "canvas-file", operation: "export", reason: "failed" },
    ]);
  });

  it("records once and reports failed when reading the Canvas throws", async () => {
    stored.read.mockRejectedValue(
      Object.assign(new Error("database locked"), { name: "DataError" })
    );

    await expect(exportStoredCanvasFile("canvas-1")).resolves.toBe("failed");

    expect(platform.fs.downloadFile).not.toHaveBeenCalled();
    expect(recordedEvents()).toEqual([
      {
        kind: "canvas-file",
        operation: "export",
        reason: "failed",
        errorClass: "DataError",
      },
    ]);
  });
});

describe("pickCanvasFile", () => {
  it("reports cancelled on web without recording", async () => {
    await expect(pickCanvasFile()).resolves.toEqual({ status: "cancelled" });
    expect(recordedEvents()).toEqual([]);
  });

  it("reports cancelled on native without recording", async () => {
    platform.web = false;
    platform.dialog.open.mockResolvedValue(null);

    await expect(pickCanvasFile()).resolves.toEqual({ status: "cancelled" });
    expect(platform.fs.readFile).not.toHaveBeenCalled();
    expect(recordedEvents()).toEqual([]);
  });

  it("imports a picked file on native", async () => {
    platform.web = false;
    platform.dialog.open.mockResolvedValue("/home/user/plan.canvas.json");
    platform.fs.readFile.mockResolvedValue(
      encode(JSON.stringify({ format: "maibuk-canvas", title: TITLE, doc: sampleDoc() }))
    );

    const outcome = await pickCanvasFile();

    expect(platform.fs.readFile).toHaveBeenCalledWith("/home/user/plan.canvas.json");
    expect(outcome).toEqual({ status: "picked", title: TITLE, doc: sampleDoc() });
    expect(recordedEvents()).toEqual([]);
  });

  it("refuses text that is not JSON and records its size", async () => {
    const bytes = encode("not json at all");
    pickWeb(bytes);

    await expect(pickCanvasFile()).resolves.toEqual({ status: "refused", reason: "not-json" });
    expect(recordedEvents()).toEqual([
      {
        kind: "canvas-file",
        operation: "import",
        reason: "not-json",
        sizeBytes: bytes.length,
      },
    ]);
  });

  it("refuses JSON that is not a Canvas file", async () => {
    const bytes = encode(JSON.stringify({ format: "something-else" }));
    pickWeb(bytes);

    await expect(pickCanvasFile()).resolves.toEqual({
      status: "refused",
      reason: "not-canvas-file",
    });
    expect(recordedEvents()).toEqual([
      {
        kind: "canvas-file",
        operation: "import",
        reason: "not-canvas-file",
        sizeBytes: bytes.length,
      },
    ]);
  });

  it("refuses a newer schema and records its schema version", async () => {
    const bytes = encode(
      JSON.stringify({
        format: "maibuk-canvas",
        title: TITLE,
        doc: { ...sampleDoc(), schemaVersion: 999 },
      })
    );
    pickWeb(bytes);

    await expect(pickCanvasFile()).resolves.toEqual({
      status: "refused",
      reason: "newer-version",
    });
    expect(recordedEvents()).toEqual([
      {
        kind: "canvas-file",
        operation: "import",
        reason: "newer-version",
        sizeBytes: bytes.length,
        schemaVersion: 999,
      },
    ]);
  });

  it("refuses damaged content and records the unreadable item counts", async () => {
    const bytes = encode(
      JSON.stringify({
        format: "maibuk-canvas",
        title: TITLE,
        doc: { ...sampleDoc(), nodes: [{ id: "broken", kind: "text" }] },
      })
    );
    pickWeb(bytes);

    const outcome = await pickCanvasFile();

    expect(outcome).toEqual({ status: "refused", reason: "damaged" });
    const [event] = recordedEvents();
    expect(event).toMatchObject({
      kind: "canvas-file",
      operation: "import",
      reason: "damaged",
      sizeBytes: bytes.length,
    });
    expect(event).toHaveProperty("unreadable");
    expect(JSON.stringify(event)).not.toContain(TITLE);
  });

  it("records a failed import when reading the picked file throws", async () => {
    platform.webDialog.openWithData.mockRejectedValue(
      Object.assign(new Error("picker crashed"), { name: "NotReadableError" })
    );

    await expect(pickCanvasFile()).resolves.toEqual({ status: "refused", reason: "failed" });
    expect(recordedEvents()).toEqual([
      {
        kind: "canvas-file",
        operation: "import",
        reason: "failed",
        errorClass: "NotReadableError",
      },
    ]);
  });

  it("records a failed import when the native read throws", async () => {
    platform.web = false;
    platform.dialog.open.mockResolvedValue("/home/user/plan.canvas.json");
    platform.fs.readFile.mockRejectedValue(new Error("EACCES"));

    await expect(pickCanvasFile()).resolves.toEqual({ status: "refused", reason: "failed" });
    expect(recordedEvents()).toEqual([
      { kind: "canvas-file", operation: "import", reason: "failed", errorClass: "Error" },
    ]);
  });

  it("imports a file that starts with a UTF-8 byte order mark", async () => {
    const json = JSON.stringify({ format: "maibuk-canvas", title: TITLE, doc: sampleDoc() });
    pickWeb(withBom(encode(json)));

    await expect(pickCanvasFile()).resolves.toEqual({
      status: "picked",
      title: TITLE,
      doc: sampleDoc(),
    });
  });

  it("round-trips an exported Canvas back to its title and doc", async () => {
    await exportCanvasFile(TITLE, sampleDoc());
    pickWeb(lastSavedBytes());

    await expect(pickCanvasFile()).resolves.toEqual({
      status: "picked",
      title: TITLE,
      doc: sampleDoc(),
    });
  });

  it("never puts the title or file name into a recorded event", async () => {
    await exportCanvasFile(TITLE, null);
    pickWeb(encode("{"));
    await pickCanvasFile();
    platform.webDialog.openWithData.mockRejectedValue(new Error(TITLE));
    await pickCanvasFile();

    expect(recordedEvents().length).toBe(3);
    for (const event of recordedEvents()) {
      const serialized = JSON.stringify(event);
      expect(serialized).not.toContain(TITLE);
      expect(serialized).not.toContain("secret-zebra");
      expect(serialized).not.toContain(FILE_NAME);
    }
  });
});

describe("importCanvasFile", () => {
  const create = vi.fn<(input: { title?: string; doc?: CanvasDoc }) => Promise<{ id: string }>>();

  function pickCanvas(doc: CanvasDoc) {
    pickWeb(encode(JSON.stringify({ format: "maibuk-canvas", title: TITLE, doc })));
  }

  beforeEach(() => {
    platform.web = true;
    create.mockReset();
    create.mockResolvedValue({ id: "new-canvas" });
  });

  it("creates a new Canvas from the picked file", async () => {
    pickCanvas(sampleDoc());

    await expect(importCanvasFile(create)).resolves.toEqual({
      status: "created",
      id: "new-canvas",
      hasWidgets: false,
    });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({ title: TITLE, doc: sampleDoc() });
  });

  it("says when the new Canvas holds Widgets", async () => {
    pickCanvas({
      ...createDefaultCanvasDoc(),
      nodes: [
        {
          id: "widget",
          kind: "widget",
          html: "<p>12:00</p>",
          position: { x: 0, y: 0 },
          width: 200,
          height: 100,
          live: false,
          permissions: WIDGET_NO_PERMISSIONS,
          storage: {},
        },
      ],
    });

    await expect(importCanvasFile(create)).resolves.toMatchObject({
      status: "created",
      hasWidgets: true,
    });
  });

  it("creates nothing when the picker is dismissed or the file is refused", async () => {
    platform.webDialog.openWithData.mockResolvedValue(null);
    await expect(importCanvasFile(create)).resolves.toEqual({ status: "cancelled" });

    pickWeb(encode("{"));
    await expect(importCanvasFile(create)).resolves.toEqual({
      status: "refused",
      reason: "not-json",
    });
    expect(create).not.toHaveBeenCalled();
  });

  it("refuses and records only the error class when the Canvas cannot be stored", async () => {
    pickCanvas(sampleDoc());
    create.mockRejectedValue(new TypeError(TITLE));

    await expect(importCanvasFile(create)).resolves.toEqual({
      status: "refused",
      reason: "failed",
    });
    expect(recordedEvents()).toEqual([
      { kind: "canvas-file", operation: "import", reason: "failed", errorClass: "TypeError" },
    ]);
  });
});
