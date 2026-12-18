---
status: accepted
---

# App shell decisions

Decisions in the app frame around every screen: Layout, the routes outside it, and startup routing in src/components/. They were recovered from code comments under ADR 0045.

## Decisions

### FullPageScreen pads routes outside Layout with the safe-area insets, and its pages size their root with h-full

src/components/FullPageScreen.tsx (FullPageScreen) wraps every route rendered outside Layout in an h-dvh box padded with the env(safe-area-inset-*) values, because nothing else reserves the device's safe areas for those pages and their bars would sit under the Android status and navigation bars, untappable. The insets are 0 on desktop and web. Pages inside it size their root with h-full, never h-dvh: the wrapper is already viewport-tall, and h-dvh pushes the page's bottom bar back under the navigation bar.

Governs: `src/components/FullPageScreen.tsx`

### The sidebar's scrolling destinations section pads around its rows and cancels the padding with negative margins so focus rings are not clipped

In src/components/Layout.tsx, the destinations ListBoxSection is an overflow-y-auto scroll box, which clips at its padding box, so a row's 2px outline at 2px offset would be cut off at the first row's top, the last row's bottom, and every row's sides. The section adds padding to give the ring room, negative top and left margins to keep the rows in place, and scroll padding so scrollIntoView never lands a row flush with the clip edge. Removing the padding or the margins clips keyboard focus rings or shifts the sidebar rows.

Governs: `src/components/Layout.tsx`

### StartupRedirect opens its gate in a transition after navigate()

src/components/StartupRedirect.tsx restores the last path with navigate() and then sets its checked gate inside startTransition. React Router updates its location in a transition, so an urgent state update would render the gated children at / first and briefly mount the Library screen before the restored route.

Governs: `src/components/StartupRedirect.tsx`

### Only src/lib/motion.ts names the OS reduced-motion media query

REDUCED_MOTION_QUERY in src/lib/motion.ts is the only JS naming of the OS reduced-motion media query, and prefersReducedMotion in the same file reads the root data-motion attribute. ThemeProvider in src/components/ThemeProvider.tsx sets that attribute from the OS query and author settings, so a direct media query elsewhere bypasses the encoded author choice. The guard test in src/test/unit/lib/motion-readers.test.ts keeps every other JS reader on the attribute.

Governs: `src/lib/motion.ts`
### Every screen but Home loads on first visit.

React Router transitions keep the current screen mounted while the next chunk loads in src/App.tsx, so lazy screens parse only on first visit. Eager imports would parse the Cover Designer, Canvas, and editor code at launch and slow and enlarge startup.

Governs: `src/App.tsx`

### The conformance route registers only in its flag build.

Rollup statically replaces the inline import.meta.env read in src/App.tsx, so a normal build drops CONFORMANCE_ENABLED, ConformancePage, and the route. A literal route path would enter ROUTE_CONTEXTS and the E2E coverage matrix and would ship the __conformance string, and a flat / route would lose to the Layout index route and never redirect. The route-gate test reads App.tsx for that guarded shape, and the bundle proof is `pnpm build:web` followed by no `__conformance` string in `dist/`.

Governs: `src/App.tsx`, `src/test/unit/features/plugins/conformance/route-gate.test.ts`

### Plain text fields register as Dictation targets for the app lifetime.

src/App.tsx installs installDictationFieldTracker once at the App root, so focused plain fields stay Dictation targets while screens mount and unmount. Installing it per screen would lose dictation in plain fields on screens that do not install it.

Governs: `src/App.tsx`

### Window focus return restores focus visibly.

Browsers hand focus back without a focus ring when the window returns, so src/App.tsx installs installFocusReturn for the app lifetime. Removing it leaves keyboard focus invisible after a window switch.

Governs: `src/App.tsx`

### One repository constant feeds Release reads and download links.

src/constants.ts defines REPOSITORY once and derives DOWNLOAD_PAGE from it, so Release checks and author links cannot point at different repositories. Hardcoding separate strings would let the two drift apart.

Governs: `src/constants.ts`

### Six screen pixels turn a placement click into a drag.

CANVAS_PLACEMENT_DRAG_THRESHOLD in src/constants.ts measures horizontal travel in screen pixels before a placement click becomes a drag. Without the threshold, ordinary placement clicks that move slightly would drag instead of place.

Governs: `src/constants.ts`

### A pointer inside the threshold after the window still counts as a click.

CANVAS_PLACEMENT_DRAG_WINDOW_MS in src/constants.ts bounds how long a pointer can stay within CANVAS_PLACEMENT_DRAG_THRESHOLD and still place however it moves later. Without the window, a slow press that drifts during placement becomes a drag instead of a click.

Governs: `src/constants.ts`

### Keyboard placement steps off occupied spots by a fixed offset.

CANVAS_PLACEMENT_OFFSET in src/constants.ts moves a keyboard placement away from a spot another Canvas item already holds. Without the offset, keyboard placement stacks new items exactly on occupied spots.

Governs: `src/constants.ts`

### The Text Box starting height mirrors min-h-24 and keeps new nodes focusable.

CANVAS_TEXT_NODE_MIN_HEIGHT in src/constants.ts matches the Text Box min-h-24 (6rem) and gives React Flow a starting height before measurement. A hidden or zero-height node cannot receive focus when its editor opens.

Governs: `src/constants.ts`

### The relaunch hint stays long enough to read both paths.

TUTORIAL_RELAUNCH_HINT_DURATION_MS in src/constants.ts lasts 8000 ms so authors can read Settings, Tutorial, and Keyboard shortcuts after a dismiss. A shorter toast vanishes before either path is readable.

Governs: `src/constants.ts`

### A recent Version suppresses a close Checkpoint.

VERSION_CLOSE_COALESCE_SECONDS in src/constants.ts skips a close Checkpoint when the Book already has a Version within the window. Without coalescing, closing a Book right after a Version writes a duplicate Checkpoint.

Governs: `src/constants.ts`

### The Shortcut Editor caps editable Shortcuts per Command at three.

MAX_SHORTCUTS_PER_COMMAND in src/constants.ts caps editable Shortcuts at three to keep the Shortcut Editor row readable, while the stored model stays unlimited under ADR 0012. Removing the cap lets one Command overflow its editor row with editable Shortcuts.

Governs: `src/constants.ts`

### Link Preview constants size the snippet, delay, and cover thumbnail.

src/constants.ts sets LINK_PREVIEW_SNIPPET_CHARS, LINK_PREVIEW_DELAY_MS, and LINK_PREVIEW_COVER_PX as the visible character count, the Tooltip hover and caret delay, and the Book cover thumbnail longest side. Changing one without the others breaks the preview density and timing balance.

Governs: `src/constants.ts`

### Cached Link Previews expire because a Backup restore emits no Change.

LINK_PREVIEW_CACHE_MS in src/constants.ts bounds cached Link Preview data because a Backup restore emits no Change to invalidate it. Without the expiry, a restored Library keeps showing pre-restore preview text indefinitely.

Governs: `src/constants.ts`

### Interpolation escaping stays off because React escapes values.

escapeValue is false in the i18next init in src/i18n.ts because React already escapes rendered values. Turning escaping on double escapes interpolated text in the UI.

Governs: `src/i18n.ts`

### Boot seeds Plugin sidebar entries from the last launch snapshot.

seedPluginSidebarFromSnapshot runs before the first render in src/main.tsx because approvals and the snapshot are synchronous reads, while the Plugin Directory scan runs after render. Without the seed, enabled Plugin sidebar entries miss the first frame.

Governs: `src/main.tsx`

### Boot records the startup logo entrance for the first LoadingScreen.

captureStartupScreen in src/main.tsx records how far the inline startup logo entrance progressed before React renders, so LoadingScreen resumes it. Restarting the entrance under React makes the logo jump or replay visibly.

Governs: `src/main.tsx`

### A data router lets screens block navigation with unsaved changes.

createBrowserRouter in src/main.tsx provides the data router that useBlocker needs, and its single splat route hands every URL to App Routes. A plain browser router without data APIs cannot block navigation while a screen holds unsaved changes.

Governs: `src/main.tsx`

### Boot ends after React replaces the startup screen frame.

endBooting runs after the first render in src/main.tsx because the startup screen already painted that frame, so the first theme switch animates normally once React owns the screen. Ending booting earlier suppresses the first theme switch animation.

Governs: `src/main.tsx`

### Approved Plugins load after the first render without delaying launch.

loadPlugins runs on requestIdleCallback in src/main.tsx because the Plugin Directory scan must not delay launch under issue #401, and the lifecycle under #436 starts persistent Plugins after the Library, launch Auto Sync, and launch Backup while on-demand Plugins wait for a reachable surface. The inline VITE_PLUGIN_BENCH_DRIVER read lets Rollup drop the bench driver from normal builds, so only the native bench:plugins WebKitGTK build emits it. Loading Plugins synchronously delays first render and ships bench code in every build.

Governs: `src/main.tsx`

### PostCSS tokenizer types support the css-scope precheck.

In src/types/postcss-tokenize.d.ts the local module declaration supplies types PostCSS omits for its internal tokenizer. The css-scope pre-check uses the tokenizer to reject strings the browser ends at a raw newline, a CSS Syntax Level 3 bad-string, before PostCSS parses them. Without the declaration the import stays untyped and the bad-string check has no typed entry point.

Governs: `src/types/postcss-tokenize.d.ts`

### A spec seeds lastPath null before it returns to Home

In e2e/specs/plugins-fixture-everything.spec.ts, waitForPluginReady seeds `lastPath` null before opening the Plugin page, because the page visit records itself as the last path and StartupRedirect in src/components/StartupRedirect.tsx sends a fresh `/` back to it. Without the null seed, the step that returns to Home lands on the Plugin page again.

Governs: `e2e/specs/plugins-fixture-everything.spec.ts`, `src/components/StartupRedirect.tsx` symbol `waitForPluginReady`

### The primary navigation is one listbox with a scrolling destinations section and a pinned Metrics and Settings section

In src/components/Layout.tsx, the nav renders one React Aria ListBox with a destinations section that scrolls and a pinned section that holds Metrics and Settings and keeps its height. e2e/specs/shell.spec.ts locates options inside the sidebar and takes the first group as the scroller because of that structure. Splitting the list or dropping the section ids changes arrow order and lets the pinned pair scroll away.

Governs: `src/components/Layout.tsx`, `e2e/specs/shell.spec.ts`

### A Plugin sidebar entry sorts after the core destinations and before the pinned pair

In e2e/specs/shell.spec.ts, the Plugin sidebar test requires Books through Ephemeral, then Echoes, then Metrics and Settings, with arrows following that visual order. src/components/Layout.tsx builds scrollNavItems from the core destinations and Plugin entries, then renders pinnedNavigationItems in a separate section after them. Moving a Plugin entry into or past the pinned section displaces Metrics and Settings and breaks the pin.

Governs: `e2e/specs/shell.spec.ts`, `src/components/Layout.tsx`

### The main sidebar has Full, Compact, and Hidden desktop modes, and mobile ignores them

In src/components/Layout.tsx the main sidebar renders Full, a fixed 64px icon-only Compact rail, or Hidden, all from one navigation list. The mode is device-local. Below md the existing mobile drawer stays full and never reads the desktop mode. Full keeps its resize handle and saved width; Compact omits the handle and shows controlled tooltips. Hidden unmounts the navigation sidebar and Plugin sidebar surfaces, and reserves no workspace space. Show sidebar is an 8px handle centered on the left edge that grows on hover or focus, so it stays inside the gutter that Ephemeral and Plugin pages already have. A button in the top-left corner needed a 40px clearance on two sides, which read as two empty stripes around Plugin pages.

Governs: `src/components/Layout.tsx`, `src/features/settings/types.ts`, `src/features/settings/store.ts`, `e2e/specs/shell.spec.ts`

### Show sidebar opens a temporary floating sidebar without changing Hidden

In src/components/Layout.tsx Show sidebar and the toggle Command open the Full sidebar as a floating panel over an undimmed page while mainSidebarMode stays hidden. Its close button, Escape, a click outside, back dismiss, or choosing a destination closes it; choosing Full or Compact from its display menu persists that mode. Writing the last visible mode from Show sidebar turned a temporary reveal into a preference change, so mainSidebarLastVisibleMode is gone.

Governs: `src/components/Layout.tsx`, `src/features/settings/types.ts`, `src/features/settings/store.ts`, `e2e/specs/shell.spec.ts`

### Resting the mouse on the Show sidebar handle opens the sidebar without moving focus

In src/components/Layout.tsx, resting the mouse on the handle for 400ms opens the temporary sidebar, and leaving the panel closes it unless one of its menus is open. Focus stays on the page, because moving it would interrupt an author typing in Ephemeral. Click and keyboard move focus into the panel and keep it open when the pointer leaves. The timer starts on pointer movement, not on pointer enter: closing the panel under a still mouse fires pointer enter, which reopened it.

Governs: `src/components/Layout.tsx`

### A Tutorial temporarily shows the Full sidebar without changing the stored mode

In src/components/Layout.tsx an active Tutorial status overrides the effective sidebar mode to Full, so the Books steps keep their navigation and resize-handle anchors. The stored mode returns when the Tutorial ends. Letting Hidden or Compact hide those anchors leaves Tutorial steps with no target, and writing Full to the store changes a preference the author chose.

Governs: `src/components/Layout.tsx`

### Compact navigation tooltips live inside the ListBoxItem with controlled open state

In src/components/Layout.tsx compact rows render their Tooltip inside the ListBoxItem around the icon with Tooltip's own reference interactions off. Row focus opens it immediately and owns it over hover; hover waits the shared 500ms delay. Wrapping a ListBoxItem in Tooltip breaks the React Aria collection's arrow navigation, and letting Tooltip watch the icon span closes it while the pointer is still over the row.

Governs: `src/components/Layout.tsx`, `src/components/ui/Tooltip.tsx`
