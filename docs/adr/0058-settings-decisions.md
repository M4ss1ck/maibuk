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

### The Settings outline stays memoized while the section menu progress line updates on scroll

SettingsOutlineLayout in src/components/settings/SettingsOutlineLayout.tsx renders MemoizedSettingsOutline, a memo wrapper around SettingsOutline, beside SettingsSectionMenu. The progress value from useSettingsOutline changes on every scroll frame while the outline tree holds about a hundred rows, so a parent rerender must not reach the tree. Removing the memo wrapper makes the outline rerender on every scroll frame and reintroduces the scroll cost the layout avoids.

Governs: `src/components/settings/SettingsOutlineLayout.tsx`

### The Settings outline animates row height and offset only

useOutlineMotion in src/components/settings/useOutlineMotion.ts animates Settings outline rows through edgeKeyframes from src/features/settings/outline-edge.ts with height keyframes whose offset only places each keyframe in its own timeline. Stacked rows share their edges, so scaling a row stretches its label, transforming it draws it over its neighbour, and fading it leaves a hole where the rows should be. Replacing height motion with scale, transform, or opacity breaks the single edge sweep and shows stretched, overlapping, or missing labels.

Governs: `src/components/settings/useOutlineMotion.ts`

### A Settings outline row painting under a pixel is clipped forwards at once instead of animated

sweepRows in src/components/settings/useOutlineMotion.ts gives a fold with under a pixel left a zero duration forwards animation at 0px rather than the reversal duration floor. There is nothing visible to animate over that distance, and the row remains clipped until React removes it. Dropping the forwards clip lets the cancelled grow hand the row back its natural height for a frame, so the row pops back before removal.

Governs: `src/components/settings/useOutlineMotion.ts`

### useOutlineMotion watches the Settings tree DOM for rows React Aria commits after layout effects

useOutlineMotion in src/components/settings/useOutlineMotion.ts observes the Settings outline scroller with a MutationObserver and grows rows it has not seen yet. React Aria Tree commits its rows in renders of its own after the outline layout effect runs, so rows found only in that effect paint at full height before growing. Removing the DOM watch brings back that paint before grow flash for rows the tree adds outside an outline render.

Governs: `src/components/settings/useOutlineMotion.ts`
### Plugin row reveals wait for the startup budget.

In src/pages/Settings.tsx PLUGIN_ROW_WAIT_MS mirrors STARTUP_TIMEOUT_MS from the plugin runtime at 10_000. Past the budget the Plugin failed to start or never answered its mount, so the setting row reveals without a control to focus. Waiting indefinitely holds the reveal hostage to a dead Plugin body.

Governs: `src/pages/Settings.tsx`

### Reveals wait for loading above the target.

In src/pages/Settings.tsx tryFocus defers while loading markers sit above the target section heading. Initial loading above the target can move it after a native scroll lands. Spending the missing row frame budget before that layout settles scrolls to the wrong position.

Governs: `src/pages/Settings.tsx`

### Plugin loading never blocks another row reveal.

In src/pages/Settings.tsx the loadingAbove scan excludes markers marked plugin. A Plugin row body loads on its own clock and may never finish loading. Including plugin markers lets one unfinished Plugin body hold the reveal of every row below it.

Governs: `src/pages/Settings.tsx`

### Plugin controls arrive frames after mount over remote UI.

In src/pages/Settings.tsx tryFocus retries while a plugin row mounted without a control, bounded by attempts. The Plugin row control arrives a few frames after mount settles over the Remote UI connection. Focusing on the first control free frame misses the late arriving control.

Governs: `src/pages/Settings.tsx`

### Reveal focuses without scrolling before scrolling once.

In src/pages/Settings.tsx tryFocus focuses the control with preventScroll, then scrolls with optional chaining guards. The guards make the calls no-ops in jsdom, which has no layout. Focusing with scroll enabled plus the explicit scroll moves the target twice.

Governs: `src/pages/Settings.tsx`

### Unmounted setting rows fall back to the section heading.

In src/pages/Settings.tsx exhausted attempts focus the section heading when the requested row never mounts. A row such as a logged out sync row is state dependent and may never mount. Retrying forever or focusing nothing leaves the reveal without a landing spot.

Governs: `src/pages/Settings.tsx`

### Pending row handling lives in a null child component.

In src/pages/Settings.tsx PendingSettingsRow owns usePendingSettingsRow and renders null. A reveal request therefore rerenders only that child instead of every Settings section before the first focus attempt. Handling the request in Settings rerenders all sections and delays the first focus.

Governs: `src/pages/Settings.tsx`

### Hash navigation reveals sections through the row request.

In src/pages/Settings.tsx the hash effect requests the first row of the named section keyed by location.key. The row request waits for loading above it, whereas a mount time scroll ignores that loading. location.key repeats the reveal on a second navigation to the same hash.

Governs: `src/pages/Settings.tsx`
