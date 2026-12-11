import { frameShelfLabels, frameShelfState } from "../../plugins/maibuk-reader/frame-shelf";
import type { ShelfEntry } from "../../plugins/maibuk-reader/shelf";

export const SHELF_DOCUMENTS = 500;

const FORMATS = ["pdf", "epub", "mobi", "azw3", "fb2", "cbz"] as const;

function shelfRows(): ShelfEntry[] {
  return Array.from({ length: SHELF_DOCUMENTS }, (_, index) => ({
    id: `bench-${index}`,
    grant: `grant-${index}`,
    fingerprint: `${index}:bench`,
    title: `Bench Document ${index + 1}`,
    author: `Author ${(index % 37) + 1}`,
    format: FORMATS[index % FORMATS.length],
    lastReadAt: 1_000_000 - index,
    addedAt: 500_000 + ((index * 7919) % SHELF_DOCUMENTS),
    progress: index % 5 === 0 ? null : { fraction: (index % 100) / 100 },
    state: "ok",
  }));
}

export function shelfOpenMessage(): Record<string, unknown> {
  return {
    kind: "open",
    view: "shelf",
    entry: null,
    position: null,
    settings: { fontSize: 100, lineWidth: "medium", pdfFit: "width", pdfLayout: "single" },
    size: 0,
    labels: null,
    shelf: frameShelfState("en", shelfRows()),
    shelfLabels: frameShelfLabels("en"),
    language: "en",
    appearance: { colorScheme: "light", eink: false },
  };
}
