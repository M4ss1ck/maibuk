---
status: accepted
---

# Media Files live beside the Library, and Presentations sync

A Presentation is a Synced Item: one pure JSON document that references Media Files by id. It follows the same Entity Sync path as a Canvas, with whole-document Conflicts. This replaces the "do not sync" part of ADR 0095.

A Media File (a picture, GIF, video, or audio) is one immutable file outside the Library database, because the web Library keeps its database in memory and a video would not fit. Its id is a random UUID, never a content hash: the sync server sees keys and checksums in plaintext, and a hash would tell it which known file an author holds. Its server checksum is the id again. A changed file is a new Media File, so each one uploads once.

A Backup records which Media Files it references instead of holding them. This is an exception to ADR 0032 ("a Backup must restore from one file"): automatic Backups would otherwise hold every video many times over. The Database File is the copy meant for another computer, so it is a zip with the media inside.

## Considered Options

- Media in the Library database: rejected for the web memory limit, and because every Backup would repeat it.
- A plain content hash as the id: rejected, see above. A keyed hash would deduplicate, but would tie ids to the passphrase.
- Splitting files over 50 MB: out of scope. They stay on the device and are labelled.

## Consequences

- Removing unused files must be conservative. It runs once per launch, keeps every file used in this session, and removes nothing if any Presentation or Backup cannot be read. A file id found anywhere in a stored document counts as a use, so documents from newer apps are covered.
- A Backup whose media is gone still restores; the layer shows as missing.
- Media is uploaded before the Presentation that references it, and a device that holds a file the server lacks uploads it again. The server copy of an unreferenced file is deleted only after a complete two-way run and a day of grace.
- `presentation_images` stays in the schema only to receive older Backups; its rows move to Media Files at launch and after a Restore.
- On Linux the app ranks the VA-API video decoders last (`software_video_ranks` in `src-tauri/src/lib.rs`). WebKitGTK copies an empty frame from a video they decode, so the video would vanish during an Effect.

Governs: `src/features/media-files/`, `src/lib/platform/tauri/media-files.ts`, `src/lib/platform/web/media-files.ts`, `src/features/backup/library-file.ts`, `src-tauri/src/lib.rs`
