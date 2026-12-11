export interface ReaderTestHooks {
  positionDebounceMs?: number;
  loadTimeoutMs?: number;
  importPdfjs?: (displaySource: string) => unknown;
  importFoliate?: (source: string) => unknown;
  importPurify?: (source: string) => unknown;
  viewportWidth?: number;
  viewportHeight?: number;
  measureFlow?: (geometry: {
    columns: HTMLElement;
    pageWidth: number;
    sectionIndex: number;
  }) => number;
  now?: () => number;
  selectionRange?: () => Range | null;
  onSearchSlice?: () => void;
  onReady?: (cleanup: () => void) => void;
  onPreactOptions?: (options: typeof import("preact").options) => void;
}

export const hooks =
  (globalThis as { __readerTestHooks?: ReaderTestHooks | null }).__readerTestHooks || null;

export const positionDebounceMs =
  hooks && typeof hooks.positionDebounceMs === "number" ? hooks.positionDebounceMs : 1000;
