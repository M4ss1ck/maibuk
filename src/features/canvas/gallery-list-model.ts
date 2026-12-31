import { lastEditedInRange } from "@/components/notes/notes-list-model";
import { sortGallery, type CanvasSort } from "@/features/gallery";
import type { Canvas } from "@/features/canvas/types";
import { canvasBlocks } from "@/features/search/extract";
import type { CanvasFilters } from "@/features/settings/types";

export function countCanvasFilters(filters: CanvasFilters): number {
  return [filters.dateFrom, filters.dateTo, filters.searchTextBoxes].filter(Boolean).length;
}

const textBoxTextByDoc = new WeakMap<Canvas["doc"], string>();

function textBoxText(doc: Canvas["doc"]): string {
  let text = textBoxTextByDoc.get(doc);
  if (text === undefined) {
    text = canvasBlocks(doc)
      .map((block) => block.text)
      .join("\n")
      .toLocaleLowerCase();
    textBoxTextByDoc.set(doc, text);
  }
  return text;
}

export function listCanvases(
  canvases: Canvas[],
  {
    search,
    filters,
    sort,
    language,
  }: { search: string; filters: CanvasFilters; sort: CanvasSort; language: string }
): Canvas[] {
  const query = search.trim().toLocaleLowerCase();
  const inRange = lastEditedInRange(filters.dateFrom, filters.dateTo);
  const matching = canvases.filter(
    (canvas) =>
      inRange(canvas.contentUpdatedAt) &&
      (!query ||
        canvas.title.toLocaleLowerCase().includes(query) ||
        (filters.searchTextBoxes && textBoxText(canvas.doc).includes(query)))
  );
  return sortGallery(matching, sort, {
    language,
    read: {
      title: (canvas) => canvas.title,
      date: (canvas) => canvas.contentUpdatedAt,
      nodes: (canvas) => canvas.doc.nodes.length,
      edges: (canvas) => canvas.doc.edges.length,
      size: (canvas) => canvas.sizeBytes,
    },
    isPinned: (canvas) => canvas.pinned,
    byDefault: (a, b) => a.order - b.order,
  });
}
