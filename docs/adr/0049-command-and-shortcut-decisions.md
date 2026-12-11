---
status: accepted
---

# Command, Shortcut, and Voice Command decisions

Decisions in the Command registry, Shortcut resolution, the key listeners, and Voice Commands, recovered from code comments under ADR 0045. They refine ADRs 0012, 0014, 0016, and 0024.

## Decisions

### The shared focus store in useItemCommands notifies focusout listeners in a microtask

`onFocusOut` in `src/hooks/useItemCommands.ts` defers its notification with `queueMicrotask`, because `focusout` fires before the next element takes focus and `document.activeElement` is still stale at that moment. Notifying synchronously makes every row read the old focus and leaves the wrong row's Item Menu Shortcuts bound.

Governs: `src/hooks/useItemCommands.ts`

### Item rows share one document focus listener pair through useSyncExternalStore

`subscribeToFocus` in `src/hooks/useItemCommands.ts` installs a single `focusin`/`focusout` pair on the document for every mounted item row, and each row's snapshot is a boolean so only rows whose focus state changed re-render (issue #550). Moving to a listener per row costs one listener per Note in a long list and regresses list performance.

Governs: `src/hooks/useItemCommands.ts`

### useFocusInside reads its ref at snapshot time, not once at subscribe

`useFocusInside` in `src/hooks/useItemCommands.ts` reads `ref.current` inside the `useSyncExternalStore` snapshot because a React Aria collection item renders twice (a hidden pass that builds the collection, then the visible one) and the ref only reaches the visible DOM after the effect has run. Capturing the ref once leaves it pointing at nothing, so the row never sees its own focus.

Governs: `src/hooks/useItemCommands.ts`

### Long-press for the Item Menu only receives touch pointer events

`touchOnly` in `src/hooks/useItemContextMenu.ts` forwards React Aria's `useLongPress` pointer handlers only for `pointerType === "touch"`. `usePress` inside `useLongPress` cancels the surrounding press when its timer fires, so letting mouse or keyboard events reach it breaks slow mouse clicks and keyboard activation of the row.

Governs: `src/hooks/useItemContextMenu.ts`

### The keyboard Context Menu gesture is handled on the focusable row, not the item element

`useItemContextMenu` in `src/hooks/useItemContextMenu.ts` attaches its `contextmenu` and `keydown` (Context Menu key, Shift+F10) listeners to the closest `[role="row"]` or React Flow node wrapper, because React Aria and React Flow put focus there and the inner element's `onContextMenu` never sees a keyboard contextmenu event. The returned `setOwnerRef` is a state callback ref because React Aria mounts collection rows after the first effect. Moving the handler to the inner element loses the keyboard path to the Item Menu.

Governs: `src/hooks/useItemContextMenu.ts`

### useItemContextMenu records the press origin in a capture-phase pointerdown

`useItemContextMenu` in `src/hooks/useItemContextMenu.ts` stores the pointerdown target in `onPointerDownCapture`, because `usePress` reports the pressed element rather than where the finger landed, and nested buttons (drag handles, the ⋯ button) stop pointerdown propagation. Moving it to bubble phase or reading usePress's target makes a long-press on a drag handle open the Item Menu instead of starting a drag.

Governs: `src/hooks/useItemContextMenu.ts`

### Touch contextmenu events are swallowed without opening the Item Menu

In `useItemContextMenu` (`src/hooks/useItemContextMenu.ts`) the `onContextMenu` handler only calls `preventDefault` when the last pointer was touch, because Android fires `contextmenu` at the end of a long-press that the long-press handler already handled. Opening the menu there too opens it twice on Android.

Governs: `src/hooks/useItemContextMenu.ts`

### Plugin Item Menu commands re-check their target against the live store before acting

`pluginTargetIsLive` in `src/hooks/usePluginItemMenuActions.ts` reads the Chapter, Note, Book, Canvas, or Canvas node from its Zustand store at answer time, not from the render's props, and `usePluginItemMenuActions` passes it as `readTarget`. An item deleted or replaced while the broker request was pending then cancels instead of the Plugin acting on nothing; reading props would act on a stale item.

Governs: `src/hooks/usePluginItemMenuActions.ts`

### useBoundShortcutIds keys its effect on the joined id string, not the array

`useBoundShortcutIds` in `src/lib/bound-shortcuts.ts` depends on `ids.join("|")` rather than the `ids` array, because callers pass a new array literal each render. Depending on the array would release and re-bind on every render, setting `useBoundShortcutStore` twice per render and re-rendering every subscriber of the shortcut help, which can loop when a subscriber is itself a binder.

Governs: `src/lib/bound-shortcuts.ts`

### runCommand looks the binding up again after closing dialogs

`runCommand` in `src/lib/command-runner.ts` closes open dialogs before a navigating global Command and then calls `findBinding` again instead of reusing the binding it found earlier. Closing a dialog unmounts the bindings it registered and may change which source wins, so hoisting the lookup would run a stale `onTrigger` from the dismissed dialog or report a Command as run when its live binding is gone.

Governs: `src/lib/command-runner.ts`

### Voice focus movement uses React Aria's private getFocusableTreeWalker, guarded by a unit test

src/lib/focus-commands.ts imports getFocusableTreeWalker from react-aria/private/focus/FocusScope so voice and palette focus commands follow React Aria's own Tab order instead of a hand-rolled tabindex walk. The path is private, so src/test/unit/lib/focus-commands.test.tsx guards the import and a React Aria upgrade that moves it fails loudly instead of silently reordering Tab.

Governs: `src/lib/focus-commands.ts`

### Synthetic key presses from voice commands perform the default action the browser would

pressKey in src/lib/focus-commands.ts dispatches keydown and keyup on the focused element, and when nothing prevented the keydown it clicks a button, link, checkbox, or radio for Enter or Space, or submits the form for Enter in a field (submitImplicitly). Synthetic KeyboardEvents run no default action, so without this a voice 'press enter' would do nothing on native controls.

Governs: `src/lib/focus-commands.ts`

### A voice Enter in a form field performs HTML implicit submission by hand

submitImplicitly in src/lib/focus-commands.ts clicks the form's default submit button, or calls requestSubmit when there is none, following the HTML spec's implicit submission rules (and skipping the input types in NO_IMPLICIT_SUBMISSION). A synthetic Enter never triggers the browser's implicit submission, so removing this breaks voice form submission.

Governs: `src/lib/focus-commands.ts`

### Voice focus moves walk only the topmost layer and wrap at the ends

moveFocus in src/lib/focus-commands.ts collects tabbable stops with React Aria's walker over topmostLayer() and drops anything isOutsideLayer reports, so an inert subtree never takes voice focus, and it wraps at the ends. An open dialog's own focus containment keeps the walk inside it. Walking the whole document would let voice focus escape a dialog into the hidden page.

Governs: `src/lib/focus-commands.ts`

### Browser-owned focus keys are Bound Shortcuts declared through bound ids and run through a command source

useFocusCommands in src/lib/focus-commands.ts declares FOCUS_COMMAND_IDS with useBoundShortcutIds and registers them with registerCommandSource instead of useShortcuts, because the browser owns Tab, arrows, Enter, and Escape and no useShortcuts binding ever handles them; voice and the palette still need to run them. It is mounted once in GlobalShortcuts, above the Tutorial boundary, so the commands work during a Tutorial run.

Governs: `src/lib/focus-commands.ts`

### Key events forwarded from a Frame's typing target are marked in a WeakSet so shortcuts treat them as typing

markTypingEvent and isTypingEvent in src/lib/keyboard.ts keep a WeakSet of key events the host replays from a Plugin Frame's own document when the Frame reported a typing target (#760), because the host cannot inspect the Frame's focused element. The WeakSet ties entries to the event's lifetime. Without the mark, a key typed in a Frame's text field would fire app shortcuts.

Governs: `src/lib/keyboard.ts`

### In a Step string a trailing + is the key, so Mod++ means Mod and the + key

`tokenize` in `src/lib/shortcut-keys.ts` treats a trailing `+` as the key rather than a separator, because Steps join modifiers and key with `+` and the `+` key itself is bindable (`common.zoomIn` ships `Mod++`). A plain `split("+")` yields an empty key and drops every Shortcut on the `+` key.

Governs: `src/lib/shortcut-keys.ts`

### A key press resolves to several candidate Steps: the exact combo, the symbol without Shift, and the US key at the same physical position

`stepsFromEvent` in `src/lib/shortcut-keys.ts` returns the exact combo first, then the typed symbol without Shift (Shift is how a layout reaches "?" or "<"), then the US key at the same `event.code` for layouts whose `key` is not a Latin letter or digit. Without the fallbacks, Ctrl+S does nothing on a Cyrillic layout and symbol Shortcuts fail wherever the layout needs Shift to type them.

Governs: `src/lib/shortcut-keys.ts`

### A Step writes Shift only for letters and named keys; a shifted symbol is stored as its own key

The `Step` format in `src/lib/shortcut-registry.ts` joins modifiers and key with `+`, writes `Mod` for Cmd on macOS and Ctrl elsewhere, lowercases letters, and never writes Shift with a symbol ("?" not "Shift+/"). Keyboard layouts reach symbols with different Shift states, so storing the symbol itself is what lets one stored Shortcut match across layouts. Writing Shift+symbol breaks matching in `stepsFromEvent` and Custom Shortcuts stored on another layout.

Governs: `src/lib/shortcut-registry.ts`

### The Shortcut Context name plugin is reserved and no Plugin page may take it

`PLUGIN_CONTEXT_NAME` in `src/lib/shortcut-registry.ts` is reserved forever, and `isReservedContextName` refuses it (and every core Context name) as a Plugin page id in `registerPluginCommands`. Plugin page Contexts are derived as `plugin.<pluginId>.<page>`, so keeping the bare `plugin` name off the table keeps the namespace unambiguous. Allowing it would let a page Context collide with the Plugin Command and Context prefix.

Governs: `src/lib/shortcut-registry.ts`

### dictation.recordPhrase stays a global, non-navigating Command so it runs over the Voice Commands dialog

`dictation.recordPhrase` in `src/lib/shortcut-registry.ts` has only the `global` Context and no `navigates` flag, and `usePhraseRecording` enables it only while a phrase field holds the caret. A global Command that never navigates is the kind that still runs while a dialog is open; giving it a screen Context or `navigates` would stop it working inside the Voice Commands dialog where phrase fields live.

Governs: `src/lib/shortcut-registry.ts`

### The Match case, Whole word, and Regex Commands carry the commandPalette Context for the palette field's own keys

`common.matchCase`, `common.wholeWord`, and `common.useRegex` in `src/lib/shortcut-registry.ts` share one switch state across the Command Palette field, the editor's Find panel, and the Notes Gallery. Like `commandPalette.removeRecent`, they list the `commandPalette` Context so their keys work in the palette field while Commands mode leaves its list plain. Dropping that Context breaks the Alt shortcuts inside Library Search.

Governs: `src/lib/shortcut-registry.ts`

### Commands whose default is Ctrl+N use a web override because browsers keep Ctrl+N for a new window

`bookList.newBook` in `src/lib/shortcut-registry.ts` declares `web: [["Alt+n"]]` because Chromium and Firefox reserve Ctrl+N for a new window and never deliver it to a page. Removing the override leaves the web build with a Default Shortcut that cannot fire.

Governs: `src/lib/shortcut-registry.ts`

### Default Voice Command phrases are unique across Contexts, so the Cover Designer select tool says cover select tool

`coverDesigner.toolSelect` in `src/lib/shortcut-registry.ts` uses "cover select tool" because "select tool" already belongs to the Canvas select Command, and default Voice Command phrases must be unique across Contexts. Reusing the label phrase would make two Commands answer to one utterance.

Governs: `src/lib/shortcut-registry.ts`

### Only the first Command of a Plugin to claim a bare Arrow in a page Context gets it as Fixed; later claimants keep an ordinary Default

`registerPluginCommands` in `src/lib/shortcut-registry.ts` tracks lifted Arrows per page Context in `liftedArrows`. Two Commands holding the same Fixed Arrow in overlapping page Contexts would both fire on one press, because Fixed bindings never yield; so the first keeps the Fixed Arrow and the later one keeps it as a Default that the conflict guard reports inactive (ADR 0024). Removing the tracking runs two Commands per key press.

Governs: `src/lib/shortcut-registry.ts`

### A Plugin Command scoped only to its own page Contexts may take a bare Arrow as Fixed navigation

`registerPluginCommands` in `src/lib/shortcut-registry.ts` lifts a bare Arrow from `defaults` into `fixed` when every Context of the Command is one of the Plugin's own pages, exactly as `coverDesigner.nudge*` own the arrows in the Cover Designer. On any Command that also names a core Context the Arrow stays a Default, which loses to the sealed global `focus.*` Commands and is reported inactive. Without the lift, Plugin pages cannot use arrows for navigation; lifting on core Contexts would let a Plugin take the arrows from the whole app.

Governs: `src/lib/shortcut-registry.ts`

### contextsOverlap treats two Commands sharing any Context as live together, because Plugin page Contexts are not in ROUTE_CONTEXTS

`contextsOverlap` in `src/lib/shortcut-resolve.ts` returns true when two Commands share a Context before it consults `ROUTE_CONTEXTS`. Plugin page Contexts (`plugin.<id>.<page>`) are derived at run time and never listed per route, so a route-only check would report no overlap for two Commands on the same Plugin page and both would fire on one key.

Governs: `src/lib/shortcut-resolve.ts`

### A stored Shortcut settings record without a version field is read as version 1

`normalizeShortcuts` in `src/lib/shortcut-resolve.ts` defaults a missing `version` to 1 because records written before versioning have the version 1 shape. Treating a missing version as invalid would reset every early author's Custom Shortcuts to defaults on load.

Governs: `src/lib/shortcut-resolve.ts`

### A Command's own stored preference wins over an entry migrated from its old id, whatever order storage lists them

`normalizeShortcuts` and `applyPluginRenames` in `src/lib/shortcut-resolve.ts` skip a renamed entry when the current id already has one, and let the current id overwrite a migrated entry. Object key order in stored JSON is not a contract, so the result must not depend on which entry comes first; without the check, a stale preference under an old id can overwrite what the author set on the current id.

Governs: `src/lib/shortcut-resolve.ts`

### Loading a Shortcut File checks conflicts against what the file has accepted so far, not against the stored Custom Shortcuts

`parseShortcutFile` in `src/lib/shortcut-resolve.ts` builds `custom` from empty and runs `findConflicts` against it, because loading a file replaces the author's Custom Shortcuts rather than merging. Checking against the stored layer would drop valid bindings from the file that only clash with keys about to be replaced.

Governs: `src/lib/shortcut-resolve.ts`

### One key press runs a Command once across every mounted useShortcuts instance

`useShortcuts` in `src/lib/shortcuts.ts` records run Command ids per event in the module-level `handledCommandIds` WeakMap. A screen binding and an item row binding can declare the same Command (a Command with a screen Context and an item Context), and each hook instance has its own `handled` set, so without the shared marker both run it and the action is sent twice. Keying by the event lets entries die with the event.

Governs: `src/lib/shortcuts.ts`

### useShortcuts tells its own preventDefault claims apart from a focused widget's

`useShortcuts` in `src/lib/shortcuts.ts` adds every keydown it prevents to the `shortcutPrevented` WeakSet. Another instance's bubble listener skips bare keys with `defaultPrevented` because React Aria widgets prevent keys they handle, but a key prevented by a sibling `useShortcuts` (a sequence starter or triggered binding) must still resolve. Without the set, a two-step sequence started in one instance can never finish in another.

Governs: `src/lib/shortcuts.ts`

### useShortcuts reports its bound Command ids regardless of open dialogs

`useShortcuts` in `src/lib/shortcuts.ts` passes its live ids to `useBoundShortcutIds` without the modal gate that guards its key listeners. The shortcut help that lists bound Shortcuts is itself a dialog, so gating the list on open dialogs would make the help empty whenever it is shown.

Governs: `src/lib/shortcuts.ts`

### Each useShortcuts instance registers its command source once, in mount order

`useShortcuts` in `src/lib/shortcuts.ts` registers one source per hook instance in an effect with no dependencies, and the source's getter reads the current bindings from a ref. `command-runner.ts` `findBinding` searches sources from the most recently mounted, so order decides which binding runs a Command from the palette or by voice. Re-registering on prop changes would move a source to the end and change which screen runs the Command.

Governs: `src/lib/shortcuts.ts`

### useShortcuts marks events it handled in the capture pass so the bubble listener skips them

`useShortcuts` in `src/lib/shortcuts.ts` listens on window in both capture and bubble phases and keeps a per-instance `handled` WeakSet. Modifier combos and function keys handled in the capture pass also reach the bubble listener as the same event, so without the set they fire twice.

Governs: `src/lib/shortcuts.ts`

### A screen binding that sets deferToOtherSource yields to the focused item row's binding for the same Command

`trigger` in `src/lib/shortcuts.ts` skips a binding with `deferToOtherSource` when another mounted source binds the same Command, because the focused item row (`useItemCommands`) is the more specific Context and what the author pointed at. The row's own listener marks the id in `handledCommandIds`, so the Command still runs exactly once. Removing the deferral runs the screen-level target instead of the focused item.

Governs: `src/lib/shortcuts.ts`

### The bubble listener skips bare keys a focused React Aria control already prevented

`handleKeyDown` in `src/lib/shortcuts.ts` returns early on a bare key whose `defaultPrevented` is true and that `useShortcuts` did not prevent itself. React Aria collections keep propagation but prevent bare keys they handle (ListBox arrows, Menu typeahead), and those keys belong to the focused control, not to a page Command. Removing the check makes arrow and typeahead keys inside lists also trigger page Shortcuts.

Governs: `src/lib/shortcuts.ts`

### A Step derived from event.key wins over the physical-key fallback

`handleKeyDown` in `src/lib/shortcuts.ts` tries the candidate Steps from `stepsFromEvent` in order and stops at the first match, so the key a layout actually types beats the US key at the same physical position. Reversing the order would make a layout's own letters run the Command bound to the US letter at that position.

Governs: `src/lib/shortcuts.ts`

### Modifier combos and function keys are handled in the capture phase because React Aria pressables stop keydown propagation

`useShortcuts` in `src/lib/shortcuts.ts` installs `handleCaptureKeyDown` on window in the capture phase for Ctrl, Meta, Alt, and F-keys, and leaves bare keys on the bubble listener. React Aria menus, listboxes, and toolbars call `stopPropagation()` on keydown, which would hide modifier Shortcuts and F6 Pane cycling while one of their controls has focus. Moving bare keys to capture would steal arrow, Enter, Space, and typeahead keys from those controls.

Governs: `src/lib/shortcuts.ts`

### useShortcuts subscribes to the modal store outside React to gate its listeners

`useShortcuts` in `src/lib/shortcuts.ts` uses `useModalStore.subscribe` to add and remove key listeners when dialogs open and close, instead of reading the store through the React hook. A hook subscription re-renders every screen that binds a Command on each open and close, which blew the Command Palette's frame budget (#376).

Governs: `src/lib/shortcuts.ts`

### The key that closes the last dialog never also runs a Command behind it

`syncModalScope` in `src/lib/shortcuts.ts` reattaches the key listeners synchronously when the last dialog closes, so the keydown that closed it would still reach the newly added bubble listener mid-dispatch. The `trackKeyDown` capture listener records the in-flight event and marks it handled when the gate reopens. Removing that marking makes Escape or Enter in a dialog also trigger a page Shortcut.

Governs: `src/lib/shortcuts.ts`

### Voice and Click-by-Name actions act only inside the topmost non-inert modal, else the page

topmostLayer in src/lib/top-layer.ts returns the last element with aria-modal="true" in document order that is not inside an inert subtree, falling back to document.body. Later siblings paint above earlier ones, so the last modal is the visible one; inert subtrees (the app under a running Tutorial) are skipped. Picking the first modal or ignoring inert lets a spoken command click controls hidden behind a dialog.

Governs: `src/lib/top-layer.ts`

### Chapter Status choices keep each commandId as a string literal so the command coverage scan finds it

CHAPTER_STATUS_CHOICES in src/components/editor/ChapterList.tsx gives each Chapter Status its own Command (chapterItem.setStatusDraft, setStatusRevised, setStatusFinal) so a Shortcut can set a status without the menu. Each commandId is written as a literal because src/test/unit/command-coverage.test.ts scans source text for commandId on menu-style action objects; building the id dynamically hides it from the scan and fails the coverage gate.

Governs: `src/components/editor/ChapterList.tsx`

### The editor binds the Match case, Whole word, and Regex Commands without allowInInput, and only the open Find and Replace panel takes them in its inputs

useEditorSurface in src/components/editor/EditorSurface.tsx registers common.matchCase, common.wholeWord, and common.useRegex without allowInInput, so typing in Chapter or Note text keeps the platform's own Option keys (Option+C types ç on macOS). FindReplace in src/components/editor/FindReplace.tsx registers the same Commands with allowInInput while it is open, for its own fields. Adding allowInInput to the editor binding makes those keys toggle search switches instead of typing characters.

Governs: `src/components/editor/EditorSurface.tsx`

### The shortcut help lists editor-keymap Commands from the editor's own loaded keymap

src/components/editor/keymap-shortcuts.ts reads which editor-keymap Commands an editor actually handles from the keymaps of its loaded TipTap extensions, then reports the Commands' live Shortcuts. Editors load different extensions (Notes add task lists, Chapters do not), so the registry alone cannot say which shortcuts work in a given editor. Listing every editor-keymap Command from the registry shows shortcuts that do nothing in that editor.

Governs: `src/components/editor/keymap-shortcuts.ts`

### The Shortcut Editor's virtualized list renders section headers sticky through a custom ListLayout

StickyHeaderListLayout in src/components/shortcuts/ShortcutEditorDialog.tsx marks header layout infos isSticky and sections allowOverflow, with a zIndex over the rows. React Aria's ListLayout positions every item absolutely, which defeats CSS sticky, and a section's default overflow: hidden wrapper traps the header. Dropping either override makes headers scroll away or get painted over by rows.

Governs: `src/components/shortcuts/ShortcutEditorDialog.tsx`

### The Shortcut Editor pins sticky header wrappers to top 0 against React Aria's offset

STICKY_HEADER_TOP in src/components/shortcuts/ShortcutEditorDialog.tsx forces the sticky header wrapper's top to 0. With an overflowing section, React Aria's VirtualizerItem sets a sticky item's top to its offset in the whole list, which pins the header far down the scroll view. Removing the override breaks the sticky headers.

Governs: `src/components/shortcuts/ShortcutEditorDialog.tsx`

### A closed Shortcut Editor stays mounted but builds no Command catalog

ShortcutEditorDialog in src/components/shortcuts/ShortcutEditorDialog.tsx stays mounted while closed to keep its query and filter, and its sections memo returns an empty list when isOpen is false. Building the catalog from every Command is expensive and its inputs change when other dialogs open; without the guard a closed editor recomputes it and stalls unrelated keypresses, as the Command Palette long frame in issue 376 showed.

Governs: `src/components/shortcuts/ShortcutEditorDialog.tsx`

### The Shortcut Editor list sets both scroll-padding-top and scroll-margin-top for its sticky header

The Shortcut Editor list in src/components/shortcuts/ShortcutEditorDialog.tsx carries scroll-pt and its rows scroll-mt so a focused row scrolled to the top edge lands below the sticky section header. WebKit honours only one of the two on some scroll paths, so removing either one hides focused rows under the header there.

Governs: `src/components/shortcuts/ShortcutEditorDialog.tsx`

### ShortcutRecorder is a read-only text field, not a button

ShortcutRecorder in src/components/shortcuts/ShortcutRecorder.tsx records key presses in a read-only text field. Screen readers in browse mode, such as NVDA, consume letter keys on a button, so a button-based recorder never receives them. Turning it into a button makes Shortcuts with letters unrecordable for screen reader users.

Governs: `src/components/shortcuts/ShortcutRecorder.tsx`

### Go-to sequences do not fire while a listbox holds focus

In e2e/specs/plugins-echoes.spec.ts backToBooks navigates through the sidebar instead of pressing g b because the report and sidebar listboxes keep bare letters for typeahead. A g b sequence pressed with focus in a listbox types into the list and never reaches global.gotoProjects. Replacing the sidebar walk with g b strands the test in typeahead.

Governs: `e2e/specs/plugins-echoes.spec.ts`

### A toggle button is not a typing target, so a bare Arrow on it runs the page Command

In src/lib/keyboard.ts, isTypingTarget returns false for a button element, so the properties panel's Hidden IconButton does not swallow arrow keys. A bare ArrowRight on that toggle in e2e/specs/plugins-maps-editor.spec.ts runs the Maps move Command and leaves focus on the button. Treating a button as a typing target makes the move Command unreachable from the Hidden control.

Governs: `src/lib/keyboard.ts`, `e2e/specs/plugins-maps-editor.spec.ts` symbol `isTypingTarget`

### A new Voice Command phrase is inserted at the top of its language's list

In src/components/shortcuts/VoiceCommandsDialog.tsx, adding a phrase stores the new phrase before the existing list, so it appears first. e2e/specs/shortcut-editor-voice.spec.ts relies on that order when it expects the second row to be the first default phrase after adding one. Appending instead moves every default down and the edit targets the wrong phrase.

Governs: `src/components/shortcuts/VoiceCommandsDialog.ts`, `e2e/specs/shortcut-editor-voice.spec.ts`
