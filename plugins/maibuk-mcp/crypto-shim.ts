export interface RandomSource {
  getRandomValues(array: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer>;
}

export type RandomUuidTarget = RandomSource & { randomUUID?: unknown };

export function randomUuidV4(source: RandomSource): string {
  const bytes = new Uint8Array(16);
  source.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function installRandomUuid(target: RandomUuidTarget = globalThis.crypto): boolean {
  if (typeof target.randomUUID === "function") return false;
  Object.defineProperty(target, "randomUUID", {
    value: () => randomUuidV4(target),
    writable: true,
    configurable: true,
  });
  return true;
}
