import { strToU8, unzipSync, zipSync, type Zippable } from "fflate";
import {
  mediaFileSize,
  readMediaFile,
  saveMediaFile,
  storedMediaFileIds,
} from "@/features/media-files/media-files";
import { mediaFilesInPresentations } from "@/features/media-files/refs";
import { importDatabase } from "@/lib/db";
import { isMediaFileId } from "@/lib/media-file-id";

const LIBRARY_ENTRY = "library.sql";
const TYPES_ENTRY = "media.json";
const MEDIA_FOLDER = "media/";

export async function packLibraryFile(sql: Uint8Array): Promise<Uint8Array> {
  const used = await mediaFilesInPresentations();
  const types: Record<string, string> = {};
  const entries: Zippable = { [LIBRARY_ENTRY]: sql };
  for (const id of await storedMediaFileIds()) {
    if (!used.has(id)) continue;
    const file = await readMediaFile(id);
    if (!file) continue;
    types[id] = file.type;
    entries[`${MEDIA_FOLDER}${id}`] = [new Uint8Array(await file.arrayBuffer()), { level: 0 }];
  }
  entries[TYPES_ENTRY] = strToU8(JSON.stringify(types));
  return zipSync(entries);
}

function isZip(bytes: Uint8Array): boolean {
  return bytes[0] === 0x50 && bytes[1] === 0x4b;
}

export async function loadLibraryFile(bytes: Uint8Array): Promise<void> {
  if (!isZip(bytes)) {
    await importDatabase(new TextDecoder().decode(bytes));
    return;
  }
  const entries = unzipSync(bytes);
  const sql = entries[LIBRARY_ENTRY];
  if (!sql) throw new Error("RESTORE_INVALID");
  const types = JSON.parse(
    new TextDecoder().decode(entries[TYPES_ENTRY] ?? strToU8("{}"))
  ) as Record<string, unknown>;
  for (const [name, data] of Object.entries(entries)) {
    const id = name.slice(MEDIA_FOLDER.length);
    if (!name.startsWith(MEDIA_FOLDER) || !isMediaFileId(id)) continue;
    if ((await mediaFileSize(id)) !== null) continue;
    const type = types[id];
    await saveMediaFile(
      id,
      new Blob([data as Uint8Array<ArrayBuffer>], { type: typeof type === "string" ? type : "" })
    );
  }
  await importDatabase(new TextDecoder().decode(sql));
}
