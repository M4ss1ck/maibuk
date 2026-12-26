export { computeChecksum } from "@/lib/checksum";

const PBKDF2_ITERATIONS = 600_000;
const SALT_LENGTH = 16;
const IV_LENGTH = 12;
const GCM_TAG_LENGTH = 16;
const META_FORMAT_VERSION = 1;

let sessionPassphrase: string | null = null;

export type SyncCryptoErrorCode = "MISSING_PASSPHRASE" | "INVALID_PAYLOAD" | "INVALID_PASSPHRASE";

export class SyncCryptoError extends Error {
  readonly code: SyncCryptoErrorCode;

  constructor(code: SyncCryptoErrorCode, message: string) {
    super(message);
    this.name = "SyncCryptoError";
    this.code = code;
  }
}

export function isSyncCryptoError(error: unknown): error is SyncCryptoError {
  return error instanceof SyncCryptoError;
}

function assertPassphrase(passphrase: string): void {
  if (!passphrase) {
    throw new SyncCryptoError("MISSING_PASSPHRASE", "Passphrase is required for sync encryption");
  }
}

export function setPassphrase(passphrase: string): void {
  sessionPassphrase = passphrase;
}

export function getPassphrase(): string | null {
  return sessionPassphrase;
}

export function clearPassphrase(): void {
  sessionPassphrase = null;
}

const BASE64_CHUNK_SIZE = 0x8000;

export function uint8ArrayToBase64(data: Uint8Array): string {
  let binary = "";
  for (let start = 0; start < data.byteLength; start += BASE64_CHUNK_SIZE) {
    const chunk = data.subarray(start, start + BASE64_CHUNK_SIZE);
    binary += String.fromCharCode.apply(null, chunk as unknown as number[]);
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const data = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    data[i] = binary.charCodeAt(i);
  }
  return data;
}

export async function encryptMeta(value: Record<string, unknown>): Promise<string> {
  const passphrase = getPassphrase() ?? "";
  assertPassphrase(passphrase);

  const json = JSON.stringify({ ...value, v: META_FORMAT_VERSION });
  const ciphertext = await encrypt(json, passphrase);
  return uint8ArrayToBase64(ciphertext);
}

export async function decryptMeta(meta: string): Promise<Record<string, unknown>> {
  if (!meta) {
    return {};
  }

  const passphrase = getPassphrase() ?? "";
  assertPassphrase(passphrase);

  let encrypted: Uint8Array;
  try {
    encrypted = base64ToUint8Array(meta);
  } catch {
    throw new SyncCryptoError(
      "INVALID_PAYLOAD",
      "Encrypted metadata payload is invalid or corrupted"
    );
  }

  const json = await decrypt(encrypted, passphrase);

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    throw new SyncCryptoError(
      "INVALID_PAYLOAD",
      "Encrypted metadata payload is invalid or corrupted"
    );
  }

  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new SyncCryptoError(
      "INVALID_PAYLOAD",
      "Encrypted metadata payload is invalid or corrupted"
    );
  }

  return parsed as Record<string, unknown>;
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const normalizedSalt = new Uint8Array(salt);
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );

  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: normalizedSalt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encrypt(plaintext: string, passphrase: string): Promise<Uint8Array> {
  return encryptBytes(new TextEncoder().encode(plaintext), passphrase);
}

export async function encryptBytes(plaintext: Uint8Array, passphrase: string): Promise<Uint8Array> {
  assertPassphrase(passphrase);

  const salt = crypto.getRandomValues(new Uint8Array(SALT_LENGTH));
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const key = await deriveKey(passphrase, salt);

  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plaintext as Uint8Array<ArrayBuffer>
  );

  const result = new Uint8Array(SALT_LENGTH + IV_LENGTH + ciphertext.byteLength);
  result.set(salt, 0);
  result.set(iv, SALT_LENGTH);
  result.set(new Uint8Array(ciphertext), SALT_LENGTH + IV_LENGTH);

  return result;
}

export async function decrypt(blob: Uint8Array, passphrase: string): Promise<string> {
  return new TextDecoder().decode(await decryptBytes(blob, passphrase));
}

export async function decryptBytes(blob: Uint8Array, passphrase: string): Promise<Uint8Array> {
  assertPassphrase(passphrase);

  const minPayloadLength = SALT_LENGTH + IV_LENGTH + GCM_TAG_LENGTH;
  if (blob.length < minPayloadLength) {
    throw new SyncCryptoError("INVALID_PAYLOAD", "Encrypted payload is invalid or corrupted");
  }

  const salt = blob.slice(0, SALT_LENGTH);
  const iv = blob.slice(SALT_LENGTH, SALT_LENGTH + IV_LENGTH);
  const ciphertext = blob.slice(SALT_LENGTH + IV_LENGTH);
  const key = await deriveKey(passphrase, salt);

  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext));
  } catch {
    throw new SyncCryptoError("INVALID_PASSPHRASE", "Invalid passphrase or corrupted synced data");
  }
}
