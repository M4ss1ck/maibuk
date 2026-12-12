---
status: accepted
---

# Versions decisions

Decisions in Versions (src/features/versions/), recovered from code comments under ADR 0045. They refine ADRs 0007, 0032, and 0033.

## Decisions

### An unsplittable inline Version stays readable as legacy and never blocks the upgrade

VERSION_FORMAT_LEGACY in src/features/versions/content-store.ts marks an inline row the upgrade could not split. readVersionSnapshot still reads the row whole from its snapshot, and convertInlineVersions selects only inline rows so the legacy row is never converted again. convertInlineVersions catches a failed split and marks the row while its snapshot stays whole; the failed transaction left the row unchanged, so the upgrade proceeds to the remaining rows. Retrying the split on every launch fails on the same unreadable row forever, and aborting the upgrade on one unreadable row blocks conversion for the whole Library.

Governs: `src/features/versions/content-store.ts`

### Version storage writes and whole readers run one at a time

withVersionWrites in src/features/versions/content-store.ts serializes every write to Version storage and every reader that must see it whole, such as a dump. A sweep must never remove content between a new Version lookup and its insert, two Checkpoints must never pass the dedup check together, and a Backup must never hold a Version without its content. Calling it from inside another withVersionWrites waits on itself.

Governs: `src/features/versions/content-store.ts`

### Version hash and id lookups are chunked under the SQLite bind limit

HASH_LOOKUP_CHUNK in src/features/versions/content-store.ts bounds every IN list built by existingHashes and deleteVersionRows. Keeping each list well under the SQLite bind-parameter limit lets large Version histories delete and dedup without a bind failure. Removing the chunking fails once a history grows past the platform limit.

Governs: `src/features/versions/content-store.ts`

### Null Chapter content stays null in the split Version manifest

splitSnapshot in src/features/versions/content-store.ts stores a null content_hash for null or undefined Chapter content. Hashing null as an empty string would restore an empty string where the Version held no content. Collapsing null to empty content corrupts the restored Chapter.

Governs: `src/features/versions/content-store.ts`

### Split Versions carry chapterCount so incomplete manifests are refused

splitSnapshot in src/features/versions/content-store.ts writes chapterCount into bookJson beside the chapter rows. readVersionSnapshot compares chapterCount with the manifest rows it found and refuses a Version whose rows were lost. Restoring without the count rebuilds a Book with missing Chapters as if it were complete.

Governs: `src/features/versions/content-store.ts`

### Split Version statements run atomically inside the version write lock

insertSplitVersionStatements in src/features/versions/content-store.ts returns statements the caller runs in one executeAtomic inside withVersionWrites. The lock stops a sweep from removing content between the existingHashes lookup in manifestStatements and the insert. Running the statements outside the lock lets a sweep delete a blob the new Version is about to reference.

Governs: `src/features/versions/content-store.ts`

### A split Version with a missing Cover blob is refused instead of restored without its Cover

In src/features/versions/content-store.ts, readVersionSnapshot throws when a Cover row in book_version_assets joins to a null version_blobs content. Continuing would write a null Cover field into the rebuilt Book and present an incomplete Version as restored. Refusing keeps a missing blob from becoming silent Cover loss.

Governs: `src/features/versions/content-store.ts`

### Version deletions sweep orphan manifest rows and unreferenced content explicitly

SWEEP_VERSION_CONTENT in src/features/versions/content-store.ts deletes manifest rows whose Version is gone, then content no manifest references. Web has no foreign keys and the desktop cascade covers only book_versions, so chapters, assets, and blobs have no automatic cleanup. Relying on cascades leaves orphan rows that resurrect deleted content in later Versions.

Governs: `src/features/versions/content-store.ts`

### Inline Version conversion is resumable in per-row transactions

convertInlineVersions in src/features/versions/content-store.ts rewrites up to limit inline Versions, each in its own executeAtomic transaction, and returns how many rows it handled. A crash leaves every row either inline or fully split, and the next call picks up the rest. One transaction for the batch loses the whole conversion to a single bad row.

Governs: `src/features/versions/content-store.ts`

### Conversion deletes crash leftovers before rewriting a Version manifest

convertInlineVersions in src/features/versions/content-store.ts deletes book_version_chapters and book_version_assets rows for the Version inside the same transaction that rewrites its snapshot. Those leftovers come from a crash midway through an earlier conversion attempt. Skipping the deletes retries the insert against rows from the crashed attempt.

Governs: `src/features/versions/content-store.ts`

### contentHashInput in src/features/versions/store.ts excludes fields that change on every write from the dedup checksum

In src/features/versions/store.ts, contentHashInput builds the dedup checksum from user meaning content only and excludes fields that change on every write. Two snapshots with identical text and structure therefore hash the same regardless of save time, which matters because close triggers flush the editor first. Including write-varying fields makes every close fire create a fresh Version despite unchanged content.

Governs: `src/features/versions/store.ts`

### createVersion in src/features/versions/store.ts skips a close Checkpoint when any Version for the Book is younger than VERSION_CLOSE_COALESCE_SECONDS

In src/features/versions/store.ts, createVersion returns null for a close Checkpoint when the Book has any Version created within VERSION_CLOSE_COALESCE_SECONDS. A close Checkpoint right after another Version adds history without adding safety because the Book was just saved. Removing the guard stacks redundant close Versions in history.

Governs: `src/features/versions/store.ts`

### BookVersion in src/features/versions/types.ts excludes the snapshot field from the list item shape

In src/features/versions/types.ts, BookVersion is the list item shape and deliberately excludes the heavy snapshot field. History lists load many BookVersion rows, so carrying full snapshot content in the list shape makes every list read pay for content only a restore needs. Adding snapshot to BookVersion pulls full Book content into list queries.

Governs: `src/features/versions/types.ts`

### upgradeVersionStorage in src/features/versions/upgrade.ts reruns idempotently on every launch with no completion marker

In src/features/versions/upgrade.ts, upgradeVersionStorage runs in the background on every launch and each step is idempotent, so no completion marker records that the upgrade finished. A Library with no inline Versions left gets only Version Retention, and a Library restored from an old Backup is upgraded again. A marker would declare the upgrade done after an old Backup brings inline Versions back and would leave them unconverted, and freed space returns only when compactLibrary runs on the next open.

Governs: `src/features/versions/upgrade.ts`

### UPGRADE_BATCH_SIZE in src/features/versions/upgrade.ts converts inline Versions ten per transaction

In src/features/versions/upgrade.ts, UPGRADE_BATCH_SIZE converts ten inline Versions per transaction during the Version storage upgrade. Converting in batches keeps each write transaction short so the Library is never locked for long while the upgrade runs in the background. Removing the batch limit holds one long transaction over every inline Version.

Governs: `src/features/versions/upgrade.ts`

### Version storage upgrade scheduler asks for the Library only after the launch Backup settles

In src/test/unit/features/versions/upgrade.test.ts, mockGetDatabase call count stays unchanged after scheduleVersionStorageUpgrade in src/features/versions/upgrade.ts returns. The scheduler runs synchronously up to its first await only after the launch Backup settles gate, so an early start would already have asked for the Library. Starting early would run the upgrade before the safety Backup the gate protects.

Governs: `src/features/versions/upgrade.ts`, `src/test/unit/features/versions/upgrade.test.ts`

### The idle Checkpoint spec inserts more than the word threshold so the timer arms

e2e/specs/versions.spec.ts types 320 words before saving because useAutoCheckpoint in src/features/versions/useAutoCheckpoint.ts arms its timer only when the Book word count moves by VERSION_CHECKPOINT_WORD_THRESHOLD, 300 in src/constants.ts. A shorter insert leaves the timer unarmed, so the History assertion finds no Auto checkpoint. The inserted count is test data that must stay above the constant.

Governs: `e2e/specs/versions.spec.ts`, `src/features/versions/useAutoCheckpoint.ts`, `src/constants.ts`

### The idle Checkpoint spec waits for Saved before advancing the clock because the timer arms from the stored word count

e2e/specs/versions.spec.ts waits for the Saved text before it runs the fake clock past VERSION_CHECKPOINT_IDLE_MS. totalBookWordCount in src/pages/BookEditor.tsx sums the stored chapter rows, so the word count delta that arms useAutoCheckpoint appears only once the save writes the chapter. Advancing the clock before the save lands can run the jump before the timer is armed, so no Auto checkpoint is written.

Governs: `e2e/specs/versions.spec.ts`, `src/pages/BookEditor.tsx`
