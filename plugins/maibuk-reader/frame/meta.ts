interface FrameMetaMessage {
  kind: "meta";
  title?: string;
  author?: string;
  pageCount?: number;
  coverDataUrl?: string;
}

const COVER_MAX_WIDTH = 240;
const COVER_MAX_BYTES = 50 * 1024;

export interface PdfPageLike {
  getViewport(options: { scale: number }): { width: number; height: number };
  render(options: {
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number };
  }): { promise?: Promise<unknown> } | null | undefined;
}

export interface PdfDocumentLike {
  numPages: number;
  getMetadata(): Promise<unknown>;
  getPage(pageNumber: number): Promise<PdfPageLike>;
}

export interface FoliateDocumentLike {
  metadata?: { title?: unknown; author?: unknown } | null;
  sections: ArrayLike<unknown>;
  getCover?(): Promise<Blob>;
}

export interface FrameMetaDeps {
  post(message: unknown): void;
  pdf(): PdfDocumentLike | null;
  document(): FoliateDocumentLike | null;
  format(): string;
  comicFiles(): string[];
  archive: { bytes(name: string): Promise<Uint8Array> };
  isPageMode(): boolean;
  mediaTypeFor(name: string): string;
}

export interface FrameMeta {
  send(): Promise<void>;
  sendDocument(): Promise<void>;
  cover(): Promise<string | null>;
  documentCover(): Promise<string | null>;
  reset(): void;
}

function textOf(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) {
    return (value as unknown[])
      .map(textOf)
      .filter((part) => part !== "")
      .join(", ");
  }
  if (value && typeof value === "object") {
    if ("name" in value) return textOf((value as { name: unknown }).name);
    const values = Object.values(value as Record<string, unknown>);
    if (values.length > 0) return textOf(values[0]);
  }
  return "";
}

async function metadataInfo(pdf: PdfDocumentLike): Promise<Record<string, unknown>> {
  try {
    const metadata = await pdf.getMetadata();
    if (metadata && typeof metadata === "object" && "info" in metadata) {
      const info = (metadata as { info?: unknown }).info;
      if (info && typeof info === "object") return info as Record<string, unknown>;
    }
  } catch {}
  return {};
}

async function coverDataUrl(blob: Blob): Promise<string | null> {
  let bitmap: ImageBitmap | HTMLImageElement | null = null;
  try {
    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(blob);
    } else {
      bitmap = await loadImage(blob);
    }
  } catch {
    return null;
  }
  if (!bitmap) return null;
  const width = bitmap.width || 1;
  const height = bitmap.height || 1;
  const scale = Math.min(1, COVER_MAX_WIDTH / Math.max(1, width));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(width * scale));
  canvas.height = Math.max(1, Math.floor(height * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  let url = "";
  try {
    url = canvas.toDataURL("image/jpeg", 0.7);
  } catch {
    return null;
  }
  if (typeof url !== "string" || !url.startsWith("data:image/jpeg")) return null;
  if (url.length > COVER_MAX_BYTES) return null;
  return url;
}

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("The cover image will not decode"));
    };
    image.src = url;
  });
}

export function createMeta(deps: FrameMetaDeps): FrameMeta {
  let metaSent = false;

  async function cover(): Promise<string | null> {
    const pdf = deps.pdf();
    if (!pdf) return null;
    const page = await pdf.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(1, COVER_MAX_WIDTH / Math.max(1, base.width));
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.floor(viewport.width));
    canvas.height = Math.max(1, Math.floor(viewport.height));
    const context = canvas.getContext("2d");
    if (!context) return null;
    const task = page.render({ canvasContext: context, viewport });
    if (task && task.promise) await task.promise;
    let url = "";
    try {
      url = canvas.toDataURL("image/jpeg", 0.7);
    } catch {
      return null;
    }
    if (typeof url !== "string" || !url.startsWith("data:image/jpeg")) return null;
    if (url.length > COVER_MAX_BYTES) return null;
    return url;
  }

  async function documentCover(): Promise<string | null> {
    const doc = deps.document();
    if (!doc) return null;
    let blob: Blob | null = null;
    try {
      if (deps.format() === "cbz") {
        const name = deps.comicFiles()[0];
        const bytes = await deps.archive.bytes(name);
        blob = new Blob([bytes as BlobPart], { type: deps.mediaTypeFor(name) });
      } else if (typeof doc.getCover === "function") {
        blob = await doc.getCover();
      }
    } catch {
      return null;
    }
    if (!(blob instanceof Blob)) return null;
    return await coverDataUrl(blob);
  }

  async function send(): Promise<void> {
    const pdf = deps.pdf();
    if (metaSent || !pdf) return;
    metaSent = true;
    const info = await metadataInfo(pdf);
    const message: FrameMetaMessage = { kind: "meta", pageCount: pdf.numPages };
    if (typeof info.Title === "string" && info.Title.trim() !== "") message.title = info.Title;
    if (typeof info.Author === "string" && info.Author.trim() !== "") message.author = info.Author;
    try {
      const dataUrl = await cover();
      if (dataUrl !== null) message.coverDataUrl = dataUrl;
    } catch {}
    deps.post(message);
  }

  async function sendDocument(): Promise<void> {
    const doc = deps.document();
    if (metaSent || !doc) return;
    metaSent = true;
    const metadata = doc.metadata || {};
    const message: FrameMetaMessage = { kind: "meta" };
    const title = textOf(metadata.title);
    const author = textOf(metadata.author);
    if (title !== "") message.title = title;
    if (author !== "") message.author = author;
    if (deps.isPageMode()) message.pageCount = doc.sections.length;
    try {
      const dataUrl = await documentCover();
      if (dataUrl !== null) message.coverDataUrl = dataUrl;
    } catch {}
    deps.post(message);
  }

  function reset(): void {
    metaSent = false;
  }

  return { send, sendDocument, cover, documentCover, reset };
}
