import type { DroppedTextFile } from "@/hooks/useTextFileDrop";
import { droppedTextToEditorHtml } from "@/features/markdown/dropped-file";

export function buildDropHtml(files: DroppedTextFile[]): string {
  return files
    .map((file) => droppedTextToEditorHtml(file.text, file.extension))
    .filter(Boolean)
    .join("");
}
