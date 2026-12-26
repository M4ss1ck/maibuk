import { Blob as NodeBlob } from "node:buffer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EntitySyncContext } from "@/features/sync/entity-sync";
import type { SyncDeletionReviewItem, SyncLogEntry, SyncOptions } from "@/features/sync/types";
import type { DatabaseAdapter } from "@/lib/platform/types";
import { createTestDatabase } from "../../../support/db-test-context";
import { InMemoryRemote } from "../../../support/in-memory-remote";
import { MemoryMediaFiles } from "../../../support/memory-media-files";

const mocks = vi.hoisted(() => ({ getDatabase: vi.fn(), createMediaFiles: vi.fn() }));
vi.mock("@/lib/db", () => ({ getDatabase: mocks.getDatabase }));
vi.mock("@/lib/platform", async (original) => ({
  ...(await original<object>()),
  createMediaFiles: mocks.createMediaFiles,
}));

const { syncPresentations, MEDIA_GRACE_SECONDS } = await import("@/features/sync/media-sync");
const { presentationAdapter } = await import("@/features/sync/sync-engine");
const { processPendingDeletions } = await import("@/features/sync/entity-sync");
const media = await import("@/features/media-files/media-files");
const write = await import("@/features/presentations/write");
const { createPresentationDoc, createSlide } = await import("@/features/presentations/slides");
const { getSyncBase } = await import("@/features/sync/sync-state");
const { listPendingTombstones } = await import("@/features/sync/tombstones");
const { isEntityChange, onChange, resetChangeFeedForTests } = await import(
  "@/features/sync/change-feed"
);
const { decryptBufferToBytes } = await import("@/features/sync/sync-codec");

const PASS = "test-passphrase";
const VIDEO = "aaaaaaaa-1111-4111-8111-111111111111";
const POSTER = "bbbbbbbb-2222-4222-8222-222222222222";
const blob = (text: string, type = "video/mp4") => new NodeBlob([text], { type }) as Blob;

interface Device {
  db: DatabaseAdapter;
  files: MemoryMediaFiles;
}

async function createDevice(): Promise<Device> {
  return { db: await createTestDatabase(), files: new MemoryMediaFiles() };
}

function use(device: Device): void {
  mocks.getDatabase.mockResolvedValue(device.db);
  mocks.createMediaFiles.mockResolvedValue(device.files);
  media.resetMediaFilesForTests();
}

function makeCtx(remote: InMemoryRemote, options: Partial<SyncOptions> = {}) {
  const logs: SyncLogEntry[] = [];
  const reviews: SyncDeletionReviewItem[] = [];
  const onConflict = vi.fn<EntitySyncContext["onConflict"]>().mockResolvedValue("skip");
  const ctx: EntitySyncContext = {
    passphrase: PASS,
    onConflict,
    options: { scope: "all", direction: "bidirectional", confirmedDeletionIds: [], ...options },
    remote,
    ensureBackup: vi.fn().mockResolvedValue(undefined),
    emitLog: (entry) => void logs.push({ id: String(logs.length), timestamp: 0, ...entry }),
    queueRemoteDeletionReview: (item) => void reviews.push(item),
  };
  return { ctx, logs, reviews, onConflict };
}

const sync = (remote: InMemoryRemote, options?: Partial<SyncOptions>) => {
  const made = makeCtx(remote, options);
  return syncPresentations(presentationAdapter, made.ctx).then((batch) => ({ ...made, batch }));
};

const newDoc = () =>
  createPresentationDoc("paper", "16:9", [
    createSlide("title", "paper", "16:9", { newLabel: "Label" } as never, { title: "Hi" }),
  ]);
const insert = (title = "Talk") => write.insertPresentation({ title, bookId: null, doc: newDoc() });

async function referTo(id: string, ...ids: string[]): Promise<void> {
  const db = await mocks.getDatabase();
  const [row] = await db.select("SELECT doc FROM presentations WHERE id = ?", [id]);
  await db.execute("UPDATE presentations SET doc = ? WHERE id = ?", [
    JSON.stringify({ ...JSON.parse(row.doc), uses: ids }),
    id,
  ]);
}

const titles = async () =>
  (await (await mocks.getDatabase()).select("SELECT title FROM presentations ORDER BY title")).map(
    (row: { title: string }) => row.title
  );

const pushedMedia = (remote: InMemoryRemote) =>
  remote.pushed.filter(({ kind }) => kind === "media").map(({ entityId }) => entityId);

let here: Device;
let there: Device;
let remote: InMemoryRemote;

beforeEach(async () => {
  vi.stubGlobal("navigator", { onLine: true });
  resetChangeFeedForTests();
  here = await createDevice();
  there = await createDevice();
  remote = new InMemoryRemote();
  use(here);
});

describe("Presentation sync", () => {
  it("does not push a Presentation whose media could not be uploaded", async () => {
    const id = await insert();
    await media.saveMediaFile(VIDEO, blob("movie"));
    await referTo(id, VIDEO);
    const push = remote.pushBlob.bind(remote);
    remote.pushBlob = async (kind, ...rest) => {
      if (kind === "media") throw new Error("connection lost");
      return push(kind, ...rest);
    };

    await expect(sync(remote)).rejects.toThrow("connection lost");
    expect(remote.getObject("presentation", id)).toBeUndefined();
    expect(await getSyncBase("presentation", id)).toBeNull();
  });

  it("keeps a pulled Presentation when a Media File is damaged, and tries again next time", async () => {
    const id = await insert();
    await media.saveMediaFile(VIDEO, blob("movie"));
    await media.saveMediaFile(POSTER, blob("poster", "image/png"));
    await referTo(id, VIDEO, POSTER);
    await sync(remote);
    const good = remote.getObject("media", VIDEO)?.data as Uint8Array;
    remote.seedLive("media", VIDEO, good.slice(0, good.length - 3), VIDEO);

    use(there);
    const { logs } = await sync(remote);
    expect(await titles()).toEqual(["Talk"]);
    expect([...there.files.files.keys()]).toEqual([POSTER]);
    expect(logs.filter(({ level }) => level === "error")).toHaveLength(1);

    remote.seedLive("media", VIDEO, good, VIDEO);
    await sync(remote);
    expect(await there.files.files.get(VIDEO)?.text()).toBe("movie");
    expect(there.files.files.get(VIDEO)?.type).toBe("video/mp4");
  });

  it("keeps a Media File over the server's limit here, says so, and pushes the rest", async () => {
    const id = await insert();
    const big = blob("x");
    Object.defineProperty(big, "size", { value: media.MAX_SYNCED_MEDIA_BYTES + 1 });
    await media.saveMediaFile(VIDEO, big);
    await referTo(id, VIDEO);
    const { logs, batch } = await sync(remote);
    expect(batch.actions).toEqual(["pushed"]);
    expect(pushedMedia(remote)).toEqual([]);
    expect(logs.some(({ level, message }) => level === "warning" && /50 MB/.test(message))).toBe(
      true
    );
    expect(await media.readMediaFile(VIDEO)).not.toBeNull();
  });

  it("uploads a Media File once, whatever changes in the text", async () => {
    const id = await insert();
    await media.saveMediaFile(VIDEO, blob("movie"));
    await referTo(id, VIDEO);
    await sync(remote);
    await write.updatePresentationRow(id, { title: "Renamed" });
    const { batch } = await sync(remote);
    expect(batch.actions).toEqual(["pushed"]);
    expect(pushedMedia(remote)).toEqual([VIDEO]);
    expect(remote.pushed[0]).toMatchObject({ kind: "media" });
  });

  it("uploads again what the server lost", async () => {
    const id = await insert();
    await media.saveMediaFile(VIDEO, blob("movie"));
    await referTo(id, VIDEO);
    await sync(remote);
    remote.seedDeleted("media", VIDEO);
    const { batch } = await sync(remote);
    expect(batch.actions).toEqual(["skipped"]);
    expect(remote.getObject("media", VIDEO)?.deleted).toBe(false);
    expect(remote.pushed.at(-1)?.remoteId).toBe(`remote-media-${VIDEO}`);
  });

  it("shows the server no name, type or fingerprint of a Media File", async () => {
    const id = await insert();
    await media.saveMediaFile(VIDEO, blob("movie"));
    await referTo(id, VIDEO);
    await sync(remote);
    const stored = remote.getObject("media", VIDEO);
    expect(stored?.checksum).toBe(VIDEO);
    const visible = new TextDecoder("latin1").decode(stored?.data);
    expect(visible).not.toContain("video/mp4");
    expect(visible).not.toContain("movie");
    const plain = await decryptBufferToBytes(stored?.data as Uint8Array, PASS);
    expect(new TextDecoder().decode(plain)).toContain("video/mp4movie");
  });

  it("asks when both devices changed it, and takes the side the author picks", async () => {
    const id = await insert();
    await sync(remote);
    use(there);
    await sync(remote);
    await write.updatePresentationRow(id, { title: "There" });
    await sync(remote);
    use(here);
    await write.updatePresentationRow(id, { title: "Here" });

    const skipped = await sync(remote);
    expect(skipped.onConflict).toHaveBeenCalledWith(
      expect.objectContaining({ entityType: "presentation", entityTitle: "Here" })
    );
    expect(skipped.batch.actions).toEqual(["deferred"]);
    expect(await titles()).toEqual(["Here"]);

    const { ctx, onConflict } = makeCtx(remote);
    onConflict.mockResolvedValue("pull");
    await syncPresentations(presentationAdapter, ctx);
    expect(await titles()).toEqual(["There"]);
  });

  it("asks instead of overwriting when an edit is saved over a Presentation that just arrived", async () => {
    const id = await insert();
    await sync(remote);
    use(there);
    await sync(remote);
    const opened = await write.readPresentation(id);
    if (!opened) throw new Error("missing");

    use(here);
    const [theirs] = await here.db.select<{ doc: string }[]>("SELECT doc FROM presentations");
    const longer = JSON.parse(theirs.doc);
    longer.slides.push({ ...longer.slides[0], id: "added" });
    await write.savePresentationDoc(id, longer);
    await sync(remote);
    use(there);
    await sync(remote, { direction: "pull" });

    const late = { ...opened.doc, slides: [{ ...opened.doc.slides[0], notes: "late" }] };
    await write.savePresentationEdit(id, late, opened.stored, (title) => title);

    const { onConflict } = await sync(remote);
    expect(onConflict).toHaveBeenCalledOnce();
    use(here);
    await sync(remote);
    expect((await write.readPresentation(id))?.doc.slides).toHaveLength(2);
  });

  it("carries a deletion only after a review on each device", async () => {
    const id = await insert();
    await sync(remote);
    use(there);
    await sync(remote);
    use(here);
    await write.deletePresentationRow(id);
    const [tombstone] = await listPendingTombstones(["presentation"]);
    expect(tombstone).toMatchObject({ entityId: id, title: "Talk" });
    const registry = {
      presentation: { deleteRemote: (key: string) => remote.deleteRemote("presentation", key) },
    };
    const first = makeCtx(remote);
    const pending = await processPendingDeletions(
      registry,
      ["presentation"],
      first.ctx.options,
      first.ctx.emitLog
    );
    expect(pending.pendingDeletions).toHaveLength(1);
    expect(remote.deleted).toEqual([]);
    await sync(remote);
    expect(await titles()).toEqual([]);
    await processPendingDeletions(
      registry,
      ["presentation"],
      { ...first.ctx.options, confirmedDeletionIds: [tombstone.id] },
      first.ctx.emitLog
    );

    use(there);
    const { reviews } = await sync(remote);
    expect(reviews).toHaveLength(1);
    expect(await titles()).toEqual(["Talk"]);
    await sync(remote, { confirmedDeletionIds: [reviews[0].id] });
    expect(await titles()).toEqual([]);
  });

  it("never pushes a Presentation from a newer app, and does not damage it on arrival", async () => {
    const id = await insert();
    const [row] = await here.db.select<{ doc: string }[]>("SELECT doc FROM presentations");
    const newer = { ...JSON.parse(row.doc), schemaVersion: 99, future: { keep: true } };
    await here.db.execute("UPDATE presentations SET doc = ?", [JSON.stringify(newer)]);
    expect((await sync(remote)).batch.actions).toEqual(["skipped"]);
    expect(remote.pushed).toEqual([]);

    const real = presentationAdapter.canPush;
    presentationAdapter.canPush = async () => true;
    await sync(remote);
    presentationAdapter.canPush = real;
    use(there);
    await sync(remote);
    const [arrived] = await there.db.select<{ id: string; doc: string }[]>(
      "SELECT id, doc FROM presentations"
    );
    expect(arrived.id).toBe(id);
    expect(JSON.parse(arrived.doc)).toEqual(newer);
  });

  it("does not send pins or dates as a change", async () => {
    const id = await insert();
    await sync(remote);
    await write.updatePresentationRow(id, { pinned: true });
    expect((await sync(remote)).batch.actions).toEqual(["skipped"]);
  });

  it("announces local writes to Auto Sync and arrivals to the views", async () => {
    const seen: string[] = [];
    onChange((signal) => {
      if (isEntityChange(signal)) seen.push(`${signal.entity}:${signal.origin}`);
    });
    const id = await insert();
    await write.savePresentationDoc(id, newDoc());
    await write.updatePresentationRow(id, { title: "New" });
    await media.saveMediaFile(VIDEO, blob("movie"));
    await referTo(id, VIDEO);
    await sync(remote);
    expect(new Set(seen)).toEqual(new Set(["presentation:local"]));
    seen.length = 0;
    use(there);
    await sync(remote);
    expect(seen).toEqual(["presentation:remote", "presentation:remote"]);
  });
});

describe("server copies of unused Media Files", () => {
  const old = MEDIA_GRACE_SECONDS + 10;

  async function syncedWithOrphan(age = old): Promise<string> {
    const id = await insert();
    await media.saveMediaFile(VIDEO, blob("movie"));
    await referTo(id, VIDEO);
    await sync(remote);
    const now = Math.floor(Date.now() / 1000);
    const copy = remote.getObject("media", VIDEO)?.data as Uint8Array;
    remote.seedLive("media", POSTER, copy, POSTER, now - age);
    remote.seedLive("media", VIDEO, copy, VIDEO, now - age);
    return id;
  }

  it("goes after a complete two-way sync, and used ones stay", async () => {
    await syncedWithOrphan();
    await sync(remote);
    expect(remote.deleted).toEqual([{ kind: "media", entityId: POSTER }]);
  });

  it("stays while it is recent, because another device may still push what uses it", async () => {
    await syncedWithOrphan(60);
    await sync(remote);
    expect(remote.deleted).toEqual([]);
  });

  it.each(["push", "pull"] as const)("stays after a %s-only sync", async (direction) => {
    await syncedWithOrphan();
    await sync(remote, { direction });
    expect(remote.deleted).toEqual([]);
  });

  it("stays while a Presentation on the server is not the one held here", async () => {
    const id = await syncedWithOrphan();
    const stored = remote.getObject("presentation", id);
    await write.updatePresentationRow(id, { title: "Here" });
    remote.seedLive("presentation", id, stored?.data as Uint8Array, "changed-elsewhere");
    const { batch } = await sync(remote);
    expect(batch.actions).toEqual(["deferred"]);
    expect(remote.deleted).toEqual([]);
  });
});
