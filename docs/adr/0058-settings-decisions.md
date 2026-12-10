---
status: accepted
---

# Settings decisions

Decisions in the Settings screen (src/components/settings/): its outline, the Plugin rows, Sync, Window, and the Backup and Advanced sections. They were recovered from code comments under ADR 0045.

## Decisions

### A closed Plugin disclosure panel uses visibility hidden instead of the content-visibility hidden that until-found maps to

PLUGIN_DISCLOSURE_PANEL_CLASS in src/components/settings/PluginRow.tsx overrides the hidden="until-found" panel's content-visibility hidden with visibility hidden, keeping the 0px height and clip to collapse the box. WebKitGTK skips restyling inside a content-visibility hidden subtree, so a Plugin card closed together with its Permissions panel reopens with that panel painted empty at its old height until layout is forced (#1039). Because the closed panel keeps its box, padding goes on an inner wrapper, never the panel, or a band shows under every closed header.

Governs: `src/components/settings/PluginRow.tsx`

### PluginRow reads refreshDataSize off the store inside its effect instead of the captured store snapshot

PluginRow in src/components/settings/PluginRow.tsx calls usePluginManagementStore.getState().refreshDataSize inside the open-row effect and keys the effect only on open and the Plugin id. The captured store is a getState snapshot that changes on every store write, so using it in the effect makes the effect a dependency of every unrelated change, including the data size write the effect itself triggers, and the refresh re-runs in a loop.

Governs: `src/components/settings/PluginRow.tsx`

### The Settings outline memoizes Plugin cards on store snapshots its callback never references

SettingsOutline in src/components/settings/SettingsOutline.tsx memoizes pluginCardEntries(currentUILanguage()) on plugins, owners, and language although the callback does not name them, because pluginCardEntries and currentUILanguage read the management store, the Settings-rows registry, and i18n directly. Dropping these apparently unused dependencies leaves the outline showing stale Plugin cards when a Plugin arrives, is renamed, registers as a legacy Settings owner, or the UI language changes.

Governs: `src/components/settings/SettingsOutline.tsx`

### The Settings outline scroll box always reserves scrollbar space and is the offset parent of its marker and row ghosts

The SettingsOutline scroll box in src/components/settings/SettingsOutline.tsx uses overflow-y-scroll and position relative. The marker and the ghosts of folding rows are positioned in its coordinates, and sliding entries clip to their own boxes so the motion never grows the scrollable overflow. Expanded sections can overflow in short windows, so switching to overflow-y-auto would insert a scrollbar mid-animation and shift every entry sideways.

Governs: `src/components/settings/SettingsOutline.tsx`

### The Sync Server URL field resyncs its draft whenever the stored URL changes

SyncSection in src/components/settings/SyncSection.tsx copies apiUrl into the syncServerUrl draft on every apiUrl change. The Log In dialog can set the URL while Settings is open, and the field commits its draft on blur, so a draft initialized once would write the stale first URL back over the one the dialog just saved.

Governs: `src/components/settings/SyncSection.tsx`

### The Resource Usage line in Settings is not a live region

ResourceUsageLine in src/components/settings/WindowSection.tsx renders the CPU, RAM, and storage summary that Rust words and pushes, without role status or aria-live. The Rust side pushes every 2 s (PROCESS_INTERVAL in src-tauri/src/resource_usage/mod.rs), so a live region would make screen readers announce it continuously over everything else.

Governs: `src/components/settings/WindowSection.tsx`

### ResourceUsageLine subscribes to Resource Usage pushes before its first read and never lets the read overwrite a push

ResourceUsageLine in src/components/settings/WindowSection.tsx calls onResourceUsageSummary before getResourceUsageSummary and applies the read only when no summary is shown yet. Reading first would lose a push that lands while the read is in flight, and letting the read overwrite would replace a newer pushed summary with an older one.

Governs: `src/components/settings/WindowSection.tsx`

### The AsciiBanner mutation pool holds ASCII glyphs only

CHARSET in src/components/settings/asciiBanner.helpers.ts contains only ASCII characters, because any monospace font covers them and the shimmer must never render missing-glyph boxes. The banner's block glyphs come from the figlet art string itself; adding non-ASCII glyphs to CHARSET risks tofu on platforms whose monospace font lacks them.

Governs: `src/components/settings/asciiBanner.helpers.ts`

### The Settings outline reads a row's painted height before cancelling any running animation

boxHeight in src/components/settings/useOutlineMotion.ts measures a row with getBoundingClientRect before useOutlineMotion cancels its running height animation. Cancelling a Web Animation snaps the row back to its natural height in the same tick, so a fold or grow that reverses mid-flight must start from the height the row paints at. Measuring after the cancel makes a reversal jump to full height before it moves.

Governs: `src/components/settings/useOutlineMotion.ts`

### The Settings outline jump settles from its scroll events, never from a timer armed at the jump

jumpTo in src/components/settings/useSettingsOutline.ts arms no settle timer. A jump settles when scrollend fires (#1158), or JUMP_SETTLE_MS after the last scroll event once the jump's first scroll event has arrived, or at once when the jump itself knows it cannot move the scroller (no card, or the clamped target is the current position). A timer armed at the jump held for a fixed start wait, and a row reveal or layout shift that started scrolling after it expired handed the selection to the spy mid-jump. Row jumps settle from the same scroll signals, because the reveal scrolls the row into view; a row jump that never moves the scroller keeps its pin through the author's first scroll and settles after a full quiet window of no scrolling. Starting a jump cancels any settle timer a previous jump armed, so a stale timer cannot settle the new jump.

Governs: `src/components/settings/useSettingsOutline.ts`

### Pending edits are flushed before the pre-import Backup, not only inside importDatabase

AdvancedSection's database import in src/components/settings/AdvancedSection.tsx calls flushPendingEdits before creating the pre-restore Backup. importDatabase flushes again on its own, but by then the pre-import Backup has been taken; dropping the first flush as redundant leaves unsaved text out of the Backup the author would restore from.

Governs: `src/components/settings/AdvancedSection.tsx`

### A Backup Directory commit in progress blocks a second commit from the blur the native confirmation causes

BackupSection in src/components/settings/BackupSection.tsx sets committingDirectoryRef while commitDirectoryDraft awaits requestBackupDirectory. The native confirmation dialog takes window focus, which blurs the directory field and fires the row's commit again while the first is still waiting; the ref makes that second call return. Removing it opens a second native confirmation or applies the directory twice.

Governs: `src/components/settings/BackupSection.tsx`

### The Backup Directory draft commits only when focus leaves the row within the page

The Backup Directory row in src/components/settings/BackupSection.tsx commits the draft from the row's onBlur only when relatedTarget is outside the row and document.hasFocus() is true. Moving between the field and Choose folder keeps the draft because it is the picker's starting folder, and a native picker or confirmation taking window focus must not commit a half-typed path.

Governs: `src/components/settings/BackupSection.tsx`
