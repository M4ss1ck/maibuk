import {
  errorFields,
  recordDiagnostic,
  type DiagnosticSyncEntityType,
  type SyncItemChoice,
  type SyncItemDecision,
  type SyncItemDiagnosticEvent,
} from "@/features/diagnostics";
import { decideSyncAction, type SyncBase } from "@/features/sync/sync-decision";
import { clearSyncBase, getSyncBase, setSyncBase } from "@/features/sync/sync-state";
import { flushPendingEdits } from "@/features/sync/pending-edits";
import { isContentSizeLimitError } from "@/features/sync/client";
import {
  deleteTombstone,
  getTombstone,
  listPendingTombstones,
  markTombstonePushed,
  tombstoneId,
} from "@/features/sync/tombstones";
import { decryptBufferToText, encryptToBuffer, parseJsonAsync } from "@/features/sync/sync-codec";
import type { EntityRemote, RemoteItemMeta } from "@/features/sync/remote-port";
import type {
  ConflictResolver,
  RemoteDeletionMeta,
  SyncAction,
  SyncDeletionReviewItem,
  SyncDirection,
  SyncEntityType,
  SyncLogEntry,
  SyncOptions,
} from "@/features/sync/types";

export interface LocalEntry {
  id: string;
  updatedAt: number;
}

export interface EntitySyncAdapter<TSnapshot> {
  entityType: SyncEntityType;
  label: string;
  listLocal(): Promise<LocalEntry[]>;
  getLocalUpdatedAt(id: string): Promise<number>;
  getTitle(id: string): Promise<string>;
  snapshotChecksums(id: string): Promise<{ json: string; checksum: string }>;
  legacyRawChecksum(json: string): Promise<string | null>;
  titleOfSnapshot(snapshot: TSnapshot): string;
  applySnapshot(snapshot: TSnapshot): Promise<void>;
  removeLocal(id: string): Promise<void>;
  currentChecksum(id: string): Promise<string>;
  beforePull?(id: string): Promise<void>;
  canPush?(id: string): Promise<boolean>;
  beforePush?(id: string, json: string): Promise<void>;
}

export interface EntitySyncContext {
  passphrase: string;
  onConflict: ConflictResolver;
  options: SyncOptions;
  remote: EntityRemote;
  ensureBackup(): Promise<void>;
  emitLog(entry: Omit<SyncLogEntry, "id" | "timestamp">): void;
  queueRemoteDeletionReview(item: SyncDeletionReviewItem): void;
  onItemDecision?(decision: SyncItemDecision): void;
}

interface ItemDiagnostic {
  decision: SyncItemDecision;
  choice?: SyncItemChoice;
  errorCode?: string;
}

interface ItemSyncResult {
  action: SyncAction;
  diagnostic?: ItemDiagnostic;
  base?: SyncBase | null;
}

interface ItemDiagnosticFields extends ItemDiagnostic {
  entityType: DiagnosticSyncEntityType;
  entityId: string;
  localChecksum?: string;
  base?: SyncBase | null;
  remoteChecksum?: string;
}

type ItemDecisionListener = (decision: SyncItemDecision) => void;

const CHECKSUM_HEX_PATTERN = /^[0-9a-f]{8,}$/;

function checksumPrefix(checksum: string | null | undefined): string | undefined {
  return typeof checksum === "string" && CHECKSUM_HEX_PATTERN.test(checksum)
    ? checksum.slice(0, 8)
    : undefined;
}

async function recordItemDiagnostic(
  onItemDecision: ItemDecisionListener | undefined,
  fields: ItemDiagnosticFields
): Promise<void> {
  onItemDecision?.(fields.decision);
  const event: SyncItemDiagnosticEvent = {
    kind: "sync-item",
    entityType: fields.entityType,
    entityId: fields.entityId,
    decision: fields.decision,
  };
  if (fields.choice !== undefined) event.choice = fields.choice;
  const localChecksum = checksumPrefix(fields.localChecksum);
  if (localChecksum !== undefined) event.localChecksum = localChecksum;
  const baseLocalChecksum = checksumPrefix(fields.base?.localChecksum);
  if (baseLocalChecksum !== undefined) event.baseLocalChecksum = baseLocalChecksum;
  const baseRemoteChecksum = checksumPrefix(fields.base?.remoteChecksum);
  if (baseRemoteChecksum !== undefined) event.baseRemoteChecksum = baseRemoteChecksum;
  const remoteChecksum = checksumPrefix(fields.remoteChecksum);
  if (remoteChecksum !== undefined) event.remoteChecksum = remoteChecksum;
  if (fields.errorCode !== undefined) event.errorCode = fields.errorCode;
  await recordDiagnostic(event);
}

function errorDiagnostic(error: unknown): ItemDiagnostic {
  const { errorCode } = errorFields(error);
  return errorCode === undefined ? { decision: "error" } : { decision: "error", errorCode };
}

function conflictChoiceDiagnostic(result: ItemSyncResult, choice: SyncItemChoice): ItemSyncResult {
  if (result.diagnostic?.decision === "error") return result;
  return { ...result, diagnostic: { decision: "conflict", choice } };
}

export function canPull(direction: SyncDirection): boolean {
  return direction !== "push";
}

export function canPush(direction: SyncDirection): boolean {
  return direction !== "pull";
}

function assertOnline(): void {
  if (!navigator.onLine) {
    throw new Error("No internet connection");
  }
}

function displayTitle(title: string | undefined): string {
  return title?.trim() ? title : "(untitled)";
}

async function listDeletionsIfNeeded(
  localIds: string[],
  liveIds: string[],
  list: () => Promise<RemoteDeletionMeta[]>
): Promise<RemoteDeletionMeta[]> {
  const live = new Set(liveIds);
  return localIds.some((id) => !live.has(id)) ? list() : [];
}

async function decryptSnapshot<T>(data: Uint8Array, passphrase: string): Promise<T> {
  const decrypted = await decryptBufferToText(data, passphrase);
  try {
    return await parseJsonAsync<T>(decrypted);
  } catch {
    throw new Error("Synced payload is invalid or corrupted");
  }
}

async function changedDuringSync<TSnapshot>(
  ctx: EntitySyncContext,
  adapter: EntitySyncAdapter<TSnapshot>,
  entityId: string,
  title: string,
  localChecksum: string
): Promise<boolean> {
  await flushPendingEdits();
  if ((await adapter.currentChecksum(entityId)) === localChecksum) return false;
  ctx.emitLog({
    level: "warning",
    event: "skip",
    message: `${adapter.label} ${displayTitle(title)} changed during sync; it will sync next time`,
    entityType: adapter.entityType,
    entityId,
  });
  return true;
}

export async function pullEntity<TSnapshot>(
  adapter: EntitySyncAdapter<TSnapshot>,
  id: string,
  remote: RemoteItemMeta,
  ctx: EntitySyncContext,
  opts: { title?: string; remoteOnly: boolean; changedLocally?: () => Promise<boolean> }
): Promise<SyncAction> {
  await ctx.ensureBackup();
  if (!opts.remoteOnly) {
    await adapter.beforePull?.(id);
  }
  const pulled = await ctx.remote.pullBlob(adapter.entityType, id, remote.remoteId);
  if (!pulled) return "skipped";

  const snapshot = await decryptSnapshot<TSnapshot>(pulled.data, ctx.passphrase);
  if (await opts.changedLocally?.()) return "deferred";
  await adapter.applySnapshot(snapshot);
  const checksum = await adapter.currentChecksum(id);
  await setSyncBase(adapter.entityType, id, {
    localChecksum: checksum,
    remoteChecksum: remote.checksum,
  });
  ctx.emitLog({
    level: "success",
    event: "pull",
    message: `Pulled ${opts.remoteOnly ? "remote-only " : ""}${adapter.entityType} ${displayTitle(opts.title ?? adapter.titleOfSnapshot(snapshot))}`,
    entityType: adapter.entityType,
    entityId: id,
  });
  return "pulled";
}

interface RemoteDeletionContext<TSnapshot> {
  adapter: EntitySyncAdapter<TSnapshot>;
  entityId: string;
  title: string;
  localChecksum: string;
  localUpdatedAt: number;
  deletion: RemoteDeletionMeta;
}

async function removeDeletedElsewhere<TSnapshot>(
  ctx: EntitySyncContext,
  deletionCtx: RemoteDeletionContext<TSnapshot>
): Promise<ItemSyncResult> {
  const { adapter, entityId, title, localChecksum } = deletionCtx;
  await ctx.ensureBackup();
  if (await changedDuringSync(ctx, adapter, entityId, title, localChecksum)) {
    return { action: "deferred", diagnostic: { decision: "deferred" } };
  }
  await adapter.removeLocal(entityId);
  await clearSyncBase(adapter.entityType, entityId);
  ctx.emitLog({
    level: "success",
    event: "pull",
    message: `Removed ${adapter.entityType} ${displayTitle(title)}, deleted on another device`,
    entityType: adapter.entityType,
    entityId,
  });
  return { action: "pulled", diagnostic: { decision: "pull" } };
}

async function resolveRemoteDeletion<TSnapshot>(
  ctx: EntitySyncContext,
  deletionCtx: RemoteDeletionContext<TSnapshot>,
  revive: (remoteId: string) => Promise<ItemSyncResult>,
  canPushItem: boolean
): Promise<ItemSyncResult> {
  const { adapter, entityId, title, localChecksum, localUpdatedAt, deletion } = deletionCtx;
  const { label } = adapter;
  const { options } = ctx;
  const base = await getSyncBase(adapter.entityType, entityId);
  const editedHere = !base || base.localChecksum !== localChecksum;
  const finish = (result: ItemSyncResult): ItemSyncResult => ({ ...result, base });

  if (!editedHere || options.direction === "pull") {
    if (!canPull(options.direction)) {
      ctx.emitLog({
        level: "warning",
        event: "skip",
        message: `${label} ${displayTitle(title)} was deleted on another device; run a two-way or pull sync to review it`,
        entityType: adapter.entityType,
        entityId,
      });
      return finish({ action: "skipped", diagnostic: { decision: "review" } });
    }

    const reviewId = tombstoneId(adapter.entityType, entityId);
    if (!options.confirmedDeletionIds?.includes(reviewId)) {
      ctx.queueRemoteDeletionReview({
        id: reviewId,
        entityType: adapter.entityType,
        entityId,
        title,
        deletedAt: deletion.updatedAt,
        deletedRemotely: true,
        localUpdatedAt,
      });
      ctx.emitLog({
        level: "warning",
        event: "delete-pending",
        message: `Deleted on another device, needs confirmation: ${displayTitle(title)}`,
        entityType: adapter.entityType,
        entityId,
      });
      return finish({ action: "skipped", diagnostic: { decision: "review" } });
    }

    return finish(await removeDeletedElsewhere(ctx, deletionCtx));
  }

  if (!canPushItem) {
    ctx.emitLog({
      level: "warning",
      event: "skip",
      message: `${label} ${displayTitle(title)} was deleted on another device and cannot be uploaded from this device; removing the local copy`,
      entityType: adapter.entityType,
      entityId,
    });
    return finish(await removeDeletedElsewhere(ctx, deletionCtx));
  }

  ctx.emitLog({
    level: "warning",
    event: "conflict",
    message: `${label} ${displayTitle(title)} was deleted on another device but changed here`,
    entityType: adapter.entityType,
    entityId,
  });
  const choice = await ctx.onConflict({
    entityType: adapter.entityType,
    entityId,
    entityTitle: title,
    bookId: entityId,
    bookTitle: title,
    localUpdatedAt,
    remoteUpdatedAt: deletion.updatedAt,
    remoteDeleted: true,
  });

  if (choice === "cancel") {
    return finish({
      action: "cancelled",
      diagnostic: { decision: "cancelled", choice: "cancel" },
    });
  }
  if (choice === "skip") {
    ctx.emitLog({
      level: "warning",
      event: "skip",
      message: `${label} ${displayTitle(title)} was deleted on another device but changed here; run a manual sync to choose`,
      entityType: adapter.entityType,
      entityId,
    });
    return finish({
      action: "deferred",
      diagnostic: { decision: "deferred", choice: "skip" },
    });
  }
  if (choice === "push") {
    return finish(conflictChoiceDiagnostic(await revive(deletion.remoteId), "push"));
  }
  return finish(conflictChoiceDiagnostic(await removeDeletedElsewhere(ctx, deletionCtx), "pull"));
}

export interface BatchSeen {
  remotes: RemoteItemMeta[];
  deletions: RemoteDeletionMeta[];
}

export async function syncEntity<TSnapshot>(
  adapter: EntitySyncAdapter<TSnapshot>,
  id: string,
  ctx: EntitySyncContext,
  seen: BatchSeen,
  precomputedLocalUpdatedAt?: number
): Promise<SyncAction> {
  let itemLocalChecksum: string | undefined;
  let itemBase: SyncBase | null | undefined;
  let itemRemoteChecksum: string | undefined;

  const run = async (): Promise<ItemSyncResult> => {
    assertOnline();
    const { options, onConflict } = ctx;

    const snapshot = await adapter.snapshotChecksums(id);
    const json = snapshot.json;
    const localChecksum = snapshot.checksum;
    itemLocalChecksum = localChecksum;
    const title = await adapter.getTitle(id);
    const canPushItem = adapter.canPush ? await adapter.canPush(id) : true;
    const localUpdatedAt = precomputedLocalUpdatedAt ?? (await adapter.getLocalUpdatedAt(id));

    const remote = seen.remotes.find((r) => r.entityId === id);
    itemRemoteChecksum = remote?.checksum;

    function logPushRefused(): void {
      ctx.emitLog({
        level: "warning",
        event: "skip",
        message: `Skipped ${adapter.entityType} ${displayTitle(title)}: it uses a newer format than this device understands and will not be uploaded`,
        entityType: adapter.entityType,
        entityId: id,
      });
    }

    const push = async (remoteId?: string): Promise<ItemSyncResult> => {
      if (!canPushItem) {
        logPushRefused();
        return { action: "skipped", diagnostic: { decision: "deferred" } };
      }
      await adapter.beforePush?.(id, json);
      const encrypted = await encryptToBuffer(json, ctx.passphrase);
      const blob = new Blob([encrypted]);
      try {
        await ctx.remote.pushBlob(adapter.entityType, id, blob, localChecksum, remoteId);
      } catch (error) {
        if (isContentSizeLimitError(error)) {
          ctx.emitLog({
            level: "error",
            event: "error",
            message: `${adapter.label} "${displayTitle(title)}" exceeds the sync server's 50 MB limit and was not uploaded`,
            entityType: adapter.entityType,
            entityId: id,
          });
          return { action: "skipped", diagnostic: errorDiagnostic(error) };
        }
        throw error;
      }
      await setSyncBase(adapter.entityType, id, {
        localChecksum,
        remoteChecksum: localChecksum,
      });
      ctx.emitLog({
        level: "success",
        event: "push",
        message: `Pushed ${adapter.entityType} ${displayTitle(title)}`,
        entityType: adapter.entityType,
        entityId: id,
      });
      return { action: "pushed", diagnostic: { decision: "push" } };
    };

    const pull = async (remoteMeta: RemoteItemMeta): Promise<ItemSyncResult> => {
      const action = await pullEntity(adapter, id, remoteMeta, ctx, {
        title,
        remoteOnly: false,
        changedLocally:
          options.direction === "bidirectional"
            ? () => changedDuringSync(ctx, adapter, id, title, localChecksum)
            : undefined,
      });
      if (action === "deferred") return { action, diagnostic: { decision: "deferred" } };
      return action === "pulled"
        ? { action, diagnostic: { decision: "pull" } }
        : { action, diagnostic: { decision: "skipped" } };
    };

    if (!remote) {
      const deletion = seen.deletions.find((d) => d.entityId === id);
      if (deletion) {
        const result = await resolveRemoteDeletion(
          ctx,
          { adapter, entityId: id, title, localChecksum, localUpdatedAt, deletion },
          push,
          canPushItem
        );
        itemBase = result.base;
        return result;
      }
      if (!canPush(options.direction)) {
        ctx.emitLog({
          level: "info",
          event: "skip",
          message: `Skipped local-only ${adapter.entityType} ${displayTitle(title)} in pull-only sync`,
          entityType: adapter.entityType,
          entityId: id,
        });
        return { action: "skipped", diagnostic: { decision: "skipped" } };
      }
      return push();
    }

    const currentBase = await getSyncBase(adapter.entityType, id);
    itemBase = currentBase;

    if (
      !currentBase &&
      remote.checksum !== localChecksum &&
      remote.checksum === (await adapter.legacyRawChecksum(json))
    ) {
      await setSyncBase(adapter.entityType, id, {
        localChecksum,
        remoteChecksum: remote.checksum,
      });
      ctx.emitLog({
        level: "info",
        event: "skip",
        message: `Skipped unchanged ${adapter.entityType} ${displayTitle(title)}`,
        entityType: adapter.entityType,
        entityId: id,
      });
      return { action: "skipped", diagnostic: { decision: "skipped" } };
    }

    const decision = decideSyncAction({
      localChecksum,
      remoteChecksum: remote.checksum,
      base: currentBase,
      direction: options.direction,
      localUpdatedAt,
      remoteUpdatedAt: remote.updatedAt,
    });

    if (decision === "in-sync" || decision === "unchanged") {
      const healedBase =
        decision === "in-sync" &&
        (currentBase?.localChecksum !== localChecksum ||
          currentBase?.remoteChecksum !== remote.checksum);
      if (healedBase) {
        await setSyncBase(adapter.entityType, id, {
          localChecksum,
          remoteChecksum: remote.checksum,
        });
      }
      ctx.emitLog({
        level: "info",
        event: "skip",
        message: `Skipped unchanged ${adapter.entityType} ${displayTitle(title)}`,
        entityType: adapter.entityType,
        entityId: id,
      });
      return decision === "unchanged" || healedBase
        ? { action: "skipped", diagnostic: { decision: "skipped" } }
        : { action: "skipped" };
    }

    if (decision === "push") return push(remote.remoteId);

    if (decision === "pull") {
      return pull(remote);
    }

    if (!canPushItem) {
      logPushRefused();
      return pull(remote);
    }
    ctx.emitLog({
      level: "warning",
      event: "conflict",
      message: `${adapter.label} conflict: ${displayTitle(title)}`,
      entityType: adapter.entityType,
      entityId: id,
    });
    const choice = await onConflict({
      entityType: adapter.entityType,
      entityId: id,
      entityTitle: title,
      bookId: id,
      bookTitle: title,
      localUpdatedAt,
      remoteUpdatedAt: remote.updatedAt,
    });

    if (choice === "cancel") {
      return {
        action: "cancelled",
        diagnostic: { decision: "cancelled", choice: "cancel" },
      };
    }
    if (choice === "skip") {
      ctx.emitLog({
        level: "warning",
        event: "skip",
        message: `${adapter.label} ${displayTitle(title)} changed here and on another device; run a manual sync to choose`,
        entityType: adapter.entityType,
        entityId: id,
      });
      return {
        action: "deferred",
        diagnostic: { decision: "deferred", choice: "skip" },
      };
    }
    if (choice === "push") {
      return conflictChoiceDiagnostic(await push(remote.remoteId), "push");
    }
    return conflictChoiceDiagnostic(await pull(remote), "pull");
  };

  try {
    const result = await run();
    if (result.diagnostic !== undefined) {
      await recordItemDiagnostic(ctx.onItemDecision, {
        entityType: adapter.entityType,
        entityId: id,
        ...result.diagnostic,
        localChecksum: itemLocalChecksum,
        base: itemBase,
        remoteChecksum: itemRemoteChecksum,
      });
    }
    return result.action;
  } catch (error) {
    await recordItemDiagnostic(ctx.onItemDecision, {
      entityType: adapter.entityType,
      entityId: id,
      ...errorDiagnostic(error),
      localChecksum: itemLocalChecksum,
      base: itemBase,
      remoteChecksum: itemRemoteChecksum,
    });
    throw error;
  }
}

export async function syncEntityBatch<TSnapshot>(
  adapter: EntitySyncAdapter<TSnapshot>,
  ctx: EntitySyncContext,
  hooks?: {
    afterItem?: (id: string, action: SyncAction, seen: BatchSeen) => Promise<void>;
  }
): Promise<{ actions: SyncAction[]; cancelled: boolean }> {
  assertOnline();

  const localEntries = await adapter.listLocal();
  const localIds = new Set(localEntries.map((entry) => entry.id));

  const remotes = await ctx.remote.list(adapter.entityType);
  const deletions = await listDeletionsIfNeeded(
    localEntries.map((entry) => entry.id),
    remotes.map((r) => r.entityId),
    () => ctx.remote.listDeleted(adapter.entityType)
  );
  const seen: BatchSeen = { remotes, deletions };
  const actions: SyncAction[] = [];

  for (const entry of localEntries) {
    const action = await syncEntity(adapter, entry.id, ctx, seen, entry.updatedAt);
    await hooks?.afterItem?.(entry.id, action, seen);
    actions.push(action);
    if (action === "cancelled") {
      return { actions, cancelled: true };
    }
  }

  if (canPull(ctx.options.direction)) {
    for (const remote of remotes) {
      if (localIds.has(remote.entityId)) continue;
      const tombstone = await getTombstone(adapter.entityType, remote.entityId);
      if (tombstone) {
        if (tombstone.pushedAt == null) {
          ctx.emitLog({
            level: "warning",
            event: "skip",
            message: `Skipped tombstoned remote ${adapter.entityType} ${displayTitle(tombstone.title)}`,
            entityType: adapter.entityType,
            entityId: remote.entityId,
          });
          await recordItemDiagnostic(ctx.onItemDecision, {
            entityType: adapter.entityType,
            entityId: remote.entityId,
            decision: "skipped",
            remoteChecksum: remote.checksum,
          });
          actions.push("skipped");
          continue;
        }
        await deleteTombstone(adapter.entityType, remote.entityId);
      }

      let action: SyncAction;
      try {
        action = await pullEntity(adapter, remote.entityId, remote, ctx, {
          remoteOnly: true,
        });
      } catch (error) {
        await recordItemDiagnostic(ctx.onItemDecision, {
          entityType: adapter.entityType,
          entityId: remote.entityId,
          ...errorDiagnostic(error),
          remoteChecksum: remote.checksum,
        });
        throw error;
      }
      await recordItemDiagnostic(ctx.onItemDecision, {
        entityType: adapter.entityType,
        entityId: remote.entityId,
        decision: action === "pulled" ? "pull" : "skipped",
        remoteChecksum: remote.checksum,
      });
      if (action === "skipped") continue;
      await hooks?.afterItem?.(remote.entityId, action, seen);
      actions.push(action);
    }
  }

  return { actions, cancelled: false };
}

function toDeletionReviewItem(tombstone: {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  title: string;
  deletedAt: number;
}): SyncDeletionReviewItem {
  return {
    id: tombstone.id,
    entityType: tombstone.entityType,
    entityId: tombstone.entityId,
    title: tombstone.title,
    deletedAt: tombstone.deletedAt,
  };
}

export interface EntityDeletionHandler {
  deleteRemote(entityId: string): Promise<void>;
}

export type EntityDeletionRegistry = Partial<Record<SyncEntityType, EntityDeletionHandler>>;

export async function processPendingDeletions(
  registry: EntityDeletionRegistry,
  entityTypes: SyncEntityType[],
  options: SyncOptions,
  emitLog: EntitySyncContext["emitLog"],
  onItemDecision?: ItemDecisionListener
): Promise<{
  actions: SyncAction[];
  pendingDeletions: SyncDeletionReviewItem[];
}> {
  if (!canPush(options.direction) || entityTypes.length === 0) {
    return { actions: [], pendingDeletions: [] };
  }

  const tombstones = await listPendingTombstones(entityTypes);
  const confirmedIds = new Set(options.confirmedDeletionIds ?? []);
  const pendingDeletions: SyncDeletionReviewItem[] = [];
  const actions: SyncAction[] = [];

  for (const tombstone of tombstones) {
    const handler = registry[tombstone.entityType];
    if (!handler) {
      emitLog({
        level: "info",
        event: "skip",
        message: `Skipping deletion for ${tombstone.entityType} ${displayTitle(tombstone.title)}: no sync adapter`,
        entityType: tombstone.entityType,
        entityId: tombstone.entityId,
      });
      await recordItemDiagnostic(onItemDecision, {
        entityType: tombstone.entityType,
        entityId: tombstone.entityId,
        decision: "skipped",
      });
      continue;
    }

    const isConfirmed = tombstone.confirmedAt != null || confirmedIds.has(tombstone.id);
    if (!isConfirmed) {
      emitLog({
        level: "warning",
        event: "delete-pending",
        message: `Deletion needs confirmation: ${displayTitle(tombstone.title)}`,
        entityType: tombstone.entityType,
        entityId: tombstone.entityId,
      });
      pendingDeletions.push(toDeletionReviewItem(tombstone));
      await recordItemDiagnostic(onItemDecision, {
        entityType: tombstone.entityType,
        entityId: tombstone.entityId,
        decision: "review",
      });
      continue;
    }

    try {
      await handler.deleteRemote(tombstone.entityId);
      await markTombstonePushed(tombstone.entityType, tombstone.entityId);
      await clearSyncBase(tombstone.entityType, tombstone.entityId);
    } catch (error) {
      await recordItemDiagnostic(onItemDecision, {
        entityType: tombstone.entityType,
        entityId: tombstone.entityId,
        ...errorDiagnostic(error),
      });
      throw error;
    }
    emitLog({
      level: "success",
      event: "delete-pushed",
      message: `Deleted remote ${tombstone.entityType}: ${displayTitle(tombstone.title)}`,
      entityType: tombstone.entityType,
      entityId: tombstone.entityId,
    });
    actions.push("pushed");
    await recordItemDiagnostic(onItemDecision, {
      entityType: tombstone.entityType,
      entityId: tombstone.entityId,
      decision: "push",
    });
  }

  return { actions, pendingDeletions };
}
