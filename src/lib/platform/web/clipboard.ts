import type { ClipboardAdapter } from "@/lib/platform/types";

export const webClipboard: ClipboardAdapter = {
  async readText(): Promise<string> {
    return navigator.clipboard.readText();
  },
  async writeText(text: string): Promise<void> {
    await navigator.clipboard.writeText(text);
  },
  async readCopiedImageFile(): Promise<Blob | null> {
    return null;
  },
};
