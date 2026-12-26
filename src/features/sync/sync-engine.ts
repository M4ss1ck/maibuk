import { getDatabase } from "@/lib/db";
import {
  errorFields,
  recordDiagnostic,
  type DiagnosticSyncOutcome,
  type DiagnosticSyncScope,
  type SyncItemDecision,
  type SyncRunDiagnosticCounts,
} from "@/features/diagnostics";
import {
  computeChecksumAsync,
  normalizeNoteSnapshotAsync,
  normalizeBookSnapshotAsync,
  normalizeCanvasSnapshotAsync,
  normalizePresentationSnapshotAsync,
} from "@/features/sync/sync-codec";
import {
  serializeBook,
  applyBookSnapshot,
  serializeNote,
  applyNoteSnapshot,
  serializeCanvas,
  applyCanvasSnapshot,
  serializePresentation,
  applyPresentationSnapshot,
  removeLocalPresentation,
  removeLocalBook,
  removeLocalNote,
  removeLocalCanvas,
} from "@/features/sync/serializer";
import { refreshAuth as pbRefreshAuth } from "@/features/sync/client";
import {
  syncVersions as syncVersionsWithRetention,
  tombstoneVersionsOfDeletedBooks,
} from "@/features/sync/version-sync";
import type {
  BookSnapshot,
  CanvasSnapshot,
  NoteSnapshot,
  PresentationSnapshot,
  SingleSyncResult,
  BatchSyncResult,
  SyncOptions,
  SyncScope,
  SyncEntityType,
  SyncDeletionReviewItem,
  SyncLogEntry,
  RemoteDeletionMeta,
} from "@/features/sync/types";
import type { SyncAction, ConflictResolver } from "@/features/sync/types";
import { createBackup } from "@/lib/platform";
import { BackupService } from "@/features/backup/backup-service";
import { isReadOnlySchemaVersion } from "@/features/canvas/write";
import { isNewerStoredDoc, readPresentationRow } from "@/features/presentations/write";
import { syncPresentations } from "@/features/sync/media-sync";
import { useSettingsStore } from "@/features/settings/store";
import { useSyncStore } from "@/features/sync/store";
import { useVersionStore } from "@/features/versions/store";
import { syncMetricsRows } from "@/features/metrics/metrics-sync";
import { ensureGenericCollectionMigration } from "@/features/sync/migration-reset";
import { createAsyncQueue } from "@/lib/async-queue";
import { isTutorialLibraryActive } from "@/features/tutorial/library-switch";
import { shouldRefreshAuth } from "@/features/sync/auth-policy";
import { flushPendingEdits } from "@/features/sync/pending-edits";
import {
  canPull,
  canPush,
  processPendingDeletions,
  syncEntity,
  syncEntityBatch,
  type BatchSeen,
  type EntityDeletionRegistry,
  type EntitySyncAdapter,
  type EntitySyncContext,
} from "@/features/sync/entity-sync";
import {
  pocketBaseRemote,
  type RemoteItemMeta,
  type RemoteItemState,
} from "@/features/sync/remote-port";
import { decideSyncAction } from "@/features/sync/sync-decision";
import { getSyncBase } from "@/features/sync/sync-state";

let syncQueue = createAsyncQueue();
const PRE_SYNC_BACKUP_ERROR =
  "Could not create a safety backup. Sync aborted. Free up disk space and try again.";
const DEFAULT_SYNC_OPTIONS: SyncOptions = {
  scope: "all",
  direction: "bidirectional",
  confirmedDeletionIds: [],
};

export class TutorialSyncBlockedError extends Error {
  constructor() {
    super("Sync is paused while the Tutorial runs");
    this.name = "TutorialSyncBlockedError";
  }
}

function assertAuthorLibrary(): void {
  if (isTutorialLibraryActive()) throw new TutorialSyncBlockedError();
}

export function runBetweenSyncRuns<T>(task: () => Promise<T>): Promise<T> {
  return syncQueue.enqueue(task);
}

function assertOnline(): void {
  if (!navigator.onLine) {
    throw new Error("No internet connection");
  }
}

function resolveSyncOptions(options?: Partial<SyncOptions>): SyncOptions {
  return {
    ...DEFAULT_SYNC_OPTIONS,
    ...options,
    confirmedDeletionIds: [...(options?.confirmedDeletionIds ?? [])],
  };
}

function includesScope(scope: SyncScope, entity: SyncEntityType | "metrics"): boolean {
  return (
    scope === "all" ||
    scope === entity ||
    (entity === "book" && scope === "books") ||
    (entity === "note" && scope === "notes") ||
    (entity === "canvas" && scope === "canvases") ||
    (entity === "presentation" && scope === "presentations")
  );
}

function emitLog(options: SyncOptions, entry: Omit<SyncLogEntry, "id" | "timestamp">): void {
  options.onLog?.({
    id: crypto.randomUUID(),
    timestamp: Math.floor(Date.now() / 1000),
    ...entry,
  });
}

interface EffectiveTimestamp {
  updated_at: number;
}

interface LocalIdRow {
  id: string;
  updated_at: number;
}

interface TitleRow {
  title: string;
}

export const bookAdapter: EntitySyncAdapter<BookSnapshot> = {
  entityType: "book",
  label: "Book",

  async listLocal() {
    const db = await getDatabase();
    const rows = await db.select<LocalIdRow[]>(
      `SELECT b.id, MAX(b.updated_at, COALESCE(MAX(c.updated_at), 0)) AS updated_at
       FROM books b
       LEFT JOIN chapters c ON c.book_id = b.id
       GROUP BY b.id`
    );
    return rows.map((row) => ({ id: row.id, updatedAt: row.updated_at }));
  },

  async getLocalUpdatedAt(bookId) {
    const db = await getDatabase();
    const rows = await db.select<EffectiveTimestamp[]>(
      `SELECT COALESCE(MAX(ts), 0) AS updated_at FROM (
        SELECT updated_at AS ts FROM books WHERE id = ?
        UNION ALL
        SELECT updated_at AS ts FROM chapters WHERE book_id = ?
      )`,
      [bookId, bookId]
    );
    return rows[0]?.updated_at ?? 0;
  },

  async getTitle(bookId) {
    const db = await getDatabase();
    const rows = await db.select<TitleRow[]>("SELECT title FROM books WHERE id = ?", [bookId]);
    return rows[0]?.title ?? bookId;
  },

  async snapshotChecksums(bookId) {
    const json = await serializeBook(bookId);
    return { json, checksum: await computeChecksumAsync(await normalizeBookSnapshotAsync(json)) };
  },

  async legacyRawChecksum(json) {
    return computeChecksumAsync(json);
  },

  titleOfSnapshot(snapshot) {
    return snapshot.book.title;
  },

  async applySnapshot(snapshot) {
    await applyBookSnapshot(snapshot);
  },

  async removeLocal(bookId) {
    await removeLocalBook(bookId);
  },

  async currentChecksum(bookId) {
    return (await this.snapshotChecksums(bookId)).checksum;
  },

  async beforePull(bookId) {
    await useVersionStore.getState().createVersion({ bookId, triggerType: "pre-sync" });
  },
};

export const noteAdapter: EntitySyncAdapter<NoteSnapshot> = {
  entityType: "note",
  label: "Note",

  async listLocal() {
    const db = await getDatabase();
    const rows = await db.select<LocalIdRow[]>("SELECT id, updated_at FROM notes");
    return rows.map((row) => ({ id: row.id, updatedAt: row.updated_at }));
  },

  async getLocalUpdatedAt(noteId) {
    const db = await getDatabase();
    const rows = await db.select<EffectiveTimestamp[]>(
      "SELECT updated_at FROM notes WHERE id = ?",
      [noteId]
    );
    return rows[0]?.updated_at ?? 0;
  },

  async getTitle(noteId) {
    const db = await getDatabase();
    const rows = await db.select<TitleRow[]>("SELECT title FROM notes WHERE id = ?", [noteId]);
    return rows[0]?.title ?? noteId;
  },

  async snapshotChecksums(noteId) {
    const json = await serializeNote(noteId);
    return { json, checksum: await computeChecksumAsync(await normalizeNoteSnapshotAsync(json)) };
  },

  async legacyRawChecksum() {
    return null;
  },

  titleOfSnapshot(snapshot) {
    return snapshot.note.title;
  },

  async applySnapshot(snapshot) {
    await applyNoteSnapshot(snapshot);
  },

  async removeLocal(noteId) {
    await removeLocalNote(noteId);
  },

  async currentChecksum(noteId) {
    return (await this.snapshotChecksums(noteId)).checksum;
  },
};

export const canvasAdapter: EntitySyncAdapter<CanvasSnapshot> = {
  entityType: "canvas",
  label: "Canvas",

  async listLocal() {
    const db = await getDatabase();
    const rows = await db.select<LocalIdRow[]>("SELECT id, updated_at FROM canvases");
    return rows.map((row) => ({ id: row.id, updatedAt: row.updated_at }));
  },

  async getLocalUpdatedAt(canvasId) {
    const db = await getDatabase();
    const rows = await db.select<EffectiveTimestamp[]>(
      "SELECT updated_at FROM canvases WHERE id = ?",
      [canvasId]
    );
    return rows[0]?.updated_at ?? 0;
  },

  async getTitle(canvasId) {
    const db = await getDatabase();
    const rows = await db.select<TitleRow[]>("SELECT title FROM canvases WHERE id = ?", [canvasId]);
    return rows[0]?.title ?? canvasId;
  },

  async snapshotChecksums(canvasId) {
    const json = await serializeCanvas(canvasId);
    return {
      json,
      checksum: await computeChecksumAsync(await normalizeCanvasSnapshotAsync(json)),
    };
  },

  async legacyRawChecksum() {
    return null;
  },

  titleOfSnapshot(snapshot) {
    return snapshot.canvas.title;
  },

  async applySnapshot(snapshot) {
    await applyCanvasSnapshot(snapshot);
  },

  async removeLocal(canvasId) {
    await removeLocalCanvas(canvasId);
  },

  async currentChecksum(canvasId) {
    return (await this.snapshotChecksums(canvasId)).checksum;
  },

  async canPush(canvasId) {
    const db = await getDatabase();
    const rows = await db.select<{ doc: string }[]>("SELECT doc FROM canvases WHERE id = ?", [
      canvasId,
    ]);
    if (rows.length === 0) return true;
    try {
      return !isReadOnlySchemaVersion(JSON.parse(rows[0].doc) as unknown);
    } catch {
      return true;
    }
  },
};

export const presentationAdapter: EntitySyncAdapter<PresentationSnapshot> = {
  entityType: "presentation",
  label: "Presentation",

  async listLocal() {
    const db = await getDatabase();
    const rows = await db.select<LocalIdRow[]>("SELECT id, updated_at FROM presentations");
    return rows.map((row) => ({ id: row.id, updatedAt: row.updated_at }));
  },

  async getLocalUpdatedAt(id) {
    return (await readPresentationRow(id))?.updatedAt ?? 0;
  },

  async getTitle(id) {
    return (await readPresentationRow(id))?.title ?? id;
  },

  async snapshotChecksums(id) {
    const json = await serializePresentation(id);
    return {
      json,
      checksum: await computeChecksumAsync(await normalizePresentationSnapshotAsync(json)),
    };
  },

  async legacyRawChecksum() {
    return null;
  },

  titleOfSnapshot(snapshot) {
    return snapshot.presentation.title;
  },

  async applySnapshot(snapshot) {
    await applyPresentationSnapshot(snapshot);
  },

  async removeLocal(id) {
    await removeLocalPresentation(id);
  },

  async currentChecksum(id) {
    return (await this.snapshotChecksums(id)).checksum;
  },

  async canPush(id) {
    const row = await readPresentationRow(id);
    return row === null || !isNewerStoredDoc(row.doc);
  },
};

const deletionRegistry: EntityDeletionRegistry = {
  book: { deleteRemote: (entityId) => pocketBaseRemote.deleteRemote("book", entityId) },
  note: { deleteRemote: (entityId) => pocketBaseRemote.deleteRemote("note", entityId) },
  canvas: { deleteRemote: (entityId) => pocketBaseRemote.deleteRemote("canvas", entityId) },
  presentation: {
    deleteRemote: (entityId) => pocketBaseRemote.deleteRemote("presentation", entityId),
  },
};

function entityContext(
  passphrase: string,
  onConflict: ConflictResolver,
  options: SyncOptions,
  onItemDecision?: EntitySyncContext["onItemDecision"]
): EntitySyncContext {
  return {
    passphrase,
    onConflict,
    options,
    remote: pocketBaseRemote,
    ensureBackup: () => ensurePreSyncBackup(options),
    emitLog: (entry) => emitLog(options, entry),
    queueRemoteDeletionReview: (item) => {
      remoteDeletionReviews.push(item);
    },
    onItemDecision,
  };
}

function createSyncRunCounts(): SyncRunDiagnosticCounts {
  return { pushed: 0, pulled: 0, conflicts: 0, deferred: 0, errors: 0 };
}

function countSyncItemDecision(counts: SyncRunDiagnosticCounts, decision: SyncItemDecision): void {
  if (decision === "push") counts.pushed += 1;
  else if (decision === "pull") counts.pulled += 1;
  else if (decision === "conflict") counts.conflicts += 1;
  else if (decision === "deferred") counts.deferred += 1;
  else if (decision === "error") counts.errors += 1;
}

function syncRunOutcome(result: SingleSyncResult | BatchSyncResult): DiagnosticSyncOutcome {
  if (result.outcome === "cancelled") return "cancelled";
  if ("actions" in result && result.actions.includes("cancelled")) return "cancelled";
  return "ok";
}

async function recordSyncRun<T extends SingleSyncResult | BatchSyncResult>(
  options: SyncOptions,
  scope: DiagnosticSyncScope,
  counts: SyncRunDiagnosticCounts,
  run: () => Promise<T>
): Promise<T> {
  const base = {
    kind: "sync-run" as const,
    trigger: options.trigger ?? "manual",
    scope,
    direction: options.direction,
  };
  try {
    const result = await run();
    await recordDiagnostic({ ...base, outcome: syncRunOutcome(result), counts });
    return result;
  } catch (error) {
    const { errorCode } = errorFields(error);
    await recordDiagnostic({
      ...base,
      outcome: "error",
      counts,
      ...(errorCode === undefined ? {} : { errorCode }),
    });
    throw error;
  }
}

async function createPreSyncBackupOrThrow(): Promise<void> {
  try {
    const adapter = await createBackup(useSettingsStore.getState().backupDirectory);
    const backupService = new BackupService(adapter);
    await backupService.deleteByTrigger("pre-sync");
    await backupService.createBackup("pre-sync");
  } catch (error) {
    if (error instanceof Error && error.message === "BACKUP_EMPTY") {
      return;
    }
    console.error("Pre-sync backup failed:", error);
    void recordDiagnostic({
      kind: "backup-failure",
      trigger: "pre-sync",
      ...errorFields(error),
    });
    throw new Error(PRE_SYNC_BACKUP_ERROR);
  }
}

let backupTakenThisRun = false;
let remoteDeletionReviews: SyncDeletionReviewItem[] = [];

function pendingDeletionsField(pending: SyncDeletionReviewItem[] = []): {
  pendingDeletions?: SyncDeletionReviewItem[];
} {
  const all = [...pending, ...remoteDeletionReviews];
  return all.length > 0 ? { pendingDeletions: all } : {};
}

function singleSyncResult(action: SyncAction): SingleSyncResult {
  const pending = pendingDeletionsField();
  return {
    outcome:
      action === "cancelled"
        ? "cancelled"
        : action === "deferred" || pending.pendingDeletions
          ? "partial"
          : "success",
    action,
    ...pending,
  };
}

async function ensurePreSyncBackup(options: SyncOptions): Promise<void> {
  if (backupTakenThisRun) return;
  await createPreSyncBackupOrThrow();
  backupTakenThisRun = true;
  emitLog(options, {
    level: "success",
    event: "backup",
    message: "Created pre-sync safety backup",
  });
}

async function landPendingEdits(): Promise<void> {
  await flushPendingEdits();
}

async function beginSyncRun(
  options: SyncOptions,
  { lazyBackup = false }: { lazyBackup?: boolean } = {}
): Promise<void> {
  backupTakenThisRun = false;
  remoteDeletionReviews = [];
  if (options.trigger === "auto") {
    emitLog(options, { level: "info", event: "scope", message: "Automatic sync" });
    return;
  }
  if (lazyBackup) return;
  await ensurePreSyncBackup(options);
}

function shouldSyncVersions(
  bookId: string,
  action: SyncAction,
  remoteBooks: RemoteItemMeta[],
  remoteDeletions: RemoteDeletionMeta[]
): boolean {
  if (action === "cancelled") return false;
  if (action === "pushed") return true;
  return (
    remoteBooks.some((remote) => remote.entityId === bookId) ||
    !remoteDeletions.some((deletion) => deletion.entityId === bookId)
  );
}

function afterBookItem(
  passphrase: string,
  options: SyncOptions
): (id: string, action: SyncAction, seen: BatchSeen) => Promise<void> {
  return async (id, action, seen) => {
    if (shouldSyncVersions(id, action, seen.remotes, seen.deletions)) {
      await syncVersions(id, passphrase, options);
    }
  };
}

async function ensureAuth(): Promise<void> {
  const { authVerified, authToken, authRefreshedAt } = useSyncStore.getState();
  if (
    !shouldRefreshAuth({
      token: authToken ?? null,
      authVerified,
      refreshedAt: authRefreshedAt ?? null,
      now: Date.now(),
    })
  ) {
    return;
  }

  try {
    const result = await pbRefreshAuth();
    useSyncStore.setState({
      authStatus: "logged-in",
      userEmail: result.email,
      authToken: result.token,
      authVerified: true,
      authRefreshedAt: Date.now(),
    });
  } catch (error: unknown) {
    const status = (error as { status?: number }).status;
    if (status === 401) {
      useSyncStore.setState({
        authStatus: "logged-out",
        userEmail: null,
        authToken: null,
        authVerified: false,
        authRefreshedAt: null,
      });
      throw new Error("sync.sessionExpired");
    }
    throw error;
  }
}

async function syncVersions(
  bookId: string,
  passphrase: string,
  options: SyncOptions = DEFAULT_SYNC_OPTIONS
): Promise<void> {
  await syncVersionsWithRetention(bookId, passphrase, {
    push: canPush(options.direction),
    pull: canPull(options.direction),
  });
}

const METRICS_PROGRESS_LOG_THRESHOLD = 200;

async function syncMetrics(passphrase: string, options?: SyncOptions): Promise<void> {
  if (!useSettingsStore.getState().metrics.syncMetrics) return;
  await syncMetricsRows(passphrase, ({ pushed, total }) => {
    if (!options || total <= METRICS_PROGRESS_LOG_THRESHOLD) return;
    emitLog(options, {
      level: "info",
      event: "push",
      message: `Uploading metrics… ${pushed}/${total}`,
      entityType: "metrics",
      entityId: "metrics",
    });
  });
}

export async function syncBook(
  bookId: string,
  passphrase: string,
  onConflict: ConflictResolver,
  optionsInput?: Partial<SyncOptions>
): Promise<SingleSyncResult> {
  const options = resolveSyncOptions({ scope: "books", ...optionsInput });
  return syncQueue.enqueue(async () => {
    assertAuthorLibrary();
    return syncBookInternal(bookId, passphrase, onConflict, options);
  });
}

async function syncBookInternal(
  bookId: string,
  passphrase: string,
  onConflict: ConflictResolver,
  options: SyncOptions
): Promise<SingleSyncResult> {
  const counts = createSyncRunCounts();
  return recordSyncRun(options, "books", counts, async () => {
    await ensureGenericCollectionMigration();
    await ensureAuth();
    await landPendingEdits();
    await beginSyncRun(options);
    const ctx = entityContext(passphrase, onConflict, options, (decision) =>
      countSyncItemDecision(counts, decision)
    );

    const deletionResult = await processPendingDeletions(
      deletionRegistry,
      ["book"],
      options,
      ctx.emitLog,
      ctx.onItemDecision
    );
    if (deletionResult.pendingDeletions.length > 0) {
      return {
        outcome: "partial",
        action: "skipped",
        pendingDeletions: deletionResult.pendingDeletions,
      };
    }

    const remotes = await pocketBaseRemote.list("book");
    const live = new Set(remotes.map((remote) => remote.entityId));
    const deletions = live.has(bookId) ? [] : await pocketBaseRemote.listDeleted("book");
    const action = await syncEntity(bookAdapter, bookId, ctx, { remotes, deletions });
    if (shouldSyncVersions(bookId, action, remotes, deletions)) {
      await syncVersions(bookId, passphrase, options);
    }
    await syncMetrics(passphrase, options);
    return singleSyncResult(action);
  });
}

export async function syncSingleNote(
  noteId: string,
  passphrase: string,
  onConflict: ConflictResolver,
  optionsInput?: Partial<SyncOptions>
): Promise<SingleSyncResult> {
  const options = resolveSyncOptions({ scope: "notes", ...optionsInput });
  return syncQueue.enqueue(async () => {
    assertAuthorLibrary();
    return syncSingleNoteInternal(noteId, passphrase, onConflict, options);
  });
}

async function syncSingleNoteInternal(
  noteId: string,
  passphrase: string,
  onConflict: ConflictResolver,
  options: SyncOptions
): Promise<SingleSyncResult> {
  const counts = createSyncRunCounts();
  return recordSyncRun(options, "notes", counts, async () => {
    await ensureGenericCollectionMigration();
    await ensureAuth();
    await landPendingEdits();
    await beginSyncRun(options, { lazyBackup: true });
    const ctx = entityContext(passphrase, onConflict, options, (decision) =>
      countSyncItemDecision(counts, decision)
    );

    const seen = await pocketBaseRemote.find("note", noteId);
    const localUpdatedAt = await noteAdapter.getLocalUpdatedAt(noteId);
    const action = await syncEntity(noteAdapter, noteId, ctx, seen, localUpdatedAt);
    return singleSyncResult(action);
  });
}

export async function fetchRemoteNoteState(noteId: string): Promise<RemoteItemState> {
  assertAuthorLibrary();
  assertOnline();
  await ensureAuth();
  return pocketBaseRemote.find("note", noteId);
}

export async function isNoteOutOfSync(noteId: string, seen?: RemoteItemState): Promise<boolean> {
  const localChecksum = await noteAdapter.currentChecksum(noteId);
  const base = await getSyncBase("note", noteId);
  if (!seen) return base?.localChecksum !== localChecksum;

  const remote = seen.remotes[0];
  if (!remote) return true;
  const decision = decideSyncAction({
    localChecksum,
    remoteChecksum: remote.checksum,
    base,
    direction: "bidirectional",
    localUpdatedAt: 0,
    remoteUpdatedAt: remote.updatedAt,
  });
  return decision !== "in-sync" && decision !== "unchanged";
}

export async function syncAllBooks(
  passphrase: string,
  onConflict: ConflictResolver,
  optionsInput?: Partial<SyncOptions>
): Promise<BatchSyncResult> {
  const options = resolveSyncOptions(optionsInput);
  return syncQueue.enqueue(async () => {
    assertAuthorLibrary();
    return syncAllBooksInternal(passphrase, onConflict, options);
  });
}

async function syncAllBooksInternal(
  passphrase: string,
  onConflict: ConflictResolver,
  options: SyncOptions
): Promise<BatchSyncResult> {
  const counts = createSyncRunCounts();
  return recordSyncRun(options, options.scope, counts, async () => {
    await ensureGenericCollectionMigration();
    await ensureAuth();
    assertOnline();
    const actions: SyncAction[] = [];

    await landPendingEdits();
    await beginSyncRun(options);
    const ctx = entityContext(passphrase, onConflict, options, (decision) =>
      countSyncItemDecision(counts, decision)
    );

    const deletionScopes: SyncEntityType[] = [];
    if (includesScope(options.scope, "book")) deletionScopes.push("book");
    if (includesScope(options.scope, "note")) deletionScopes.push("note");
    if (includesScope(options.scope, "canvas")) deletionScopes.push("canvas");
    if (includesScope(options.scope, "presentation")) deletionScopes.push("presentation");
    const deletionResult = await processPendingDeletions(
      deletionRegistry,
      deletionScopes,
      options,
      ctx.emitLog,
      ctx.onItemDecision
    );
    actions.push(...deletionResult.actions);
    const { pendingDeletions } = deletionResult;
    if (pendingDeletions.length > 0 && options.trigger !== "auto") {
      return {
        outcome: "partial",
        actions,
        pendingDeletions: deletionResult.pendingDeletions,
      };
    }

    if (includesScope(options.scope, "book")) {
      const bookBatch = await syncEntityBatch(bookAdapter, ctx, {
        afterItem: afterBookItem(passphrase, options),
      });
      actions.push(...bookBatch.actions);
      if (!bookBatch.cancelled && canPush(options.direction)) {
        try {
          await tombstoneVersionsOfDeletedBooks();
        } catch (error) {
          console.warn("Version sync: could not tombstone deleted Books' versions", error);
        }
      }
      if (bookBatch.cancelled) {
        await syncMetrics(passphrase, options);
        return {
          outcome: actions.some((entry) => entry !== "cancelled") ? "partial" : "cancelled",
          actions,
          ...pendingDeletionsField(pendingDeletions),
        };
      }
    }

    if (includesScope(options.scope, "note")) {
      const noteBatch = await syncEntityBatch(noteAdapter, ctx);
      actions.push(...noteBatch.actions);
      if (noteBatch.cancelled) {
        await syncMetrics(passphrase, options);
        return {
          outcome: actions.some((entry) => entry !== "cancelled") ? "partial" : "cancelled",
          actions,
          ...pendingDeletionsField(pendingDeletions),
        };
      }
    }

    if (includesScope(options.scope, "canvas")) {
      const canvasBatch = await syncEntityBatch(canvasAdapter, ctx);
      actions.push(...canvasBatch.actions);
      if (canvasBatch.cancelled) {
        await syncMetrics(passphrase, options);
        return {
          outcome: actions.some((entry) => entry !== "cancelled") ? "partial" : "cancelled",
          actions,
          ...pendingDeletionsField(pendingDeletions),
        };
      }
    }

    if (includesScope(options.scope, "presentation")) {
      const presentationBatch = await syncPresentations(presentationAdapter, ctx);
      actions.push(...presentationBatch.actions);
      if (presentationBatch.cancelled) {
        await syncMetrics(passphrase, options);
        return {
          outcome: actions.some((entry) => entry !== "cancelled") ? "partial" : "cancelled",
          actions,
          ...pendingDeletionsField(pendingDeletions),
        };
      }
    }

    if (includesScope(options.scope, "metrics")) {
      await syncMetrics(passphrase, options);
    }

    const pending = pendingDeletionsField(pendingDeletions);
    if (pending.pendingDeletions) {
      return { outcome: "partial", actions, ...pending };
    }
    return { outcome: actions.includes("deferred") ? "partial" : "success", actions };
  });
}

export function resetSyncEngineForTests(): void {
  syncQueue = createAsyncQueue();
}
