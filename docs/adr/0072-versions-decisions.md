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

### Retention tests fix NOW because bins are UTC days and weeks counted from the epoch

The Version Retention and upgrade tests in src/test/unit/features/sync/version-sync.test.ts, src/test/unit/features/versions/retention.test.ts, src/test/unit/features/versions/upgrade.test.ts, and src/test/unit/features/versions/version-store.test.ts fix NOW (noon UTC on epoch day 20373 in the retention tests) and measure every seeded age against it. Version Retention bins by UTC day and by week counted from the epoch, so a seeded age picks its bin from its distance to that instant. Using the real clock would move candidates across bins between runs and break the kept-set comparisons.

Governs: `src/test/unit/features/sync/version-sync.test.ts`, `src/test/unit/features/versions/upgrade.test.ts`, `src/test/unit/features/versions/retention.test.ts`, `src/test/unit/features/versions/version-store.test.ts`

### Snapshot factories embed the owner id so each Book or Version hashes differently

In src/test/unit/features/sync/version-sync.test.ts, makeSnapshot puts the Version id in chapter text; in src/test/unit/features/versions/upgrade.test.ts it embeds the bookId. Each row therefore owns distinct content and hashes differently in the split content store. Sharing one text would let dropped rows keep blobs alive through a retained row and let shared-content counts pass when a row is dropped or converted wrongly.

Governs: `src/test/unit/features/sync/version-sync.test.ts`, `src/test/unit/features/versions/upgrade.test.ts`

### Version sync daily candidates mirror a long-lived Book with one automatic Version per day, newest first

In src/test/unit/features/sync/version-sync.test.ts, dailyAutoCandidates builds one auto-idle Version per day, newest first, for syncVersions in src/features/sync/version-sync.ts. That shape is what a long-lived Book accumulates under Version Retention. A sparse or oldest-first fixture would not exercise the daily and weekly bins the retention cases need.

Governs: `src/test/unit/features/sync/version-sync.test.ts`

### Seed helpers write split Versions through the real local save path

In src/test/unit/features/sync/version-sync.test.ts, src/test/unit/features/versions/upgrade.test.ts, and src/test/unit/features/versions/version-store.test.ts, the seed helpers call insertSplitVersionStatements with format split, the path a local save uses. Manifest rows therefore exist as a real save leaves them. A raw insert keeps the inline default, so the upgrade gate holds the rows back and deletion or retention assertions can pass for the wrong reason.

Governs: `src/test/unit/features/sync/version-sync.test.ts`, `src/test/unit/features/versions/upgrade.test.ts`, `src/test/unit/features/versions/version-store.test.ts`

### Inline Version fixtures use a raw INSERT so the upgrade has not run

In src/test/unit/features/sync/version-sync.test.ts and src/test/unit/features/versions/upgrade.test.ts, the inline fixtures insert book_versions rows directly, which keeps the default format value inline. That mirrors rows awaiting conversion before the upgrade runs. Seeding through the split save path would produce split rows and the inline cases would never trigger.

Governs: `src/test/unit/features/sync/version-sync.test.ts`, `src/test/unit/features/versions/upgrade.test.ts`

### Retention property offset generator mixes dense and sparse ages so the recent window and the bins both run

In src/test/unit/features/versions/retention.test.ts, offsetArb mixes ages from the last 3 days with ages from the last 120 days for retainVersions in src/features/versions/retention.ts. Dense ages exercise the recent window and sparse ages exercise the daily and weekly bins. A single range would leave one of those paths untested in the property.

Governs: `src/test/unit/features/versions/retention.test.ts`

### Thirty daily automatic Versions exceed what Version Retention keeps

In src/test/unit/features/versions/upgrade.test.ts, seedRetentionSet builds 30 daily auto-idle rows plus one 300-day-old manual row on book-1; in src/test/unit/features/versions/version-store.test.ts, seedThirtyDays seeds 30 daily auto-idle rows. Thirty is more than Version Retention keeps from that history, so the tests can show nothing dropping while an inline Version waits and retention dropping rows after conversion. The manual row proves exempt Versions survive. A smaller seed could pass without pruning anything.

Governs: `src/test/unit/features/versions/upgrade.test.ts`, `src/test/unit/features/versions/version-store.test.ts`

### Upgrade orphan test disables foreign keys in the test database to seed a Version whose Book is gone

In src/test/unit/features/versions/upgrade.test.ts, the test sets PRAGMA foreign_keys = OFF before inserting a split Version for upgradeVersionStorage in src/features/versions/upgrade.ts. Foreign keys are on in the test database, and an orphan exists only in a Library where the reference was never enforced. Leaving keys on would reject the seed insert and the orphan cleanup would never run.

Governs: `src/test/unit/features/versions/upgrade.test.ts`

### Upgrade batch test seeds manual Versions so retention cannot drop any before the conversion loop

In src/test/unit/features/versions/upgrade.test.ts, seedInline uses the manual trigger for all 25 rows before upgradeVersionStorage in src/features/versions/upgrade.ts. Manual Versions are always kept, so all 25 reach the conversion loop and the batch size check measures conversion batches. Seeding automatic Versions would let retention drop some rows and the converted count would no longer measure batching.

Governs: `src/test/unit/features/versions/upgrade.test.ts`

### Upgrade bring-back helper seeds a legacy inline Version as a Restore or the returning author Library would

In src/test/unit/features/versions/upgrade.test.ts, bringBackInline inserts a legacy inline Version row for scheduleVersionStorageUpgrade in src/features/versions/upgrade.ts. That row stands in for a Restore or the author Library returning with an old inline Version. Seeding a split Version would not exercise the scheduler rerun for a reappearing inline row.

Governs: `src/test/unit/features/versions/upgrade.test.ts`

### Version storage upgrade scheduler asks for the Library only after the launch Backup settles

In src/test/unit/features/versions/upgrade.test.ts, mockGetDatabase call count stays unchanged after scheduleVersionStorageUpgrade in src/features/versions/upgrade.ts returns. The scheduler runs synchronously up to its first await only after the launch Backup settles gate, so an early start would already have asked for the Library. Starting early would run the upgrade before the safety Backup the gate protects.

Governs: `src/features/versions/upgrade.ts`, `src/test/unit/features/versions/upgrade.test.ts`

### expectedKept sorts the retention kept set so it can compare with the sorted DB ids

In src/test/unit/features/versions/version-store.test.ts, expectedKept spreads retainVersions into an array and sorts it. retainVersions returns a Set whose iteration order follows retention insertion, while keptIds returns DB ids sorted alphabetically, and the retention tests compare the two arrays with toEqual. Removing the sort makes those comparisons order sensitive and fails them even when the kept sets match.

Governs: `src/test/unit/features/versions/version-store.test.ts`

### The inline-row fixture puts its inline Version on another Book because the upgrade gate is Library-wide

In src/test/unit/features/versions/version-store.test.ts, seedInlineRowOnOtherBook inserts one inline Version on book-2 while the seeded history sits on book-1. The upgrade gate holds retention for the whole Library while any inline Version waits for conversion, not only for that Version's Book. Putting the row on book-1 would let the tests pass even if the gate were wrongly scoped per Book.

Governs: `src/test/unit/features/versions/version-store.test.ts`

### The idle Checkpoint spec inserts more than the word threshold so the timer arms

e2e/specs/versions.spec.ts types 320 words before saving because useAutoCheckpoint in src/features/versions/useAutoCheckpoint.ts arms its timer only when the Book word count moves by VERSION_CHECKPOINT_WORD_THRESHOLD, 300 in src/constants.ts. A shorter insert leaves the timer unarmed, so the History assertion finds no Auto checkpoint. The inserted count is test data that must stay above the constant.

Governs: `e2e/specs/versions.spec.ts`, `src/features/versions/useAutoCheckpoint.ts`, `src/constants.ts`

### The idle Checkpoint spec waits for Saved before advancing the clock because the timer arms from the stored word count

e2e/specs/versions.spec.ts waits for the Saved text before it runs the fake clock past VERSION_CHECKPOINT_IDLE_MS. totalBookWordCount in src/pages/BookEditor.tsx sums the stored chapter rows, so the word count delta that arms useAutoCheckpoint appears only once the save writes the chapter. Advancing the clock before the save lands can run the jump before the timer is armed, so no Auto checkpoint is written.

Governs: `e2e/specs/versions.spec.ts`, `src/pages/BookEditor.ts`

### The restore spec opens Preview from the pre-restore row instead of from retained focus

e2e/specs/versions.spec.ts walks the roving focus onto the pre-restore Checkpoint row and presses that row's own Preview button after a Restore. Pressing whichever control retained focus after the list refresh can open Compare or another row, so the assertion would not read the pre-restore snapshot that holds the unsaved text. The spec never relies on focus retention across the refresh.

Governs: `e2e/specs/versions.spec.ts`
