import {
  MAX_SYNCED_MEDIA_BYTES,
  mediaFileSize,
  readMediaFile,
  saveMediaFile,
} from "@/features/media-files/media-files";
import { mediaFilesInPresentations } from "@/features/media-files/refs";
import { readPresentationRow } from "@/features/presentations/write";
import { emitChange } from "@/features/sync/change-feed";
import { isContentSizeLimitError, isKeyUniqueConstraintError } from "@/features/sync/client";
import {
  type BatchSeen,
  canPull,
  canPush,
  type EntitySyncAdapter,
  type EntitySyncContext,
  syncEntityBatch,
} from "@/features/sync/entity-sync";
import { decryptBufferToBytes, encryptBytesToBuffer } from "@/features/sync/sync-codec";
import { getSyncBase } from "@/features/sync/sync-state";
import type { PresentationSnapshot, SyncAction } from "@/features/sync/types";
import { mediaFileIdsIn } from "@/lib/media-file-id";

export const MEDIA_GRACE_SECONDS = 24 * 60 * 60;

interface ServerMedia {
  live: Map<string, { remoteId: string; updatedAt: number }>;
  deleted: Map<string, string>;
}

async function packMediaFile(file: Blob): Promise<Uint8Array<ArrayBuffer>> {
  const type = new TextEncoder().encode(file.type).slice(0, 255);
  const packed = new Uint8Array(1 + type.length + file.size);
  packed[0] = type.length;
  packed.set(type, 1);
  packed.set(new Uint8Array(await file.arrayBuffer()), 1 + type.length);
  return packed;
}

function unpackMediaFile(packed: Uint8Array<ArrayBuffer>): Blob {
  const start = 1 + packed[0];
  const type = new TextDecoder().decode(packed.subarray(1, start));
  return new Blob([packed.subarray(start)], { type });
}

async function listServerMedia({ remote }: EntitySyncContext): Promise<ServerMedia> {
  const [live, deleted] = await Promise.all([remote.list("media"), remote.listDeleted("media")]);
  return {
    live: new Map(live.map((row) => [row.entityId, row])),
    deleted: new Map(deleted.map((row) => [row.entityId, row.remoteId])),
  };
}

export async function syncPresentations(
  adapter: EntitySyncAdapter<PresentationSnapshot>,
  ctx: EntitySyncContext
): Promise<{ actions: SyncAction[]; cancelled: boolean }> {
  const pushes = canPush(ctx.options.direction);
  const pulls = canPull(ctx.options.direction);
  let listing: Promise<ServerMedia> | null = null;
  const serverMedia = () => {
    listing ??= listServerMedia(ctx);
    return listing;
  };
  const reported = new Set<string>();

  function report(presentationId: string, level: "warning" | "error", message: string): void {
    if (reported.has(message)) return;
    reported.add(message);
    ctx.emitLog({
      level,
      event: level === "error" ? "error" : "skip",
      message,
      entityType: "presentation",
      entityId: presentationId,
    });
  }

  async function upload(presentationId: string, doc: string): Promise<void> {
    for (const id of mediaFileIdsIn(doc)) {
      const size = await mediaFileSize(id);
      if (size === null) continue;
      const server = await serverMedia();
      if (server.live.has(id)) continue;
      const tooLarge = `A media file of ${Math.ceil(size / 1024 / 1024)} MB is over the sync server's 50 MB limit and stays on this device`;
      if (size > MAX_SYNCED_MEDIA_BYTES) {
        report(presentationId, "warning", tooLarge);
        continue;
      }
      const file = await readMediaFile(id);
      if (!file) continue;
      const content = new Blob([
        await encryptBytesToBuffer(await packMediaFile(file), ctx.passphrase),
      ]);
      try {
        await ctx.remote.pushBlob("media", id, content, id, server.deleted.get(id));
      } catch (error) {
        if (isContentSizeLimitError(error)) {
          report(presentationId, "warning", tooLarge);
          continue;
        }
        if (!isKeyUniqueConstraintError(error)) throw error;
      }
      server.live.set(id, { remoteId: "", updatedAt: Math.floor(Date.now() / 1000) });
    }
  }

  async function download(presentationId: string, doc: string): Promise<void> {
    let arrived = false;
    for (const id of mediaFileIdsIn(doc)) {
      if ((await mediaFileSize(id)) !== null) continue;
      const row = (await serverMedia()).live.get(id);
      if (!row) continue;
      try {
        const pulled = await ctx.remote.pullBlob("media", id, row.remoteId || undefined);
        if (!pulled) throw new Error("the server did not send it");
        const packed = await decryptBufferToBytes(pulled.data, ctx.passphrase);
        await saveMediaFile(id, unpackMediaFile(packed));
        arrived = true;
      } catch (error) {
        report(
          presentationId,
          "error",
          `A media file could not be downloaded; the next sync tries again (${error instanceof Error ? error.message : String(error)})`
        );
      }
    }
    if (!arrived) return;
    await emitChange({
      entity: "presentation",
      id: presentationId,
      origin: "remote",
      kind: "metadata",
    });
  }

  async function afterItem(id: string, action: SyncAction, seen: BatchSeen): Promise<void> {
    if (action === "cancelled") return;
    const row = await readPresentationRow(id);
    if (!row) return;
    const onServer = seen.remotes.some((remote) => remote.entityId === id);
    if (pushes && onServer && action !== "deferred") await upload(id, row.doc);
    if (pulls) await download(id, row.doc);
  }

  async function matchesServer(): Promise<boolean> {
    for (const remote of await ctx.remote.list("presentation")) {
      const base = await getSyncBase("presentation", remote.entityId);
      if (base?.remoteChecksum !== remote.checksum) return false;
      if ((await readPresentationRow(remote.entityId)) === null) return false;
      if ((await adapter.currentChecksum(remote.entityId)) !== base.localChecksum) return false;
    }
    return true;
  }

  async function removeUnusedFromServer(): Promise<void> {
    const oldest = Math.floor(Date.now() / 1000) - MEDIA_GRACE_SECONDS;
    const { live } = await serverMedia();
    const candidates = [...live].filter(([, row]) => row.updatedAt < oldest).map(([id]) => id);
    if (candidates.length === 0) return;
    if (!(await matchesServer())) return;
    const used = await mediaFilesInPresentations();
    for (const id of candidates) if (!used.has(id)) await ctx.remote.deleteRemote("media", id);
  }

  const batch = await syncEntityBatch(
    { ...adapter, beforePush: (id, json) => upload(id, json) },
    ctx,
    { afterItem }
  );
  if (pushes && pulls && !batch.cancelled && !batch.actions.includes("deferred")) {
    await removeUnusedFromServer();
  }
  return batch;
}
