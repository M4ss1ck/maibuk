import { toHex } from "@/features/plugins/conformance/file-grants";

export const FILE_SAVE_PROBE_PLUGIN_ID = "conformance-file-save";

export const CONFORMANCE_SAVE = {
  name: "conformance-save.txt",
  mimeType: "text/plain",
  bytes: new TextEncoder().encode("Maibuk takes a Plugin's file as one cloned Blob."),
} as const;

export const CONFORMANCE_SAVE_HEX = toHex(CONFORMANCE_SAVE.bytes);
