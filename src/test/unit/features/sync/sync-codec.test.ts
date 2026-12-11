// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SyncCryptoError,
  computeChecksum,
  decrypt,
  encrypt,
  isSyncCryptoError,
} from "@/features/sync/crypto";
import {
  normalizeBookSnapshotJson,
  normalizeCanvasSnapshotJson,
} from "@/features/sync/sync-codec-handlers";
import type { CodecRequest, CodecResponse } from "@/features/sync/sync-codec-types";
import { executeCodecRequest } from "@/features/sync/sync-codec-dispatch";
import "@/features/sync/sync-codec.worker";
import {
  computeChecksumAsync,
  configureSyncCodecForTests,
  decryptBase64ToText,
  decryptBufferToText,
  dumpHasDataAsync,
  encryptToBase64Async,
  encryptToBuffer,
  normalizeBookSnapshotAsync,
  normalizeCanvasSnapshotAsync,
  normalizeNoteSnapshotAsync,
  parseJsonAsync,
  resetSyncCodecForTests,
  SYNC_CODEC_IDLE_STOP_MS,
  stringifySnapshotAsync,
} from "@/features/sync/sync-codec";
import { normalizeNoteSnapshotForSync } from "@/features/sync/serializer";

class FakeWorker {
  onmessage: ((event: { data: CodecResponse }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onmessageerror: ((event: unknown) => void) | null = null;
  terminated = false;
  transfers: Transferable[][] = [];
  responseTransfers: Transferable[][] = [];
  throwOnPost = false;
  holding = false;
  private held: CodecRequest[] = [];

  postMessage(message: CodecRequest, options?: { transfer: Transferable[] }): void {
    if (this.throwOnPost) throw new Error("postMessage failed");
    if (this.terminated) throw new Error("postMessage on terminated worker");
    this.transfers.push(options?.transfer ?? []);
    if (this.holding) {
      this.held.push(message);
      return;
    }
    queueMicrotask(() => void this.respond(message));
  }

  release(): void {
    this.holding = false;
    for (const message of this.held.splice(0)) void this.respond(message);
  }

  terminate(): void {
    this.terminated = true;
  }

  private async respond(msg: CodecRequest): Promise<void> {
    const { message, transfer } = await executeCodecRequest(msg);
    this.responseTransfers.push(transfer ?? []);
    this.emit(message);
  }

  private emit(response: CodecResponse): void {
    this.onmessage?.({ data: response });
  }
}

const created: FakeWorker[] = [];

function useFakeWorker(): void {
  created.length = 0;
  configureSyncCodecForTests(() => {
    const worker = new FakeWorker();
    created.push(worker);
    return worker as unknown as Worker;
  });
}

afterEach(() => {
  resetSyncCodecForTests();
});

describe("sync codec service dispatch", () => {
  it("round-trips stringify/parse through the worker", async () => {
    useFakeWorker();
    const value = { book: { id: "b1" }, chapters: [] };
    expect(await parseJsonAsync(await stringifySnapshotAsync(value))).toEqual(value);
  });

  it("round-trips encrypt/decrypt in both directions", async () => {
    useFakeWorker();
    const passphrase = "codec-passphrase";

    const buffer = await encryptToBuffer("snapshot json", passphrase);
    expect(buffer).toBeInstanceOf(ArrayBuffer);
    expect(await decryptBufferToText(new Uint8Array(buffer), passphrase)).toBe("snapshot json");

    const direct = await encrypt("direct json", passphrase);
    expect(await decryptBufferToText(direct, passphrase)).toBe("direct json");
    expect(
      await decrypt(new Uint8Array(await encryptToBuffer("codec json", passphrase)), passphrase)
    ).toBe("codec json");
  });

  it("round-trips base64 encrypt/decrypt", async () => {
    useFakeWorker();
    const passphrase = "codec-passphrase";
    const base64 = await encryptToBase64Async("payload", passphrase);
    expect(await decryptBase64ToText(base64, passphrase)).toBe("payload");
  });

  it("matches crypto checksum and note normalization semantics", async () => {
    useFakeWorker();
    expect(await computeChecksumAsync("abc")).toBe(await computeChecksum("abc"));
    const json = JSON.stringify({
      note: {
        id: "n1",
        title: "t",
        content: "c",
        tags: null,
        pinned: false,
        order: 0,
        wordCount: 1,
        collapsedHeadings: "[]",
        createdAt: 1,
        updatedAt: 2,
        contentUpdatedAt: 2,
      },
    });
    expect(await normalizeNoteSnapshotAsync(json)).toBe(normalizeNoteSnapshotForSync(json));
  });

  it("normalizes book and canvas snapshots through the worker", async () => {
    useFakeWorker();
    const bookJson = JSON.stringify({
      book: {
        id: "b1",
        title: "Book",
        lastOpenedAt: 1,
        lastChapterId: "c1",
        updatedAt: 2,
        contentUpdatedAt: 3,
      },
      chapters: [],
    });
    expect(await normalizeBookSnapshotAsync(bookJson)).toBe(normalizeBookSnapshotJson(bookJson));

    const canvasJson = JSON.stringify({
      canvas: { id: "c1", contentUpdatedAt: 4, elements: [] },
    });
    expect(await normalizeCanvasSnapshotAsync(canvasJson)).toBe(
      normalizeCanvasSnapshotJson(canvasJson)
    );
  });

  it("transfers the encrypted buffer in the worker response", async () => {
    useFakeWorker();
    const buffer = await encryptToBuffer("payload", "codec-passphrase");
    expect(created[0].responseTransfers).toContainEqual([buffer]);
  });

  it("detects SQL dump data", async () => {
    useFakeWorker();
    expect(
      await dumpHasDataAsync(new TextEncoder().encode('INSERT INTO "books" ("id") VALUES (\'a\');'))
    ).toBe(true);
    expect(await dumpHasDataAsync(new TextEncoder().encode("-- empty export\n"))).toBe(false);
  });

  it("never detaches the caller's buffer on decrypt", async () => {
    useFakeWorker();
    const passphrase = "codec-passphrase";
    const owned = new Uint8Array(await encryptToBuffer("x", passphrase));
    const before = owned.buffer.byteLength;
    await decryptBufferToText(owned, passphrase);
    expect(owned.buffer.byteLength).toBe(before);
  });

  it("transfers the decrypt input instead of cloning it", async () => {
    useFakeWorker();
    const passphrase = "codec-passphrase";
    const owned = new Uint8Array(await encryptToBuffer("x", passphrase));
    await decryptBufferToText(owned, passphrase);
    const decryptCall = created[0].transfers;
    expect(decryptCall.some((list) => list.length > 0)).toBe(true);
  });

  it("transfers a copy of the dump bytes without detaching the caller's buffer", async () => {
    useFakeWorker();
    const sql = new TextEncoder().encode('INSERT INTO "books" ("id") VALUES (\'a\');');
    const before = sql.buffer.byteLength;
    expect(await dumpHasDataAsync(sql)).toBe(true);
    expect(sql.buffer.byteLength).toBe(before);
    expect(created[0].transfers.some((list) => list.length > 0)).toBe(true);
  });
});

describe("sync codec worker shell", () => {
  it("posts the response with the encrypted buffer transferred", async () => {
    const post = vi.spyOn(self, "postMessage").mockImplementation(() => {});
    try {
      const request: CodecRequest = {
        id: 7,
        op: "encrypt",
        plaintext: "payload",
        passphrase: "codec-passphrase",
      };
      self.onmessage?.(new MessageEvent("message", { data: request }));
      await vi.waitFor(() => expect(post).toHaveBeenCalledTimes(1));
      const [message, options] = post.mock.calls[0] as unknown as [
        CodecResponse,
        { transfer?: Transferable[] } | undefined,
      ];
      expect(message).toMatchObject({ id: 7, ok: true });
      expect(options?.transfer).toEqual([(message as Extract<CodecResponse, { ok: true }>).buffer]);
    } finally {
      post.mockRestore();
    }
  });
});

describe("sync codec error preservation", () => {
  it("preserves SyncCryptoError code for a wrong passphrase", async () => {
    useFakeWorker();
    const buffer = await encryptToBuffer("secret", "right");
    await expect(decryptBufferToText(new Uint8Array(buffer), "wrong")).rejects.toSatisfy(
      (error: unknown) => error instanceof SyncCryptoError && error.code === "INVALID_PASSPHRASE"
    );
  });

  it("preserves INVALID_PAYLOAD for truncated ciphertext", async () => {
    useFakeWorker();
    await expect(decryptBufferToText(new Uint8Array([1, 2, 3]), "passphrase")).rejects.toSatisfy(
      (error: unknown) => isSyncCryptoError(error) && error.code === "INVALID_PAYLOAD"
    );
  });

  it("surfaces invalid JSON as SyntaxError so callsites keep their wording", async () => {
    useFakeWorker();
    await expect(parseJsonAsync("{nope")).rejects.toBeInstanceOf(SyntaxError);
  });
});

describe("sync codec failure recovery", () => {
  it("rejects pending jobs and retries with a fresh worker after onerror", async () => {
    useFakeWorker();
    const pendingCall = stringifySnapshotAsync({ a: 1 });
    created[0].onerror?.(new ErrorEvent("error", { message: "boom" }));
    await expect(pendingCall).rejects.toThrow("boom");

    expect(await stringifySnapshotAsync({ b: 2 })).toBe(JSON.stringify({ b: 2 }));
    expect(created.length).toBe(2);
    expect(created[0].terminated).toBe(true);
  });

  it("rejects pending jobs and retries after a postMessage failure", async () => {
    created.length = 0;
    let failNextPost = true;
    configureSyncCodecForTests(() => {
      const worker = new FakeWorker();
      if (failNextPost) {
        failNextPost = false;
        worker.throwOnPost = true;
      }
      created.push(worker);
      return worker as unknown as Worker;
    });
    await expect(stringifySnapshotAsync({ a: 1 })).rejects.toThrow("postMessage failed");
    expect(await stringifySnapshotAsync({ b: 2 })).toBe(JSON.stringify({ b: 2 }));
    expect(created.length).toBe(2);
  });
});

describe("sync codec idle stop", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("stops the worker once it has been idle, and the next request starts a fresh one", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    useFakeWorker();
    expect(await stringifySnapshotAsync({ a: 1 })).toBe(JSON.stringify({ a: 1 }));
    expect(created[0].terminated).toBe(false);

    vi.advanceTimersByTime(SYNC_CODEC_IDLE_STOP_MS);
    expect(created[0].terminated).toBe(true);

    expect(await stringifySnapshotAsync({ b: 2 })).toBe(JSON.stringify({ b: 2 }));
    expect(created.length).toBe(2);
    expect(created[1].terminated).toBe(false);
  });

  it("keeps the worker while a request is in flight, and while requests keep coming", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    useFakeWorker();
    await stringifySnapshotAsync({ a: 1 });
    vi.advanceTimersByTime(SYNC_CODEC_IDLE_STOP_MS - 1);
    await stringifySnapshotAsync({ a: 2 });
    vi.advanceTimersByTime(SYNC_CODEC_IDLE_STOP_MS - 1);
    expect(created[0].terminated).toBe(false);

    created[0].holding = true;
    const slow = stringifySnapshotAsync({ slow: true });
    vi.advanceTimersByTime(SYNC_CODEC_IDLE_STOP_MS * 2);
    expect(created[0].terminated).toBe(false);

    created[0].release();
    expect(await slow).toBe(JSON.stringify({ slow: true }));
    vi.advanceTimersByTime(SYNC_CODEC_IDLE_STOP_MS);
    expect(created[0].terminated).toBe(true);
    expect(created.length).toBe(1);
  });

  it("a reset disarms the idle stop, so it never stops the next worker", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    useFakeWorker();
    await stringifySnapshotAsync({ a: 1 });
    resetSyncCodecForTests();
    useFakeWorker();
    vi.advanceTimersByTime(SYNC_CODEC_IDLE_STOP_MS - 1);
    await stringifySnapshotAsync({ b: 1 });
    vi.advanceTimersByTime(SYNC_CODEC_IDLE_STOP_MS - 1);
    expect(created[0].terminated).toBe(false);
  });
});

describe("sync codec fallback without Worker", () => {
  const workerSupported = typeof Worker !== "undefined";

  it.runIf(!workerSupported)("runs pure handlers for stringify and crypto", async () => {
    configureSyncCodecForTests(null);
    const value = { note: { id: "n1" } };
    expect(await parseJsonAsync(await stringifySnapshotAsync(value))).toEqual(value);

    const buffer = await encryptToBuffer("fallback secret", "passphrase");
    expect(await decryptBufferToText(new Uint8Array(buffer), "passphrase")).toBe("fallback secret");
    await expect(decryptBufferToText(new Uint8Array(buffer), "wrong")).rejects.toSatisfy(
      (error: unknown) => error instanceof SyncCryptoError && error.code === "INVALID_PASSPHRASE"
    );
    expect(await dumpHasDataAsync(new TextEncoder().encode("INSERT INTO notes VALUES (1);"))).toBe(
      true
    );
  });
});
