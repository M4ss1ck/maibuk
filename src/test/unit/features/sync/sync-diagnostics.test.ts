// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from "vitest";
import type { DatabaseAdapter } from "@/lib/platform/types";
import type { SyncDeletionReviewItem, SyncOptions } from "@/features/sync/types";
import type { EntitySyncContext } from "@/features/sync/entity-sync";
import type { SyncItemDiagnosticEvent } from "@/features/diagnostics";
import { createTestDatabase } from "../../../support/db-test-context";
import { InMemoryRemote } from "../../../support/in-memory-remote";

const { mockGetDatabase, mockPeekAuthorDatabase, mockRecordDiagnostic, diagnosticState } =
  vi.hoisted(() => ({
    mockGetDatabase: vi.fn(),
    mockPeekAuthorDatabase: vi.fn(),
    mockRecordDiagnostic: vi.fn().mockResolvedValue(undefined),
    diagnosticState: { useRealRepo: false },
  }));
vi.mock("../../../../lib/db", () => ({
  getDatabase: mockGetDatabase,
  peekAuthorDatabase: mockPeekAuthorDatabase,
}));
vi.mock("@/features/settings/store", () => ({
  useSettingsStore: {
    getState: () => ({ diagnosticLogEnabled: true }),
  },
}));
vi.mock("@/features/diagnostics", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/diagnostics")>();
  return {
    ...actual,
    recordDiagnostic: async (event: Parameters<typeof actual.recordDiagnostic>[0]) => {
      if (diagnosticState.useRealRepo) {
        await actual.recordDiagnostic(event);
        return;
      }
      await mockRecordDiagnostic(event);
    },
  };
});

const { syncEntity, syncEntityBatch } = await import("@/features/sync/entity-sync");
const { bookAdapter } = await import("@/features/sync/sync-engine");
const { createBookRow, updateBookRow, fetchStoredBook } = await import("@/features/books/write");
const { serializeBook } = await import("@/features/sync/serializer");
const {
  encryptToBuffer,
  parseJsonAsync,
  stringifySnapshotAsync,
  normalizeBookSnapshotAsync,
  computeChecksumAsync,
} = await import("@/features/sync/sync-codec");
const { getSyncBase, setSyncBase } = await import("@/features/sync/sync-state");
const { resetChangeFeedForTests } = await import("@/features/sync/change-feed");

const PASS = "test-passphrase";
const TITLE = "My Secret Novel";

let testDb: DatabaseAdapter;

beforeEach(async () => {
  testDb = await createTestDatabase();
  mockGetDatabase.mockReset();
  mockGetDatabase.mockResolvedValue(testDb);
  mockPeekAuthorDatabase.mockReset();
  mockPeekAuthorDatabase.mockResolvedValue(testDb);
  mockRecordDiagnostic.mockClear();
  diagnosticState.useRealRepo = false;
  resetChangeFeedForTests();
});

async function seedLocal(title: string): Promise<string> {
  return (await createBookRow({ title, authorName: "Author" }, "local")).id;
}

async function editLocal(id: string, title: string): Promise<void> {
  await updateBookRow(id, { title }, "local");
}

async function readTitle(id: string): Promise<string | null> {
  return (await fetchStoredBook(id))?.title ?? null;
}

async function remoteChecksumFor(json: string): Promise<string> {
  return computeChecksumAsync(await normalizeBookSnapshotAsync(json));
}

async function seedRemoteTitle(
  remote: InMemoryRemote,
  id: string,
  title: string,
  updatedAt?: number
): Promise<void> {
  const json = await serializeBook(id);
  const obj = (await parseJsonAsync<Record<string, { title?: string }>>(json)) as Record<
    string,
    { title?: string }
  >;
  if (obj.book) obj.book.title = title;
  const edited = await stringifySnapshotAsync(obj);
  const data = new Uint8Array(await encryptToBuffer(edited, PASS));
  await remote.seedLive("book", id, data, await remoteChecksumFor(edited), updatedAt);
}

async function seenFor(remote: InMemoryRemote, localIds: string[]) {
  const remotes = await remote.list("book");
  const live = new Set(remotes.map((r) => r.entityId));
  const deletions = localIds.some((id) => !live.has(id)) ? await remote.listDeleted("book") : [];
  return { remotes, deletions };
}

function makeCtx(
  remote: InMemoryRemote,
  overrides?: {
    onConflict?: EntitySyncContext["onConflict"];
    options?: Partial<SyncOptions>;
  }
): {
  ctx: EntitySyncContext;
  reviews: SyncDeletionReviewItem[];
} {
  const reviews: SyncDeletionReviewItem[] = [];
  const options: SyncOptions = {
    scope: "all",
    direction: "bidirectional",
    confirmedDeletionIds: [],
    ...overrides?.options,
  };
  const ctx: EntitySyncContext = {
    passphrase: PASS,
    onConflict:
      overrides?.onConflict ??
      (() => {
        throw new Error("unexpected conflict");
      }),
    options,
    remote,
    ensureBackup: vi.fn().mockResolvedValue(undefined),
    emitLog: vi.fn(),
    queueRemoteDeletionReview: (item) => {
      reviews.push(item);
    },
  };
  return { ctx, reviews };
}

function recordedItems(): SyncItemDiagnosticEvent[] {
  return mockRecordDiagnostic.mock.calls
    .map(([event]) => event as SyncItemDiagnosticEvent)
    .filter((event) => event.kind === "sync-item");
}

function expectNoRecordedTitle(): void {
  expect(JSON.stringify(mockRecordDiagnostic.mock.calls)).not.toContain(TITLE);
}

describe("sync item diagnostics", () => {
  it("records a push with checksum prefixes and no title", async () => {
    const remote = new InMemoryRemote();
    const { ctx } = makeCtx(remote);
    const id = await seedLocal(TITLE);
    const { checksum } = await bookAdapter.snapshotChecksums(id);

    await syncEntityBatch(bookAdapter, ctx);

    expect(recordedItems()).toEqual([
      {
        kind: "sync-item",
        entityType: "book",
        entityId: id,
        decision: "push",
        localChecksum: checksum.slice(0, 8),
      },
    ]);
    expectNoRecordedTitle();
  });

  it("records a pull with local, base and remote checksum prefixes", async () => {
    const remote = new InMemoryRemote();
    const { ctx } = makeCtx(remote);
    const id = await seedLocal(TITLE);
    await syncEntityBatch(bookAdapter, ctx);
    await seedRemoteTitle(remote, id, `${TITLE} remote`);
    const { checksum: localChecksum } = await bookAdapter.snapshotChecksums(id);
    const remoteMeta = (await remote.list("book")).find((meta) => meta.entityId === id);
    const base = await getSyncBase("book", id);
    mockRecordDiagnostic.mockClear();

    const seen = await seenFor(remote, [id]);
    const action = await syncEntity(bookAdapter, id, ctx, seen);

    expect(action).toBe("pulled");
    expect(await readTitle(id)).toBe(`${TITLE} remote`);
    expect(recordedItems()).toEqual([
      {
        kind: "sync-item",
        entityType: "book",
        entityId: id,
        decision: "pull",
        localChecksum: localChecksum.slice(0, 8),
        baseLocalChecksum: base!.localChecksum.slice(0, 8),
        baseRemoteChecksum: base!.remoteChecksum.slice(0, 8),
        remoteChecksum: remoteMeta!.checksum.slice(0, 8),
      },
    ]);
    expectNoRecordedTitle();
  });

  it.each([
    { choice: "push" as const, decision: "conflict", action: "pushed" },
    { choice: "pull" as const, decision: "conflict", action: "pulled" },
    { choice: "cancel" as const, decision: "cancelled", action: "cancelled" },
    { choice: "skip" as const, decision: "deferred", action: "deferred" },
  ])(
    "records a conflict choice $choice as $decision",
    async ({ choice, decision, action: expectedAction }) => {
      const remote = new InMemoryRemote();
      const { ctx: setupCtx } = makeCtx(remote);
      const id = await seedLocal(TITLE);
      await syncEntityBatch(bookAdapter, setupCtx);
      await editLocal(id, `${TITLE} local`);
      await seedRemoteTitle(remote, id, `${TITLE} remote`);
      const { ctx } = makeCtx(remote, { onConflict: vi.fn().mockResolvedValue(choice) });
      mockRecordDiagnostic.mockClear();

      const seen = await seenFor(remote, [id]);
      const action = await syncEntity(bookAdapter, id, ctx, seen);

      expect(action).toBe(expectedAction);
      const events = recordedItems();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        kind: "sync-item",
        entityType: "book",
        entityId: id,
        decision,
        choice,
      });
      expectNoRecordedTitle();
    }
  );

  it("records a thrown item sync as an error with the error code only", async () => {
    const remote = new InMemoryRemote();
    vi.spyOn(remote, "pushBlob").mockRejectedValue(
      Object.assign(new Error(`${TITLE} could not be uploaded`), { code: "E_PUSH_FAILED" })
    );
    const { ctx } = makeCtx(remote);
    const id = await seedLocal(TITLE);

    await expect(syncEntityBatch(bookAdapter, ctx)).rejects.toThrow();

    expect(recordedItems()).toEqual([
      {
        kind: "sync-item",
        entityType: "book",
        entityId: id,
        decision: "error",
        localChecksum: expect.stringMatching(/^[0-9a-f]{8}$/),
        errorCode: "E_PUSH_FAILED",
      },
    ]);
    expectNoRecordedTitle();
  });

  it("stores no new row when the same sync repeats an unchanged and a deferred item", async () => {
    diagnosticState.useRealRepo = true;
    const remote = new InMemoryRemote();
    const unchangedId = await seedLocal(`${TITLE} unchanged`);
    const deferredId = await seedLocal(`${TITLE} deferred`);

    await syncEntityBatch(bookAdapter, makeCtx(remote).ctx);

    const localUnchanged = await bookAdapter.snapshotChecksums(unchangedId);
    await seedRemoteTitle(remote, unchangedId, `${TITLE} unchanged remote`);
    const remoteUnchanged = (await remote.list("book")).find(
      (meta) => meta.entityId === unchangedId
    );
    expect(remoteUnchanged).toBeDefined();
    expect(remoteUnchanged!.checksum).not.toBe(localUnchanged.checksum);
    await setSyncBase("book", unchangedId, {
      localChecksum: localUnchanged.checksum,
      remoteChecksum: remoteUnchanged!.checksum,
    });

    await editLocal(deferredId, `${TITLE} deferred local`);
    await seedRemoteTitle(remote, deferredId, `${TITLE} deferred remote`);

    await testDb.execute("DELETE FROM diagnostic_log");
    const { ctx } = makeCtx(remote, { onConflict: vi.fn().mockResolvedValue("skip") });

    await syncEntityBatch(bookAdapter, ctx);
    const afterFirst = await testDb.select<{ kind: string; data: string }[]>(
      "SELECT kind, data FROM diagnostic_log ORDER BY id ASC"
    );
    expect(afterFirst).toHaveLength(2);
    expect(
      afterFirst.map((row) => (JSON.parse(row.data) as { decision?: string }).decision).sort()
    ).toEqual(["deferred", "skipped"]);

    await syncEntityBatch(bookAdapter, ctx);
    const afterSecond = await testDb.select<{ id: number }[]>("SELECT id FROM diagnostic_log");
    expect(afterSecond).toHaveLength(2);
  });

  it("records a remote deletion awaiting review", async () => {
    const remote = new InMemoryRemote();
    const { ctx, reviews } = makeCtx(remote);
    const id = await seedLocal(TITLE);
    await syncEntityBatch(bookAdapter, ctx);
    await remote.deleteRemote("book", id);
    mockRecordDiagnostic.mockClear();

    const { checksum } = await bookAdapter.snapshotChecksums(id);
    const base = await getSyncBase("book", id);
    const seen = await seenFor(remote, [id]);
    const action = await syncEntity(bookAdapter, id, ctx, seen);

    expect(action).toBe("skipped");
    expect(reviews).toHaveLength(1);
    expect(recordedItems()).toEqual([
      {
        kind: "sync-item",
        entityType: "book",
        entityId: id,
        decision: "review",
        localChecksum: checksum.slice(0, 8),
        baseLocalChecksum: base!.localChecksum.slice(0, 8),
        baseRemoteChecksum: base!.remoteChecksum.slice(0, 8),
      },
    ]);
    expectNoRecordedTitle();
  });
});
