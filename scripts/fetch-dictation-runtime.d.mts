export interface DictationRuntime {
  name: string;
  url: string;
  sha256: string;
  stripComponents: number;
}

export interface PinnedFile {
  name: string;
  url: string;
  sha256: string;
}

export interface DictationCatalogChecksum {
  algo: string;
  value: string;
}

export interface DictationCatalogFile {
  name: string;
  url: string;
  bytes: number;
  checksum: DictationCatalogChecksum;
}

export interface DictationCatalogEntry {
  id: string;
  files: DictationCatalogFile[];
  [key: string]: unknown;
}

export interface Crc32c {
  update(bytes: Uint8Array): void;
  digestBase64(): string;
}

export interface FetchTestAssetsOptions {
  fetchImpl?: typeof fetch;
  run?: (file: string, args: string[], options?: unknown) => unknown;
}

export interface TarExtractArgsOptions {
  archive: string;
  destDir: string;
  stripComponents: number;
  platform?: string;
}

export const RUNTIMES: DictationRuntime[];

export const TINYASR_WASM: PinnedFile[];

export function fetchTinyAsrWasm(root: string): Promise<void>;

export function runtimesFor(argv: string[]): DictationRuntime[];

export function createCrc32c(): Crc32c;

export function crc32cBase64(bytes: Uint8Array): string;

export function tarExtractArgs(options: TarExtractArgsOptions): string[];

export function fetchTestAssets(root: string, options?: FetchTestAssetsOptions): Promise<void>;

export function postinstall(root: string, warn?: (message: string) => void): Promise<void>;
