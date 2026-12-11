import { readFileMeta } from "./import-meta";
import {
  fingerprintBytes,
  newDocumentId,
  readGrantRange,
  releaseGrant,
  type ReaderClient,
  type RemovalCounts,
  type ShelfService,
  type ShelvedFile,
} from "./library";
import {
  formatFromName,
  reattach,
  type ShelfProgress,
  sniffFormat,
  titleFromName,
  type DocumentFormat,
  type ShelfEntry,
} from "./shelf";
import { openZip, ZipError } from "./zip";

export type ImportSource = { kind: "files" } | { kind: "folder"; name: string; collect?: boolean };

export type CollisionChoice = "keep" | "replace" | "skip";

export interface CollidingDocument {
  id: string;
  title: string;
  author: string;
  format: DocumentFormat;
  size: number;
  progress: ShelfProgress | null;
  openedAt?: number;
  removal: RemovalCounts;
}

export interface ImportCollision {
  id: string;
  file: ShelvedFile;
  fingerprint: string;
  format: DocumentFormat;
  title: string;
  author: string;
  existing: CollidingDocument;
}

export type UnreadableReason = "drm" | "corrupt" | "unsupported" | "unreadable";

export interface UnreadableFile {
  name: string;
  reason: UnreadableReason;
}

export interface ImportReport {
  source: ImportSource;
  found: number;
  processed: number;
  added: string[];
  alreadyOnShelf: string[];
  relinked: string[];
  unreadable: UnreadableFile[];
  collisions: ImportCollision[];
  collection?: string;
  collectionFailed?: string;
  duplicates: number;
  cancelled: boolean;
  finishedAt?: number;
}

export interface ImportDeps {
  client: ReaderClient;
  library: ShelfService;
  now?: () => number;
}

export interface ImportOptions {
  signal?: AbortSignal;
  onProgress?(report: ImportReport): void;
}

export function copyReport(report: ImportReport): ImportReport {
  return {
    ...report,
    source: { ...report.source },
    added: [...report.added],
    alreadyOnShelf: [...report.alreadyOnShelf],
    relinked: [...report.relinked],
    unreadable: report.unreadable.map((item) => ({ ...item })),
    collisions: report.collisions.map((item) => ({
      ...item,
      file: { ...item.file },
      existing: { ...item.existing, removal: { ...item.existing.removal } },
    })),
  };
}

export function emptyReport(source: ImportSource, found: number): ImportReport {
  return {
    source,
    found,
    processed: 0,
    added: [],
    alreadyOnShelf: [],
    relinked: [],
    unreadable: [],
    collisions: [],
    duplicates: 0,
    cancelled: false,
  };
}

export function collisionKey(title: string, author: string): string {
  const clean = (value: string) => value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
  return `${clean(title)}\u0000${clean(author)}`;
}

function sizeFromFingerprint(print: string): number {
  const size = Number.parseInt(print.slice(0, print.indexOf(":")), 10);
  return Number.isFinite(size) && size >= 0 ? size : 0;
}

function relinkable(entry: ShelfEntry): boolean {
  return entry.state === "missing" || entry.state === "needs-permission";
}

function u16be(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function u32be(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

async function unreadableReason(
  client: ReaderClient,
  file: ShelvedFile,
  format: DocumentFormat,
  head: Uint8Array
): Promise<UnreadableReason | null> {
  const read = (offset: number, length: number) =>
    readGrantRange(client, file.grant, offset, length);
  if (format === "epub" || format === "cbz") {
    try {
      await openZip(read, file.size);
      return null;
    } catch (error) {
      if (error instanceof ZipError && error.code === "drm") return "drm";
      if (error instanceof ZipError) return "corrupt";
      return "unreadable";
    }
  }
  if (format === "mobi" || format === "azw3") {
    if (head.length < 82) return "corrupt";
    const flagOffset = u32be(head, 78) + 12;
    let bytes = head;
    if (flagOffset + 2 > bytes.length) {
      if (flagOffset + 2 > file.size) return "corrupt";
      bytes = await read(flagOffset, 2);
      return bytes.length < 2 ? "corrupt" : u16be(bytes, 0) !== 0 ? "drm" : null;
    }
    return u16be(bytes, flagOffset) !== 0 ? "drm" : null;
  }
  return null;
}

export async function runImport(
  deps: ImportDeps,
  picked: readonly ShelvedFile[],
  source: ImportSource,
  options: ImportOptions = {}
): Promise<ImportReport> {
  const { client, library } = deps;
  const now = deps.now ?? Date.now;
  const report = emptyReport(source, picked.length);
  const seen = new Map<
    string,
    | { kind: "added" }
    | { kind: "onShelf" }
    | { kind: "collision" }
    | { kind: "unreadable"; reason: UnreadableReason }
  >();
  const addedIds: string[] = [];
  const pendingReleases: string[] = [];

  const letGo = (grant: string) => {
    pendingReleases.push(grant);
  };

  async function sortOne(file: ShelvedFile): Promise<void> {
    let head: Uint8Array;
    let print: string;
    try {
      ({ head, print } = await fingerprintBytes(client, file.grant, file.size));
    } catch {
      report.unreadable.push({ name: file.name, reason: "unreadable" });
      letGo(file.grant);
      return;
    }
    const first = seen.get(print);
    if (first !== undefined) {
      if (first.kind === "added" || first.kind === "collision") report.duplicates += 1;
      else if (first.kind === "onShelf") report.alreadyOnShelf.push(file.name);
      else report.unreadable.push({ name: file.name, reason: first.reason });
      letGo(file.grant);
      return;
    }

    const match = (await library.loadShelf()).find((entry) => entry.fingerprint === print);
    if (match !== undefined && relinkable(match)) {
      const { value: relinked } = await library.updateShelf((shelf) => {
        const current = shelf.find((entry) => entry.fingerprint === print);
        if (current === undefined || !relinkable(current)) return { shelf: null, value: false };
        const result = reattach(shelf, current.id, print, file.grant);
        return result.ok ? { shelf: result.shelf, value: true } : { shelf: null, value: false };
      });
      if (relinked) {
        seen.set(print, { kind: "onShelf" });
        report.relinked.push(file.name);
        if (match.grant !== file.grant) letGo(match.grant);
        return;
      }
    }
    if (match !== undefined) {
      seen.set(print, { kind: "onShelf" });
      report.alreadyOnShelf.push(file.name);
      if (match.grant !== file.grant) letGo(file.grant);
      return;
    }

    const format = sniffFormat(head, file.name) ?? formatFromName(file.name);
    const reason =
      format === null ? "unsupported" : await unreadableReason(client, file, format, head);
    if (format === null || reason !== null) {
      seen.set(print, { kind: "unreadable", reason: reason ?? "unsupported" });
      report.unreadable.push({ name: file.name, reason: reason ?? "unsupported" });
      letGo(file.grant);
      return;
    }

    const meta = await readFileMeta(
      (offset, length) => readGrantRange(client, file.grant, offset, length),
      file.size,
      format,
      head
    );
    const title = meta.title === "" ? titleFromName(file.name) : meta.title;
    const key = collisionKey(title, meta.author);
    const twin = (await library.loadShelf()).find(
      (entry) => entry.fingerprint !== print && collisionKey(entry.title, entry.author) === key
    );
    if (twin !== undefined) {
      seen.set(print, { kind: "collision" });
      report.collisions.push({
        id: `collision-${report.collisions.length + 1}`,
        file: { ...file },
        fingerprint: print,
        format,
        title,
        author: meta.author,
        existing: {
          id: twin.id,
          title: twin.title,
          author: twin.author,
          format: twin.format,
          size: sizeFromFingerprint(twin.fingerprint),
          progress: twin.progress,
          ...(twin.openedAt === undefined ? {} : { openedAt: twin.openedAt }),
          removal: await library
            .removalCounts(twin.id)
            .catch(() => ({ bookmarks: 0, highlights: 0, notes: 0 })),
        },
      });
      return;
    }

    const entry = importedEntry(file, print, format, title, meta.author, now());
    const { value: added } = await library.updateShelf((shelf) =>
      shelf.some((candidate) => candidate.fingerprint === print)
        ? { shelf: null, value: false }
        : { shelf: [...shelf, entry], value: true }
    );
    seen.set(print, added ? { kind: "added" } : { kind: "onShelf" });
    if (added) {
      report.added.push(file.name);
      addedIds.push(entry.id);
    } else report.alreadyOnShelf.push(file.name);
  }

  let index = 0;
  for (; index < picked.length; index += 1) {
    if (options.signal?.aborted) break;
    try {
      await sortOne(picked[index]);
    } catch {
      report.unreadable.push({ name: picked[index].name, reason: "unreadable" });
      letGo(picked[index].grant);
    }
    report.processed += 1;
    options.onProgress?.(copyReport(report));
  }
  if (index < picked.length) {
    report.cancelled = true;
    for (const file of picked.slice(index)) letGo(file.grant);
  }
  await releaseQueued(client, library, pendingReleases);
  if (source.kind === "folder" && source.collect === true) {
    recordFiling(report, source.name, await fileInFolderCollection(library, source.name, addedIds));
  }
  report.finishedAt = now();
  return report;
}

function importedEntry(
  file: ShelvedFile,
  print: string,
  format: DocumentFormat,
  title: string,
  author: string,
  time: number
): ShelfEntry {
  return {
    id: newDocumentId(),
    grant: file.grant,
    fingerprint: print,
    title,
    author,
    format,
    coverPending: true,
    lastReadAt: time,
    addedAt: time,
    progress: null,
    state: "ok",
  };
}

type FilingOutcome = "filed" | "failed" | "none";

async function fileInFolderCollection(
  library: ShelfService,
  name: string,
  ids: readonly string[]
): Promise<FilingOutcome> {
  if (ids.length === 0) return "none";
  try {
    await library.fileInCollection(name, ids);
    return "filed";
  } catch {
    return "failed";
  }
}

function recordFiling(report: ImportReport, name: string, outcome: FilingOutcome): void {
  if (outcome === "filed") {
    report.collection = name;
    delete report.collectionFailed;
  } else if (outcome === "failed") {
    report.collectionFailed = name;
    delete report.collection;
  }
}

export async function applyCollisionChoices(
  deps: ImportDeps,
  report: ImportReport,
  choices: Readonly<Record<string, CollisionChoice>>
): Promise<ImportReport> {
  const { client, library } = deps;
  const now = deps.now ?? Date.now;
  const next = copyReport(report);
  const filed: string[] = [];
  const pendingReleases: string[] = [];
  for (const collision of report.collisions) {
    const choice = choices[collision.id];
    const { file } = collision;
    try {
      if (choice === "skip") {
        pendingReleases.push(file.grant);
        continue;
      }
      const entry = importedEntry(
        file,
        collision.fingerprint,
        collision.format,
        collision.title,
        collision.author,
        now()
      );
      if (choice === "replace" && (await library.replaceDocument(collision.existing.id, entry))) {
        next.added.push(file.name);
        filed.push(entry.id);
        continue;
      }
      const { value: added } = await library.updateShelf((shelf) =>
        shelf.some((candidate) => candidate.fingerprint === collision.fingerprint)
          ? { shelf: null, value: false }
          : { shelf: [...shelf, entry], value: true }
      );
      if (added) {
        next.added.push(file.name);
        filed.push(entry.id);
      } else {
        next.alreadyOnShelf.push(file.name);
        pendingReleases.push(file.grant);
      }
    } catch {
      next.unreadable.push({ name: file.name, reason: "unreadable" });
      pendingReleases.push(file.grant);
    }
  }
  await releaseQueued(client, library, pendingReleases);
  next.collisions = [];
  if (report.source.kind === "folder" && report.source.collect === true) {
    recordFiling(
      next,
      report.source.name,
      await fileInFolderCollection(library, report.source.name, filed)
    );
  }
  return next;
}

async function releaseQueued(
  client: Pick<ReaderClient, "files">,
  library: Pick<ShelfService, "loadShelf">,
  grants: readonly string[]
): Promise<void> {
  const failures: unknown[] = [];
  for (const grant of grants) {
    try {
      await releaseUnlessHeld(client, library, grant);
    } catch (error) {
      failures.push(error);
    }
  }
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) throw new AggregateError(failures, "File Grant release failed");
}

export async function releaseUnlessHeld(
  client: Pick<ReaderClient, "files">,
  library: Pick<ShelfService, "loadShelf">,
  grant: string
): Promise<void> {
  try {
    const shelf = await library.loadShelf();
    if (shelf.some((entry) => entry.grant === grant)) return;
  } catch {
    return;
  }
  await releaseGrant(client, grant);
}

export interface ImportState {
  status: "running" | "done" | "failed";
  report: ImportReport;
}

export interface Importer {
  readonly state: ImportState | null;
  start(picked: readonly ShelvedFile[], source: ImportSource): boolean;
  resolve(choices: Readonly<Record<string, CollisionChoice>>): Promise<boolean>;
  cancel(): void;
  dismiss(): void;
  idle(): Promise<void>;
  subscribe(listener: (state: ImportState | null) => void): () => void;
}

export function hasCollisions(state: ImportState | null): boolean {
  return state?.status === "done" && state.report.collisions.length > 0;
}

export function createImporter(deps: ImportDeps): Importer {
  let state: ImportState | null = null;
  let controller: AbortController | null = null;
  let running: Promise<void> = Promise.resolve();
  let resolving = false;
  const listeners = new Set<(state: ImportState | null) => void>();

  function emit(next: ImportState | null): void {
    state = next;
    for (const listener of [...listeners]) {
      try {
        listener(next);
      } catch {}
    }
  }

  return {
    get state() {
      return state;
    },
    start(picked, source): boolean {
      if (state?.status === "running" || hasCollisions(state)) return false;
      const abort = new AbortController();
      controller = abort;
      let latest = emptyReport(source, picked.length);
      emit({ status: "running", report: latest });
      running = runImport(deps, picked, source, {
        signal: abort.signal,
        onProgress: (report) => {
          latest = report;
          if (controller === abort) emit({ status: "running", report });
        },
      })
        .then((report) => {
          if (controller !== abort) return;
          controller = null;
          emit({ status: "done", report });
        })
        .catch(() => {
          if (controller !== abort) return;
          controller = null;
          emit({ status: "failed", report: latest });
        });
      return true;
    },
    async resolve(choices): Promise<boolean> {
      const current = state;
      if (current?.status !== "done" || !hasCollisions(current) || resolving) return false;
      const valid = new Set<CollisionChoice>(["keep", "replace", "skip"]);
      if (!current.report.collisions.every((item) => valid.has(choices[item.id]))) return false;
      resolving = true;
      try {
        const report = await applyCollisionChoices(deps, current.report, choices);
        if (state === current) emit({ status: "done", report });
        return true;
      } finally {
        resolving = false;
      }
    },
    cancel(): void {
      controller?.abort();
    },
    dismiss(): void {
      if (state === null || state.status === "running" || hasCollisions(state)) return;
      emit(null);
    },
    idle(): Promise<void> {
      return running;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type ImportPickKind = "files" | "folder";

export async function pickAndImport(
  client: ReaderClient,
  importer: Importer,
  kind: ImportPickKind,
  extensions: readonly string[],
  options: { collect?: boolean } = {}
): Promise<boolean> {
  const state = importer.state;
  if (state?.status === "running" || hasCollisions(state)) return false;
  if (kind === "folder") {
    const picked = await client.files.pick({ extensions: [...extensions], folder: true });
    if (picked === null) return false;
    return importer.start(picked.grants, {
      kind: "folder",
      name: picked.folder,
      collect: options.collect === true,
    });
  }
  const picked = await client.files.pick({ extensions: [...extensions], multiple: true });
  if (picked === null || picked.grants.length === 0) return false;
  return importer.start(picked.grants, { kind: "files" });
}
