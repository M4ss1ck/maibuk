import {
  SyncCryptoError,
  base64ToUint8Array,
  computeChecksum,
  decrypt,
  decryptBytes,
  encrypt,
  encryptBytes,
  uint8ArrayToBase64,
} from "@/features/sync/crypto";
import {
  dumpHasDataSql,
  normalizeBookSnapshotJson,
  normalizeCanvasSnapshotJson,
  normalizeNoteSnapshotJson,
  normalizePresentationSnapshotJson,
  parseJsonValue,
  stringifySnapshot,
  toOwnedBuffer,
} from "@/features/sync/sync-codec-handlers";
import type { CodecRequest, CodecResponse } from "@/features/sync/sync-codec-types";

type CodecSuccess = Extract<CodecResponse, { ok: true }>;

export interface CodecSuccessOutcome {
  message: CodecSuccess;
  transfer?: Transferable[];
}

export interface CodecOutcome {
  message: CodecResponse;
  transfer?: Transferable[];
}

function unhandled(msg: never): never {
  throw new Error(`Unhandled codec op: ${JSON.stringify(msg)}`);
}

function failure(id: number, error: unknown): CodecResponse {
  if (error instanceof SyncCryptoError) {
    return { id, ok: false, code: error.code, name: error.name, message: error.message };
  }
  const name = error instanceof Error ? error.name : "Error";
  const message = error instanceof Error ? error.message : String(error);
  return { id, ok: false, name, message };
}

export async function runCodecRequest(msg: CodecRequest): Promise<CodecSuccessOutcome> {
  const { id } = msg;
  switch (msg.op) {
    case "stringify":
      return { message: { id, ok: true, json: stringifySnapshot(msg.value) } };
    case "parse":
      return { message: { id, ok: true, value: parseJsonValue(msg.text) } };
    case "normalizeNote":
      return { message: { id, ok: true, json: normalizeNoteSnapshotJson(msg.json) } };
    case "normalizeBook":
      return { message: { id, ok: true, json: normalizeBookSnapshotJson(msg.json) } };
    case "normalizeCanvas":
      return { message: { id, ok: true, json: normalizeCanvasSnapshotJson(msg.json) } };
    case "normalizePresentation":
      return { message: { id, ok: true, json: normalizePresentationSnapshotJson(msg.json) } };
    case "encryptBytes":
    case "decryptBytes": {
      const run = msg.op === "encryptBytes" ? encryptBytes : decryptBytes;
      const result = await run(new Uint8Array(msg.buffer), msg.passphrase);
      const buffer = result.buffer as ArrayBuffer;
      return { message: { id, ok: true, buffer }, transfer: [buffer] };
    }
    case "encrypt": {
      const encrypted = await encrypt(msg.plaintext, msg.passphrase);
      const buffer = toOwnedBuffer(encrypted);
      return { message: { id, ok: true, buffer }, transfer: [buffer] };
    }
    case "decrypt":
      return {
        message: { id, ok: true, text: await decrypt(new Uint8Array(msg.buffer), msg.passphrase) },
      };
    case "encryptToBase64":
      return {
        message: {
          id,
          ok: true,
          base64: uint8ArrayToBase64(await encrypt(msg.plaintext, msg.passphrase)),
        },
      };
    case "decryptBase64":
      return {
        message: {
          id,
          ok: true,
          text: await decrypt(base64ToUint8Array(msg.base64), msg.passphrase),
        },
      };
    case "checksum":
      return { message: { id, ok: true, checksum: await computeChecksum(msg.text) } };
    case "dumpHasData":
      return {
        message: {
          id,
          ok: true,
          hasData: dumpHasDataSql(new TextDecoder().decode(new Uint8Array(msg.buffer))),
        },
      };
    default:
      return unhandled(msg);
  }
}

export async function executeCodecRequest(msg: CodecRequest): Promise<CodecOutcome> {
  try {
    return await runCodecRequest(msg);
  } catch (error) {
    return { message: failure(msg.id, error) };
  }
}
