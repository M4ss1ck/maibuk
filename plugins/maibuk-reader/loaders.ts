import foliateParsersSource from "./vendor/foliate/foliate-parsers.min.mjs?raw";
import domPurifySource from "./vendor/dompurify/purify.es.mjs?raw";
import pdfDisplay from "./vendor/pdfjs/pdf.min.mjs?raw";
import pdfWorker from "./vendor/pdfjs/pdf.worker.min.mjs?raw";
import pdfViewerStyles from "./vendor/pdfjs/pdf_viewer.css.txt?raw";
import pdfPolyfills from "./vendor/pdfjs/polyfills.min.js?raw";

export interface PdfCore {
  worker: { postMessage(message: unknown, transfer?: Transferable[]): void };
  dispose(): void;
}

export const PDF_CORE_INLINE_FLAG = "__maibukDebugPdfCoreInline";

export function pdfCoreInlineRequested(): boolean {
  return (globalThis as Record<string, unknown>)[PDF_CORE_INLINE_FLAG] === true;
}

export interface PdfCoreOptions {
  inline?: boolean;
}

export function classicPdfCoreSource(source: string): string {
  return source
    .replace(/\bexport\s*\{[^}]*\}\s*;?\s*$/, "")
    .replace(/\bimport\.meta\.url\b/g, "self.location.href");
}

export function withPdfPolyfills(source: string): string {
  return `${pdfPolyfills}\n${source}`;
}

function startInlinePdfCore(): PdfCore {
  const coreUrl = URL.createObjectURL(
    new Blob([withPdfPolyfills(classicPdfCoreSource(pdfWorker))], { type: "text/javascript" })
  );
  let loaded = false;
  return {
    worker: {
      postMessage(message: unknown) {
        const data = message as { kind?: unknown; port?: MessagePort } | null;
        if (!data || data.kind !== "maibuk:pdf-port" || !data.port) return;
        const scope = globalThis as unknown as {
          importScripts(url: string): void;
          pdfjsWorker: { WorkerMessageHandler: { initializeFromPort(port: MessagePort): void } };
        };
        if (!loaded) {
          loaded = true;
          scope.importScripts(coreUrl);
        }
        scope.pdfjsWorker.WorkerMessageHandler.initializeFromPort(data.port);
        data.port.start();
      },
    },
    dispose() {
      URL.revokeObjectURL(coreUrl);
    },
  };
}

export function startPdfCore(options: PdfCoreOptions = {}): PdfCore {
  if (options.inline ?? pdfCoreInlineRequested()) return startInlinePdfCore();
  const coreUrl = URL.createObjectURL(
    new Blob([withPdfPolyfills(classicPdfCoreSource(pdfWorker))], { type: "text/javascript" })
  );
  const bootstrap = [
    `importScripts(${JSON.stringify(coreUrl)});`,
    "self.onmessage = (event) => {",
    "  const data = event.data;",
    '  if (!data || typeof data !== "object" || data.kind !== "maibuk:pdf-port") return;',
    "  const port = data.port;",
    "  if (!port) return;",
    "  self.pdfjsWorker.WorkerMessageHandler.initializeFromPort(port);",
    "  port.start();",
    "};",
  ].join("\n");
  const bootstrapUrl = URL.createObjectURL(new Blob([bootstrap], { type: "text/javascript" }));
  const worker = new Worker(bootstrapUrl);
  return {
    worker,
    dispose() {
      worker.terminate();
      URL.revokeObjectURL(bootstrapUrl);
      URL.revokeObjectURL(coreUrl);
    },
  };
}

export function pdfDisplaySource(): string {
  return withPdfPolyfills(pdfDisplay);
}

export function pdfViewerCss(): string {
  return pdfViewerStyles;
}

export function foliateSource(): string {
  return foliateParsersSource;
}

export function purifySource(): string {
  return domPurifySource;
}
