---
status: accepted
---

# Settings decisions

Decisions in the Settings screen (src/components/settings/) and the settings logic in src/features/settings/: its outline, the Plugin rows, Sync, Window, and the Backup and Advanced sections. They were recovered from code comments under ADR 0045.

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

### Settings row reveals persist as pending requests until Settings mounts.

focusSettingsRow in src/features/settings/focus-row.ts writes the request through useSettingsRevealStore.requestRow. The pending id survives whether Settings already mounts or mounts later, and the page effect then opens the collapsed area, scrolls, and focuses. Replacing the pending store with direct DOM focus loses requests made before mount.

Governs: `src/features/settings/focus-row.ts`

### Plugin review requests wait until the Plugins section knows the Plugin.

requestPluginReview in src/features/settings/focus-row.ts sets the pending review request in useSettingsRevealStore. The Settings page opens the review dialog once the Plugins section knows the Plugin, beside navigation to Settings and Plugins. Opening the dialog immediately fails while the Plugin is still unknown to the section.

Governs: `src/features/settings/focus-row.ts`

### A section change animates behind one sweeping clip edge.

The header of src/features/settings/outline-edge.ts defines one edge sweeping the section stack in edgeKeyframes. At any moment rows above the edge stay full height, rows below stay at 0, and at most one row gets cut. A per-row curve shrinks every row at once and shows stacked clipped label slivers.

Governs: `src/features/settings/outline-edge.ts`

### cubicBezier falls back to bisection when the curve slope is flat.

cubicBezier in src/features/settings/outline-edge.ts runs Newton steps on sample and slope, then runs bisection on low and high. A flat slope from a vertical start or end sends Newton nowhere. Removing the bisection fallback returns a wrong eased progress for flat-slope curves.

Governs: `src/features/settings/outline-edge.ts`

### Boundary keyframes keep the sweeping edge clipping one row at a time.

edgeKeyframes in src/features/settings/outline-edge.ts places keyframes on uniform offsets and on every crossed row boundary found by bisection. The browser interpolates linearly between keyframes. Without a keyframe on the boundary, one segment moves two rows at once and clips both.

Governs: `src/features/settings/outline-edge.ts`

### Bisection assumes the ease curve stays monotonic non-decreasing.

edgeKeyframes in src/features/settings/outline-edge.ts bisects ease(mid) against the boundary target progress. Monotonic non-decreasing ease keeps one progress value for each edge position. A non-monotonic ease makes the bisection land on the wrong progress for a boundary.

Governs: `src/features/settings/outline-edge.ts`

### Plugin cards list in render order with known Plugins first by name.

pluginCardEntries in src/features/settings/outline.ts sorts known Plugins by manifest name and then appends legacy-only owners by display name. It reads the management store and the Settings rows registry, so the outline and palette name a card exactly as its row does. Reordering breaks parity between the outline, the palette, and the rendered cards.

Governs: `src/features/settings/outline.ts`

### The outline lists Plugin cards beside core rows instead of runtime Plugin rows.

buildOutline in src/features/settings/outline.ts maps options.pluginCards to card rows for the Plugins section. The Command Palette still finds runtime Plugin Settings rows through the registry. Listing runtime rows in the outline duplicates the cards, and reading the store inside buildOutline breaks the caller-supplied localized order.

Governs: `src/features/settings/outline.ts`

### firstStartingInView allows one pixel of slack at the view top.

firstStartingInView in src/features/settings/outline.ts compares item tops against viewTop minus 1. A jump lands a section exactly at viewTop and sub-pixel layout puts it a fraction above. Removing the slack misses that section and selects the covering item instead.

Governs: `src/features/settings/outline.ts`

### Outline section changes retarget the running phase without a queue.

reduceOutlineTransition in src/features/settings/outline.ts keeps the running collapsing or expanding phase and replaces its target on a mid-phase section event. The newest target wins, a quiet change settles at once from any phase, and collapsed or expanded outside their phase changes nothing. Queueing or restarting phases replays stale targets, and an early equality check leaves a phase running behind a quiet settle.

Governs: `src/features/settings/outline.ts`

### Reset settings stops Plugins before clearing approvals and re-seeds Built-ins.

resetAllSettings in src/features/settings/reset-all.ts stops running Plugins first, clears settings, shortcuts, approvals, known Plugins, credentials, and File Grants, then refreshes the Plugin management store. With no approval left, a third-party Plugin needs approval again and a modified Built-in copy needs review, while an untouched Built-in returns pre-granted but off. Reversing the order lets a running frame outlive its approval, and touching Plugin files or Library data breaks the reset scope.

Governs: `src/features/settings/reset-all.ts`

### Reset settings stops running Plugins before clearing their approvals.

resetAllSettings in src/features/settings/reset-all.ts calls stopPlugins before resetSettingsStore and clearApprovals. A running frame holds the approval granted to its Plugin. Clearing approvals first lets that frame outlive the approval it runs under.

Governs: `src/features/settings/reset-all.ts`

### Reset settings finishes every step before reporting a credential or grant failure.

resetAllSettings in src/features/settings/reset-all.ts catches clearCredentials and clearGrants failures separately and rethrows the first one after refreshPlugins. A locked keychain or platform error can fail either step. Reporting or stopping at the first failure leaves the reset half-applied.

Governs: `src/features/settings/reset-all.ts`

### Settings row ids stay camelCase and unique across sections.

SettingsRowDef.id in src/features/settings/rows.ts names the row that search and reveal address across all sections. The camelCase form and global uniqueness keep one id resolving to one row. Relaxing either rule lets two rows claim one reveal target.

Governs: `src/features/settings/rows.ts`

### Unknown and iOS targets use the web Settings row set.

currentSettingsPlatform in src/features/settings/rows.ts returns web after the android, desktop, and web checks. iOS and unknown Tauri targets match none of the platform flags. Returning desktop or android shows rows whose controls do not exist on that target.

Governs: `src/features/settings/rows.ts`

### Plugin card row ids avoid collisions and outline key separators.

PluginCardRowId in src/features/settings/rows.ts derives pluginCard.<pluginId> through pluginCardRowId. The prefix separates it from plugin.<id>.<local> Settings rows and core row ids, and the form contains no colon for outline row keys that split on colon. A shared prefix or a colon lets a card id collide with a Plugin row or split into wrong outline keys.

Governs: `src/features/settings/rows.ts`

### Plugin Settings rows stay metadata-only and need no Worker.

PluginSettingsRowDeclaration in src/features/settings/rows.ts carries only id, label, description, keywords, and platforms. Search finds declared rows from this metadata without running the Plugin. Requiring a Worker makes row discovery and reveal wait on Plugin startup.

Governs: `src/features/settings/rows.ts`

### Plugin-local Settings row ids follow the shared local-id pattern.

PluginSettingsRowDeclaration.id in src/features/settings/rows.ts mirrors LOCAL_ID_SOURCE from src/features/plugins/ids.ts. The pattern allows one leading lowercase letter plus up to 47 alphanumerics and stays unique inside the Plugin. A looser local id breaks host derivation of plugin.<pluginId>.<localId> and its parsing back to a local id.

Governs: `src/features/settings/rows.ts`

### Plugin card rows resolve through a synthetic Settings row definition.

PluginCardRowDef in src/features/settings/rows.ts carries only id and a plugin reveal, with no core row declaration. findSettingsRow in src/components/settings/settings-sections.ts returns one for a card id so the reveal resolves it like any other row. Without the synthetic def, a card id finds no row and its accordion stays closed.

Governs: `src/features/settings/rows.ts`

### The plugin settings owners snapshot stays referentially stable between registry changes.

cachedOwners in src/features/settings/rows.ts backs getPluginSettingsOwners for useSyncExternalStore. notifySettingsRowsChange clears the cache on registry changes and the next read recomputes it. Returning a fresh array per read makes useSyncExternalStore treat every read as a change.

Governs: `src/features/settings/rows.ts`

### The host derives every Plugin Settings row id in the Plugin namespace.

registerPluginSettingsRows in src/features/settings/rows.ts builds each full id as plugin.<pluginId>.<localId> from the declaration local id. A declaration therefore cannot name another owner row, and search reads the rows as metadata without running the Plugin. Accepting host-unchecked full ids lets one Plugin claim or overwrite another owner row.

Governs: `src/features/settings/rows.ts`

### Plugin Settings owners order Maibuk first, then by display name.

getPluginSettingsOwners in src/features/settings/rows.ts sorts owners with isMaibukOwner first, then displayName, then pluginId for ties. Declared row order stays inside each owner, and the cached result serves useSyncExternalStore until the next registry change. Reordering breaks accordion order parity, and mutating the cached array corrupts later reads.

Governs: `src/features/settings/rows.ts`

### Collapsed Settings areas live in the reveal store so outside focus requests open them.

useSettingsRevealStore in src/features/settings/settings-reveal-store.ts holds advancedOpen, pasteCleanupAdvancedOpen, pluginOpen, and the pending row request. A focus request from outside a section opens the collapsed area that renders its row. Keeping each area in component state blocks outside requests from opening it.

Governs: `src/features/settings/settings-reveal-store.ts`

### Every Settings store key classifies to a row or internal state.

SETTINGS_KEY_ROWS in src/features/settings/settings-rows-keys.ts satisfies Record over keyof Settings from src/features/settings/types.ts. Each store key maps to its Settings row or to internal for UI state no author looks for. A partial map lets a new key ship unclassified and unreachable from Settings search.

Governs: `src/features/settings/settings-rows-keys.ts`

### An empty Custom Shortcut list means no shortcut while defaults delete the entry.

setCommandShortcuts in src/features/settings/shortcut-store.ts stores a normalized empty list as the command custom entry. An absent entry falls back to editable defaults, and setting the defaults again deletes the entry. Collapsing empty into absent makes No shortcut indistinguishable from the shipped defaults.

Governs: `src/features/settings/shortcut-store.ts`

### An empty custom Voice Command list means no Voice Command while defaults delete the entry.

setCommandVoicePhrases in src/features/settings/shortcut-store.ts stores a normalized empty phrase list for the command and language. An absent entry falls back to defaultVoicePhrases, and setting the defaults again removes the language entry. Collapsing empty into absent makes No Voice Command indistinguishable from the default phrases.

Governs: `src/features/settings/shortcut-store.ts`

### First-load detection runs once at module load and tolerates Node without localStorage.

isFirstLoad in src/features/settings/store.ts reads localStorage once at module load and guards the undefined case. The E2E seed builder runs write paths in Node, where localStorage does not exist. Re-evaluating later changes the first-load answer after settings persist, and dropping the guard throws in Node.

Governs: `src/features/settings/store.ts`

### Persisted Paste Cleanup settings self-heal instead of crashing the editor.

normalizePasteCleanup in src/features/settings/store.ts coerces unknown persisted values field by field for a custom preset and rebuilds options from PASTE_CLEANUP_PRESETS for other presets. An older blob without strippedProperties reaches the editor through this coercion. Returning the blob as-is lets a malformed persisted shape crash paste handling.

Governs: `src/features/settings/store.ts`

### Reset settings restores shipped defaults without clearing session location.

resetSettings in src/features/settings/store.ts sets defaultSettings fields with a reset toolbar config and the default language. Session location lastPath and lastNoteId sit outside the Settings defaults spread. Clearing them treats navigation history as a setting and loses the author place on reset.

Governs: `src/features/settings/store.ts`

### Toolbar registry changes append new Plugin buttons and keep absent Plugin ids.

The onToolbarRegistryChange handler in src/features/settings/store.ts applies applyToolbarButtonRenames and then withRegisteredToolbarButtons on each registry change. New Plugin buttons append to the author order, renames move retained preferences to declared ids in the same turn, and absent Plugin ids stay untouched. Rebuilding the config from the live registry drops retained entries for absent Plugins.

Governs: `src/features/settings/store.ts`

### ALL_GROUP_IDS sets the canonical toolbar order and the append order.

src/features/settings/toolbar-config.ts ALL_GROUP_IDS lists every core group in the canonical left-to-right order. normalizeToolbarConfig appends missing default entries in DEFAULT_TOOLBAR_CONFIG start order, which mirrors ALL_GROUP_IDS. Reversing or reordering ALL_GROUP_IDS without the default layout breaks the shared order that normalize and the default config rely on.

Governs: `src/features/settings/toolbar-config.ts`

### Eligibility for the Selection Toolbar stays separate from default membership.

FLOATING_ELIGIBLE_IDS in src/features/settings/toolbar-config.ts controls which Toolbar Buttons may enter the Selection Toolbar, while DEFAULT_SELECTION_TOOLBAR_IDS controls the contents of a new or reset config. This separation lets a group become addable without entering existing configs. Collapsing the two lists into one changes reset contents whenever eligibility grows and moves buttons into existing Selection Toolbars without a choice.

Governs: `src/features/settings/toolbar-config.ts`

### DEFAULT_START_LAYOUT encodes default dividers as D tokens in Start order.

DEFAULT_START_LAYOUT in src/features/settings/toolbar-config.ts interleaves D divider tokens with group ids in default Start order. makeDefaultConfig maps each D token to a divider entry and each string to a visible group entry. Replacing the token encoding without updating makeDefaultConfig drops the default divider boundaries or renders D as a group.

Governs: `src/features/settings/toolbar-config.ts`

### Plugin toolbar local ids follow a fixed pattern and stay unique per Plugin.

PluginToolbarButtonDeclaration.id in src/features/settings/toolbar-config.ts carries the pattern [a-z][a-zA-Z0-9]{0,47} and a uniqueness rule within one Plugin. registerToolbarButtons enforces both rules with LOCAL_ID_PATTERN and a duplicate check before admission. Allowing longer ids or duplicates breaks the host derived plugin.<pluginId>.<localId> namespace and makes button lookup ambiguous.

Governs: `src/features/settings/toolbar-config.ts`

### The host derives every Plugin toolbar button id in its owner namespace.

registerToolbarButtons in src/features/settings/toolbar-config.ts derives each full id as plugin.<pluginId>.<localId> from the validated Plugin id and the local declaration id. Plugin declarations therefore never supply a full id directly. Accepting plugin supplied full ids lets one Plugin name or replace another Plugin's button and breaks namespace isolation.

Governs: `src/features/settings/toolbar-config.ts`

### A registration token guards each toolbar unregister against stale calls.

registerToolbarButtons in src/features/settings/toolbar-config.ts stores a Symbol token with each registration and checks it in the returned unregister function. The token matches the guard pattern that Commands use for the same stale unregister case. Removing the check lets an unregister from an earlier registration delete a later registration for the same Plugin.

Governs: `src/features/settings/toolbar-config.ts`

### Retained Plugin toolbar ids stay in the config while rendering waits for registration.

isLiveToolbarEntry in src/features/settings/toolbar-config.ts renders core groups always and plugin.<pluginId>.<localId> buttons only while registration exists. Absent Plugin ids remain in ToolbarConfig as retained arrangement and render again when the Plugin returns. Dropping absent ids at render time or normalization time loses the author arrangement for a returning Plugin.

Governs: `src/features/settings/toolbar-config.ts`

### Declared toolbar entries win over migrated rename targets with their own entry.

applyToolbarButtonRenames in src/features/settings/toolbar-config.ts drops a migrated old id when its new id already has an owned entry in ownedIds. The declared entry keeps its own visibility flags wherever it sits in the lanes. Keeping the migrated entry instead overwrites the declared entry flags and makes the winner depend on lane position.

Governs: `src/features/settings/toolbar-config.ts`

### withRegisteredToolbarButtons preserves retained slots for absent Plugin buttons.

withRegisteredToolbarButtons in src/features/settings/toolbar-config.ts appends missing registered buttons to Start and to the end of selectionToolbar without rearranging existing entries. normalizeToolbarConfig keeps unknown plugin. ids, so visibility and Selection Toolbar slots for absent buttons survive until the Plugin returns. Rebuilding the config from live buttons only discards those retained slots.

Governs: `src/features/settings/toolbar-config.ts`

### displayedToolbarEntries drops absent Plugin buttons before divider suppression.

displayedToolbarEntries in src/features/settings/toolbar-config.ts filters to shown live entries and then calls suppressOrphanDividers. Retained buttons of absent Plugins render nothing, so filtering first leaves no empty divider boundary and no doubled dividers. Running suppression before the live filter leaves orphan dividers around buttons that never render.

Governs: `src/features/settings/toolbar-config.ts`

### mergeToolbarDividers keeps dividers that never render so they return with hidden buttons.

mergeToolbarDividers in src/features/settings/toolbar-config.ts deletes only dividers that displayedToolbarEntries renders in before and no longer renders after a move. A divider beside a hidden button or at a lane edge stays in the config and returns when the button shows again. Deleting every non-rendered divider after a move destroys boundaries that the author arrangement still holds for hidden buttons.

Governs: `src/features/settings/toolbar-config.ts`

### EDITOR_CONTENT_WIDTH_FULL uses a sentinel for a full pane width.

EDITOR_CONTENT_WIDTH_FULL in src/features/settings/types.ts carries 100000 as a sentinel that CSS resolves to 100% through min(). clampEditorContentWidth in the same file passes the sentinel through instead of clamping it to EDITOR_CONTENT_WIDTH_MAX. Clamping the sentinel to the maximum width breaks the Full preset and caps a full pane at 1400.

Governs: `src/features/settings/types.ts`

### trayResourceUsage stays a desktop tray setting and defaults to off.

Settings.trayResourceUsage in src/features/settings/types.ts names the tray Resource Usage switch. The tray exists only on desktop and the setting starts off, matching the GLOSSARY.md Resource Usage term. Showing the switch in web settings or defaulting it on exposes a control with no tray on some platforms.

Governs: `src/features/settings/types.ts`

### pluginDevelopmentMode stays device local and auto reloads completed Plugin builds.

Settings.pluginDevelopmentMode in src/features/settings/types.ts names the Plugin development switch. The setting stays on this device and starts off, and a watched folder completed build reloads the Plugin automatically while the switch is on. Syncing the setting spreads development reload behavior to devices that never enable it.

Governs: `src/features/settings/types.ts`

### The Reset settings test mocks only the database handle

mockGetDatabase in src/test/unit/features/settings/reset-all.test.ts replaces only getDatabase in the db module, spreading the real module for everything else. The real Plugin storage module therefore reads and writes the test database, so the test that Plugin Library data survives can prove a Reset settings run leaves that data intact. Mocking the storage module itself makes the survival assertion hollow.

Governs: `src/test/unit/features/settings/reset-all.test.ts`

### pluginEntry seeds only the fields Plugin cards read

pluginEntry in src/test/unit/features/settings/settings-runtime.test.ts builds a PluginManagementEntry seeded with only the fields the Plugin cards read. Tests use it to name cards without supplying a full manifest. Adding fields no card reads lets a test pass on data the card never uses and hides a missing-field failure in the card.

Governs: `src/test/unit/features/settings/settings-runtime.test.ts`
