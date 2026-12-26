import type { MediaFileAdapter } from "@/lib/platform/types";

export class MemoryMediaFiles implements MediaFileAdapter {
  readonly files = new Map<string, Blob>();
  readonly saved: string[] = [];
  failSaves = false;

  async save(id: string, file: Blob): Promise<void> {
    if (this.failSaves) throw new Error("disk full");
    this.saved.push(id);
    this.files.set(id, file);
  }

  async read(id: string): Promise<Blob | null> {
    return this.files.get(id) ?? null;
  }

  async list() {
    return [...this.files].map(([id, file]) => ({ id, size: file.size }));
  }

  async remove(id: string): Promise<void> {
    this.files.delete(id);
  }
}

export class BlobReader {
  result: string | null = null;
  error: unknown = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  readAsDataURL(blob: Blob): void {
    void blob.arrayBuffer().then((buffer) => {
      this.result = `data:${blob.type};base64,${Buffer.from(buffer).toString("base64")}`;
      this.onload?.();
    });
  }
}
