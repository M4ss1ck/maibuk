---
status: accepted
---

# Sync decisions

Decisions in Sync (src/features/sync/), recovered from code comments under ADR 0045. They refine ADRs 0006 and 0007.

## Decisions

### Auth keep-alive re-evaluates the refresh policy while the app runs

In src/features/sync/auth-keep-alive.ts, installAuthKeepAlive re-evaluates the refresh policy on a timer and on network reconnect, window focus, and visibility return. Launch-time verification alone lets the session token lapse when the app stays open in the tray or asleep past the token lifetime or launches offline.

Governs: `src/features/sync/auth-keep-alive.ts`

### PocketBase token renewal happens well before expiry because PocketBase has no refresh tokens

In src/features/sync/auth-policy.ts, shouldRefreshAuth renews the PocketBase token well before its expiry because authRefresh works only while the current token is still valid and user tokens live 7 days by default. Waiting until expiry leaves no valid token to refresh and the sync session ends.

Governs: `src/features/sync/auth-policy.ts`

### Auth refresh runs at most once per refresh interval during long sessions

In src/features/sync/auth-policy.ts, AUTH_REFRESH_INTERVAL_MS caps how often shouldRefreshAuth renews a still-valid token while the app stays open through tray, sleep, and long sessions. Removing the cap refreshes on every keep-alive check, and stretching it past the expiry margin lets a long open session lapse.

Governs: `src/features/sync/auth-policy.ts`

### An unverified since launch session always attempts refresh

In src/features/sync/auth-policy.ts, shouldRefreshAuth returns true when authVerified is false, covering an offline start or a failed launch refresh. Gating refresh on local verification leaves the session unverified indefinitely, and anything relying on it treats an unconfirmed session as confirmed.

Governs: `src/features/sync/auth-policy.ts`

### An unreadable token refreshes so the server decides

In src/features/sync/auth-policy.ts, shouldRefreshAuth treats a token with no readable expiry as due for refresh. Judging such a token locally is impossible, so gating on a readable expiry strands the session without a server answer.

Governs: `src/features/sync/auth-policy.ts`

### Automatic sync never prompts and defers true Conflicts to manual sync

In src/features/sync/auto-sync.ts, deferConflicts resolves every automatic sync conflict as skip so automatic syncs never prompt. A true Conflict where both sides changed waits for a manual sync, and resolving it automatically would discard one side without the author choosing.

Governs: `src/features/sync/auto-sync.ts`

### Launch Auto Sync counts as settled when it can never run

In src/features/sync/auto-sync.ts, hasLaunchAutoSyncSettled returns true after the launch run decides or when automatic sync is off or no Sync Account is signed in. A device about to Pull the author's Books is not treated as a new author before that point, and treating a pending launch sync as settled mistakes an existing library for a new author's empty one.

Governs: `src/features/sync/auto-sync.ts`

### The Change Feed stays dependency-free so data write paths can import it without the sync stack

In src/features/sync/change-feed.ts, the Change Feed is defined with no imports from the sync stack. Data write paths import ChangeFeed types and emitChange from this file, so adding a sync import creates a cycle and pulls the sync stack into every write path. The file stays dependency-free so write paths can signal Changes from any layer.

Governs: `src/features/sync/change-feed.ts`

### Chapter Changes carry the containing Book id in Change.id

In src/features/sync/change-feed.ts, Change.id holds a Book id, a Note id, or a Canvas id. Chapter edits set id to the containing Book id because Auto Sync and view refresh key synced Changes by Book. Putting a Chapter id in Change.id breaks consumers that look up the Synced Item by that value.

Governs: `src/features/sync/change-feed.ts`

### emitChange awaits subscribers in subscription order and never rejects

In src/features/sync/change-feed.ts, emitChange awaits each ChangeListener in subscription order and catches listener errors. Awaiting lets snapshot apply callers observe the finished view refresh before returning. Catching keeps a failing listener from turning a persisted save into a failure or blocking later subscribers.

Governs: `src/features/sync/change-feed.ts`

### The sync client enforces app invariants the blob-agnostic server does not

In src/features/sync/client.ts, the PocketBase server stores a generic objects envelope and enforces only owner CRUD. Kind vocabulary, key and group conventions, the plaintext and encrypted split, version and metric immutability, and soft-delete-only behavior are enforced in this client instead. Changing the file requires the object contract in the maibuk-sync repository at docs/object-contract.md because the server accepts blobs that violate app invariants.

Governs: `src/features/sync/client.ts`

### The PocketBase client disables auto-cancellation for sync requests

In src/features/sync/client.ts, initClient calls pb.autoCancellation(false) on the PocketBase client. The SDK otherwise cancels a pending request when another request hits the same path, and sync fires many same-collection requests that can surface as spurious connection failures. Disabling it keeps request lifecycle under sync control because sync manages its own sequencing.

Governs: `src/features/sync/client.ts`

### Soft deletes send an empty content value to free the stored payload

In src/features/sync/client.ts, buildObjectFormData appends an empty content value when deleted is true. A soft delete frees the stored payload whether or not the server hook clears the file field, per object contract rule 4. Omitting the empty value can leave payload bytes attached to a tombstone row.

Governs: `src/features/sync/client.ts`

### Sync diagnostics include only field names and codes from validation errors

In src/features/sync/client.ts, objectRequestError includes only field names and machine-readable codes from server validation fields. Validation messages and data can echo submitted values, so including them leaks user content into the user-visible diagnostic. The restriction keeps the Sync Log diagnostic free of submitted values.

Governs: `src/features/sync/client.ts`

### objectRequestError preserves the response shape callers depend on

In src/features/sync/client.ts, objectRequestError returns an Error carrying status and data alongside the augmented message. Metrics duplicate detection and auth status handling read that response shape. Dropping status or data while adding context breaks those caller policies even when the message text still reads correctly.

Governs: `src/features/sync/client.ts`

### Soft-deleted rows retain the unique key a surviving copy must update

In src/features/sync/client.ts, listDeletedObjects returns soft-deleted rows that listObjects hides. Their keys still hold the unique user, app_name, kind, and key identity on the server. A device that still has the item updates the deleted row or removes its copy and never creates a second row.

Governs: `src/features/sync/client.ts`

### softDeleteObject preserves the group on a Version tombstone

In src/features/sync/client.ts, softDeleteObject passes the existing group when it updates a row for a soft delete. A Version tombstone is found by its Book in the group field, and an update without group blanks that field. Losing the group makes the deleted Version undiscoverable by Book.

Governs: `src/features/sync/client.ts`

### Metric events upload as compact segments keyed by client_id

In src/features/sync/client.ts, metric event uploads use compact aggregate segment rows over generic objects instead of one remote row per keystroke event. PocketBase generates the system id, so the client-minted segment and tombstone id lives in client_id and maps to the generic object key. Using the server id as the key breaks segment identity and tombstone matching across devices.

Governs: `src/features/sync/client.ts`

### Base64 encoding builds the binary string in bounded chunks

In src/features/sync/crypto.ts, BASE64_CHUNK_SIZE bounds each String.fromCharCode chunk in uint8ArrayToBase64. Passing one argument per byte overflows the engine argument stack on a font-sized input. Chunking keeps encoding working for large synced payloads without changing the base64 output.

Governs: `src/features/sync/crypto.ts`

### Entity Sync never imports UI stores

In src/features/sync/entity-sync.ts, the module never imports UI stores. Store state for settings, versions, and auth is resolved at the public boundary in src/features/sync/sync-engine.ts and passed in through adapter hooks and the run context. Importing a UI store from this module couples the generic flow to store lifecycles and creates the dependency direction the boundary exists to prevent.

Governs: `src/features/sync/entity-sync.ts`

### Entity adapters route remote work through the Remote port

In src/features/sync/entity-sync.ts, EntitySyncAdapter sends remote operations through the EntityRemote port and never directly to the sync client. Local reads and writes go through the existing serializer and checksum paths for the kind. The book adapter beforePull takes the pre-pull Checkpoint, and notes have no beforePull because only Books take that Checkpoint.

Governs: `src/features/sync/entity-sync.ts`

### The production EntityRemote adapter wraps the existing PocketBase client functions

In src/features/sync/remote-port.ts, pocketBaseRemote is the production EntityRemote adapter. It delegates each operation to the existing client functions in src/features/sync/client.ts that the engine called before the port existed, including listRemoteBooks, listRemoteNotes, listRemoteCanvases, their deleted variants, the pull and push blob functions, and deleteRemoteBook, deleteRemoteNote, and deleteRemoteCanvas. Routing the port through those functions preserves their object contract handling and error policies; reimplementing them in the adapter duplicates that handling and lets the two paths drift.

Governs: `src/features/sync/remote-port.ts`

### Kinds supply a legacy raw checksum so unchanged items adopt their base after upgrade

In src/features/sync/entity-sync.ts, EntitySyncAdapter.legacyRawChecksum returns the legacy checksum of the raw snapshot or null when the kind has no pre-checksum history. Notes return null because they have no such history to adopt. Adopting the raw checksum as the Sync Base lets an unchanged item avoid a spurious Conflict on the first sync after upgrading.

Governs: `src/features/sync/entity-sync.ts`

### A soft-deleted remote row is updated or followed, never re-created

In src/features/sync/entity-sync.ts, resolveRemoteDeletion treats a soft-deleted remote row as still holding the server unique identity for the item. An unedited local copy follows the deletion after author confirmation, and an edited copy asks whether to restore by updating the deleted row or delete locally. Re-creating the item creates a duplicate identity failure against the deleted row.

Governs: `src/features/sync/entity-sync.ts`

### A copy without a Sync Base counts as edited in remote deletion handling

In src/features/sync/entity-sync.ts, resolveRemoteDeletion computes editedHere as true when getSyncBase returns no base. Without a base the copy was never agreed with the server through a restore or first sync here, so it may hold work the deletion never saw. Treating it as unedited deletes that unseen work without asking.

Governs: `src/features/sync/entity-sync.ts`

### Confirmed remote deletions flush and recheck before removing the local copy

In src/features/sync/entity-sync.ts, resolveRemoteDeletion flushes pending editor saves and rechecks the checksum after Deletion Review confirmation. The confirmation covers the copy the author reviewed, and an edit made since confirmation is not part of that copy. Removing without the recheck deletes an edit made after confirmation.

Governs: `src/features/sync/entity-sync.ts`

### A read-only item Deleted Elsewhere is removed without a Conflict prompt

In src/features/sync/entity-sync.ts, resolveRemoteDeletion removes the local copy when canPushItem is false for a newer-schema Canvas. The item can never be pushed back, so the push side of the conflict does not exist. Offering the push choice would present a resolution this device cannot carry out.

Governs: `src/features/sync/entity-sync.ts`

### syncEntity adopts a legacy raw checksum as the base for unchanged items

In src/features/sync/entity-sync.ts, syncEntity adopts adapter.legacyRawChecksum(json) as the Sync Base when no base exists and the remote checksum matches it. Items pushed before the checksum ignored navigation state carry the raw snapshot checksum. Without adoption the first sync after upgrading reports a Conflict for an unchanged item. Kinds without that history return null and skip this branch.

Governs: `src/features/sync/entity-sync.ts`

### A remote-only pull flushes and rechecks so a concurrent edit survives

In src/features/sync/entity-sync.ts, syncEntity flushes pending editor saves and rechecks the local checksum on the pull branch of a bidirectional sync. Only the remote side changed when the decision was made, and nobody was asked about edits made while the sync ran. Pulling without the recheck replaces an edit made during the sync run.

Governs: `src/features/sync/entity-sync.ts`

### A read-only item in Conflict pulls the remote change without asking

In src/features/sync/entity-sync.ts, syncEntity pulls without a Conflict prompt when canPushItem is false. The item can never be pushed from this device, so the push side of the conflict does not exist. Asking would offer a choice this device cannot carry out.

Governs: `src/features/sync/entity-sync.ts`

### Each synced kind deletes through its own registered handler

In src/features/sync/entity-sync.ts, EntityDeletionHandler is the one registered delete path for its kind. Every Synced Item kind, book, note, and canvas, has an entry in the registry. A tombstone whose kind has none is skipped and never sent to another kind delete path.

Governs: `src/features/sync/entity-sync.ts`

### Pending deletions without a registered handler stay pending

In src/features/sync/entity-sync.ts, processPendingDeletions dispatches confirmed deletions through the registry keyed by entityType. A tombstone whose kind has no registered handler is skipped and left pending, never sent to another kind delete. Sending it to the wrong handler deletes a different kind of item on the server.

Governs: `src/features/sync/entity-sync.ts`

### The generic collection migration resets metric upload state once

In src/features/sync/migration-reset.ts, ensureGenericCollectionMigration performs a one-time clean-break migration to the generic objects collection. The new collection starts empty, so book, note, and version sync re-upload on their own. Local pushed_at columns and pull watermarks are reset once to force a full metric re-push under the new schema.

Governs: `src/features/sync/migration-reset.ts`

### Pending editor saves flush before sync reads or outside writes touch the Library

In src/features/sync/pending-edits.ts, editors register a debounced-save flush while mounted. Sync reads, applied pulls, and local writes from outside a store flush those pending saves first because editors hold about a second of keystrokes unsaved. Skipping the flush lets those writes replace text that never reached the database.

Governs: `src/features/sync/pending-edits.ts`

### flushPendingEdits runs every flush and rejects if any save failed

In src/features/sync/pending-edits.ts, flushPendingEdits waits for every registered flush with Promise.allSettled and then throws PendingEditsFlushError if any save failed. A failed save does not stop the other saves from landing. Rejecting after all saves settle prevents callers from reading the Library as if the unsaved text never existed.

Governs: `src/features/sync/pending-edits.ts`

### applyBookSnapshot origin decides whether timestamps move

In src/features/sync/serializer.ts, applyBookSnapshot passes origin to applyBookSnapshotData in src/features/books/write.ts. Remote origin for pulls keeps snapshot timestamps, and local origin for Version Restore moves timestamps to now. The emission awaits view refresh, so an open editor shows the new content by the time the returned promise resolves.

Governs: `src/features/sync/serializer.ts`

### Remote removals in the serializer record no tombstone

In src/features/sync/serializer.ts, removeLocalNote, removeLocalCanvas, and removeLocalBook remove an item deleted on another device without recording a tombstone. The server already has the deletion, and a tombstone would block pulling the item if another device restores it. Recording one breaks a later restore pull for that item.

Governs: `src/features/sync/serializer.ts`

### pendingSyncCount keeps the store in syncing state until the last operation settles

In src/features/sync/store.ts, pendingSyncCount counts store-requested syncs that run serialized in the engine while several actions are in flight. It keeps syncStatus at syncing until the last pending operation settles. An earlier completion or error otherwise marks a still-running sync as done.

Governs: `src/features/sync/store.ts`

### Changing the sync server address clears Sync Bases

In src/features/sync/store.ts, setApiUrl calls clearAllSyncBases when the normalized apiUrl changes. Sync Bases compare against one server copies, and another server copies must be compared afresh. Keeping the old bases treats unrelated remote copies as remote edits and manufactures Conflicts.

Governs: `src/features/sync/store.ts`

### Logout clears Sync Bases for the next account

In src/features/sync/store.ts, logout calls clearAllSyncBases before resetting session state. The next account remote copies are unrelated to bases recorded for the previous account. Keeping them compares a new account items against another account Sync Bases.

Governs: `src/features/sync/store.ts`

### verifyAuth leaves launch sync to installAutoSync

In src/features/sync/store.ts, verifyAuth only refreshes the session and does not start the launch sync. installAutoSync in src/features/sync/auto-sync.ts reacts to authVerified turning true and honours the automatic-sync setting. Starting sync inside verifyAuth bypasses that setting and can run a second launch sync.

Governs: `src/features/sync/store.ts`

### refreshSession ignores a token refresh overtaken by a session change

In src/features/sync/store.ts, refreshSession compares the current authToken after the in-flight refresh through its sessionChanged guard. The session can change during the request through logout, a new login, or a concurrent refresh that already stored the renewed token. Applying the stale result overwrites the newer session state.

Governs: `src/features/sync/store.ts`

### Rehydration defers auth verification until the sync store exists

In src/features/sync/store.ts, the onRehydrateStorage callback schedules verifyAuth with queueMicrotask. A launch rehydrates inside create, before useSyncStore is assigned, and a direct call threw there so the launch sync never ran. Deferring keeps token validation fire-and-forget without reading the store during its own creation.

Governs: `src/features/sync/store.ts`

### Sync codec helpers stay free of database access for worker and fallback use

In src/features/sync/sync-codec-handlers.ts, the helpers are pure CPU-bound JSON and SQL text helpers shared by the sync codec worker and its no-Worker fallback. Byte and base64 loops live in src/features/sync/crypto.ts as the single source of truth and are re-exported here. Database access in this file breaks the worker and fallback contexts that share these helpers.

Governs: `src/features/sync/sync-codec-handlers.ts`

### Crypto byte helpers are re-exported rather than duplicated in the codec handlers

In src/features/sync/sync-codec-handlers.ts, uint8ArrayToBase64 and base64ToUint8Array are re-exported from src/features/sync/crypto.ts with identical semantics. Tests that mock @/features/sync/crypto must pass these two through via importOriginal. Mocking them away leaves the codec fallback seeing undefined and failing only in tests that take that path.

Governs: `src/features/sync/sync-codec-handlers.ts`

### normalizeNoteSnapshotJson drops contentUpdatedAt so checksums match legacy snapshots

In src/features/sync/sync-codec-handlers.ts, normalizeNoteSnapshotJson drops contentUpdatedAt instead of nulling it. The value is derived from content already in the checksum and is absent from snapshots pushed by older clients. Dropping the key makes the checksum byte-match a legacy snapshot so unchanged notes do not hit the Conflict path on the first sync after upgrade.

Governs: `src/features/sync/sync-codec-handlers.ts`

### normalizeCanvasSnapshotJson drops contentUpdatedAt so the checksum matches a snapshot without it

In src/features/sync/sync-codec-handlers.ts, normalizeCanvasSnapshotJson drops the contentUpdatedAt key from the canvas object instead of setting it to null. The value is derived from content already covered by the checksum and is absent from snapshots pushed by older clients, so dropping the key makes the normalized JSON byte-match such a snapshot. Nulling it instead changes the checksum and makes an unchanged Canvas look edited on the first sync after upgrading. The viewport is not stripped here because serializeCanvas in src/features/sync/serializer.ts already excludes it from the snapshot (ADR 0004).

Governs: `src/features/sync/sync-codec-handlers.ts`

### toOwnedBuffer copies into a freshly owned buffer without detaching the caller buffer

In src/features/sync/sync-codec-handlers.ts, toOwnedBuffer copies bytes respecting the input view byteOffset and length. The copy never detaches the caller buffer. Returning a view over caller-owned bytes breaks callers that keep using their buffer after handing bytes to the codec.

Governs: `src/features/sync/sync-codec-handlers.ts`

### Binary sync codec payloads travel as owned transferable ArrayBuffers

In src/features/sync/sync-codec-types.ts, CodecRequest carries binary payloads as owned ArrayBuffers so src/features/sync/sync-codec.ts can transfer them to the codec Worker. Transfer avoids structured-clone copies of encrypted payloads. Replacing owned buffers with cloned or shared views copies caller data or detaches it and changes the transfer contract the worker dispatch relies on.

Governs: `src/features/sync/sync-codec-types.ts`

### Codec Worker failures cross back as name, message, and SyncCryptoError code

In src/features/sync/sync-codec-types.ts, CodecResponse carries the failure name, message, and SyncCryptoError code when applicable. src/features/sync/sync-codec.ts reconstructs the original error from those fields on the main thread. Dropping the code or name turns a passphrase or payload failure into a generic error that callers cannot handle.

Governs: `src/features/sync/sync-codec-types.ts`

### Only synchronous sync serialization runs in the codec Worker

In src/features/sync/sync-codec.ts, dispatch offloads only synchronous serialization and encoding to the module Worker and leaves database and network I/O on the caller. Crypto calls the existing primitives in src/features/sync/crypto.ts, so KDF iterations, salt and IV layout, and SyncCryptoError codes stay compatible with data callers already handle. Moving I/O into the Worker or changing those primitives breaks the wire format and stored sync compatibility.

Governs: `src/features/sync/sync-codec.ts`

### Codec dispatch omits the request id through a distributive Omit

In src/features/sync/sync-codec.ts, DistributeOmit<T> distributes T before Omit<T, "id"> removes the id field. A plain Omit over the CodecRequest union collapses to the keys shared by every member, so dispatch could not accept each operation with its own payload fields. The distributive conditional keeps per-operation fields while stripping id, which dispatch then adds itself.

Governs: `src/features/sync/sync-codec.ts`

### An idle sync codec Worker stops after 30 seconds

SYNC_CODEC_IDLE_STOP_MS in src/features/sync/sync-codec.ts stops an idle codec Worker after 30 seconds. Each Worker holds its own JavaScript heap, measured in tens of megabytes in WebKitGTK, and sync bursts are followed by long gaps. Keeping the Worker resident holds that memory for the session, and the next request in dispatch starts a fresh Worker instead.

Governs: `src/features/sync/sync-codec.ts`

### The codec idle timer fires only when no request is pending

scheduleIdleStop in src/features/sync/sync-codec.ts terminates the Worker when the idle timer fires. Every dispatch call cancels the timer first, and the timer is scheduled only after the last pending response arrives, so no request is outstanding at termination. Removing the cancellation terminates a Worker with live requests and leaves their promises unsettled.

Governs: `src/features/sync/sync-codec.ts`

### Terminating a failed codec Worker never masks the original error

failAllPending in src/features/sync/sync-codec.ts rejects pending requests with the original failure and then terminates the Worker. A terminate call on a broken Worker can itself throw, so that secondary error is caught and discarded. Letting it escape replaces the failure the caller needs with termination noise.

Governs: `src/features/sync/sync-codec.ts`

### The pure sync codec fallback runs only when no Worker constructor exists

dispatch in src/features/sync/sync-codec.ts runs the pure fallback only when ensureWorker returns no Worker because no Worker constructor exists, as in tests and non-browser runtimes. A runtime Worker failure rejects through failAllPending and resets the instance so the next request retries with a fresh Worker. Falling back after a runtime failure hides a broken Worker and can report success from a path production never intended.

Governs: `src/features/sync/sync-codec.ts`

### encryptToBuffer returns a freshly owned buffer for direct Blob wrapping

encryptToBuffer in src/features/sync/sync-codec.ts returns a freshly owned transferable ArrayBuffer from the encrypt operation. Callers such as syncVersions in src/features/sync/version-sync.ts wrap that buffer directly in a Blob with no extra copy. Returning a shared or caller-owned view makes Blob wrapping copy or detach data the caller still holds.

Governs: `src/features/sync/sync-codec.ts`

### decryptBufferToText copies caller bytes before transferring them

decryptBufferToText in src/features/sync/sync-codec.ts copies the caller Uint8Array with toOwnedBuffer before dispatch transfers the buffer to the Worker. Transfer detaches the transferred buffer, so the copy keeps the caller view usable after the call. Passing the caller buffer directly detaches data the caller still owns.

Governs: `src/features/sync/sync-codec.ts`

### A Sync Base keeps both checksums because a pulled snapshot need not byte-match the pushed blob

In src/features/sync/sync-decision.ts, the Sync Base is what this device last agreed with the server on: the local checksum right after the item's last successful sync, and the remote checksum it saw or produced at that moment. Both are kept because a pulled snapshot re-serialized locally need not byte-match the blob another device pushed; comparing each side against its own last-known value is what lets a change made on only one side flow without asking. decideSyncAction serves every Entity Sync kind, Canvas included, not only Books and Notes. Keeping one checksum treats a re-serialized pull as a change on both sides and asks the author to resolve a first sync that matched.

Governs: `src/features/sync/sync-decision.ts`

### Local and remote timestamps are consulted only without a Sync Base

In src/features/sync/sync-decision.ts, SyncDecisionInput carries Unix-second timestamps that decideSyncAction consults only when base is null. That path keeps the legacy last-write-wins rule for items never synced since base tracking shipped. Using timestamps with a base lets clock skew override the checksum based three-way decision.

Governs: `src/features/sync/sync-decision.ts`

### Without a Sync Base, a strictly newer local copy wins and other cases conflict

In src/features/sync/sync-decision.ts, decideSyncAction keeps the previous timestamp rule when base is null because the item was never synced on this device since base tracking shipped. A strictly newer local copy pushes and anything else conflicts. Treating every no-base item as a conflict asks the author to resolve first syncs that the old rule settled.

Governs: `src/features/sync/sync-decision.ts`

### All sync entrypoints run one at a time in FIFO order

syncQueue in src/features/sync/sync-engine.ts serializes syncAllBooks, syncBook, and syncSingleNote in FIFO order. Each queued operation runs to completion with its own passphrase, options, log, conflict callback, and pre-sync backup, and the chain always advances after a rejection or cancellation. Running entrypoints concurrently interleaves backups and Library reads, and a chain that stops on rejection blocks later requests.

Governs: `src/features/sync/sync-engine.ts`

### Library switches run between sync runs through the sync queue

runBetweenSyncRuns in src/features/sync/sync-engine.ts enqueues a task on syncQueue so it waits for every queued run to settle and any run requested meanwhile starts only after the task. The Tutorial switches Libraries through runBetweenSyncRuns in src/features/tutorial/tutorial-library.ts. Switching outside the queue lets one sync run read sample rows and author rows in the same run.

Governs: `src/features/sync/sync-engine.ts`

### Sync options copy confirmedDeletionIds at enqueue time

resolveSyncOptions in src/features/sync/sync-engine.ts copies confirmedDeletionIds at enqueue time. A queued operation reads the copy after earlier awaited work, so a caller mutating its array afterwards cannot change the Deletion Review the queued run acts on. Sharing the caller array lets later mutation confirm deletions the queued caller never approved.

Governs: `src/features/sync/sync-engine.ts`

### The pre-pull Checkpoint stays in the Book Entity Sync adapter

In src/features/sync/sync-engine.ts, bookAdapter.beforePull creates the pre-pull Checkpoint through the version store while the generic Entity Sync flow calls the adapter hook. Keeping the step in the Book adapter keeps version store coupling out of the generic flow shared by Notes and Canvases. Moving the Checkpoint into the generic flow makes every adapter take a Book-only step.

Governs: `src/features/sync/sync-engine.ts`

### The Note Entity Sync adapter takes no pre-pull Checkpoint and adopts no legacy checksum

In src/features/sync/sync-engine.ts, noteAdapter has no beforePull and its legacyRawChecksum returns null because Notes are not versioned. The pre-sync backup is the safety net for a Note pull, and there is no legacy checksum history to adopt. Adding a Checkpoint step invents a Version for Notes, and adopting a raw checksum creates conflicts the three-way base decision already avoids.

Governs: `src/features/sync/sync-engine.ts`

### A corrupt Canvas doc passes canPush so the snapshot path reports it

canvasAdapter.canPush in src/features/sync/sync-engine.ts returns true when JSON.parse of the Canvas doc throws. The snapshot path reports a corrupt doc with the real parse failure, while canPush only refuses docs from a newer schemaVersion. Returning false for corrupt docs misreports corruption as a read-only schema refusal.

Governs: `src/features/sync/sync-engine.ts`

### Pending deletions dispatch only to the matching entity kind

deletionRegistry in src/features/sync/sync-engine.ts maps each entityType to its own deleteRemote in pocketBaseRemote. A tombstone of any other kind has no registry entry and processPendingDeletions skips it. Falling back to another kind sends a delete to the wrong remote collection.

Governs: `src/features/sync/sync-engine.ts`

### An empty Library proceeds to first sync without a pre-sync backup

createPreSyncBackupOrThrow in src/features/sync/sync-engine.ts returns without a backup when createBackup fails with BACKUP_EMPTY. An empty database has nothing to lose, and that is the normal fresh device case whose first sync is a pull. Refusing there forced users to create a Book before they could sync.

Governs: `src/features/sync/sync-engine.ts`

### One pre-sync backup flag is safe per serialized sync run

backupTakenThisRun and remoteDeletionReviews in src/features/sync/sync-engine.ts are module level state reset at the start of each run. Runs are serialized by syncQueue, so one flag and one review list per run cannot interleave. Removing the serialization lets two runs overwrite the flag and merge their Deletion Reviews.

Governs: `src/features/sync/sync-engine.ts`

### Open editors Flush before a sync run reads the Library

landPendingEdits in src/features/sync/sync-engine.ts flushes open editors before a run backs up or reads the Library. A failed save rejects with PendingEditsFlushError and stops the run. Syncing after a failed Flush would push or replace a Library missing the author latest text.

Governs: `src/features/sync/sync-engine.ts`

### Automatic sync backs up lazily before replacing local data

beginSyncRun in src/features/sync/sync-engine.ts returns before ensurePreSyncBackup for an automatic trigger. The backup runs through ensurePreSyncBackup only when Entity Sync first replaces local data, so an idle run that finds nothing to pull does not dump the whole database. Taking the backup at run start pays a full dump on every automatic run.

Governs: `src/features/sync/sync-engine.ts`

### Version sync is skipped for a Book whose remote row was deleted and not restored

shouldSyncVersions in src/features/sync/sync-engine.ts gates version sync per Book after its entity sync action. A Book whose remote row is deleted has no Versions to reconcile unless the run restored it, after which it was removed here, awaits review, or was left. Syncing Versions unconditionally tries to reconcile history for a Book with no live remote row.

Governs: `src/features/sync/sync-engine.ts`

### Sync renews an expired PocketBase token before reading remote state

ensureAuth in src/features/sync/sync-engine.ts renews or rejects the token through shouldRefreshAuth before any remote read. PocketBase treats an expired token as a guest whose owner-scoped list requests come back empty rather than failing. Checking only authVerified let a sync run on an expired token and read empty remote state as if nothing existed.

Governs: `src/features/sync/sync-engine.ts`

### Metrics push progress is logged only above the backlog threshold

METRICS_PROGRESS_LOG_THRESHOLD in src/features/sync/sync-engine.ts limits metrics push progress logs in syncMetrics to runs over 200 rows. The large case is the one-time post-cutover re-upload, while ordinary incremental syncs stay quiet. Logging every incremental push floods the Sync Log with routine rows.

Governs: `src/features/sync/sync-engine.ts`

### Sync entry points snapshot their options at enqueue time

syncBook, syncSingleNote, and syncAllBooks in src/features/sync/sync-engine.ts resolve their options before enqueueing on syncQueue. Each queued caller keeps its own options snapshot including its own confirmedDeletionIds copy while earlier runs complete. Resolving options inside the queued task lets a later caller overwrite the options an earlier queued run should use.

Governs: `src/features/sync/sync-engine.ts`

### Manual sync stops for a Deletion Review while automatic sync continues

syncAllBooksInternal in src/features/sync/sync-engine.ts stops a manual run when pendingDeletions remain and lets an automatic run continue syncing other items. Tombstones already keep deleted items from being pulled back while the review waits for the user. Stopping automatic sync blocks all other syncing behind a review the author has not answered.

Governs: `src/features/sync/sync-engine.ts`

### Versions of a remotely deleted Book are tombstoned after the Book batch

In src/features/sync/sync-engine.ts, syncAllBooksInternal calls tombstoneVersionsOfDeletedBooks from src/features/sync/version-sync.ts after the Book batch when the run can push. That function soft-deletes remote Versions whose Book is in the remote deleted set and not in the live list, so a deleted Book's history stops taking server space. Skipping the call leaves the deleted Book's remote Versions live on the server.

Governs: `src/features/sync/sync-engine.ts`

### A failed tray icon swap never surfaces into the sync flow

installTraySyncIndicator in src/features/sync/trayIndicator.ts mirrors syncStatus onto the tray icon once at app startup. A failed setTraySyncing bridge call is caught and discarded so the cosmetic icon swap cannot surface into the sync flow. Letting the rejection escape adds an unhandled failure to a sync subscription that has already completed its state change.

Governs: `src/features/sync/trayIndicator.ts`

### BookSnapshot contentUpdatedAt stays optional for older client snapshots

BookSnapshot.book.contentUpdatedAt in src/features/sync/types.ts is optional for backward compatibility with snapshots from older clients. Readers fall back to updatedAt when the field is absent, as the serializer in src/features/sync/serializer.ts does. Making the field required rejects older snapshots that sync must still apply.

Governs: `src/features/sync/types.ts`

### NoteSnapshot tags stay a verbatim JSON array string

NoteSnapshot.note.tags in src/features/sync/types.ts is a JSON array string stored verbatim, mirroring the tags TEXT column written by the notes write path. The snapshot carries the database string unchanged so the checksum and the stored row match on every device. Parsing and reserializing the array can change spacing or order and invent a change.

Governs: `src/features/sync/types.ts`

### NoteSnapshot contentUpdatedAt stays optional for older client snapshots

NoteSnapshot.note.contentUpdatedAt in src/features/sync/types.ts is optional for backward compatibility with snapshots from older clients. Readers fall back to updatedAt when the field is absent, as the serializer in src/features/sync/serializer.ts does. Making the field required rejects older snapshots that sync must still apply.

Governs: `src/features/sync/types.ts`

### CanvasSnapshot contentUpdatedAt stays optional for older client snapshots

CanvasSnapshot.canvas.contentUpdatedAt in src/features/sync/types.ts is optional for backward compatibility with snapshots from older clients. Readers fall back to updatedAt when the field is absent, as the serializer in src/features/sync/serializer.ts does. Making the field required rejects older snapshots that sync must still apply.

Governs: `src/features/sync/types.ts`

### Cancelling a sync conflict leaves the final status to the sync store

resolveConflict in src/features/sync/useSyncFlow.ts resumes syncing status only for push and pull choices. On cancel the sync engine returns cancelled and the sync store in src/features/sync/store.ts sets the final cancelled status itself. Resuming syncing on cancel flickers the status the store is about to replace.

Governs: `src/features/sync/useSyncFlow.ts`

### A failed Version tombstone push keeps its local row for the next sync

pushPendingTombstones in src/features/sync/version-sync.ts deletes the version_tombstones row only after softDeleteObject succeeds for that Version. A failed push leaves the row in place so the next sync retries the remote tombstone. Deleting the row in the catch loses the pending remote delete and the remote copy can return.

Governs: `src/features/sync/version-sync.ts`

### One failed Version push does not abort the rest of version sync

syncVersions in src/features/sync/version-sync.ts pushes each kept local Version in its own try block and stamps synced_at only after pushVersionBlob succeeds. A single failed push warns and skips that Version while the rest of the version sync continues, and the unstamped Version retries next sync. Aborting on the first failure blocks every later Version behind one bad blob.

Governs: `src/features/sync/version-sync.ts`

### Version pull isolates bad blobs but surfaces a wrong passphrase

syncVersions in src/features/sync/version-sync.ts pulls only kept remote Versions this device lacks. AES-GCM authenticates each blob on decrypt so a corrupt or tampered payload throws inside its own try block, and the catch warns and skips that Version unless isSyncCryptoError reports INVALID_PASSPHRASE. Surfacing every decrypt failure lets one bad blob abort the whole pull, and hiding the passphrase case retries every Version with a passphrase that cannot succeed.

Governs: `src/features/sync/version-sync.ts`

### Only Books explicitly deleted remotely have their Versions tombstoned

tombstoneVersionsOfDeletedBooks in src/features/sync/version-sync.ts builds its deleted set from listDeletedObjects for books minus listObjects for books. Only Books explicitly deleted count because a Book not yet pushed has no remote Versions and absence from the live list alone is not a deletion. Treating absence as deletion tombstones Versions of Books this device simply has not listed.

Governs: `src/features/sync/version-sync.ts`

### Canvas view refresh hands content changes to the Edit Session and metadata changes only to the gallery row

refreshViews in src/features/sync/view-refresh.ts refreshes the open Canvas only for a remote Change or a content Change. A local content Change from outside the store hands the new doc to the Edit Session as external content, while a metadata write only touches the gallery row already refreshed above. Refreshing the open Canvas for metadata writes replaces the document for a pin or order change.

Governs: `src/features/sync/view-refresh.ts`

### runAutoSync leaves landing pending edits to the sync run

runAutoSync in src/features/sync/auto-sync.ts does not flush pending edits itself. Landing pending edits belongs to the sync run, which stops and logs when a save fails. Flushing in runAutoSync swallows that failure before the sync run can report it.

Governs: `src/features/sync/auto-sync.ts`, `src/test/unit/features/sync/auto-sync.test.ts`

### seedRemoteOnly builds a remote-only item from a scratch copy with no local row

seedRemoteOnly in src/test/unit/features/sync/entity-sync.test.ts serializes a scratch local copy, seeds it on the remote under a new id, and leaves no local row for that id. Pull tests need that absence to exercise the remote-only path. Seeding a local row turns the case into an update or conflict and the remote-only pull path goes untested.

Governs: `src/test/unit/features/sync/entity-sync.test.ts`

### applyBookSnapshot removes a dropped Chapter's dependents in both foreign-key modes

applyBookSnapshot in src/features/sync/serializer.ts deletes the links and EPUB metadata of chapters a pulled snapshot no longer has. The cleanup runs in both modes because the web build leaves foreign_keys off and links has no foreign key at all. Relying on foreign-key cascade leaves orphan dependents on web.

Governs: `src/features/sync/serializer.ts`, `src/test/unit/features/sync/serializer.test.ts`

### FakeWorker holding keeps a request in flight until release

holding in FakeWorker in src/test/unit/features/sync/sync-codec.test.ts holds CodecRequests unanswered in the held queue until release() answers them. Tests set holding before a codec call so the idle-stop timer can expire while a request is in flight and the worker must stay alive. Answering immediately leaves no in-flight request and the idle-stop timing case cannot run.

Governs: `src/test/unit/features/sync/sync-codec.test.ts`

### A queued note sync waits for the blocked book sync to be released, with the conflict release as the ordering witness

In src/test/unit/features/sync/sync-concurrency.test.ts, releaseConflict wraps resolveConflict and records its invocation order. The note push from syncSingleNote in src/features/sync/sync-engine.ts must land after that release. If the queue is bypassed, the note push lands before the release and overwrites state while the book conflict is still open. Removing the witness leaves no fixed point that shows where the push ran.

### Sync concurrency tests report a pending tombstone only after the first sync passes its deletion check

In src/test/unit/features/sync/sync-concurrency.test.ts, mockListPendingTombstones is set after conflictReached for the first syncAllBooks call in src/features/sync/sync-engine.ts. The first sync has already passed its empty deletion check, so only the queued sync can report the tombstone. Reporting it earlier would let the first sync consume the deletion and hide an enqueue-time capture failure.

Governs: `src/test/unit/features/sync/sync-concurrency.test.ts`

### Sync engine remote Version fixtures use secondsNow so Version Retention keeps the seeded fixtures

In src/test/unit/features/sync/sync-engine.test.ts, secondsNow returns the current time in seconds for remote Version fixtures. Version Retention drops old automatic Versions, so past-dated fixtures would vanish before the pull assertion runs. Dating the fixtures at secondsNow keeps the seeded remote Versions in the retained set for the case under test.

Governs: `src/test/unit/features/sync/sync-engine.test.ts`

### Sync engine note and canvas mock defaults stay empty for the book-focused tests

In src/test/unit/features/sync/sync-engine.test.ts, the mockListRemoteNotes and related defaults are module-level implementations. vi.clearAllMocks clears call history but not those implementations, so book-focused tests with no local notes still see empty remote note and canvas sets and no-op. Resetting the defaults per test would make book tests run note and canvas sync against undefined mocks.

Governs: `src/test/unit/features/sync/sync-engine.test.ts`

### Sync engine timestamp mock distinguishes the timestamp query from the title query

In src/test/unit/features/sync/sync-engine.test.ts, mockDb.select branches on the COALESCE(MAX(ts) timestamp query and the SELECT title query. Returning one shared row would give the title read a timestamp value and create a false positive. The branch keeps the local timestamp fixture separate from the title fixture.

Governs: `src/test/unit/features/sync/sync-engine.test.ts`

### A queued sync operation runs its pre-sync backup only after the blocked sync is released

In src/test/unit/features/sync/sync-engine.test.ts, the release mock wraps resolveConflict for syncBook in src/features/sync/sync-engine.ts. The queued operation backup from mockBackupServiceCreateBackup must land after that release in invocation order. An unqueued second backup would land before the release and could run while the first sync still holds the conflict dialog.

Governs: `src/test/unit/features/sync/sync-engine.test.ts`

### Sync engine version mock returns no inline Versions so version sync runs

In src/test/unit/features/sync/sync-engine.test.ts, mockDb.select returns no rows for the format query during syncBook. The upgrade-pending check therefore reports no inline Versions and syncVersions in src/features/sync/sync-engine.ts runs. Returning an inline row would skip version sync and make the push and pull assertions fail for the wrong reason.

Governs: `src/test/unit/features/sync/sync-engine.test.ts`

### A pulled Version is inserted once it decrypts, without re-verifying the raw blob checksum

In src/features/sync/sync-engine.ts, syncVersions inserts a pulled Version once AES-GCM decrypts, exercised in src/test/unit/features/sync/sync-engine.test.ts. Version checksums are a content hash of the snapshot, not of the raw serialized blob, so a re-hash of the decrypted bytes can never match. The test therefore mocks a naive blob hash that differs by construction; making it match would hide whether the engine still gates on the old re-hash check, which skipped every pulled Version.

Governs: `src/features/sync/sync-engine.ts`, `src/test/unit/features/sync/sync-engine.test.ts`

### Version decrypt failure tests make the local Book newer so only the Version decrypt fails

In src/test/unit/features/sync/sync-engine.test.ts, mockListRemoteBooks seeds the remote Book older than the local copy, so syncBook pushes and never decrypts the Book blob. The mockDecrypt rejection therefore lands only on the pulled Version blob, for both the bad-checksum and invalid-passphrase cases. A newer remote Book would fire the same rejection on the Book decrypt and the Version case would not be isolated.

Governs: `src/test/unit/features/sync/sync-engine.test.ts`

### Sync flush failure test lands the first flush and fails the second flush

In src/test/unit/features/sync/sync-engine.test.ts, the registerPendingEditsFlush mock resolves once and then rejects during syncAllBooks in src/features/sync/sync-engine.ts. The first flush at the start of the run lands, and the edit typed after it fails to save in the second flush. Reversing the sequence would stop the run before the case under test.

Governs: `src/test/unit/features/sync/sync-engine.test.ts`

### Sync engine legacy checksum test seeds a client whose checksum still covered lastOpenedAt

In src/test/unit/features/sync/sync-engine.test.ts, mockSerializeBook includes lastOpenedAt and mockComputeChecksum returns legacy-raw for that text during syncAllBooks in src/features/sync/sync-engine.ts. The seed mirrors a client whose checksum still covered lastOpenedAt and related fields. Seeding only the normalized checksum would never exercise the legacy raw checksum adoption path.

Governs: `src/test/unit/features/sync/sync-engine.test.ts`

### Sync store rehydrate test seeds localStorage before importing the persisted store

In src/test/unit/features/sync/sync-store-rehydrate.test.ts, the store from src/features/sync/store.ts is imported with a saved Sync Account session already in localStorage. Persist therefore rehydrates while create is still building the store. Seeding after import would miss the launch race where rehydration runs during store creation.

Governs: `src/test/unit/features/sync/sync-store-rehydrate.test.ts`

### A 5xx response without a JSON message reports the PocketBase SDK's own fallback copy

In e2e/specs/sync/sync-faults.spec.ts, the 5xx test expects the sync log to say Something went wrong. That sentence is not Maibuk copy: the PocketBase client builds a ClientResponseError whose message falls back to it when the response carries no JSON message. Rewording the app's error path or asserting different text loses the check that an empty server body still reaches the log.

Governs: `e2e/specs/sync/sync-faults.spec.ts`
