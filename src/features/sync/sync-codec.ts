import { SyncCryptoError } from "@/features/sync/crypto";
import { toOwnedBuffer } from "@/features/sync/sync-codec-handlers";
import { runCodecRequest } from "@/features/sync/sync-codec-dispatch";
import type { CodecRequest, CodecResponse } from "@/features/sync/sync-codec-types";

type SuccessResponse = Extract<CodecResponse, { ok: true }>;
type FailureResponse = Extract<CodecResponse, { ok: false }>;
type DistributeOmit<T> = T extends unknown ? Omit<T, "id"> : never;

interface PendingEntry {
  resolve: (response: SuccessResponse) => void;
  reject: (error: Error) => void;
}

export const SYNC_CODEC_IDLE_STOP_MS = 30_000;

let workerInstance: Worker | null = null;
let idleStopTimer: ReturnType<typeof setTimeout> | null = null;
let createWorkerFn: (() => Worker) | null = null;
let nextId = 0;
const pending = new Map<number, PendingEntry>();

export function configureSyncCodecForTests(createWorker: (() => Worker) | null): void {
  failAllPending(new Error("Sync codec reconfigured"));
  createWorkerFn = createWorker;
}

export function resetSyncCodecForTests(): void {
  failAllPending(new Error("Sync codec reset"));
  createWorkerFn = null;
  nextId = 0;
}

function defaultCreateWorker(): Worker | null {
  if (typeof Worker === "undefined") return null;
  return new Worker(new URL("./sync-codec.worker.ts", import.meta.url), {
    type: "module",
  });
}

function cancelIdleStop(): void {
  if (idleStopTimer === null) return;
  clearTimeout(idleStopTimer);
  idleStopTimer = null;
}

function scheduleIdleStop(): void {
  cancelIdleStop();
  idleStopTimer = setTimeout(() => {
    idleStopTimer = null;
    workerInstance?.terminate();
    workerInstance = null;
  }, SYNC_CODEC_IDLE_STOP_MS);
}

function failAllPending(reason: Error): void {
  cancelIdleStop();
  if (pending.size > 0) {
    const entries = [...pending.values()];
    pending.clear();
    for (const entry of entries) entry.reject(reason);
  }
  if (workerInstance) {
    try {
      workerInstance.terminate();
    } catch {}
    workerInstance = null;
  }
}

function toError(failure: FailureResponse): Error {
  if (failure.code) {
    return new SyncCryptoError(failure.code, failure.message);
  }
  if (failure.name === "SyntaxError") {
    return new SyntaxError(failure.message);
  }
  const error = new Error(failure.message);
  error.name = failure.name;
  return error;
}

function handleMessage(data: CodecResponse): void {
  const entry = pending.get(data.id);
  if (!entry) return;
  pending.delete(data.id);
  if (pending.size === 0) scheduleIdleStop();
  if (data.ok) {
    entry.resolve(data);
  } else {
    entry.reject(toError(data));
  }
}

function handleWorkerFailure(event: unknown): void {
  const message =
    event instanceof ErrorEvent && event.message ? event.message : "Sync codec worker failed";
  failAllPending(new Error(message));
}

function ensureWorker(): Worker | null {
  if (workerInstance) return workerInstance;
  const worker = (createWorkerFn ?? defaultCreateWorker)();
  if (!worker) return null;
  worker.onmessage = (event: MessageEvent<CodecResponse>) => handleMessage(event.data);
  worker.onerror = (event) => handleWorkerFailure(event);
  worker.onmessageerror = (event) => handleWorkerFailure(event);
  workerInstance = worker;
  return worker;
}

async function runFallback(request: CodecRequest): Promise<SuccessResponse> {
  const { message } = await runCodecRequest(request);
  return message;
}

async function dispatch(
  init: DistributeOmit<CodecRequest>,
  transfer?: Transferable[]
): Promise<SuccessResponse> {
  const id = ++nextId;
  const request = { ...init, id } as CodecRequest;
  cancelIdleStop();
  const worker = ensureWorker();
  if (!worker) return runFallback(request);
  return new Promise<SuccessResponse>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    try {
      if (transfer && transfer.length > 0) {
        worker.postMessage(request, { transfer });
      } else {
        worker.postMessage(request);
      }
    } catch (error) {
      failAllPending(error instanceof Error ? error : new Error(String(error)));
    }
  });
}

function requiredText(response: SuccessResponse, op: string): string {
  if (response.text === undefined) {
    throw new Error(`Sync codec worker returned no text for ${op}`);
  }
  return response.text;
}

function requiredJson(response: SuccessResponse, op: string): string {
  if (response.json === undefined) {
    throw new Error(`Sync codec worker returned no JSON for ${op}`);
  }
  return response.json;
}

function requiredBuffer(response: SuccessResponse, op: string): ArrayBuffer {
  if (!(response.buffer instanceof ArrayBuffer)) {
    throw new Error(`Sync codec worker returned no binary payload for ${op}`);
  }
  return response.buffer;
}

export async function stringifySnapshotAsync(value: unknown): Promise<string> {
  return requiredJson(await dispatch({ op: "stringify", value }), "stringify");
}

export async function parseJsonAsync<T>(text: string): Promise<T> {
  const response = await dispatch({ op: "parse", text });
  return response.value as T;
}

export async function normalizeNoteSnapshotAsync(json: string): Promise<string> {
  return requiredJson(await dispatch({ op: "normalizeNote", json }), "normalizeNote");
}

export async function normalizeBookSnapshotAsync(json: string): Promise<string> {
  return requiredJson(await dispatch({ op: "normalizeBook", json }), "normalizeBook");
}

export async function normalizeCanvasSnapshotAsync(json: string): Promise<string> {
  return requiredJson(await dispatch({ op: "normalizeCanvas", json }), "normalizeCanvas");
}

export async function normalizePresentationSnapshotAsync(json: string): Promise<string> {
  return requiredJson(
    await dispatch({ op: "normalizePresentation", json }),
    "normalizePresentation"
  );
}

export async function encryptBytesToBuffer(
  data: Uint8Array<ArrayBuffer>,
  passphrase: string
): Promise<ArrayBuffer> {
  const buffer = data.buffer;
  return requiredBuffer(
    await dispatch({ op: "encryptBytes", buffer, passphrase }, [buffer]),
    "encryptBytes"
  );
}

export async function decryptBufferToBytes(
  data: Uint8Array,
  passphrase: string
): Promise<Uint8Array<ArrayBuffer>> {
  const buffer = toOwnedBuffer(data);
  return new Uint8Array(
    requiredBuffer(
      await dispatch({ op: "decryptBytes", buffer, passphrase }, [buffer]),
      "decryptBytes"
    )
  );
}

export async function encryptToBuffer(plaintext: string, passphrase: string): Promise<ArrayBuffer> {
  return requiredBuffer(await dispatch({ op: "encrypt", plaintext, passphrase }), "encrypt");
}

export async function decryptBufferToText(data: Uint8Array, passphrase: string): Promise<string> {
  const buffer = toOwnedBuffer(data);
  const response = await dispatch({ op: "decrypt", buffer, passphrase }, [buffer]);
  return requiredText(response, "decrypt");
}

export async function encryptToBase64Async(plaintext: string, passphrase: string): Promise<string> {
  const response = await dispatch({ op: "encryptToBase64", plaintext, passphrase });
  if (response.base64 === undefined) {
    throw new Error("Sync codec worker returned no base64 payload for encryptToBase64");
  }
  return response.base64;
}

export async function decryptBase64ToText(base64: string, passphrase: string): Promise<string> {
  return requiredText(await dispatch({ op: "decryptBase64", base64, passphrase }), "decryptBase64");
}

export async function computeChecksumAsync(text: string): Promise<string> {
  const response = await dispatch({ op: "checksum", text });
  if (response.checksum === undefined) {
    throw new Error("Sync codec worker returned no checksum");
  }
  return response.checksum;
}

export async function dumpHasDataAsync(sql: Uint8Array): Promise<boolean> {
  const buffer = toOwnedBuffer(sql);
  const response = await dispatch({ op: "dumpHasData", buffer }, [buffer]);
  return response.hasData === true;
}
