import {
  deleteRemoteBook,
  deleteRemoteCanvas,
  deleteRemoteNote,
  listDeletedObjects,
  listObjects,
  listObjectsByKey,
  listRemoteBooks,
  listRemoteCanvases,
  listRemoteDeletedBooks,
  listRemoteDeletedCanvases,
  listRemoteDeletedNotes,
  listRemoteNotes,
  pullBookBlob,
  pullCanvasBlob,
  pullNoteBlob,
  pullObjectContent,
  pushBookBlob,
  pushCanvasBlob,
  pushNoteBlob,
  pushObject,
  softDeleteObject,
} from "@/features/sync/client";
import type { RemoteDeletionMeta, SyncEntityType } from "@/features/sync/types";

export type EntityRemoteKind = SyncEntityType | "media";

export interface RemoteItemMeta {
  remoteId: string;
  entityId: string;
  checksum: string;
  updatedAt: number;
}

export interface RemoteBlob {
  data: Uint8Array;
  checksum: string;
}

export interface RemoteItemState {
  remotes: RemoteItemMeta[];
  deletions: RemoteDeletionMeta[];
}

export interface EntityRemote {
  find(kind: EntityRemoteKind, entityId: string): Promise<RemoteItemState>;
  list(kind: EntityRemoteKind): Promise<RemoteItemMeta[]>;
  listDeleted(kind: EntityRemoteKind): Promise<RemoteDeletionMeta[]>;
  pullBlob(kind: EntityRemoteKind, entityId: string, remoteId?: string): Promise<RemoteBlob | null>;
  pushBlob(
    kind: EntityRemoteKind,
    entityId: string,
    data: Blob,
    checksum: string,
    remoteId?: string
  ): Promise<void>;
  deleteRemote(kind: EntityRemoteKind, entityId: string): Promise<void>;
}

function toItemMeta(
  row: { remoteId: string; checksum: string; updatedAt: number },
  entityId: string
): RemoteItemMeta {
  return {
    remoteId: row.remoteId,
    entityId,
    checksum: row.checksum,
    updatedAt: row.updatedAt,
  };
}

export const pocketBaseRemote: EntityRemote = {
  async find(kind, entityId) {
    const rows = await listObjectsByKey(kind, entityId);
    return {
      remotes: rows.filter((row) => !row.deleted).map((row) => toItemMeta(row, entityId)),
      deletions: rows
        .filter((row) => row.deleted)
        .map((row) => ({ remoteId: row.remoteId, entityId, updatedAt: row.updatedAt })),
    };
  },

  async list(kind) {
    if (kind === "book") {
      return (await listRemoteBooks()).map((row) => toItemMeta(row, row.bookId));
    }
    if (kind === "note") {
      return (await listRemoteNotes()).map((row) => toItemMeta(row, row.noteId));
    }
    if (kind === "canvas") {
      return (await listRemoteCanvases()).map((row) => toItemMeta(row, row.canvasId));
    }
    return (await listObjects(kind)).map((row) => toItemMeta(row, row.key));
  },

  async listDeleted(kind) {
    if (kind === "book") return listRemoteDeletedBooks();
    if (kind === "note") return listRemoteDeletedNotes();
    if (kind === "canvas") return listRemoteDeletedCanvases();
    return (await listDeletedObjects(kind)).map((row) => ({
      remoteId: row.remoteId,
      entityId: row.key,
      updatedAt: row.updatedAt,
    }));
  },

  async pullBlob(kind, entityId, remoteId) {
    if (kind === "presentation" || kind === "media") {
      const row = remoteId ?? (await this.find(kind, entityId)).remotes[0]?.remoteId;
      const data = row ? await pullObjectContent(row) : null;
      return data ? { data, checksum: "" } : null;
    }
    const pulled =
      kind === "book"
        ? await pullBookBlob(entityId, remoteId)
        : kind === "note"
          ? await pullNoteBlob(entityId, remoteId)
          : await pullCanvasBlob(entityId, remoteId);
    return pulled ? { data: pulled.data, checksum: pulled.checksum } : null;
  },

  async pushBlob(kind, entityId, data, checksum, remoteId) {
    if (kind === "presentation" || kind === "media") {
      await pushObject({ kind, key: entityId, checksum, content: data, remoteId });
    } else if (kind === "book") {
      if (remoteId === undefined) {
        await pushBookBlob(entityId, data, checksum);
      } else {
        await pushBookBlob(entityId, data, checksum, remoteId);
      }
    } else if (kind === "note") {
      if (remoteId === undefined) {
        await pushNoteBlob(entityId, data, checksum);
      } else {
        await pushNoteBlob(entityId, data, checksum, remoteId);
      }
    } else {
      if (remoteId === undefined) {
        await pushCanvasBlob(entityId, data, checksum);
      } else {
        await pushCanvasBlob(entityId, data, checksum, remoteId);
      }
    }
  },

  async deleteRemote(kind, entityId) {
    if (kind === "book") {
      await deleteRemoteBook(entityId);
    } else if (kind === "note") {
      await deleteRemoteNote(entityId);
    } else if (kind === "canvas") {
      await deleteRemoteCanvas(entityId);
    } else {
      await softDeleteObject(kind, entityId);
    }
  },
};
