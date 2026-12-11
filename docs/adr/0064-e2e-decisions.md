---
status: accepted
---

# E2E spec decisions

Decisions in the Playwright specs (`e2e/specs/`), recovered from code comments under ADR 0045 during sweep #1203 slice 1. They govern the spec helpers and harness mechanics named in each record. Decisions recovered from the same comments that record production behavior are appended to their area ADRs instead (0048 plugin host, 0053 editor, 0054 dictation, 0061 Cover Designer, 0063 Canvas).

## Decisions

### Seeded Canvas nodes are located by their React Flow test id because node wrappers carry no accessible name

In e2e/specs/canvas.spec.ts, flowNode and the node type locators use rf__node-<id> test ids and React Flow node type classes because React Flow node wrappers expose no accessible name by which to locate a specific seeded node. The same test id locator serves the seeded nodes in canvas-item-duplicate.spec.ts, canvas-item-lock.spec.ts, canvas-item-stacking.spec.ts, canvas-snapping.spec.ts, and the seeded Canvas card in command-palette.spec.ts. A role and name locator cannot identify the seeded node, so the keyboard tests keep the stable test id and type class locators.

Governs: `e2e/specs/canvas.spec.ts`

### Escape from the Chapter text lands on the Chapter list pane, below the title bar

In openCover (e2e/specs/cover-lifecycle.spec.ts), openSvgCover (e2e/specs/cover-svg.spec.ts), and openEmptySvgCover (e2e/specs/cover-svg-templates.spec.ts), Escape moves focus from the open Chapter text to the Chapter list pane. The Design Cover button sits in the title bar above that pane in document order, so backwards tabbing from the pane reaches it. Tabbing forward from the editor misses the button within the step limit and walks away from the title bar controls.

Governs: `e2e/specs/cover-lifecycle.spec.ts`

### Focus tabs to the stage after React Aria returns it to a replaced menu trigger

In openProperties in e2e/specs/cover-editing.spec.ts and e2e/specs/cover-svg.spec.ts, the helper tabs to the Cover stage after choosing Properties from a Layers menu. React Aria returns focus to the menu trigger that the re-render replaced. Staying on that stale button sends the next shortcut to the button instead of the Cover page.

Governs: `e2e/specs/cover-editing.spec.ts`

### chooseLanguage tabs back to the Dictation Language tab list because selection follows focus

In chooseLanguage in e2e/specs/dictation-spoken-punctuation.spec.ts and e2e/specs/dictation-vocabulary.spec.ts, the helper tabs backwards to the Dictation Language tab list and arrows to the wanted tab. Selection follows focus in that tab list, so arrowing focuses and selects the tab on arrival, and focus already sits inside the Dictation section. Tabbing forward from inside the section cycles away from the tab list instead of reaching it.

Governs: `e2e/specs/dictation-spoken-punctuation.spec.ts`

### Home resets the Settings outline walk before ArrowDown moves to Plugins

In jumpToPlugins in e2e/specs/plugin-management.spec.ts and openPluginsSection in e2e/specs/plugins-approvals.spec.ts, the helper reaches the Settings outline and presses Home before ArrowDown walks to Plugins. The outline is the last focusable region, so Shift+Tab reaches it backwards, and a changed-copy notice after the outline shifts the backward order. Home resets the row to the first section, so the walk starts deterministically regardless of the row that had focus; without it the walk starts from an unpredictable section and never focuses Plugins.

Governs: `e2e/specs/plugin-management.spec.ts`

### Pane frame assertions before a screenshot capture stay soft on the base run

In e2e/specs/arrow-navigation.spec.ts the test "F6 rings the Pane it lands in and names it in a badge" asserts the Pane frame with expect.soft before it calls capture. The screenshot script runs the same spec on the base ref, where the frame does not exist yet, and on the branch. A hard assertion would abort that base run before capture and lose the before image, so the soft form is load bearing for PR screenshots.

Governs: `e2e/specs/arrow-navigation.spec.ts`

### Seeded Canvas nodes are located by their React Flow test id because node wrappers carry no accessible name

In e2e/specs/canvas-item-duplicate.spec.ts, seeded Canvas nodes are located by their React Flow test id because React Flow node wrappers expose no accessible name by which to locate a specific seeded node. A role and name locator cannot identify the seeded node, so the keyboard tests keep the stable test id locator.

Governs: `e2e/specs/canvas-item-duplicate.spec.ts`

### Seeded Canvas nodes are located by their React Flow test id because node wrappers carry no accessible name

In e2e/specs/canvas-item-lock.spec.ts, seeded Canvas nodes are located by their React Flow test id because React Flow node wrappers expose no accessible name by which to locate a specific seeded node. A role and name locator cannot identify the seeded node, so the keyboard tests keep the stable test id locator.

Governs: `e2e/specs/canvas-item-lock.spec.ts`

### Seeded Canvas nodes are located by their React Flow test id because node wrappers carry no accessible name

In e2e/specs/canvas-item-stacking.spec.ts, seeded Canvas nodes are located by their React Flow test id because React Flow node wrappers expose no accessible name by which to locate a specific seeded node. A role and name locator cannot identify the seeded node, so the keyboard tests keep the stable test id locator.

Governs: `e2e/specs/canvas-item-stacking.spec.ts`

### Seeded Canvas nodes are located by their React Flow test id because node wrappers carry no accessible name

In e2e/specs/canvas-item-stacking.spec.ts, seeded Canvas nodes are located by their React Flow test id because React Flow node wrappers expose no accessible name by which to locate a specific seeded node. A role and name locator cannot identify the seeded node, so the keyboard tests keep the stable test id locator.

Governs: `e2e/specs/canvas-item-stacking.spec.ts`

### Seeded Canvas nodes are located by their React Flow test id because node wrappers carry no accessible name

In e2e/specs/canvas-snapping.spec.ts, seeded Canvas nodes are located by their React Flow test id because React Flow node wrappers expose no accessible name by which to locate a specific seeded node. A role and name locator cannot identify the seeded node, so the keyboard tests keep the stable test id locator.

Governs: `e2e/specs/canvas-snapping.spec.ts`

### Canvas snapping tests stay serial under a literal describe title

In e2e/specs/canvas-snapping.spec.ts the test.describe.serial group stores snapPressCount from the first test for the Alt test, so the two tests run in order on one worker. The coverage guard in e2e/guards/coverage.ts scans only a literal test.describe.serial title for its matrix tags, and the formatter would split the chained call across lines where that scan no longer matches. Reversing either part loses the shared count or the matrix tag and breaks the Alt snap proof or the coverage guard.

Governs: `e2e/specs/canvas-snapping.spec.ts`

### The Canvas Image paste row in e2e/specs/canvas.spec.ts runs in Chromium only because WebKit cannot grant clipboard permission for a real paste

In e2e/specs/canvas.spec.ts, the pasting a Canvas Image describe uses clipboard permissions in Chromium only. WebKit cannot grant the clipboard permission a real paste needs, and the clipboard holds a solid 96x60 PNG drawn in the page by the clipboard helper. Running the row in WebKit makes the real Ctrl+V paste unavailable rather than merely slower.

Governs: `e2e/specs/canvas.spec.ts`

### The Canvas watermark evidence test in e2e/specs/canvas.spec.ts moves the viewport by zoom shortcuts because specs cannot use pointer pan

In e2e/specs/canvas.spec.ts, the watermark test captures at rest and after zoom shortcuts move the viewport instead of panning with the pointer. The keyboard contract forbids page.mouse in a spec, and zoom shortcuts change both zoom and translation, while the actual pan frame path is measured by pnpm bench:frames --scenario canvas and pinned by CanvasBackground.test.tsx. Using pointer pan in the spec violates the keyboard contract, and capture is a no-op unless E2E_CAPTURE_DIR is set by scripts/pr-screenshots.sh.

Governs: `e2e/specs/canvas.spec.ts`

### The seeded Chapter grid starts on the last Chapter

In e2e/specs/chapters.spec.ts, CHAPTERS lists Arrival, The Lamp and Storm, and CURRENT is Storm. The oneBookThreeChapters seed sets no Last Opened Chapter, so the editor opens Storm and the Chapter grid tab stop starts there. Setting a Last Opened Chapter in the seed moves the opening Chapter and the grid tab stop, breaking specs that assume Storm is current.

Governs: `e2e/specs/chapters.spec.ts`

### A palette search waits for an active result before keys act on it

In e2e/specs/command-palette.spec.ts, the search helper types a query and polls aria-activedescendant. React Aria moves the active descendant about 500 ms after typing, so arrows pressed earlier land on a stale row, and a deferred list may still re-rank rows. Before Enter, callers wait for the wanted row itself through expectActiveOption or arrowToOption.

Governs: `e2e/specs/command-palette.spec.ts`

### Dictation settings landing runs only in Chromium while Editor runs in both engines

In e2e/specs/command-palette.spec.ts, the late Backup landing loop tags its Dictation target @chromium-only and leaves its Editor target untagged. Dictation controls do not mount in the hermetic WebKit environment, while Editor exercises the same settings reveal path in both engines. Dropping the tag makes the Dictation case run where its controls never mount.

Governs: `e2e/specs/command-palette.spec.ts`

### Tool keys follow a tab back to the stage after a Properties field commits

In e2e/specs/cover-chrome.spec.ts, the Properties defaults test tabs to the stage after committing the stroke width field. The field keeps focus after committing, and the belt tool keys belong to the stage. Pressing a tool key while the field still holds focus types into the field instead of picking the tool.

Governs: `e2e/specs/cover-chrome.spec.ts`

### A Layers menu item is matched by prefix because its name ends with its shortcut

In e2e/specs/cover-editing.spec.ts, the move helper matches menu items with a start-anchored pattern. A menu item name ends with its shortcut key, such as Move up]. An exact name match therefore finds no item, while the prefix match finds the intended action.

Governs: `e2e/specs/cover-editing.spec.ts`

### A hidden Cover Layer is restacked before it is hidden

In e2e/specs/cover-editing.spec.ts, the hide and lock test selects the title Layer and restacks it before hiding it. A hidden Layer cannot be selected. Hiding first leaves no way to select it for the stacking steps that follow.

Governs: `e2e/specs/cover-editing.spec.ts`

### Reading a Cover outline waits for the transform grips after an insert

In e2e/specs/cover-pointer.spec.ts, insertWidePicture waits for the se handle after uploading the picture. The page hands the Insert upload back to Select and the stage redraws the transform box a frame later. Reading the outline before the grips appear measures the stage before the selection box exists.

Governs: `e2e/specs/cover-pointer.spec.ts`

### A point inside the seeded title ink clear of the author selects the title

In e2e/specs/cover-pointer.spec.ts, titleClearOfAuthor narrows the title ink box to a fifth of its width. The seeded title and author both sit centred on the middle of the page with the author drawn on top, so the title centre is also the author centre. Clicking there selects the author, while a point a tenth into the title ink lies on the title alone because the author line is less than half as wide.

Governs: `e2e/specs/cover-pointer.spec.ts`

### A switch visible track is measured through its parent rather than its clipped input

In e2e/specs/cover-pointer.spec.ts, the Properties alignment test measures the shadow switch through its grandparent locator. A switch role sits on its clipped input, while its visible track is the label above it. Measuring the role element itself compares the clipped input row instead of the visible track beside the shadow colour.

Governs: `e2e/specs/cover-pointer.spec.ts`

### A figure drag starts a quarter along its top edge clear of the top middle grip

In e2e/specs/cover-pointer.spec.ts, the figure move test presses at a quarter along the selection box top edge. The top edge is the figure own stroke, and the top middle grip sits at its centre and resizes instead of dragging. Pressing at the centre grabs that grip, so the figure resizes rather than moves.

Governs: `e2e/specs/cover-pointer.spec.ts`

### Layer row locators in e2e/specs/cover-svg.spec.ts layerRow include kind because sibling row buttons contain the Layer name

The layerRow helper in e2e/specs/cover-svg.spec.ts appends the Layer kind to the row button name and matches it exactly. Every Layers row also holds Hide, Lock, and More actions buttons whose labels contain the Layer name, so a name-only locator matches several buttons. A RegExp name is also required because nextLineName numbers each new Line by kind, and dropping the kind suffix makes the row locator ambiguous.

Governs: `e2e/specs/cover-svg.spec.ts`

### openEmptySvgCover in e2e/specs/cover-svg-templates.spec.ts waits for first Chapter focus before pressing Escape

The Book opens with its first Chapter textbox focused. openEmptySvgCover in e2e/specs/cover-svg-templates.spec.ts asserts that focus before Escape, because Escape before the editor takes focus lands nowhere. Pressing Escape earlier leaves focus outside the Chapter list pane flow the next tabTo step assumes.

Governs: `e2e/specs/cover-svg-templates.spec.ts`

### The touch twist in e2e/specs/cover-touch.spec.ts targets the export markup group of the topmost author Label

The selector in e2e/specs/cover-touch.spec.ts picks the .cover-markup group carrying data-layer-id for the author Label. Layers rows and the stage group carry data-layer-id too, but only the export markup group transform holds the Label rotation the test reads. The author Label is the top of the stack over the title middle, so both fingers land on it and the stage reads a twist rather than a pinch.

Governs: `e2e/specs/cover-touch.spec.ts`

### pickSize in e2e/specs/dictation-bar.spec.ts skips navigation when a model download already leaves the page on Settings Dictation

A model download leaves the page on /settings#dictation already. pickSize in e2e/specs/dictation-bar.spec.ts therefore navigates only when the URL does not end with that route, because a goto to the same URL does not navigate. Removing the guard leaves the helper waiting on a route change that never happens.

Governs: `e2e/specs/dictation-bar.spec.ts`

### pickSize in e2e/specs/dictation-bar.spec.ts tabs off the size radio before callers navigate with g b

A focused radio is a typing target for single-key shortcuts. pickSize in e2e/specs/dictation-bar.spec.ts presses Tab after choosing the size so the following g b sequence reaches Home as a Shortcut. Leaving focus on the radio sends those keys to the input instead of the Shortcut handler.

Governs: `e2e/specs/dictation-bar.spec.ts`

### reachBar in e2e/specs/dictation-bar.spec.ts wraps backwards from the top because the bar sits after the Tab-trapping editor

The Dictation Bar controls sit after the editor, which traps Tab. reachBar in e2e/specs/dictation-bar.spec.ts presses Escape and tabs backwards from the top of the page to reach them. Forward tabbing from inside the editor never reaches the bar.

Governs: `e2e/specs/dictation-bar.spec.ts`

### The Canvas Label test in e2e/specs/dictation-bar.spec.ts waits for Saved before leaving the Canvas because the Edit Session saves on a debounce

An Edit Session saves on a debounce, so a newly placed Label is not yet stored when typing ends. The test in e2e/specs/dictation-bar.spec.ts waits for the Saved text before navigating to Settings, because leaving earlier drops the new Label. Navigating without that wait makes the overlap checks run against a Canvas without the Label.

Governs: `e2e/specs/dictation-bar.spec.ts`

### The Canvas Label overlap test in e2e/specs/dictation-bar.spec.ts measures the card slot in the right column

The Label card slot in the right column scrolls when the card is taller than the room left for it. The test in e2e/specs/dictation-bar.spec.ts therefore measures the slot parent of the card heading against the Dictation Bar frame. Measuring the card itself mixes legitimate slot scrolling with the overlap under test.

Governs: `e2e/specs/dictation-bar.spec.ts`

### announcement in e2e/specs/dictation.spec.ts filters the status role by Dictation text because RouteAnnouncer shares the role

The announcement helper in e2e/specs/dictation.spec.ts selects role status elements whose text starts with Dictation. RouteAnnouncer is also a status role, so an unfiltered status locator matches route announcements as well as dictation announcements. Filtering by text picks the Dictation announcement the toggle assertions read.

Governs: `e2e/specs/dictation.spec.ts`

### dictationPicker in e2e/specs/dictation.spec.ts locates the trigger by its constant accessible name

The dictationPicker helper in e2e/specs/dictation.spec.ts locates the button by the Dictation language accessible name. The trigger shows the current code such as auto, en, or es while its accessible name stays Dictation language. Locating it by the visible code breaks whenever the picker value changes.

Governs: `e2e/specs/dictation.spec.ts`

### The on-app branch of openChapter in e2e/specs/dictation.spec.ts uses g b because a reload lets StartupRedirect restore Settings

prepareDevice in e2e/support/test.ts leaves the page on a blank same-origin route, while a spec that already ran in the app sits on a real route. The on-app branch of openChapter in e2e/specs/dictation.spec.ts presses g b to reach Home, because a reload lets StartupRedirect restore the last path after a model download. Sending that branch through a reload lands on Settings instead of Home.

Governs: `e2e/specs/dictation.spec.ts`

### reachControl in e2e/specs/dictation.spec.ts wraps backwards from the top because the floating control sits after the Tab-trapping editor

The floating Dictation control sits after the editor, which traps Tab. reachControl in e2e/specs/dictation.spec.ts presses Escape and tabs backwards from the top of the page to reach it. Forward tabbing from inside the editor never reaches the control.

Governs: `e2e/specs/dictation.spec.ts`

### The Dictation off test in e2e/specs/dictation.spec.ts tabs off the switch before navigating with g b

A switch is an input, so a following g b sequence types into it instead of running as a Shortcut. The test in e2e/specs/dictation.spec.ts presses Tab off the Dictation switch before openChapter uses g b. Skipping that Tab leaves the Home navigation as typed input on the switch.

Governs: `e2e/specs/dictation.spec.ts`

### The Dictation off test in e2e/specs/dictation.spec.ts waits for Chapter list focus before pressing ? for shortcut help

Escape hands focus to the Chapter list on the next frame. The test in e2e/specs/dictation.spec.ts waits for focus within the Chapter list region before pressing ?, because pressing it earlier lands in the editor as text. Without the wait the help dialog never opens and the editor gains a question mark.

Governs: `e2e/specs/dictation.spec.ts`

### The Dictation restore step in e2e/specs/dictation.spec.ts tabs past the switch and size radios before navigating with g b

Turning Dictation back on puts focus on the switch, which the bar size radios follow as further inputs. The test in e2e/specs/dictation.spec.ts presses Tab past the switch and the focused Full radio before openChapter uses g b. Leaving focus on either input sends the g b keys to that input instead of the Shortcut handler.

Governs: `e2e/specs/dictation.spec.ts`

### The settings link regression test in e2e/specs/dictation.spec.ts seeds Backups because list growth above Dictation otherwise hides the scroll jump

The bar settings link scrolls to the Dictation section before the Backup list above it finishes loading. As that list grows, the page shifts and lands on the Editor section instead, which the heading position assertion in e2e/specs/dictation.spec.ts catches. Without seeded Backups nothing grows above Dictation, so the regression stays invisible and the test passes vacuously.

Governs: `e2e/specs/dictation.spec.ts`

### The phone width test in e2e/specs/dictation.spec.ts measures picker bounds without keyboard cycling because the Chapter list keeps Tab on that layout

On the phone layout the Chapter list keeps Tab, so the Dictation picker is not reached by keys there. The test in e2e/specs/dictation.spec.ts therefore asserts only that the compact picker stays a visible touch target inside the bar within 390 px. Cycling the picker by keyboard is covered at the default viewport, and attempting it at phone width strands focus in the Chapter list.

Governs: `e2e/specs/dictation.spec.ts`

### The WebKit test in e2e/specs/dictation.spec.ts asserts no Dictation control because WebKit is not cross-origin isolated

WebKit lacks cross-origin isolation without COEP credentialless, so the Dictation control never renders there. The describe in e2e/specs/dictation.spec.ts is tagged webkit-only and the chromium project greps it out. Asserting a rendered control there fails on the missing isolation, so this test asserts that no Dictation control appears.

Governs: `e2e/specs/dictation.spec.ts`

### The selection helper presses Shift ArrowRight with a modifier on every press

In e2e/specs/editor-context-menu.spec.ts, selectFirstWords presses Shift+ArrowRight with its own modifier on each press instead of holding Shift across presses. A held Shift can be released by the engine while the next press is still being dispatched under load, leaving a shorter selection than the test asked for. Holding Shift down makes the selection length depend on dispatch timing and breaks assertions that read the selected text.

Governs: `e2e/specs/editor-context-menu.spec.ts`

### Byte comparisons read the editor HTML including decoration spans

In e2e/specs/editor-context-menu.spec.ts, editorHtml reads the ProseMirror element innerHTML including decoration spans. Tests compare those bytes before and after a field interaction to prove the field left the chapter HTML untouched, decorations included. Reading text content instead hides changes to decoration spans and weakens the byte identical assertion.

Governs: `e2e/specs/editor-context-menu.spec.ts`

### The field chevron is located through its container because it has no accessible name

In e2e/specs/editor-context-menu.spec.ts, chevronOf locates a field list button by climbing to the field container with xpath=.. and taking its button. The button has no accessible name, so a role query by name cannot identify it. The container is the only handle the helper has for asserting that the chevron never takes focus.

Governs: `e2e/specs/editor-context-menu.spec.ts`

### The side panel helper tabs to Notes before arrowing to Footnotes on every screen

In e2e/specs/editor-inserts.spec.ts, switchSidePanelToFootnotes tabs to the Notes tab after focus lands inside the Book side panel, then arrows to Footnotes. Focus lands on the active Notes tab on a wide screen and on its first control when the panel opens as a phone dialog, and the React Aria tab list switches panels on arrow keys. ArrowLeft without first tabbing to Notes lands in a different place on phone widths.

Governs: `e2e/specs/editor-inserts.spec.ts`

### The outline rail is reached by Escape to the Chapter list then Tab forward

In e2e/specs/editor-outline-rail.spec.ts, focusRail presses Escape to hand focus from the text to the Chapter list, then Tabs forward to the outline rail single Tab stop before the text. Tab indents in ProseMirror instead of leaving the text, and the editor Toolbar is not that stop because React Aria puts focus on one of its buttons remembered from the last visit. Tabbing from the text indents the paragraph and never reaches the rail.

Governs: `e2e/specs/editor-outline-rail.spec.ts`

### The touch chevron is located through its container because it leaves the accessibility tree

In e2e/specs/editor-selection-toolbar-touch.spec.ts, chevronOf locates a field list button through the field container with xpath=.. and a plain button locator. The chevron leaves the accessibility tree while its list is open, so a role query cannot find it in that state. The container locator keeps the chevron tappable open and closed during the tap sequence.

Governs: `e2e/specs/editor-selection-toolbar-touch.spec.ts`

### Document start on a phone is reached with Control Home not Home

In e2e/specs/editor-selection-toolbar-touch.spec.ts, openStormOnPhone presses Control+Home to reach the chapter start before selecting the first words. Home stops at the start of the wrapped line on a phone viewport, so it lands mid paragraph after wrapping. Control+Home goes to the document start on every viewport.

Governs: `e2e/specs/editor-selection-toolbar-touch.spec.ts`

### The editor spec waits for stored Chapter text in openEditor before returning

In e2e/specs/editor.spec.ts `openEditor` waits for the Chapter's stored text after focusing the editor. A late content load can replace the textbox contents after focus lands, so typing right after `openEditor` returns can lose text to that load. Removing the wait makes later typing steps race the load and lose characters.

Governs: `e2e/specs/editor.spec.ts`

### The editor spec drives the List layout because Customize toolbar opens on Toolbar

In e2e/specs/editor.spec.ts `openToolbarSettingsList` arrows from the Toolbar radio to List before pressing Space. The Customize toolbar dialog opens with the Toolbar layout selected, so assuming List is already chosen leaves the specs driving the wrong layout. Reversing the step makes the Start grid assertion fail because the dialog still shows the Toolbar arrangement.

Governs: `e2e/specs/editor.spec.ts`

### saveNow waits for the debounced save to settle before the manual save

In e2e/specs/editor.spec.ts `saveNow` first waits for the Save button to be visible and only then presses Mod+S and waits for Saved. A debounced autosave already in flight can produce a Saved state, so pressing Mod+S before idle can attribute the earlier save to the manual one and let a reload outrun it. Removing the settle wait makes the reload race the real save and can resurrect older text.

Governs: `e2e/specs/editor.spec.ts`

### The overflow menu test uses an 820px viewport below the header container breakpoint

In e2e/specs/editor.spec.ts the More overflow menu test sets an 820px viewport before opening the editor. The title bar replaces its own buttons with the More menu only below its @4xl container width, and 820px still lays out the desktop editor with its Chapter list. A wider viewport hides the More button the test looks for, and a much narrower one stops laying out the desktop editor.

Governs: `e2e/specs/editor.spec.ts`

### typeText in the dictionaries spec always starts from the Chapter list

In e2e/specs/editor-spell-check-dictionaries.spec.ts `typeText` leaves to the Chapter list and cycle-panes into the editor before replacing text. The menu, toolbar, or a closed popover can otherwise hold focus somewhere unexpected, so typing into the editor is not reliable from those states. Starting from the current focus makes the helper type into the wrong surface or lose the selection.

Governs: `e2e/specs/editor-spell-check-dictionaries.spec.ts`

### passThroughDictionaries fetches real pinned files because the suite aborts other origins

In e2e/specs/editor-spell-check-dictionaries.spec.ts `passThroughDictionaries` registers its own route and fulfils it with `route.fetch()` bytes. The hermetic suite aborts every other origin, so without this route the pinned wooorm dictionary files never load. `tamperDic` flips the final byte at the same length so only the checksum fails, and changing the length would test a size failure instead of the corruption path.

Governs: `e2e/specs/editor-spell-check-dictionaries.spec.ts`

### passThroughFonts caches pinned Noto bytes per worker and tampers only the final byte

In e2e/specs/export-pdf-fonts.spec.ts the `fontFiles` cache and `passThroughFonts` fetch the pinned Noto files once per worker and reuse the bytes. Caching avoids refetching tens of megabytes per test, and `tamperLatin` flips the final byte of NotoSerif-Regular.ttf at the same length. Truncating or resizing the file would exercise a different failure than the checksum corruption the failure test targets.

Governs: `e2e/specs/export-pdf-fonts.spec.ts`

### passThroughFonts deletes encoding headers after route.fetch decodes the body

In e2e/specs/export-pdf-fonts.spec.ts `passThroughFonts` deletes content-encoding, content-length, and transfer-encoding from the fetched response headers. Playwright `route.fetch()` has already decoded the body, so forwarding those headers makes the browser decode it again. Keeping them corrupts the served font bytes and breaks every PDF font download in the spec.

Governs: `e2e/specs/export-pdf-fonts.spec.ts`

### openBackups reloads until the launch Daily Backup row is listed

In e2e/specs/library-backups.spec.ts `openBackups` reloads the Settings page inside its poll until a Daily row appears. The launch Daily Backup is created a beat after the app boots while the Backups section lists once per mount, so the first listing can miss it. The reload remounts the section, and its own launch pass is a no-op because today's Daily already exists. Removing the reload leaves specs acting on a list that never shows the Daily row.

Governs: `e2e/specs/library-backups.spec.ts`

### openBooksGallery uses the g b sequence and the screen heading as its signal

In e2e/specs/library-database.spec.ts `openBooksGallery` presses g then b and waits for the My Books heading. Pressing slash would reopen the last visited screen instead of the Books gallery, and an empty Library has no Books grid to wait for. Using slash or the grid makes the helper land on the wrong screen or time out after a Reset.

Governs: `e2e/specs/library-database.spec.ts`

### openAdvanced picks the last Advanced toggle to skip the Paste Cleanup toggle

In e2e/specs/library-database.spec.ts `openAdvanced` selects the exact Advanced button with `last()`. The Settings outline contains the Paste Cleanup Advanced toggle first, and the Database File section toggle is the later one. Using the first match expands Paste Cleanup instead of the Advanced section and the Export button never appears.

Governs: `e2e/specs/library-database.spec.ts`

### The PDF export warns on text outside the Windows-1252 built-in font encoding

In e2e/specs/library-export.spec.ts, UNSUPPORTED_TEXT holds the Polish sentence from issue #706. The PDF built-in fonts encode through Windows-1252, so text outside that encoding renders garbled and both PDF paths warn before download. Replacing the sentence with arbitrary unsupported text drops the regression wording for the reported characters, and removing the warning lets garbled text download as readable PDF.

Governs: `e2e/specs/library-export.spec.ts`

### The visible span is the Last Edited date in the note header

In e2e/specs/notes-organize.spec.ts, lastEdited reads the note header Last Edited date through the notes.tags container filtered to visible text. NoteTagsRow in src/components/notes/NoteTagsRow.tsx renders an aria-hidden invisible measuring copy with the same dateLabel, so an unfiltered text locator also matches that copy. Dropping the visible filter makes the locator ambiguous or reads the measuring copy instead of the header date.

Governs: `e2e/specs/notes-organize.spec.ts`

### Notes list row text starts with the title

In e2e/specs/notes-organize.spec.ts, inOrder builds start-anchored title regexes for row order assertions. Notes list row text starts with the title and previews and Tags follow it, so the anchor checks the first text of each row. Anchoring anywhere in the row lets a preview or Tag satisfy a title check and masks a wrong order.

Governs: `e2e/specs/notes-organize.spec.ts`

### The sidebar tag exclusion field is the Popover second combobox after it holds a chip

In e2e/specs/notes.spec.ts, excludeTag addresses the exclusion combobox by position as the Filters dialog second combobox. The exclusion field keeps no placeholder once it holds a chip, so a placeholder locator fails on repeat exclusions, and ArrowDown plus Escape act on its list alone. Replacing the positional locator with the placeholder breaks excluding a second Tag, and treating Escape as a dialog close breaks the returning focus assertions.

Governs: `e2e/specs/notes.spec.ts`

### The fixture approval grant mirrors the fixture Plugin required permissions

In e2e/specs/phone-plugins-fixture.spec.ts, REQUIRED_PERMISSIONS lists library:read, library:write, editor:read, editor:decorate, secrets, and network:api.fixture.test for fixture-everything. That list mirrors the required permissions in the fixture manifest and is the record the approval flow writes, so the Plugin starts approved with its targeted stamp Command enabled. Trimming the grant to the permissions a single test uses leaves required permissions unapproved and the Plugin page or targeted Command stays unavailable.

Governs: `e2e/specs/phone-plugins-fixture.spec.ts`

### Settings is opened by the g s sequence without reload so the stopped state from this launch survives

In e2e/specs/plugin-management.spec.ts, the restart a stopped Plugin test opens Settings with g s rather than reloading because the remote-ui fixture was stopped with remote-ui-limit in this launch and a reload starts it again cleanly. Reversing the choice loses the Stopped row and Try again action the test asserts.

Governs: `e2e/specs/plugin-management.spec.ts`
