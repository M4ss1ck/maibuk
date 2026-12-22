---
status: accepted
---

# The Diagnostic Log is an allowlisted schema and leaves only by the author

Maibuk keeps no record of what went wrong on a device, so a failed sync on a retail Android phone cannot be explained afterwards (#921). The Diagnostic Log is a bounded, on-device record that an author can turn into a Problem Report and share. It must be useful for finding a problem and unable to hold what the author wrote.

The rules:

- **Allowlisted schema, no free text.** An event has a kind, a timestamp, and typed fields only: entity type and id, a decision or code, an error class, counts, checksum prefixes, and versions. A message string is never stored, because error text can carry a title, a path, or a snippet. Errors are recorded by class and code. No stack traces in the first version. A new kind or field is a code change with a test, never a string passed in.
- **Kinds.** Sync item and sync run (trigger, scope, direction, decision, the choice made, local, base, and remote checksum prefixes, error codes), renderer death, Stopped Plugin, database error, backup failure, a refused or failed Canvas File import or export (with its reason, schema version, size, and counts of unreadable items by type), and unhandled error.
- **Local, bounded, per device.** It lives in its own SQLite table on every platform (sql.js on the web), pruned by count and age on write. It is in no Backup and never syncs; it describes this device, not the Library. On Android the death record stays in `SharedPreferences` (written synchronously, #926); the page ingests it at the next launch and then clears it.
- **On by default, switchable, clearable.** Settings has a Diagnostics section with a switch, and a Clear button. Nothing is recorded while the switch is off.
- **Nothing leaves without an author action.** There is no automatic upload. A Problem Report is built from the log, shown in full in a preview, and goes out only by a Copy, a Save file, or a prefilled GitHub issue the author submits. The prefilled issue carries a short summary and asks the author to attach the saved file, since a URL cannot hold the whole report. Entity ids are raw random ids, so the report can be joined with the sync server's object metadata.
- **Android diagnostic mode.** An optional switch, off by default and off again at every restart, turns on WebView debugging in a release build, after a confirmation that anyone with adb access to the unlocked phone can read the Library while it is on.

## Considered Options

- Free-text log lines, like a console log: rejected. They would need a scrubber, and a scrubber fails silently the first time a title appears in an error message.
- Hashing entity ids in the report: rejected. The ids are random and not derived from content, and hashing would break the join with the server's object metadata, which is the check that explains a sync decision.
- Automatic crash upload: rejected. Maibuk has no telemetry and the author's manuscript is the product; an upload the author did not start is outside that promise.
- Persisting the existing Sync Log as the journal: rejected. It is a per-run UI list keyed by title; the journal needs ids and checksums, and the two have different readers.
- A plain file instead of a table: rejected. The web build has no file to append to, and pruning and export are simpler as queries.

## Consequences

- `MaibukDeathRecord.take()` is read by crash containment (ADR 0019 area) and by the log; the first read must not hide the record from the second.
- The Settings rows follow ADR 0018, and each action is also a Command.
- The log is another place a bug could leak content, so a test must fail on any event field that is not on the allowlist.
