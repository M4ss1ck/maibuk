import type { PluginFolderFile } from "@/features/plugins/types";
import { computeChecksum } from "@/lib/checksum";

const encoder = new TextEncoder();

export class PluginDirectoryHashError extends Error {
  readonly code = "filename-newline" as const;
  readonly path: string;

  constructor(path: string) {
    super("dirhash: filenames with newlines are not supported");
    this.name = "PluginDirectoryHashError";
    this.path = path;
  }
}

export function compareUtf8(left: string, right: string): number {
  const a = encoder.encode(left);
  const b = encoder.encode(right);
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

export async function pluginFileDigests(
  files: readonly PluginFolderFile[]
): Promise<Map<string, string>> {
  const sorted = [...files].sort((a, b) => compareUtf8(a.path, b.path));
  const digests = new Map<string, string>();
  for (const file of sorted) {
    digests.set(file.path, await computeChecksum(file.bytes));
  }
  return digests;
}

export async function hashPluginDirectory(files: readonly PluginFolderFile[]): Promise<string> {
  return hashPluginDigests(files, await pluginFileDigests(files));
}

export async function hashPluginDigests(
  files: readonly PluginFolderFile[],
  digests: ReadonlyMap<string, string>
): Promise<string> {
  for (const file of files) {
    if (file.path.includes("\n")) throw new PluginDirectoryHashError(file.path);
  }
  let summary = "";
  for (const [path, digest] of digests) {
    summary += `${digest}  ${path}\n`;
  }
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(summary));
  return `h1:${toBase64(new Uint8Array(digest))}`;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}
