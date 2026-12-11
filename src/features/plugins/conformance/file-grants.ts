export const FILE_GRANT_PROBE_PLUGIN_ID = "conformance-file-grants";

export function toHex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export const CONFORMANCE_FILE = {
  name: "conformance.txt",
  bytes: new TextEncoder().encode("Maibuk reads a picked file in ranges, never by path."),
  modified: 1_700_000_000_000,
} as const;

const RANGE_OFFSET = 7;
const RANGE_LENGTH = 12;
const TAIL_BYTES = 4;

export const CONFORMANCE_FILE_RANGE = {
  offset: RANGE_OFFSET,
  length: RANGE_LENGTH,
  hex: toHex(CONFORMANCE_FILE.bytes.subarray(RANGE_OFFSET, RANGE_OFFSET + RANGE_LENGTH)),
} as const;

export const CONFORMANCE_FILE_TAIL = {
  offset: CONFORMANCE_FILE.bytes.length - TAIL_BYTES,
  length: 64,
  hex: toHex(CONFORMANCE_FILE.bytes.subarray(CONFORMANCE_FILE.bytes.length - TAIL_BYTES)),
} as const;
