import type {
  EntityRemote,
  EntityRemoteKind,
  RemoteBlob,
  RemoteItemMeta,
  RemoteItemState,
} from "@/features/sync/remote-port";
import type { RemoteDeletionMeta } from "@/features/sync/types";

interface StoredObject {
  remoteId: string;
  entityId: string;
  data: Uint8Array;
  checksum: string;
  updatedAt: number;
  deleted: boolean;
}

export class InMemoryRemote implements EntityRemote {
  private objects = new Map<string, StoredObject>();
  private clock: number;
  readonly pushed: Array<{ kind: EntityRemoteKind; entityId: string; remoteId?: string }> = [];
  readonly pulled: Array<{ kind: EntityRemoteKind; entityId: string; remoteId?: string }> = [];
  readonly deleted: Array<{ kind: EntityRemoteKind; entityId: string }> = [];

  constructor(startClock = 1000) {
    this.clock = startClock;
  }

  private key(kind: EntityRemoteKind, entityId: string): string {
    return `${kind}:${entityId}`;
  }

  private tick(): number {
    this.clock += 1;
    return this.clock;
  }

  seedLive(
    kind: EntityRemoteKind,
    entityId: string,
    data: Uint8Array,
    checksum: string,
    updatedAt?: number
  ): void {
    this.objects.set(this.key(kind, entityId), {
      remoteId: `remote-${kind}-${entityId}`,
      entityId,
      data,
      checksum,
      updatedAt: updatedAt ?? this.tick(),
      deleted: false,
    });
  }

  seedDeleted(kind: EntityRemoteKind, entityId: string, updatedAt?: number): void {
    this.objects.set(this.key(kind, entityId), {
      remoteId: `remote-${kind}-${entityId}`,
      entityId,
      data: new Uint8Array(),
      checksum: "",
      updatedAt: updatedAt ?? this.tick(),
      deleted: true,
    });
  }

  getObject(kind: EntityRemoteKind, entityId: string): StoredObject | undefined {
    return this.objects.get(this.key(kind, entityId));
  }

  async find(kind: EntityRemoteKind, entityId: string): Promise<RemoteItemState> {
    return {
      remotes: (await this.list(kind)).filter((row) => row.entityId === entityId),
      deletions: (await this.listDeleted(kind)).filter((row) => row.entityId === entityId),
    };
  }

  async list(kind: EntityRemoteKind): Promise<RemoteItemMeta[]> {
    const out: RemoteItemMeta[] = [];
    for (const [key, row] of this.objects) {
      if (!key.startsWith(`${kind}:`) || row.deleted) continue;
      out.push({
        remoteId: row.remoteId,
        entityId: row.entityId,
        checksum: row.checksum,
        updatedAt: row.updatedAt,
      });
    }
    return out;
  }

  async listDeleted(kind: EntityRemoteKind): Promise<RemoteDeletionMeta[]> {
    const out: RemoteDeletionMeta[] = [];
    for (const [key, row] of this.objects) {
      if (!key.startsWith(`${kind}:`) || !row.deleted) continue;
      out.push({ remoteId: row.remoteId, entityId: row.entityId, updatedAt: row.updatedAt });
    }
    return out;
  }

  async pullBlob(
    kind: EntityRemoteKind,
    entityId: string,
    remoteId?: string
  ): Promise<RemoteBlob | null> {
    this.pulled.push({ kind, entityId, remoteId });
    const row = this.objects.get(this.key(kind, entityId));
    if (!row || row.deleted) return null;
    return { data: row.data, checksum: remoteId ? "" : row.checksum };
  }

  async pushBlob(
    kind: EntityRemoteKind,
    entityId: string,
    data: Blob,
    checksum: string,
    remoteId?: string
  ): Promise<void> {
    this.pushed.push({ kind, entityId, remoteId });
    const buffer = new Uint8Array(await data.arrayBuffer());
    const existing = this.objects.get(this.key(kind, entityId));
    this.objects.set(this.key(kind, entityId), {
      remoteId: existing?.remoteId ?? `remote-${kind}-${entityId}`,
      entityId,
      data: buffer,
      checksum,
      updatedAt: this.tick(),
      deleted: false,
    });
  }

  async deleteRemote(kind: EntityRemoteKind, entityId: string): Promise<void> {
    this.deleted.push({ kind, entityId });
    const existing = this.objects.get(this.key(kind, entityId));
    this.objects.set(this.key(kind, entityId), {
      remoteId: existing?.remoteId ?? `remote-${kind}-${entityId}`,
      entityId,
      data: existing?.data ?? new Uint8Array(),
      checksum: existing?.checksum ?? "",
      updatedAt: this.tick(),
      deleted: true,
    });
  }
}
