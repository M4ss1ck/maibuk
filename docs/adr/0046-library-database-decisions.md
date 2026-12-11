---
status: accepted
---

# Library database decisions

Decisions behind the Library's SQLite layer, its exports and Backups, the sync bookkeeping kept beside it, the Book and Chapter write paths in src/features/books and src/features/chapters, and import and markdown conversion in src/features/import and src/features/markdown, recovered from code comments under ADR 0045. Each one names the code it governs.

## Decisions

### Web atomic loads refuse ATTACH because the web engine has no authorizer

`runAtomic` in `src/lib/db/atomic.ts` rejects any statement matching `ATTACH_RE` before it opens the transaction. Desktop and Android refuse ATTACH through the SQLite authorizer installed on every pooled connection in `src-tauri/src/library_db.rs`, but the web SQLite WASM engine has no authorizer and SQLite permits ATTACH inside a transaction (#196). Removing the check lets a loaded dump attach and write to other database files on web.

Governs: `src/lib/db/atomic.ts`

### runAtomic runs its whole transaction synchronously

`runAtomic` in `src/lib/db/atomic.ts` issues BEGIN, every statement, and COMMIT without yielding, because the engines it drives (`MemoryDatabaseAdapter`, the web Library Worker) are single-threaded and in-process. Making it async would let another caller's statement run inside the open transaction, so an unrelated write could be committed or rolled back with the load.

Governs: `src/lib/db/atomic.ts`

### runAtomic swallows a failing ROLLBACK so the original error surfaces

`runAtomic` in `src/lib/db/atomic.ts` wraps both of its ROLLBACK calls in an empty catch. SQLite already rolls back the transaction on some errors (for example SQLITE_FULL or an interrupted COMMIT), and the explicit ROLLBACK then throws "no transaction is active"; the caller must see the statement or commit failure as an `AtomicStatementError`, not the rollback noise.

Governs: `src/lib/db/atomic.ts`

### The Library compacts itself on open when free pages pass a size and ratio threshold

SQLite keeps deleted rows as free pages and never shrinks its file on its own; one desktop Library reached 2.8 GB while holding 77 MB of data. `compactLibrary` in `src/lib/db/compact.ts` runs VACUUM when free pages reach both `COMPACT_MIN_FREE_BYTES` (32 MB) and `COMPACT_MIN_FREE_RATIO` (25%), so small Libraries never pay the rewrite. Dropping either threshold makes every open vacuum, or lets files grow without bound.

Governs: `src/lib/db/compact.ts`

### Compaction runs during Library open, before any read or write, and never blocks the open

`openAuthorDatabase` in `src/lib/db/index.ts` calls `compactLibrary` after `initializeSchema` and before publishing the adapter, so VACUUM never runs under a live reader or writer. `compactLibrary` catches every error and returns null: VACUUM is atomic, so a failure leaves the file unchanged, and a Library that cannot be compacted must still open. Moving compaction later or letting it throw risks VACUUM racing app writes or the author seeing an empty Library.

Governs: `src/lib/db/compact.ts`

### compactLibrary checkpoints the WAL with TRUNCATE after VACUUM

In WAL mode VACUUM writes the rewritten pages to the WAL, and the main file only shrinks once they are checkpointed. `compactLibrary` in `src/lib/db/compact.ts` runs `PRAGMA wal_checkpoint(TRUNCATE)` right after VACUUM; removing it leaves the file at its old size (and a large WAL) until some later checkpoint.

Governs: `src/lib/db/compact.ts`

### The Library Worker installs the opfs-sahpool VFS once and keeps it across closes

`createDbWorkerHandler` in `src/lib/db/db-worker-handler.ts` stores the `SAHPoolUtil` in `library.pool` with `??=` and never clears it in `closeLibrary`. The pool holds the OPFS access handles, so one Worker can close and reopen the Library (for example after a failed migration or an import) without installing the VFS a second time; resetting the pool on close makes the reopen try to reinstall over handles it already holds.

Governs: `src/lib/db/db-worker-handler.ts`

### The opfs-sahpool VFS installs with preserveOnInitFailure and clearOnInit off

`open` in `src/lib/db/db-worker-handler.ts` installs the VFS with `clearOnInit: false` and `preserveOnInitFailure: true`. A second tab fails to install because the first tab holds the exclusive OPFS lock (ADR 0035); without these options the failed install can clear the pool directory and destroy the Library the other tab is using.

Governs: `src/lib/db/db-worker-handler.ts`

### importBytes closes the Library before replacing its OPFS file

`importBytes` in `src/lib/db/db-worker-handler.ts` calls `closeLibrary` before `pool.importDb`, because the sahpool VFS overwrites the file through the same access handle an open database uses. Importing under an open connection corrupts the Library or leaves the old connection reading replaced pages.

Governs: `src/lib/db/db-worker-handler.ts`

### An OPFS import that is not a Maibuk Library is removed so the migration retries

`importBytes` in `src/lib/db/db-worker-handler.ts` runs `PRAGMA schema_version` and `SELECT count(*) FROM books` on the imported file and unlinks it on any failure. The IndexedDB-to-OPFS move (ADR 0035) keeps the IndexedDB copy until the first successful OPFS open, so removing a bad import makes the next launch retry the move; keeping it would open an empty-looking Library and stop the retry.

Governs: `src/lib/db/db-worker-handler.ts`

### getAuthorDatabase drops a failed open promise so the next call retries

`getAuthorDatabase` in `src/lib/db/index.ts` memoizes the open in `dbPromise` but resets it to null when the open rejects. Keeping the rejected promise would make every later `getDatabase()` reject for the rest of the session, and the Library would look empty with no way to recover short of a restart.

Governs: `src/lib/db/index.ts`

### Opening the Library retries a few times on a short backoff

`openAuthorDatabase` in `src/lib/db/index.ts` retries a failed open after the delays in `DATABASE_OPEN_RETRY_DELAYS_MS` (250 ms, 1 s, 3 s) before giving up. A Library file held busy by a closing process or a slow first migration usually frees up within seconds, so a single attempt would show an error the author could have avoided.

Governs: `src/lib/db/index.ts`

### A Library locked by another tab fails fast instead of retrying

`isLibraryLocked` in `src/lib/db/index.ts` makes `openAuthorDatabase` stop retrying when the web adapter throws an error named `LibraryLockedError`. Another tab holding the opfs-sahpool lock (ADR 0035) does not free up on its own, so retrying only delays the locked screen and its Try again. The check matches `error.name` instead of importing the class so the shared opener stays free of web platform imports.

Governs: `src/lib/db/index.ts`

### version_tombstones and sync_state are device-local and stay out of SQL backups

`version_tombstones` (Versions deleted or renamed here whose remote copy still has to be tombstoned, ADR 0033) and `sync_state` (each Book's and Note's base from its last successful sync, `src/features/sync/sync-state.ts`) describe this device's sync position, so neither is listed in `SQL_EXPORT_TABLES` in `src/lib/db/sql-export-format.ts`, and a Restore clears `sync_state` (`RESTORE_DELETE_TABLES`) so the restored Library is compared afresh. Backing them up would replay another device's pending remote deletes or make sync trust bases that do not describe the restored rows.

Governs: `src/lib/db/index.ts`

### SQL dumps run inside the Version write lock

`exportDatabase` in `src/lib/db/index.ts` wraps `exportData` in `withVersionWrites` from `src/features/versions/content-store.ts`. The dump reads page by page, writing `book_versions` before the content tables (`version_blobs`, `book_version_chapters`, `book_version_assets`), so a Version deleted or pruned mid-dump would leave rows pointing at content the dump no longer contains. Dropping the lock produces backups with split Versions that cannot be restored.

Governs: `src/lib/db/index.ts`

### Database File loads turn INSERTs into ON CONFLICT DO UPDATE upserts

`normaliseToUpsert` in `src/lib/db/index.ts` rewrites each dump INSERT with a column list into `INSERT ... ON CONFLICT DO UPDATE SET col = excluded.col`. `INSERT OR REPLACE` deletes the existing row first, and on desktop, where sqlx enables `foreign_keys`, that delete cascades to the Book's Chapters and Checkpoints; a plain INSERT fails on UNIQUE constraints. Only INSERTs without a column list keep OR REPLACE, and no Maibuk export writes those.

Governs: `src/lib/db/index.ts`

### importDatabase drops a dump's transaction control statements

`importDatabase` in `src/lib/db/index.ts` filters out statements for which `isTransactionControl` from `src/lib/db/atomic.ts` is true before the load. The load runs as one transaction through `executeAtomic`, which refuses BEGIN, COMMIT, END, ROLLBACK, SAVEPOINT, and RELEASE; dumps that carry their own BEGIN/COMMIT would otherwise fail to load, or split the transaction on an engine that did not refuse them.

Governs: `src/lib/db/index.ts`

### Loading an older dump resets overwritten split Versions to inline

`importDatabase` in `src/lib/db/index.ts` appends an UPDATE that sets `book_versions.format = 'inline'` where a row is marked split but its snapshot still carries Chapters. A format-1 dump upserts its whole-Book snapshot over a split row without touching `format`, so the row would claim to be split while holding inline content; resetting it lets the split upgrade (ADR 0032) convert it again instead of keeping the duplicated text.

Governs: `src/lib/db/index.ts`

### MemoryDatabaseAdapter exports through the same SQL dump exporter as production

`MemoryDatabaseAdapter.exportData` in `src/lib/db/memory-database.ts` calls `exportSqlDump` from `src/lib/db/sql-export.ts`, the exporter the Tauri and web adapters use. A hand-written dump here once included canvases while production dumps did not, which hid a Backup Restore that deleted every Canvas. Giving the test and Tutorial adapter its own exporter lets tests pass on dumps production never writes.

Governs: `src/lib/db/memory-database.ts`

### Fresh in-memory and OPFS Libraries use a 4096-byte page size

`createMemoryDatabase` in `src/lib/db/memory-database.ts` and `openPooled` and `openMemory` in `src/lib/db/db-worker-handler.ts` run `PRAGMA page_size = 4096` on a new, empty Library, because the official SQLite WASM build defaults to 8192 while the engine it replaced, and the Library size checks and compaction thresholds in `src/lib/db/compact.ts`, use 4096. An imported or existing file keeps its own page size. Dropping the pragma changes the page accounting those checks and their tests were written against.

Governs: `src/lib/db/memory-database.ts`

### The SQL dump formatter imports nothing from client code besides the Plugin table-name constants

src/lib/db/sql-export-format.ts holds the pure dump formatting (SQL_EXPORT_TABLES, formatExportInsertStatements, assembleSqlDump) that both the sql-export worker and the in-thread formatSqlDump path use, so both emit identical output for the same rows. It imports only the Plugin table-name constants from src/features/plugins/tables, which keeps the sql-export.worker.ts bundle free of client code. Importing stores or UI modules here would pull them into the worker bundle.

Governs: `src/lib/db/sql-export-format.ts`

### Restore detects pre-Canvas dumps by the missing Canvases section title and keeps the device's Canvases

CANVASES_SECTION_TITLE in src/lib/db/sql-export-format.ts is the section header backup-service.ts looks for when restoring. Dumps made before Canvases joined the export have no such section, and restore uses its absence to keep the device's existing Canvases instead of wiping them. Renaming the title breaks that detection and loses Canvases on restore of new dumps or old ones.

Governs: `src/lib/db/sql-export-format.ts`

### Restore detects pre-Plugin-storage dumps by the missing Plugin section titles and keeps the device's Plugin data

PLUGIN_SECTION_TITLES in src/lib/db/sql-export-format.ts are the section headers backup-service.ts looks for when restoring. Dumps made before Plugin storage joined the export have none of them, and restore uses that to keep the device's Plugin data. Renaming a title breaks the detection and wipes Plugin data on restore.

Governs: `src/lib/db/sql-export-format.ts`

### The SQL dump has a fixed table set and order, and new tables are appended last

SQL_EXPORT_TABLES in src/lib/db/sql-export-format.ts fixes which tables a dump contains and in what order, because backups must restore across app versions. New tables (Plugin storage, Version content) are appended at the end so the sections an older app wrote keep their exact layout. Reordering or inserting in the middle changes the dump layout older readers and section-title detection rely on.

Governs: `src/lib/db/sql-export-format.ts`

### SQL export yields to the event loop between pages

readTablePages in src/lib/db/sql-export.ts awaits a setTimeout(0) yield (yieldToEventLoop) between pages so a large export does not block the thread it runs on while the worker formats the previous page. Removing the yield makes a big backup freeze the UI on Tauri, where reads run on the main thread.

Governs: `src/lib/db/sql-export.ts`

### The Library Worker formats the SQL dump in its own thread with formatSqlDump

formatSqlDump in src/lib/db/sql-export.ts formats the whole dump in the current thread. The web Library Worker (db-worker-handler.ts, op exportSqlDump) calls it directly because its rows cannot be pulled from another context, and exportSqlDump also falls back to it when the Worker API is unavailable. Routing the Library Worker through the sql-export worker would need the rows to leave the Worker that owns them.

Governs: `src/lib/db/sql-export.ts`

### The sql-export worker client latches the first worker failure and rejects every later request

exportViaWorker in src/lib/db/sql-export.ts records the first fatal worker error (onerror, onmessageerror) in workerFailed, even when no request is pending, for example during a page read, and every later request rejects immediately. Worker failures must reject so a safety backup fails loudly. Without the latch a failure between requests leaves the next request waiting forever for an acknowledgement.

Governs: `src/lib/db/sql-export.ts`

### SQL export falls back to in-thread formatting only when the Worker API is missing, never after a worker error

exportSqlDump in src/lib/db/sql-export.ts uses formatSqlDump only when no worker factory exists (typeof Worker is undefined). A created worker that later errors rejects the export instead of silently retrying in-thread, so a broken worker surfaces as a failed backup rather than being masked. Adding a catch-and-fallback would hide worker failures.

Governs: `src/lib/db/sql-export.ts`

### Dump section headers are read only from SQL line comments outside quoted strings

parseSqlLineComments in src/lib/db/sql-parser.ts returns only the -- line comments that sit outside quoted strings, and backup-service.ts detects dump sections (CANVASES_SECTION_TITLE, PLUGIN_SECTION_TITLES) from that list. A text search over the raw dump would mistake a Chapter or Note value containing '-- Canvases' for a section header and change what restore keeps.

Governs: `src/lib/db/sql-parser.ts`

### Rows from the official SQLite WASM are converted to Numbers and plain objects at the engine boundary

toLibraryValue and toLibraryRow in src/lib/db/sqlite-parity.ts convert every BigInt INTEGER to a Number and every null-prototype row to a plain object, because the official @sqlite.org/sqlite-wasm build returns those shapes while every store and test expects what the replaced sql.js engine returned. The Number conversion is lossy exactly where the old engine was. Removing it hands BigInts and null-prototype objects to stores that compare, spread, and JSON-encode rows.

Governs: `src/lib/db/sqlite-parity.ts`

### SQLite errors are stripped of the official build's result-code prefix, and the result name is kept as code

toLibraryError in src/lib/db/sqlite-parity.ts removes the 'SQLITE_X: sqlite3 result code N: ' prefix the official SQLite WASM build adds to error messages, because callers and tests match on SQLite's bare message as the replaced sql.js engine threw it. The result name is kept on error.code for callers that branch on it. Dropping the strip breaks message matching; dropping the code loses constraint-type branching.

Governs: `src/lib/db/sqlite-parity.ts`

### Every Library Worker failure crosses postMessage as plain SerializedDbError data and is rebuilt on the page

src/lib/db/worker-protocol.ts gives each DbRequest an id the DbResponse carries back, and serializeDbError turns any thrown value into plain data (name, message, AtomicStatementError index/detail/total, SQLite result code) that rebuildDbError turns back into a real Error. Structured clone of a thrown Error loses its subclass and custom fields, so sending errors as-is would lose AtomicStatementError and the code that callers branch on.

Governs: `src/lib/db/worker-protocol.ts`

### serializeDbError keeps the name of non-Error thrown objects such as a DOMException

serializeDbError in src/lib/db/worker-protocol.ts has a branch for thrown objects that are not Error instances, because jsdom's DOMException is not an Error subclass. A storage quota failure must keep its name across the Worker boundary so the page can map it to its own error code. Dropping the branch turns a quota failure into a generic error.

Governs: `src/lib/db/worker-protocol.ts`

### The streak aggregate cache keys its window on today's local date

src/lib/metrics/MetricsService.ts computeStreakAggregate stores today's local date as the cache entry's windowStart, so the `streak:current` cache invalidates at the local-day boundary. currentStreak and daysThisWeek/Month change with the date even when no new events arrive; keying only on the source high watermark would serve yesterday's streak.

Governs: `src/lib/metrics/MetricsService.ts`

### Tauri Backups write the SQL dump in bounded chunks

src/lib/platform/tauri/backup.ts writeSqlInChunks appends the dump in SQL_WRITE_CHUNK_BYTES pieces because Android's IPC bridge materializes each message as one Java String, and a whole-database dump in one call overflows the 256 MB heap cap. A single writeFile call fails Backups of large Libraries on Android.

Governs: `src/lib/platform/tauri/backup.ts`

### Web backup reads accept legacy rows whose dump is stored as SQL text

`LegacyStoredBackup` in `src/lib/platform/web/backup.ts` types the `sql` field as `Uint8Array | string`, because IndexedDB rows written before the dump was carried as bytes still store SQL text. `readBackup` must keep handling the string form; narrowing it to bytes makes those older Backups unreadable and unrestorable.

Governs: `src/lib/platform/web/backup.ts`

### Library Worker request bytes are cloned, not transferred

`WorkerTransport.request` in `src/lib/platform/web/db-client.ts` posts messages without a transfer list, so any bytes are cloned into the Library Worker. A failed migration of legacy Library bytes must open the same bytes again in memory, and transferring the buffer would detach it on the page side and lose them.

Governs: `src/lib/platform/web/db-client.ts`

### The Library Worker runs requests one at a time in arrival order

`src/lib/platform/web/db-worker.ts` chains every incoming request onto a single promise queue, so requests run serially. An atomic load arrives as one message, and the queue is what stops any other request from interleaving with it. Handling messages concurrently would let writes land in the middle of an atomic load or transaction and corrupt the Library.

Governs: `src/lib/platform/web/db-worker.ts`

### A failed read of the legacy web Library rejects instead of reading as nothing saved

`loadFromIndexedDB` in src/lib/platform/web/legacy-storage.ts rejects when IndexedDB fails to read, so `loadLegacyLibraryBytes` returns null only when no Library was ever saved. Treating a failed read as nothing saved once opened an empty Library whose first write replaced the author's saved one.

Governs: `src/lib/platform/web/legacy-storage.ts`

### The web Library probes OPFS by attempting the VFS install

`openWithLock` in src/lib/platform/web/library-open.ts decides between the `opfs-sahpool` Library and an in-memory one by trying `client.open({ mode: "opfs" })` and falling back on any failure. Feature checks such as the presence of `navigator.storage.getDirectory` report support in private windows and engines where the install still fails, so replacing the attempt with a capability check would leave those authors with no Library at all.

Governs: `src/lib/platform/web/library-open.ts`

### A failed web Library open releases the session lock

`openWebLibrary` in src/lib/platform/web/library-open.ts releases the Web Lock (`WEB_LIBRARY_LOCK_NAME`) when `openWithLock` throws. The lock is held for the session, so leaving it held after a failure makes every retry in that tab report the Library as open in another tab.

Governs: `src/lib/platform/web/library-open.ts`

### The Library pool allows four connections

src-tauri/src/library_db.rs `LIBRARY_POOL_MAX_CONNECTIONS` caps the Library pool at four connections. One author drives one webview, so a few connections cover a write beside a read, while the sqlx default of ten would each hold page and statement caches for the whole session. Raising the cap to the default wastes memory on every desktop and Android launch.

Governs: `src-tauri/src/library_db.rs` symbol `LIBRARY_POOL_MAX_CONNECTIONS`

### Atomic loads carry bound parameters beside plain SQL

src-tauri/src/library_db.rs `AtomicStatement` has a plain shape and a bound shape with `?` parameters. Content travels as bind parameters so it is never escaped into SQL text, where quotes and SQL syntax in author content would break the statement or change its meaning. Removing the bound shape forces escaping and corrupts loads whose content contains quotes.

Governs: `src-tauri/src/library_db.rs` symbol `AtomicStatement`

### Atomic loads hold one immediate write transaction

src-tauri/src/library_db.rs `execute_atomic_on` runs every statement of a Database File load or Backup Restore inside one `BEGIN IMMEDIATE` transaction and refuses transaction control statements. The write lock is held for the whole load, so the Library never sits half applied if a statement fails (#344). Splitting or shortening the transaction can leave a partially applied Library.

Governs: `src-tauri/src/library_db.rs` symbol `execute_atomic_on`

### Atomic loads use `sqlx::query` instead of `raw_sql`

src-tauri/src/library_db.rs `execute_atomic_on` builds each statement with `sqlx::query`, not `raw_sql`. `RawSql::execute` ties the statement borrow to the executor borrow in a way the compiler cannot prove `Send` for a transaction executor, and Tauri commands and spawned tasks must be `Send`. Switching to `raw_sql` breaks compilation of the command and its spawned callers.

Governs: `src-tauri/src/library_db.rs` symbol `execute_atomic_on`

### The Library pool plugin registers right after the sql plugin

src-tauri/src/library_db.rs `init` registers the Library pool plugin immediately after the sql plugin in `src-tauri/src/lib.rs` `run`. Plugin setup runs before Tauri creates any window and the app setup hook does not, so the pool is injected into `DbInstances` before the webview can query it. Moving registration into app setup leaves early queries with no Library pool.

Governs: `src-tauri/src/library_db.rs` symbol `init`

### The Library Search index test mirrors the search schema statements

src-tauri/src/library_db.rs `library_search_fts5_index_works_through_the_authorizer` mirrors the statements in `src/features/search/schema.ts` and the rebuild path in `src/features/search/rebuild.ts`. FTS5 runs `PRAGMA main.data_version` inside its constructor, so the authorizer allows that pragma or the index open fails with code 23, and the second install takes the FTS5 xConnect path instead of xCreate. Changing the authorizer or the mirrored statements without the other breaks Library Search on desktop.

Governs: `src-tauri/src/library_db.rs` symbol `library_search_fts5_index_works_through_the_authorizer`

### deleteBookRow and removeBookRow delete a Book in one atomic batch

In src/features/books/write.ts, deleteBookRow and removeBookRow pass the bookDependentDeletes statements, the books row delete and SWEEP_VERSION_CONTENT from src/features/versions/content-store.ts to one executeAtomic call. A refused Book delete rolls every dependent delete back instead of leaving partial deletions committed. Splitting the deletes into a best-effort loop leaves dependents gone while the Book remains.

Governs: `src/features/books/write.ts`

### Tables with a book_id that survive a Book delete are listed in BOOK_ID_TABLES_THAT_SURVIVE

In src/test/unit/features/books/delete-dependents-cover-schema.test.ts, BOOK_ID_TABLES_THAT_SURVIVE names each table that carries book_id but that bookDependentDeletes in src/features/books/write.ts must not delete, with the reason it survives. The guard holds the delete list to the created schema, so any other book_id table must be deleted with the Book. Dropping the exception list lets a surviving table be deleted with its Book or lets a new table orphan rows on the web.

Governs: `src/test/unit/features/books/delete-dependents-cover-schema.test.ts`

### book_version_chapters survives a Chapter delete because it belongs to a Version

In src/test/unit/features/books/delete-dependents-cover-schema.test.ts, CHAPTER_ID_TABLES_THAT_SURVIVE lists book_version_chapters as the one table naming a Chapter that chapterDependentDeletes in src/features/chapters/write.ts does not delete. The manifest rows belong to a Version, and SWEEP_VERSION_CONTENT in src/features/versions/content-store.ts removes rows no Version references. Deleting them with the live Chapter destroys Version content the Version still owns.

Governs: `src/test/unit/features/books/delete-dependents-cover-schema.test.ts`

### Backup test entries take strictly increasing timestamps from a counter

In src/test/unit/features/backup/backup-concurrency.test.ts and src/test/unit/features/backup/backup-service.test.ts, createMockAdapter stamps each saved entry with new Date(Date.now() + counter++ * 1000) from a local counter. The strictly increasing createdAt values keep Backup list ordering deterministic, so sort assertions never depend on two saves landing in the same millisecond. Stamping with plain Date.now() makes same-millisecond saves tie and flakes the ordering.

Governs: `src/test/unit/features/backup/backup-concurrency.test.ts`, `src/test/unit/features/backup/backup-service.test.ts`
### Rejects stale book reads by ticket and epoch

src/features/books/store.ts applyRead and readFreshBooks reject a read issued before a newer applied read or a store write, so fresher books state stays in place.

Governs: `src/features/books/store.ts`

### Write epoch invalidates earlier book reads

src/features/books/store.ts writeEpoch rises on every books-setting store write, and applyRead treats a differing epoch at issue as a stale write.

Governs: `src/features/books/store.ts`

### Books read retries once and then applies anyway

src/features/books/store.ts readFreshBooks re-reads once after a stale-write outcome, and a second stale-write outcome still marks the ticket applied so books data reaches the store.

Governs: `src/features/books/store.ts`

### Refresh keeps the open editor mounted

src/features/books/store.ts refreshBooks re-reads through readFreshBooks without flipping isLoading or updating last_opened_at, so an open BookEditor stays mounted on fresh rows.

Governs: `src/features/books/store.ts`

### Last opened stays navigation state with no Change

src/features/books/store.ts loadBook updates last_opened_at by direct execute and emits no Change, keeping opening a book out of the sync change contract.

Governs: `src/features/books/store.ts`

### Derived word count never moves Last Edited

src/features/books/store.ts updateWordCount calls books/write.ts updateBookWordCountRow, which updates word_count and updated_at only, so a recompute never moves Last Edited or emits a Change.

Governs: `src/features/books/store.ts`

### Last Edited moves only on content changes

src/features/books/types.ts Book.contentUpdatedAt records user-facing Last Edited, and books/write.ts bookContentChanged plus chapters/write.ts touchParentBook move it only for title, details, cover, and chapter text changes.

Governs: `src/features/books/types.ts`

### Content clock stays separate from sync clock

src/features/books/write.ts createBookRow and updateBookRow set content_updated_at only for content changes and always bump updated_at as the sync conflict clock.

Governs: `src/features/books/write.ts`

### Legacy rows fall back to updated_at for Last Edited

src/features/books/write.ts toBook maps a null content_updated_at to updated_at, so rows created before the column existed still show a Last Edited.

Governs: `src/features/books/write.ts`

### Read-back failure still emits the durable write

src/features/books/write.ts createBookRow catches a readBook failure after insert, falls back to the inserted values, and emits the Change before returning.

Governs: `src/features/books/write.ts`

### Search fields share the save atomic batch

src/features/books/write.ts updateBookRow computes final title, subtitle, and description before executeAtomic, and bookSearchStatements join that same batch as the book update.

Governs: `src/features/books/write.ts`

### Stored result is captured before emission awaits

src/features/books/write.ts updateBookRow reads the stored book before emitChange, so a later save does not replace the value this call returns.

Governs: `src/features/books/write.ts`

### Word count recompute skips Last Edited and Change

src/features/books/write.ts updateBookWordCountRow executes only word_count and updated_at, so the derived recompute never moves content_updated_at and emits no Change.

Governs: `src/features/books/write.ts`

### Remote delete records no tombstone

src/features/books/write.ts removeBookRow deletes without recordTombstone because the server already holds the deletion, so a later pull can still bring the book back.

Governs: `src/features/books/write.ts`

### Snapshot apply classifies before preserving Last Edited

src/features/books/write.ts applyBookSnapshotData normalizes chapters, classifies against current rows, preserves existing Last Edited on metadata-only pulls, stamps local restores as fresh edits, and link-indexes without failing the apply.

Governs: `src/features/books/write.ts`

### Snapshot classification uses normalized content

src/features/books/write.ts applyBookSnapshotData normalizes snapshot chapters first, then compares normalized title, content, and synopsis against current rows to classify the Change.

Governs: `src/features/books/write.ts`

### Duplicate chapter ids refuse the snapshot

src/features/books/write.ts applyBookSnapshotData rejects a repeated chapter id before writing, because the later ON CONFLICT upsert would silently replace the earlier chapter.

Governs: `src/features/books/write.ts`

### Metadata pull preserves Last Edited

src/features/books/write.ts applyBookSnapshotData keeps bookContentUpdatedAt from the existing row on a same-book same-chapters pull while bookUpdatedAt follows the snapshot.

Governs: `src/features/books/write.ts`

### Book upsert never uses INSERT OR REPLACE

src/features/books/write.ts applyBookSnapshotData inserts books with ON CONFLICT DO UPDATE and never INSERT OR REPLACE, so desktop foreign_keys cannot cascade-delete Checkpoints, assets, and EPUB structure.

Governs: `src/features/books/write.ts`

### Atomic errors unwrap for the author message

src/features/books/write.ts applyBookSnapshotData reads AtomicStatementError detail in the chapter catch, so the thrown message keeps engine detail beside chapter position and title.

Governs: `src/features/books/write.ts`

### Persisted snapshot progress still emits on failure

src/features/books/write.ts applyBookSnapshotData emits the book Change in the applyChapters catch before rethrowing, because the book row and earlier chapters already persist.

Governs: `src/features/books/write.ts`

### Snapshot result is captured before unrelated awaits

src/features/books/write.ts applyBookSnapshotData reads stored book and chapters before link indexing and emitChange, so a later save does not replace the rows this apply returns.

Governs: `src/features/books/write.ts`

### Derived link index failure never fails a persisted apply

src/features/books/write.ts applyBookSnapshotData awaits reindexSource with a catch per chapter, so derived link index data never turns a persisted snapshot apply into a failure.

Governs: `src/features/books/write.ts`

### Chapter refresh keeps selection and editor mounted

src/features/chapters/store.ts refreshChapters returns early for a non-loaded book, never flips isLoading, and replaces the open chapter with its fresh row, so the editor stays mounted in place.

Governs: `src/features/chapters/store.ts`

### Removed open chapter clears selection for auto-select

src/features/chapters/store.ts refreshChapters sets currentChapter to the fresh row by open id or null, so BookEditor auto-select picks a surviving chapter after a pull removes the open one.

Governs: `src/features/chapters/store.ts`

### Chapter Changes use the containing Book entity

src/features/chapters/write.ts createChapterRow, updateChapterRow, deleteChapterRow, and reorderChapterRows emit Changes with entity book and the containing Book id, so a Chapter edit counts as a Book edit for sync.

Governs: `src/features/chapters/write.ts`

### Chapter content changes advance Book Last Edited

src/features/chapters/write.ts updateChapterRow sets contentChanged only for title, body, and synopsis changes, and touchParentBook advances the containing Book Last Edited only then.

Governs: `src/features/chapters/write.ts`

### Local and snapshot writes share normalization

src/features/chapters/write.ts normalizeChapterContent serves updateChapterRow, and books/write.ts applyBookSnapshotData imports the same helper for snapshot chapters.

Governs: `src/features/chapters/write.ts`

### Persisted chapter signal survives parent touch failure

src/features/chapters/write.ts createChapterRow captures parentError from touchParentBook, emits the content Change for the persisted chapter, then throws the parent failure instead of swallowing it.

Governs: `src/features/chapters/write.ts`

### Chapter result is captured before emission awaits

src/features/chapters/write.ts createChapterRow reads the stored chapter before emitChange, so a later save does not replace the chapter this create returns.

Governs: `src/features/chapters/write.ts`

### Retry repairs a missed parent Last Edited touch

src/features/chapters/write.ts updateChapterRow compares book content stamp with the chapter stamp before the write, and shouldTouchParent repairs the book only when the earlier content edit never touched it.

Governs: `src/features/chapters/write.ts`

### Chapter save and index share one atomic batch

src/features/chapters/write.ts updateChapterRow runs the chapter UPDATE and chapterSearchStatements in one executeAtomic batch, so an index failure never leaves a silently unsearchable persisted chapter.

Governs: `src/features/chapters/write.ts`

### Updated chapter is captured before later awaits

src/features/chapters/write.ts updateChapterRow reads the stored chapter before touchParentBook, reindexSource, and emitChange, so a later save does not replace the chapter this update returns.

Governs: `src/features/chapters/write.ts`

### Word count alone never moves Book Last Edited

src/features/chapters/write.ts updateChapterRow gates touchParentBook on shouldTouchParent, emits before throwing parentError, so a recomputed word count alone never moves the containing Book Last Edited.

Governs: `src/features/chapters/write.ts`

### Derived link index failure never fails a persisted save

src/features/chapters/write.ts updateChapterRow awaits reindexSource with a catch after the durable update, so derived link index data never fails the persisted chapter save.

Governs: `src/features/chapters/write.ts`

### Chapter delete keeps its signal after parent failure

src/features/chapters/write.ts deleteChapterRow deletes in an atomic batch, tries the parent book stamp, emits the content Change, and then throws any parent failure.

Governs: `src/features/chapters/write.ts`

### Reorder notifies only for persisted book-scoped rows

src/features/chapters/write.ts reorderChapterRows scopes each UPDATE by book_id, counts rowsAffected, emits a metadata Change only when persisted is greater than zero, and emits that progress before rethrowing a failed statement.

Governs: `src/features/chapters/write.ts`

### cleanupPartialImport deletes failed imports without a tombstone

cleanupPartialImport in src/features/import/epub-import-service.ts removes a half-imported Book through removeBookRow with local origin and records no tombstone because the failed import never syncs.

Governs: `src/features/import/epub-import-service.ts`

### cleanupPartialImport never masks the import error

cleanupPartialImport in src/features/import/epub-import-service.ts swallows cleanup failures so importEpubProject rethrows the original import error.

Governs: `src/features/import/epub-import-service.ts`

### rewriteImportedInternalLinks accepts package-relative hrefs

rewriteImportedInternalLinks in src/features/import/internal-link-rewrite.ts falls back to the original href as a package-relative path when the resolved path misses, so hrefs from a previous export still resolve.

Governs: `src/features/import/internal-link-rewrite.ts`

### looksLikeMarkdown requires strong or two distinct signals

looksLikeMarkdown in src/features/markdown/detect-markdown.ts returns true only for one strong signal or two distinct weak signals so plain prose with a stray dash or number stays plain text.

Governs: `src/features/markdown/detect-markdown.ts`

### markdownToEditorHtml mirrors import normalisation

markdownToEditorHtml in src/features/markdown/markdown-to-html.ts demotes headings deeper than h3 and unwraps disallowed elements because it mirrors import normalisation in xhtml-to-editor.

Governs: `src/features/markdown/markdown-to-html.ts`

### ALLOWED_ELEMENTS follows the editor schema

ALLOWED_ELEMENTS in src/features/markdown/markdown-to-html.ts limits markdown conversion to block and inline elements the editor schema understands, unwrapping anything outside that set.

Governs: `src/features/markdown/markdown-to-html.ts`
