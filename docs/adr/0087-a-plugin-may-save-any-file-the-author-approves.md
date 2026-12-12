---
status: accepted
---

# A Plugin may save any file the author approves; the extension blocklist is not a boundary

`files.save` writes a file only to the place the author picks in the save dialog (ADR 0040). That approval is the boundary. `saveNameError` in `src/features/plugins/file-save.ts` also refuses a name with no extension or with an extension in `SAVE_EXTENSION_BLOCKLIST`, a short list of common executables and installers, so the obvious mistakes fail early. The list is not exhaustive and is not a security control: what runs when a file is opened depends on the operating system and its file associations (on Windows, `.js`, `.vbs`, `.wsf`, `.hta`, and `.reg` open through script hosts), and no list keeps up with that.

Plugins, including ones authors write themselves, can need formats nobody foresees, such as a code export or a script for another tool. That freedom is part of what Plugins are for, and taking it back to close a narrow risk on an optional feature is not worth the cost.

## Considered Options

- Grow the blocklist to every runnable format on every platform: rejected. It is never complete, it changes with each operating system, and it refuses legitimate saves such as a `.js` export.
- An allowlist of formats: rejected. Every new format a Plugin needs would wait on a host release.
- Remove the blocklist: not needed. It costs nothing and catches the common cases, as long as nobody reads it as a guarantee.

## Consequences

- A Plugin can save a file that runs when the author opens it on some systems. The save dialog the author approves is the control.
- An extension joins the list only with a concrete reason, such as a format no Plugin plausibly needs, never for completeness.
