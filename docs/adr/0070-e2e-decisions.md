---
status: accepted
---

# E2E spec decisions

Decisions in the Playwright specs (`e2e/specs/`), recovered from code comments under ADR 0045 during sweep #1203 slices 1, 2, and 3. They govern the spec helpers and harness mechanics named in each record. Decisions recovered from the same comments that record production behavior are appended to their area ADRs instead (0048 plugin host, 0049 shortcuts, 0053 editor, 0054 dictation, 0055 app shell, 0060 Tutorial, 0061 Cover Designer, 0063 Canvas, 0064 Clock, 0067 Maps, 0071 Reader and Sync, 0072 Versions, 0074 Echoes, 0078 Theme).

## Decisions

### Seeded Canvas nodes are located by their React Flow test id because node wrappers carry no accessible name

In e2e/specs/canvas.spec.ts, flowNode and the node type locators use rf__node-<id> test ids and React Flow node type classes because React Flow node wrappers expose no accessible name by which to locate a specific seeded node. The same test id locator serves the seeded nodes in canvas-item-duplicate.spec.ts, canvas-item-lock.spec.ts, canvas-item-stacking.spec.ts, canvas-snapping.spec.ts, and the seeded Canvas card in command-palette.spec.ts. A role and name locator cannot identify the seeded node, so the keyboard tests keep the stable test id and type class locators.

Governs: `e2e/specs/canvas.spec.ts`, `e2e/specs/canvas-item-duplicate.spec.ts`, `e2e/specs/canvas-item-lock.spec.ts`, `e2e/specs/canvas-item-stacking.spec.ts`, `e2e/specs/canvas-snapping.spec.ts`, `e2e/specs/command-palette.spec.ts`

### Escape from the Chapter text lands on the Chapter list pane, below the title bar

In openCover (e2e/specs/cover-lifecycle.spec.ts), openSvgCover (e2e/specs/cover-svg.spec.ts), and openEmptySvgCover (e2e/specs/cover-svg-templates.spec.ts), Escape moves focus from the open Chapter text to the Chapter list pane. The Design Cover button sits in the title bar above that pane in document order, so backwards tabbing from the pane reaches it. Tabbing forward from the editor misses the button within the step limit and walks away from the title bar controls.

Governs: `e2e/specs/cover-lifecycle.spec.ts`, `e2e/specs/cover-svg.spec.ts`, `e2e/specs/cover-svg-templates.spec.ts`

### Focus tabs to the stage after React Aria returns it to a replaced menu trigger

In openProperties in e2e/specs/cover-editing.spec.ts and e2e/specs/cover-svg.spec.ts, the helper tabs to the Cover stage after choosing Properties from a Layers menu. React Aria returns focus to the menu trigger that the re-render replaced. Staying on that stale button sends the next shortcut to the button instead of the Cover page.

Governs: `e2e/specs/cover-editing.spec.ts`, `e2e/specs/cover-svg.spec.ts`

### chooseLanguage tabs back to the Dictation Language tab list because selection follows focus

In chooseLanguage in e2e/specs/dictation-spoken-punctuation.spec.ts and e2e/specs/dictation-vocabulary.spec.ts, the helper tabs backwards to the Dictation Language tab list and arrows to the wanted tab. Selection follows focus in that tab list, so arrowing focuses and selects the tab on arrival, and focus already sits inside the Dictation section. Tabbing forward from inside the section cycles away from the tab list instead of reaching it.

Governs: `e2e/specs/dictation-spoken-punctuation.spec.ts`, `e2e/specs/dictation-vocabulary.spec.ts`

### Home resets the Settings outline walk before ArrowDown moves to Plugins

In jumpToPlugins in e2e/specs/plugin-management.spec.ts and openPluginsSection in e2e/specs/plugins-approvals.spec.ts, the helper reaches the Settings outline and presses Home before ArrowDown walks to Plugins. The outline is the last focusable region, so Shift+Tab reaches it backwards, and a changed-copy notice after the outline shifts the backward order. Home resets the row to the first section, so the walk starts deterministically regardless of the row that had focus; without it the walk starts from an unpredictable section and never focuses Plugins.

Governs: `e2e/specs/plugin-management.spec.ts`, `e2e/specs/plugins-approvals.spec.ts`

### Pane frame assertions before a screenshot capture stay soft on the base run

In e2e/specs/arrow-navigation.spec.ts the test "F6 rings the Pane it lands in and names it in a badge" asserts the Pane frame with expect.soft before it calls capture. The screenshot script runs the same spec on the base ref, where the frame does not exist yet, and on the branch. A hard assertion would abort that base run before capture and lose the before image, so the soft form is load bearing for PR screenshots.

Governs: `e2e/specs/arrow-navigation.spec.ts`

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

### The Map reference flow sets a 90 second timeout

In e2e/specs/plugins-canvas-references.spec.ts, the Map reference test calls test.setTimeout(90_000) because five Canvas loads, two Settings round trips, a Map creation, and a delete outrun Playwright's 30 second default. The budget covers the real flow without skipping a step. Dropping the raise returns the test to the default and fails it partway through on a normal machine.

Governs: `e2e/specs/plugins-canvas-references.spec.ts`

### The Document reference flow sets a 90 second timeout

In e2e/specs/plugins-canvas-references.spec.ts, the Document reference test calls test.setTimeout(90_000) because a file pick, a PDF parse, two Settings round trips, and the Canvas reloads outrun Playwright's 30 second default. The budget covers the real flow without skipping a step. Dropping the raise returns the test to the default and fails it partway through on a normal machine.

Governs: `e2e/specs/plugins-canvas-references.spec.ts`

### A Reader cover can need a second open before it reaches a Canvas card

In e2e/specs/plugins-canvas-references.spec.ts, the Document flow opens the imported PDF through its Canvas card before checking the card's cover image. Reader records the cover from the first page render in plugins/maibuk-reader/frame/meta.ts, and WebKit may finish that render only on the second open. Checking the cover right after import leaves the card without its image on WebKit, so the spec keeps the open through the card.

Governs: `e2e/specs/plugins-canvas-references.spec.ts`, `plugins/maibuk-reader/frame/meta.ts`

### The edited Alarm minute stays off 60 because the Minute field refuses it

The Minute field in the Alarm editor accepts 0 to 59, so EDITED_MINUTE in e2e/specs/plugins-clock.spec.ts moves a 59-minute alarm to 58 instead of 60. Adding one unconditionally makes Save report the range error instead of closing the dialog, and the row never takes the new time.

Governs: `e2e/specs/plugins-clock.spec.ts`

### The Alarm fixture picks a weekday other than today so it cannot fire mid-test

ALARM_WEEKDAY in e2e/specs/plugins-clock.spec.ts takes the day three after today. The Alarm under test is two minutes ahead, so a weekday that includes today lets it ring during the Edit and Delete steps that follow. A fixed weekday coincides with today on some runs, so the fixture derives it from NOW.

Governs: `e2e/specs/plugins-clock.spec.ts`

### A host Command runs after focus leaves the Clock Frame

runHostCommand in e2e/specs/plugins-clock.spec.ts calls leaveFrame before it runs the palette Command. Keyboard focus stays inside the whole-page Frame while it is mounted, so F1 pressed there is handled by the Frame and never opens the host palette. Skipping the leave step leaves the spec waiting for a palette that never appears.

Governs: `e2e/specs/plugins-clock.spec.ts`

### The Settings outline jump runs with reduced motion so it is instant

openPluginsSection in e2e/specs/plugins-clock.spec.ts calls emulateMedia with reducedMotion set to reduce before it walks the Settings outline. The jump and the outline marker animate otherwise, and the row walk starts while the page is still moving. Leaving the animation on makes the walk race the motion.

Governs: `e2e/specs/plugins-clock.spec.ts`

### The Clock page is captured before its opening tab is asserted

openClockPage in e2e/specs/plugins-clock.spec.ts calls capture before it asserts which tab is selected. scripts/pr-screenshots.sh runs the same spec against the base ref, where the assertion can fail, and the opening tab is the state that run must show. Asserting first aborts the base run before the image and loses the before screenshot.

Governs: `e2e/specs/plugins-clock.spec.ts`

### The Clock tab list is moved from the selected tab with arrow keys

openTimerTab in e2e/specs/plugins-clock.spec.ts tabs to the selected Pomodoro tab and presses ArrowRight. The Clock tab list is one tab stop and selection follows focus, so Tab never lands on the Timer tab. Tabbing toward the Timer instead walks out of the list without reaching it.

Governs: `e2e/specs/plugins-clock.spec.ts`

### The Stopwatch tab is two right arrows from the selected Pomodoro tab

openStopwatchTab in e2e/specs/plugins-clock.spec.ts presses ArrowRight twice from the Pomodoro tab. The Clock tab list is one tab stop and selection follows focus, so the first arrow selects the Timer and the second the Stopwatch. Replacing the arrows with Tab presses leaves the list instead of moving through it.

Governs: `e2e/specs/plugins-clock.spec.ts`

### End moves the Clock tab list to its last tab

openAlarmsTab in e2e/specs/plugins-clock.spec.ts presses End on the selected Pomodoro tab. The Clock tab list is one tab stop and End moves selection to the last tab, the Alarms. Tab presses cannot reach that tab, and arrowing right would need three more presses.

Governs: `e2e/specs/plugins-clock.spec.ts`

### After a host Command, the next Clock control is reached by tabbing back into the Frame

runPaletteCommand leaves keyboard focus in the host, so the Reset Cycle button in e2e/specs/plugins-clock.spec.ts is reached with tabTo after the Skip Command switches to the Pomodoro panel. tabTo enters the Frame and walks to the button. Assuming focus is still inside the Frame leaves Reset Cycle unfocused and the following Enter does not press it.

Governs: `e2e/specs/plugins-clock.spec.ts`

### The first Lap is reached backwards from the Stopwatch primary button

In plugins/maibuk-clock/assets/ui/clock.html the Lap button sits just before the Stopwatch primary button, and the Laps table appears before both. After Start, focus stays on the primary button, so tabTo backwards in e2e/specs/plugins-clock.spec.ts reaches Lap. Tabbing forward walks past the primary controls and misses it.

Governs: `plugins/maibuk-clock/assets/ui/clock.html`, `e2e/specs/plugins-clock.spec.ts`

### The short Alarm form capture uses a 900 by 560 window

The Alarm form capture in e2e/specs/plugins-clock.spec.ts sets a 900 by 560 viewport before it opens the form. At that height the form's own column is taller than the dialog, so the capture around the form carries its scrollbar. A taller window hides the overflow the screenshot is meant to show.

Governs: `e2e/specs/plugins-clock.spec.ts`

### The phone test seeds the Clock approval instead of walking the Settings flow

The Clock on a phone test in e2e/specs/plugins-clock.spec.ts seeds pluginApprovals with system-notifications granted. The phone layout draws no Settings outline, so the test skips the desktop Settings walk and writes the record the enable switch would: the shipped copy pinned, the required Permission granted, and the Plugin enabled. Without the seed the Plugin stays off and the Clock page never opens.

Governs: `e2e/specs/plugins-clock.spec.ts`

### Sidebar navigation is asserted through the route announcer's heading

In e2e/specs/plugins-contributions.spec.ts the sidebar test asserts a role=status toast whose text is the page heading after Enter. src/components/RouteAnnouncer.tsx reads the [data-route-heading] element and announces its text, so the status element is the navigation announcement rather than a Plugin toast. Removing the heading marker or asserting unrelated status text loses the proof that navigation is announced to screen readers.

Governs: `e2e/specs/plugins-contributions.spec.ts`, `src/components/RouteAnnouncer.ts`

### The tracer's refused-fetch report is the Worker readiness signal

In e2e/specs/plugins-contributions.spec.ts the command tests wait for the tracer ready toast before pressing the Shortcut. The tracer fixture in e2e/fixtures/plugins/tracer/index.js answers the health check and then reports its refused direct fetch in that toast, so the toast proves the Worker is up. Replacing it with a fixed wait can run the Command before the Worker answers and the round-trip assertion fails.

Governs: `e2e/specs/plugins-contributions.spec.ts`, `e2e/fixtures/plugins/tracer/index.js`

### A bodyless Settings row is proven by its declared label

In e2e/specs/plugins-contributions.spec.ts the Settings accordion test asserts the Report threshold label after expanding Tracer Fixture. The tracer manifest declares that settingsRows label but serves no Remote UI body, so the host renders the row from the declaration while the Remote UI body stays empty and the label is the only Plugin-declared content. Expecting Plugin-rendered body content from this raw-wire fixture fails, and asserting only the accordion state stops proving the row rendered.

Governs: `e2e/specs/plugins-contributions.spec.ts`

### The Plugin toolbar button is focused before its screenshot

In e2e/specs/plugins-contributions.spec.ts the editor toolbar test captures plugins-editor-toolbar after pressUntilFocused focuses the Run report button. Focus scrolls the toolbar's Start lane so the button is visible in the shot. Capturing before that step can frame a different part of the toolbar and lose the evidence the screenshot exists to carry.

Governs: `e2e/specs/plugins-contributions.spec.ts`

### The Echoes Chapter seed pins twelve nearby echoes

ECHO_COUNT in e2e/specs/plugins-echoes-editor.spec.ts is 12 because the Arrival seed in e2e/support/seed/libraries.ts writes four harbor, two keeper, and six short echoes. The spec asserts that count and the first harbor label, so a seed text or detection-window change moves both numbers. Keeping the breakdown beside the constant shows what the spec expects the seed to produce.

Governs: `e2e/specs/plugins-echoes-editor.spec.ts`, `e2e/support/seed/libraries.ts`

### Echo highlights are located with the role attribute selector, not getByRole

In e2e/specs/plugins-echoes-editor.spec.ts marks uses page.locator("role=mark") because Playwright's getByRole union has no mark role while the role selector engine accepts it. buildHighlightDecorations in src/features/plugins/editor-host.ts paints every decorated range with role=mark and an accessible description. Switching to getByRole("mark") fails typecheck, and locating by CSS class stops asserting the accessible role.

Governs: `e2e/specs/plugins-echoes-editor.spec.ts`, `src/features/plugins/editor-host.ts`

### The large Book's first row stays on the 1,800-occurrence filler word

In e2e/specs/plugins-echoes-large.spec.ts the first Nearby row must be wall because echoesLargeBook in e2e/support/seed/libraries.ts writes 150 wall sentences in each of 12 Chapters, 1,800 wall occurrences in all. The test then expects more than 200 occurrences on that row and 251 options once it expands. Changing the filler or the Chapter count moves those totals and breaks the pagination proof.

Governs: `e2e/specs/plugins-echoes-large.spec.ts`, `e2e/support/seed/libraries.ts`

### The report list is asserted to measure past the 320 px fallback height

In e2e/specs/plugins-echoes-large.spec.ts the tall-window test expects the Nearby list to grow past 320 px and Show more to stay inside a 1100 px window. useCollectionMaxHeight in src/features/plugins/remote-ui/components.tsx measures the room below the list and keeps 320 px only as COLLECTION_FALLBACK_HEIGHT_PX. A return to the old fixed cap fails the height assertion, and moving the capture window hides the measured growth.

Governs: `e2e/specs/plugins-echoes-large.spec.ts`, `src/features/plugins/remote-ui/components.ts`

### A 900 px window cuts off the 12-Part row summary

In e2e/specs/plugins-echoes-large.spec.ts the long-row test sets a 900 px viewport because the 12-Part Chapter summary still fits at 1100 px and 900 px is the widest window that truncates it with the sidebar open. The truncation is what the tooltip assertion needs. Widening the window keeps the summary whole and the tooltip test loses its subject.

Governs: `e2e/specs/plugins-echoes-large.spec.ts`

### The loading watch starts before the report page is chosen again

In e2e/specs/plugins-echoes-large.spec.ts the revisit test installs watchForText for Checking the Book before it navigates from Books to Echoes. The loading copy is transient, so an observer registered after the navigation can miss it and the no-loading assertion passes vacuously. Starting the watch before the choice is what makes the absence meaningful.

Governs: `e2e/specs/plugins-echoes-large.spec.ts`

### Shortcutless Plugin Commands are tagged in @sc for the coverage guard

In e2e/specs/plugins-echoes.spec.ts the report describe tags plugin.maibuk-echoes.openEchoes and findEchoes even though neither Command has a Default Shortcut. The coverage guard in e2e/guards/coverage.ts fails a shortcut-registry id with no matrix row and no exclusion, and both Commands keep registry ids without a Default Shortcut. The tags count them as covered by the plugins-echoes row, whose Palette, sidebar, and Item Menu paths exercise the Commands. Dropping the tags leaves both ids uncovered and the guard fails.

Governs: `e2e/specs/plugins-echoes.spec.ts`, `e2e/guards/coverage.ts`

### The detection switch is matched by its exact name in the Echoes Settings row

In e2e/specs/plugins-echoes.spec.ts the Settings test locates the Repeated phrase switch with exact true. The row also carries Highlight repeated phrases for editor highlights, and Playwright's substring name matching finds both. Dropping exact matches the editor switch and the test stops proving the detection setting.

Governs: `e2e/specs/plugins-echoes.spec.ts`

### The Nearby window is set below the keeper's thirteen-word gap

In e2e/specs/plugins-echoes.spec.ts the Settings test sets the Nearby window to 10 so keeper, seeded 13 words apart in e2e/support/seed/libraries.ts, stops echoing. The later assertion expects the keeper row to be gone. Raising the value past 13 brings the row back and fails the change proof.

Governs: `e2e/specs/plugins-echoes.spec.ts`, `e2e/support/seed/libraries.ts`

### The endpoint fixture paths stay literal in the spec

In e2e/specs/plugins-endpoint.spec.ts HELLO, STREAM, and RECEIVED spell out the fixture's paths instead of importing them from the fixture source. A shared constant would update both sides together, so a path change in e2e/fixtures/plugin-sources/fixture-endpoint/index.ts or the host dispatcher would pass unnoticed. Keeping the literals in the spec is what makes either side's drift visible.

Governs: `e2e/specs/plugins-endpoint.spec.ts`, `e2e/fixtures/plugin-sources/fixture-endpoint/index.ts`

### The endpoint fixture's Worker report is the readiness signal before dispatch

In e2e/specs/plugins-endpoint.spec.ts the running helper waits for the endpoint fixture running status before any request. The fixture posts that status from its Worker, so the wait proves the Plugin is up and a later 404 is a route answer rather than a Plugin that never launched. Dispatching earlier can read a missing Plugin as a missing route.

Governs: `e2e/specs/plugins-endpoint.spec.ts`

### The grantless endpoint fixture is seeded first so its start settles

In e2e/specs/plugins-endpoint.spec.ts OTHER_WITH_ENDPOINT lists fixture-healthy before fixture-endpoint. fixture-healthy declares no Plugin Permission, starts from its seeded record, and never holds serve, and seeding it first lets its start settle before the serving Plugin reports. Reversing the order races the two starts and the 404 proof can read a fixture that is not up yet.

Governs: `e2e/specs/plugins-endpoint.spec.ts`

### The frame spec runs serial because its leak check reads one shared recorder log

In e2e/specs/plugins-frame.spec.ts, the describe block configures `mode: serial`, because every test compares the one recorder log against a count taken before it runs and a concurrent test's traffic would read as this test's leak. Running the file in parallel turns the sandbox pass rule into a false failure.

Governs: `e2e/specs/plugins-frame.spec.ts`

### The hostile leak assertion reads the recorder log as the whole log

In e2e/specs/plugins-hostile.spec.ts, expectNoLeak compares the log's length against the count taken before the Command and also expects the log to be empty, because this file runs serial and no other spec targets the recorder. A parallel run, or a second spec writing to the recorder, would need a per-Command marker in the fixture's URLs, which fixture-hostile does not carry.

Governs: `e2e/specs/plugins-hostile.spec.ts` symbol `expectNoLeak`

### The hostile spec runs serial because its leak check reads one shared recorder log

In e2e/specs/plugins-hostile.spec.ts, the describe block configures `mode: serial`, because each test compares the one recorder log against a count taken before its Command and a concurrent test's traffic would read as this test's leak. Parallelizing the file makes the sandbox pass rule fail on another test's requests.

Governs: `e2e/specs/plugins-hostile.spec.ts`

### The keyboard pen starts at the centre of the default landscape page

In e2e/specs/plugins-maps-area.spec.ts, PAGE_CENTRE_MM is [114.3, 76.2] because a new Map defaults to the landscape preset of 228.6 by 152.4 mm, and the keyboard crosshair starts at that centre. Shift+Arrow steps the crosshair 10 mm, so the outline assertions depend on both the default preset and the step. Changing the default preset or the step moves the drawn square away from the expected page coordinates.

Governs: `e2e/specs/plugins-maps-area.spec.ts` symbol `PAGE_CENTRE_MM`

### Wait for the Frame's data-tool round trip before an Area key

In e2e/specs/plugins-maps-area.spec.ts, pickArea presses the Area tool key, asserts the host button is pressed, then waits for svg[data-tool="area"] in the Frame. The host button state updates before the Frame receives the scene, so the data-tool attribute is the proof the Frame is listening before the next key acts. Dropping the wait lets a key reach the Frame before it has the Area tool.

Governs: `e2e/specs/plugins-maps-area.spec.ts` symbol `pickArea`

### Press Home before walking a panel select to an option

In e2e/specs/plugins-maps-area.spec.ts, pickOption presses Home after opening a select because a previous pick leaves the list at that option. The following ArrowDown walk would start from an unpredictable row and could pass the named option. Home resets the list to its first entry so the walk is deterministic.

Governs: `e2e/specs/plugins-maps-area.spec.ts` symbol `pickOption`

### Find a panel Select by a trigger name ending in its label

In e2e/specs/plugins-maps-area.spec.ts, the texture test passes pickOption a trigger locator whose name ends in the field label because the trigger is named through aria-labelledby and includes the selected value, such as "None Texture". A whole accessible-name match misses the value, and a case-insensitive substring also matches the Custom Fill's "From texture image..." button (#780). The suffix pattern is the unambiguous locator (#778).

Governs: `e2e/specs/plugins-maps-area.spec.ts`

### Tighten the scatter spacing until a Stamp crosses the outline for every seed

In e2e/specs/plugins-maps-area.spec.ts, the scatter test presses Home on the spacing slider before reading scatteredStamps because the seed is random and at the default 8 mm some seeds leave no Stamp across the outline. The clip check would then have nothing to sample (#967). The minimum spacing guarantees a Stamp crosses the outline for every seed.

Governs: `e2e/specs/plugins-maps-area.spec.ts`

### Allow half a pixel of Stamp overshoot before calling it spill

In e2e/specs/plugins-maps-area.spec.ts, CLIP_TOLERANCE_PX is 0.5 because a scattered Stamp may sit a hair past the outline. Only samples further out than the tolerance claim that anything scattered paints outside the area. Removing the tolerance fails the clip proof on legitimate pixel overshoot.

Governs: `e2e/specs/plugins-maps-area.spec.ts` symbol `CLIP_TOLERANCE_PX`

### Wait for the Frame's data-tool round trip before a Pencil stroke

In e2e/specs/plugins-maps-editor.spec.ts, pickPencil presses the Pencil key, asserts the host button is pressed, then waits for svg[data-tool="pencil"] in the Frame. The host button state updates before the Frame receives the scene, so the data-tool attribute proves the Frame is listening before a stroke. Dropping the wait lets a stroke reach the Frame before it has the Pencil tool.

Governs: `e2e/specs/plugins-maps-editor.spec.ts` symbol `pickPencil`

### Triple the Maps rename, reorder, hide, and lock test budget for WebKit

In e2e/specs/plugins-maps-editor.spec.ts, the test calls test.slow() because it takes up to 26 s on WebKit at four workers against the default 30 s timeout. The tripled budget keeps the full parallel @sandbox lane from timing out on WebKit (#967). Removing test.slow() brings back the timeout the issue recorded.

Governs: `e2e/specs/plugins-maps-editor.spec.ts`

### Open the host properties panel before ending the test inside a Firefox Frame

In e2e/specs/plugins-maps-editor.spec.ts, the keys test calls runRowMenu with Properties before its final Frame steps because in Firefox a Frame whose drawing has no focusable element traps Tab and Shift+Tab once focus is inside it. The test would end inside the Frame instead of leaving it. Visiting the host panel first puts focus in the host so the later tab sequence can leave.

Governs: `e2e/specs/plugins-maps-editor.spec.ts`

### Tab into the Frame because a Pencil press does not focus it

In e2e/specs/plugins-maps-editor.spec.ts, the keys test tabs to frameElement before the undo because the Pencil's pointerdown calls preventDefault in plugins/maibuk-maps/assets/ui/map.js, so a mouse stroke never focuses the Frame. Tab is how an author puts focus on the drawing, and the host undo Command then runs with focus there. Removing the Tab leaves focus outside the Frame and does not test the forwarded key path.

Governs: `e2e/specs/plugins-maps-editor.spec.ts`, `plugins/maibuk-maps/assets/ui/map.js`

### Tab back into the Frame after Redo lands focus on the Elements list

In e2e/specs/plugins-maps-editor.spec.ts, the pan step tabs to frameElement because Redo can land focus on the Elements list, and Alt+ArrowRight is a host pan Command the Frame does not handle. With focus in the list the key acts on rows instead of panning. Tabbing back puts the pan Command on the Frame.

Governs: `e2e/specs/plugins-maps-editor.spec.ts`

### Wrapped-label test text stays in capitals so the exported PNG draws one ink band per line

In e2e/specs/plugins-maps-export.spec.ts, WRAPPED_TEXT is written in capitals with no descenders because the wrapped-label test counts one ink band per drawn line in the exported PNG through inkBands. A descender added later can touch the next line and merge two bands, so the band count falls below the line count even though the label still wraps. Editing the string means rechecking the band count in both the SVG and PNG assertions.

Governs: `e2e/specs/plugins-maps-export.spec.ts` symbol `WRAPPED_TEXT`

### Maps specs wait for the Frame's scene round-trip before a tool key or press acts

In e2e/specs/plugins-maps-export.spec.ts and e2e/specs/plugins-maps-fills.spec.ts, placeLabel and pickBucket assert the Frame svg data-tool before the next press. A tool change reaches the Frame as a scene message and the Frame redraws data-tool from the scene it received, so the attribute proves the Frame is listening. Pressing before that round-trip sends a Place or pour to a Frame that has not applied the tool, and a fixed wait would prove only that time passed.

Governs: `e2e/specs/plugins-maps-export.spec.ts`, `e2e/specs/plugins-maps-fills.spec.ts`

### The export spec reads a PNG's declared size from its own IHDR header

In e2e/specs/plugins-maps-export.spec.ts, pngSize checks the eight-byte PNG signature, then reads the IHDR width and height as big-endian 32-bit fields after the chunk length and type. The assertion then reports the size the file itself declares, not one computed by the app. A non-PNG fails at the signature check instead of yielding bytes read as dimensions, so replacing the header read with an app-side size would let a wrong export pass.

Governs: `e2e/specs/plugins-maps-export.spec.ts` symbol `pngSize`

### pickText waits for the Frame's scene round-trip before a press

In e2e/specs/plugins-maps-labels.spec.ts, pickText waits for the Frame to answer with a scene carrying data-tool="text" before the test presses on the surface. The tool key crosses the Plugin port, so a press sent before the Frame applies it lands with the previous tool. Removing the wait makes a click-to-place test fail on the wrong tool.

Governs: `e2e/specs/plugins-maps-labels.spec.ts` symbol `pickText`

### pickOption presses Home before arrowing because a previous pick leaves the list where it was

In e2e/specs/plugins-maps-labels.spec.ts, pickOption presses Home after opening a panel select because the list keeps its position from the previous pick. Arrowing from wherever the list sits can stop short of the named option or walk past it. Dropping Home makes the option walk depend on the prior selection.

Governs: `e2e/specs/plugins-maps-labels.spec.ts` symbol `pickOption`

### Assert a curved label by its text and path because a textPath reports no box in WebKit and Firefox

In e2e/specs/plugins-maps-labels.spec.ts, the curved-label assertions read the textPath's text and href rather than its bounding box. WebKit and Firefox give a text element on a path an empty box, so a geometry assertion would fail on a correctly drawn label. Reading the box instead of the text and path drops the proof that the run follows the bowed baseline.

Governs: `e2e/specs/plugins-maps-labels.spec.ts`

### The Select drag presses a quarter down the Rectangle's left side because the side's middle is a resize handle

In e2e/specs/plugins-maps-move.spec.ts, RECTANGLE_EDGE_MM sits a quarter of the way down the placed Rectangle's left side. A selected Shape draws side handles through elementTransform in plugins/maibuk-maps/scene.ts, so the middle of that side is the west resize grip and a press there starts a resize instead of a move. Moving the point to the side's middle or a corner changes the gesture the test performs.

Governs: `e2e/specs/plugins-maps-move.spec.ts`, `plugins/maibuk-maps/scene.ts` symbol `RECTANGLE_EDGE_MM`

### pickTool waits for the Frame's scene round-trip before a press

In e2e/specs/plugins-maps-move.spec.ts, pickTool waits for the Frame to draw svg[data-tool] after the host publishes the picked tool. The tool key crosses the Plugin port, and the attribute appears only when the Frame receives and renders the scene, so the wait proves the Frame listens before the press. Removing the wait lets the press land while the Frame still holds the previous tool.

Governs: `e2e/specs/plugins-maps-move.spec.ts` symbol `pickTool`

### The post-drag transform check counts element groups because the selected Shape's transform box keeps its own transform

In e2e/specs/plugins-maps-move.spec.ts, the assertion after the release counts g[data-element-id] groups that still carry a transform or a drag marker. A selected Shape draws its transform box as a separate g with its own transform, because elementTransform in plugins/maibuk-maps/scene.ts returns a box for a line that has a shape. Counting every transform reports the overlay as a leaked element transform.

Governs: `e2e/specs/plugins-maps-move.spec.ts`, `plugins/maibuk-maps/scene.ts`

### The Insert Place button is matched with a negative lookahead because the chrome footer shares its prefix

In e2e/specs/plugins-maps-move.spec.ts, the Insert tool's Place button is found by a name that starts with Place and is not Place in a Chapter. The floating chrome's footer also offers Place in a Chapter or Note, which shares the prefix. Dropping the lookahead matches the footer action instead of the tool's Place button.

Governs: `e2e/specs/plugins-maps-move.spec.ts`

### tabTo allows 120 steps to the Place button because the floating chrome fills the way

In e2e/specs/plugins-maps-move.spec.ts, the Insert tool's Place button is reached with tabTo max 120. The floating chrome puts the pill, the twelve tool buttons, the Stamp grid's tiles, and the cards before that button in document order. A lower bound leaves the helper short of the Place button.

Governs: `e2e/specs/plugins-maps-move.spec.ts`

### pickPen waits for the Frame's scene round-trip before a key

In e2e/specs/plugins-maps-pen.spec.ts, pickPen waits for the Frame to draw svg[data-tool="pen"] after the host publishes the picked tool. The key crosses the Plugin port, and the attribute appears only when the Frame receives and renders the scene. Removing the wait lets the next key reach a Frame that still holds the previous tool.

Governs: `e2e/specs/plugins-maps-pen.spec.ts` symbol `pickPen`

### The Line style select is located by its trigger's accessible name because the native control is not focusable

In e2e/specs/plugins-maps-pen.spec.ts, lineStyleTrigger matches the trigger by the text that ends in Line style. The row's own Line style label belongs to the hidden native select, which getByLabel resolves to and which React Aria hides from focus with aria-hidden and tabIndex -1. A label locator therefore targets a control the keyboard walk cannot press.

Governs: `e2e/specs/plugins-maps-pen.spec.ts` symbol `lineStyleTrigger`

### pickLineStyle starts its tab walk from the panel header because the header puts the select after its controls

In e2e/specs/plugins-maps-pen.spec.ts, pickLineStyle tabs up to 20 steps from the panel header to the Line style trigger. The Properties header puts the name field, the Hidden and Locked buttons, and the Minimise button before the select, and focus starts in that header. A smaller bound stops before the trigger.

Governs: `e2e/specs/plugins-maps-pen.spec.ts` symbol `pickLineStyle`

### pickLineStyle waits for the trigger to regain focus because WebKit returns it a moment later

In e2e/specs/plugins-maps-pen.spec.ts, pickLineStyle asserts that the trigger holds focus after the select closes. React Aria returns focus to the trigger when the list closes, and WebKit lands it a moment later. Starting the next Tab walk in that window walks from the page top and runs out of steps before the Properties panel.

Governs: `e2e/specs/plugins-maps-pen.spec.ts` symbol `pickLineStyle`

### The Hand's press point sits on the Pencil stroke so Select would pick the Map Line there

In e2e/specs/plugins-maps-pointer-view.spec.ts, HAND_FROM lies on the stroke drawStroke draws from (0.3, 0.35) to (0.6, 0.55) in e2e/support/frame-stroke.ts. The Hand drag must start over a Map Line to prove that a pan neither picks nor moves it. Moving the point or the stroke leaves the drag over empty page and the claim untested.

Governs: `e2e/specs/plugins-maps-pointer-view.spec.ts`, `e2e/support/frame-stroke.ts` symbol `HAND_FROM`

### pickPencil waits for the Frame's scene round-trip before a gesture

In e2e/specs/plugins-maps-pointer-view.spec.ts, pickPencil waits for the Frame to draw svg[data-tool="pencil"] after the host publishes the picked tool. The key crosses the Plugin port, and the attribute appears only when the Frame receives and renders the scene. Removing the wait lets the pointer gesture start on a Frame that still holds the previous tool.

Governs: `e2e/specs/plugins-maps-pointer-view.spec.ts` symbol `pickPencil`

### pickShapeTool waits for the Frame's scene round-trip before a drag

In e2e/specs/plugins-maps-shapes.spec.ts, pickShapeTool waits for the Frame to draw svg[data-tool] after the host publishes the picked tool. The key crosses the Plugin port, and the attribute appears only when the Frame receives and renders the scene. Removing the wait lets the drag start on a Frame that still holds the previous tool.

Governs: `e2e/specs/plugins-maps-shapes.spec.ts` symbol `pickShapeTool`

### The Shape number fields are reached with a long tab walk because the Properties card follows the chrome

In e2e/specs/plugins-maps-shapes.spec.ts, tabToEither allows 120 steps to the Width field. The fields sit in the Properties card after the footer, the pills, and the page's own chrome in document order. A smaller bound leaves the walk short of the field.

Governs: `e2e/specs/plugins-maps-shapes.spec.ts` symbol `tabToEither`

### A Stamp tile is told from an Elements row by its picture

In e2e/specs/plugins-maps-stamps.spec.ts, stampTile filters the button named for a Stamp by the img it holds. An Elements list row can carry the same accessible name, so the name alone matches both a grid tile and a row. Dropping the picture filter makes the locator ambiguous and the pick assertion fails.

Governs: `e2e/specs/plugins-maps-stamps.spec.ts` symbol `stampTile`

### The default Map page centre is 114.3 by 76.2 mm

In e2e/specs/plugins-maps-stamps.spec.ts, PAGE_CENTRE_MM holds the centre of the landscape preset, 228.6 by 152.4 mm, that a new Map starts on. A keyboard Place and the default view both land on that point. Changing the preset or the constant moves the expected point and breaks the placement assertion.

Governs: `e2e/specs/plugins-maps-stamps.spec.ts` symbol `PAGE_CENTRE_MM`

### pickInsert waits for the Frame tool attribute before a click

In e2e/specs/plugins-maps-stamps.spec.ts, pickInsert presses the Insert key, checks the host button is pressed, then waits for svg[data-tool="insert"] inside the Frame. The pressed button only proves the host took the key, while the round trip into the Frame proves it is listening before the test clicks the page. Dropping the wait lets the click race the Frame and place nothing.

Governs: `e2e/specs/plugins-maps-stamps.spec.ts` symbol `pickInsert`

### The Frame click point sits clear of the floating Insert card

In e2e/specs/plugins-maps-stamps.spec.ts, the point constant in the click test holds 95 by 50 mm because the floating chrome draws its cards over the page left edge. The open Insert card reaches a little past 70 mm across the middle of the page. A point under the card lands on the card instead of the page, so no Stamp is placed.

Governs: `e2e/specs/plugins-maps-stamps.spec.ts`

### The Stamps scene capture calls test.slow for its WebKit runtime

In e2e/specs/plugins-maps-stamps.spec.ts, the scene capture test calls test.slow() because the test takes up to 21 s on WebKit at four workers. The call triples the 30 s budget. Removing it makes the test time out on WebKit before the capture.

Governs: `e2e/specs/plugins-maps-stamps.spec.ts`

### The screenshot scene keeps every Stamp clear of the floating cards

In e2e/specs/plugins-maps-stamps.spec.ts, the scene point list in the capture test avoids the floating chrome cards over the page left edge and top-right corner. The Insert card and the Layers card stacked under it reach a little past 70 mm across and down to about 120 mm. Moving a left-hand Stamp under the cards clicks the chrome instead of the page.

Governs: `e2e/specs/plugins-maps-stamps.spec.ts`

### A Frame click leaves focus in the Frame, so the test leaves it before the picker

In e2e/specs/plugins-maps-stamps.spec.ts, the scene capture calls leaveFrame after each click because a pointer click leaves focus inside the drawing Frame. The Stamp color picker lives in the host page outside the Frame. Without leaving the Frame, tabbing starts inside it and never reaches the picker.

Governs: `e2e/specs/plugins-maps-stamps.spec.ts`

### The Stamp grid puts one tab stop per tile between the belt and Properties

In e2e/specs/plugins-maps-stamps.spec.ts, the scene capture calls tabToEither with a 120 step limit to reach the Stamp color trigger. The Insert grid gives every tile its own tab stop between the tool belt and Properties. Lowering the limit or walking from the wrong side leaves the trigger unfocused.

Governs: `e2e/specs/plugins-maps-stamps.spec.ts`

### The Stamps scene capture zooms twice so the picture shows the art at working size

In e2e/specs/plugins-maps-stamps.spec.ts, the capture test presses the zoom shortcut twice before capture so the Frame fills with the drawn scene. The picture then shows the art at the size an author works at instead of the whole page at once. Changing the step count changes what the PR picture shows.

Governs: `e2e/specs/plugins-maps-stamps.spec.ts`

### The Map Style colours are literals in the spec because specs import no app code

In e2e/specs/plugins-maps-styles.spec.ts, STYLE_COLORS repeats the water and ink values of MAP_STYLES in plugins/maibuk-maps/styles.ts as literals. A spec drives the app through its UI and asserts what the Frame draws, so it imports no app or Plugin code. Importing MAP_STYLES couples the spec to the implementation, and a drifted mirror makes the spec assert the wrong colour.

Governs: `e2e/specs/plugins-maps-styles.spec.ts`, `plugins/maibuk-maps/styles.ts` symbol `STYLE_COLORS`

### OVERRIDE is a colour no Map Style holds

In e2e/specs/plugins-maps-styles.spec.ts, OVERRIDE is #EF4444, a hex absent from every entry of MAP_STYLES. The override test needs a colour the Style cannot supply, so a picked hex is distinguishable from a role colour. Replacing it with a Style colour makes the override and the role indistinguishable and the assertion meaningless.

Governs: `e2e/specs/plugins-maps-styles.spec.ts` symbol `OVERRIDE`

### The Map Style trigger name is anchored at the end to miss the Use Map Style color button

In e2e/specs/plugins-maps-styles.spec.ts, mapStyleTrigger matches a button whose accessible name ends in Map Style. The trigger is icon-only and named Map Style, while the panel also holds a Use Map Style color button. An unanchored name match finds both buttons, so the anchored pattern keeps the locator on the trigger.

Governs: `e2e/specs/plugins-maps-styles.spec.ts` symbol `mapStyleTrigger`

### An open popover holds focus, so a Tab walks into the Map Style group

In e2e/specs/plugins-maps-styles.spec.ts, pickMapStyle presses Tab after opening the Map Style popover because the open popover holds focus itself. The radiogroup is one tab stop, the radio its Style already holds, so one Tab enters the group and the arrows move within it. Tabbing from outside the group or arrowing on the trigger skips the radios.

Governs: `e2e/specs/plugins-maps-styles.spec.ts` symbol `pickMapStyle`

### Layers starts shut after reopening a Map, so reopenMap opens it

In e2e/specs/plugins-maps-styles.spec.ts, reopenMap calls openLayers after reopening the saved Map because the floating editor starts with Layers shut. The reload discards the local chrome state from before it. Removing the call leaves the Elements list absent and the row assertion fails.

Governs: `e2e/specs/plugins-maps-styles.spec.ts` symbol `reopenMap`

### The network secrets spec mirrors the fixture secret literal so the injected header is asserted strictly

In e2e/specs/plugins-network-secrets.spec.ts, SECRET_VALUE repeats the literal that saveSecret writes in e2e/fixtures/plugin-sources/fixture-everything/index.tsx, because a spec cannot read a stored secret back from the Plugin. Asserting the route header against that literal is the strict proof that the host injected the stored value, and the page Leak line then proves the value never crosses back. Replacing the mirror with a presence check would pass on the wrong value.

Governs: `e2e/specs/plugins-network-secrets.spec.ts`, `e2e/fixtures/plugin-sources/fixture-everything/index.tsx` symbol `SECRET_VALUE`

### The streamed body clears the 64 KB chunk limit so the host returns it in more than one chunk

In e2e/specs/plugins-network-secrets.spec.ts, FIRST_EVENT and LAST_EVENT carry 40,000 bytes each, so the two SSE events together exceed PLUGIN_STREAM_CHUNK_MAX_BYTES of 64 KB in src/plugin-sdk/protocol.ts and the host hands the body back in more than one chunk. The test asserts a chunk count above one and the end marker in the last event, which is what proves streaming rather than one whole answer. A payload under the chunk limit arrives as a single chunk and the test no longer proves the chunked path.

Governs: `e2e/specs/plugins-network-secrets.spec.ts`, `src/plugin-sdk/protocol.ts` symbol `FIRST_EVENT`

### The clipboard round trip accepts the broker's internal-error where a browser cannot grant clipboard-read

In e2e/specs/plugins-network-secrets.spec.ts, the granted flag in the clipboard round trip test is set only when browserName is chromium, because Firefox refuses clipboard-read through Playwright with Unknown permission. Where the read is refused, the broker surfaces a typed internal-error, so the assertion accepts the full round trip or that typed error. Failing on the typed error rejects a browser that cannot grant the permission, while accepting any other text would hide a real clipboard failure.

Governs: `e2e/specs/plugins-network-secrets.spec.ts`

### The crash test waits for the body to hide so the base screenshot run still reaches its captures

In e2e/specs/plugins-stopped.spec.ts, the crash and Try again test waits for the Plugin body heading to hide before capture, not for the stopped panel to appear. The body goes away on every build, including the base ref the before screenshot run uses, which has no stopped panel. Waiting for the panel instead aborts that base run before its captures and loses the before image.

Governs: `e2e/specs/plugins-stopped.spec.ts`

### The Plugin Chapter write test keeps typing while the write runs instead of awaiting it

In e2e/specs/plugins-writes.spec.ts, after runPaletteCommand for Write chapter the test types immediately and only then sends the Release write chapter Command, because writeChapter in e2e/fixtures/plugin-sources/fixture-everything/index.tsx waits for that release before it updates the Chapter. The explicit release, sent when the line typed while the write was pending is already in the live editor and not a wait for the Plugin paragraph, is what makes the concurrent typing observable, and the test exists to prove the Plugin write reaches the live editor without blocking the author. Adding a wait for the Plugin paragraph before typing turns it into a sequential write and drops that proof.

Governs: `e2e/specs/plugins-writes.spec.ts`, `e2e/fixtures/plugin-sources/fixture-everything/index.tsx`

### The reader palette helper waits for the search field to take focus before typing a Command name

In e2e/specs/reader.spec.ts, runPalette presses F1, waits for the palette dialog, and waits for its searchbox to be focused before selectPaletteCommand types the Command name. The React Aria dialog focuses the field a beat after it draws, so a key sent earlier is typed nowhere and the query loses its head under load. Replacing the focus wait with a fixed delay reintroduces that failure.

Governs: `e2e/specs/reader.spec.ts` symbol `runPalette`

### The Shelf card layout assertions run in the browser because jsdom has no layout engine

In e2e/specs/reader.spec.ts, expectGridCard reads boundingBox for the cover, badge, progress bar, title, and meta line and asserts their sizes and positions at one cover width. jsdom computes no layout, so every box there is zero and the drawn card geometry can only be proven in a browser. Moving the checks to a jsdom test asserts nothing about the card's layout.

Governs: `e2e/specs/reader.spec.ts` symbol `expectGridCard`

### The wide grid meta line is capped at the 18 px type-small-line token

In e2e/specs/reader.spec.ts, expectGridCard caps the meta line height at 18 px, the value --type-small-line declares in plugins/maibuk-reader/assets/ui/tokens.css. The cap proves the meta line stays on one line at every cover size. Dropping it lets a wrapped meta line pass as a correct card.

Governs: `e2e/specs/reader.spec.ts`, `plugins/maibuk-reader/assets/ui/tokens.css` symbol `expectGridCard`

### Firefox full screen reports a box wider than the Playwright viewport, so the assertion allows at least the viewport width

In e2e/specs/reader.spec.ts, the full screen test compares the pageFrameWrapper bounding box width against page.viewportSize(). Firefox takes the browser's own full screen, where the drawn box is wider than the viewport Playwright reports. Asserting equality fails there even though the screen is filled, so the test keeps a greater-or-equal check.

Governs: `e2e/specs/reader.spec.ts`

### Escape in Firefox leaves the browser full screen before the Frame can use it, so the test keeps the Document open

In e2e/specs/reader.spec.ts, the full screen test branches on the firefox project after Escape and reads pageFrameWrapper's data-fullscreen attribute. Firefox keeps Escape for leaving its own full screen and a page cannot claim the key, so the attribute clears while the Document stays open; the other engines hide the bars first. Treating Firefox like the other engines asserts a bar-hiding step the browser never delivers.

Governs: `e2e/specs/reader.spec.ts`

### The dark system scheme is emulated after the page load because Firefox drops it across the fixture navigation

In e2e/specs/reader.spec.ts, the two Maibuk Dark contrast tests call page.emulateMedia after page.goto. Firefox drops a color scheme emulated on the fixture's blank page when it navigates to the app, so emulating earlier leaves the host on Light. Moving the call before the load makes the comparison read Light ink while claiming Dark.

Governs: `e2e/specs/reader.spec.ts`

### The phone Shelf test raises its timeout to 60 seconds because the background Import and the More menu open outrun the default

In e2e/specs/reader.spec.ts, the phone Shelf test calls test.setTimeout(60_000) before the Import and the open through the row's More menu. That sequence waits on the background Import and a second Document open, which outrun Playwright's 30 second default on a normal machine. Dropping the raise fails the test partway through rather than on a wrong assertion.

Governs: `e2e/specs/reader.spec.ts`

### The Import report Details are toggled in the browser because jsdom does not activate a native summary

In e2e/specs/reader.spec.ts, openImportReport returns the report dialog and the test tabs to the first details summary, then presses Enter to open and close its list. The report uses native HTML details, which jsdom does not toggle on a summary press, so the behaviour can only be proven in a browser. Moving the check to a jsdom test leaves the summary's expansion unproven.

Governs: `e2e/specs/reader.spec.ts` symbol `openImportReport`

### The Cancel import test keeps 400 distinct copies so the Import is still running when Cancel lands

In e2e/specs/reader.spec.ts, the Cancel import test builds 400 FB2 copies from story.fb2, each with a trailing HTML comment so its bytes differ. Distinct Fingerprints stop the importer from skipping them as duplicates, which keeps the run alive long enough for the palette's Cancel import to land mid-import. Reusing identical copies lets the Import finish before Cancel and removes the state under test.

Governs: `e2e/specs/reader.spec.ts`

### Each of the 400 import copies carries its own title so none is a collision

In e2e/specs/reader.spec.ts, the Cancel import test rewrites each copy's book-title with its index. Copies that share a title and author but differ in bytes become collisions after import (#949), so the report holds rows rather than adding Documents and the running count no longer reaches 400. Dropping the per-copy title turns the large import into a collision report.

Governs: `e2e/specs/reader.spec.ts`

### The collision test re-zippers the same EPUB with deflated entries so the title and author match while the bytes differ

In e2e/specs/reader.spec.ts, the collision test unzips flowing.epub and zips it again with every non-mimetype entry deflated, then imports it as a second edition. The title and author stay the same while the Fingerprint changes, which is what raises the collision the report resolves. Importing a byte-identical copy is skipped as already on the Shelf and no collision appears.

Governs: `e2e/specs/reader.spec.ts`

### Row controls are proven in a real browser because jsdom cannot show React Aria's bubbled row action

e2e/specs/row-controls.spec.ts reaches each list row by keyboard, presses every visible button in it with Enter or Space, and asserts the row action did not run. React Aria runs a grid row's action from the Enter or Space that bubbles out of a button inside it, and jsdom does not reproduce that browser key handling, so the proof lives in the Chromium and WebKit lanes. Moving the checks to jsdom or deleting the spec would leave the Notes list bug that started it free to return.

Governs: `e2e/specs/row-controls.spec.ts`

### The outline retarget check ignores short header travel and rejects a third of the distance in one frame

TRAVELLED_PX and CONTINUOUS_SHARE in e2e/specs/settings-outline.spec.ts set the limits the rapid-retarget test applies to each header's frame-by-frame offset. A header that moves less than 60 px has nothing to jump over, and one that travels farther must not spend a third of that distance in one frame because a fold eases over about twenty frames while a snap spends it all at once. Removing the travel floor makes sub-pixel noise fail, and raising the share lets a snap pass as continuous motion.

Governs: `e2e/specs/settings-outline.spec.ts`

### The outline frame sampler records 45 frames per press so a two-phase section change finishes first

FULL_CHANGE_FRAMES in e2e/specs/settings-outline.spec.ts is 45 so the frames recorded after a press cover a whole section change made of two 320 ms phases. At 60 Hz that is 750 ms, longer than the 640 ms change, so the next press starts from a settled section and the section whose rows overflow the outline really grows to full height. Sampling fewer frames retargets the motion mid-phase and measures a different transition.

Governs: `e2e/specs/settings-outline.spec.ts`

### The outline scrollbar test runs with motion enabled

The scrollbar test in e2e/specs/settings-outline.spec.ts pins contextOptions reducedMotion to no-preference because the scrollbar flash it reproduces exists only while the outline animates. The app suppresses the outline motion under the reduced-motion preference, so the same test with reduce would measure a still outline and prove nothing about transient overflow. Dropping the override makes the test pass whatever the motion does.

Governs: `e2e/specs/settings-outline.spec.ts`

### The outline current-section loop resets on a section change so a one-frame retarget is not a stall

In e2e/specs/settings-outline.spec.ts, the current-section loop resets its run counter whenever the outline names a different section, because a target that arrives just as a fold ends names one section for a frame and moves on. What the assertion holds is that the section the outline settles on shows a visible row within the handoff budget, not that a chain of retargets does. Removing the reset counts a one-frame retarget as a stall and fails the assertion.

Governs: `e2e/specs/settings-outline.spec.ts`

### The outline handoff allows three frames and treats ten frames as a stall

In e2e/specs/settings-outline.spec.ts, the handoff between phases costs up to three frames: the fold last sub-pixel frame, the frame its finish is delivered in, and the commit that names the next section, whose rows enter at 0px and grow from the next frame. A stall the length of a phase is ten frames or more. The assertion therefore reads three frames as a handoff and ten as a stall, where ADR 0066 records TAIL_FRAMES 70 for the traverse limit, not this per-check tolerance.

Governs: `e2e/specs/settings-outline.spec.ts`

### The short-window outline traversal raises its timeout to 60 seconds after WebKit timeouts at the default

The short-window test in e2e/specs/settings-outline.spec.ts records 45 frames after each of 28 presses, which is 21 seconds at 60 Hz before setup, against Playwright's 30 second default. One run in five timed out on WebKit at the default, so the test sets 60 seconds. Lowering the timeout or extending the traversal brings that WebKit timeout back.

Governs: `e2e/specs/settings-outline.spec.ts`

### The Advanced section takes a long tab walk because the Dictation punctuation list lies on the way

In e2e/specs/settings-reset-all.spec.ts, openAdvanced allows 200 Tab presses to reach the Settings Advanced toggle. src/components/settings/settings-sections.ts orders Dictation before Advanced, and the Spoken punctuation list under Dictation adds many focusable controls. Lowering the budget stops the walk inside Dictation and the Reset settings dialog never opens.

Governs: `e2e/specs/settings-reset-all.spec.ts`, `src/components/settings/settings-sections.ts` symbol `openAdvanced`

### The Command Palette empty state is asserted before the absent Resource Usage entry

In e2e/specs/settings.spec.ts, the tray Resource Usage test types the setting label into the Command Palette and asserts the palette's No results empty state before it asserts the option is absent. The empty state proves the query ran and filtering finished, so the absence check cannot pass on a palette that never applied the search. Dropping it lets a broken search read as a missing entry.

Governs: `e2e/specs/settings.spec.ts`

### The hue slider is measured through two parents because React Aria nests the input inside the thumb and track

In e2e/specs/settings.spec.ts, the hue thumb centring test climbs from the hue slider locator through xpath=.. to the thumb and again to the track. React Aria renders the accessible slider input inside the thumb, and the thumb inside the track, while the track has no role or name of its own, so no role query reaches it. Measuring the input against the track compares a clipped box and the centring check stops meaning anything.

Governs: `e2e/specs/settings.spec.ts`

### The language Select is scoped to General because the Dictation section has its own language tab list

In e2e/specs/settings.spec.ts, the language test scopes the Select to the General section's data-tutorial container. src/components/settings/DictationSection.tsx renders DictationLanguageTabs with the accessible name Dictation language, so an unscoped button query named Language matches two controls. Widening the locator again opens or inspects the wrong language control.

Governs: `e2e/specs/settings.spec.ts`, `src/components/settings/DictationSection.ts`

### The editor defaults test triples its budget because seven long Tab walks outlast the default timeout on WebKit

In e2e/specs/settings.spec.ts, the editor defaults test calls test.slow() before seven tab walks of up to 90 presses each and a reload. A busy WebKit worker needs longer than the default 30 seconds for those walks, so the test times out without the tripled budget. The budget follows the measured walk, so shrinking it makes the test flaky rather than faster.

Governs: `e2e/specs/settings.spec.ts`

### The Note test waits for the lazy route to mount before it relies on the Note's shortcuts

In e2e/specs/shell.spec.ts, newNoteByKeyboard waits for the toolbar after the URL changes to the new Note. The Note route is a lazy import in src/App.tsx, so its shortcuts bind and its path is recorded only when the component mounts, after the navigation. Waiting on the URL alone acts before the route's own bindings exist.

Governs: `e2e/specs/shell.spec.ts`, `src/App.ts` symbol `newNoteByKeyboard`

### The short-viewport test uses a 400 px window so seven nav rows outgrow the sidebar

In e2e/specs/shell.spec.ts, the pinned navigation test sets a 1280 by 400 viewport with the Echoes Plugin entry present. At that height the seven destination rows exceed the sidebar, so navScroller scrolls while the pinned pair stays in view. A taller viewport fits every row and the scroll assertions pass without exercising the pin.

Governs: `e2e/specs/shell.spec.ts`

### The nav viewport check requires ratio 1 because the default ratio passes a half-cut row

In e2e/specs/shell.spec.ts, the focused-row loop asserts toBeInViewport with ratio 1 for each navOption row. Playwright's default ratio 0 passes a row that only partly intersects, and a row half cut by the scrolling destinations section still intersects the viewport. Relaxing to the default lets a row below the fold pass as fully visible.

Governs: `e2e/specs/shell.spec.ts`

### The desktop resize separator is located with includeHidden because the phone layout sets it to display none

In e2e/specs/shell.spec.ts, the narrow-viewport test finds the sidebar resize separator through the hiddenHandle locator with includeHidden true. At 390 px the desktop sidebar is display none, so the separator is out of the accessibility tree and an ordinary role query returns nothing. Dropping includeHidden leaves no handle to assert that the hidden separator is not a Tab stop.

Governs: `e2e/specs/shell.spec.ts`

### A new Canvas waits for the lazy route to mount before the Canvas shortcuts are read

In e2e/specs/shell.spec.ts, the Canvas gallery test waits for the Tools toolbar after the URL changes to the new Canvas. The Canvas route is a lazy import in src/App.tsx, so its shortcuts bind when the page mounts, after the navigation. groupsOnThisScreen read from the URL alone sees the gallery's groups instead of the Canvas groups.

Governs: `e2e/specs/shell.spec.ts`, `src/App.ts`

### The Cover Designer waits for the lazy route to mount before its shortcuts are read

In e2e/specs/shell.spec.ts, the Cover Designer test waits for the Cover Designer heading after the URL changes to the cover route. The Cover Designer is a lazy import in src/App.tsx, so its shortcuts bind on mount rather than at navigation. groupsOnThisScreen read before the mount lists no Cover Designer group.

Governs: `e2e/specs/shell.spec.ts`, `src/App.ts`

### The sticky section header is measured against the grid because the IntersectionObserver misreads inside the Virtualizer

In e2e/specs/shortcut-editor.spec.ts, the sticky header test measures the header locator's box against the grid locator's box instead of using toBeInViewport. React Aria's Virtualizer wraps rows in contain size elements, where Playwright's IntersectionObserver-based viewport check misreports visibility. Returning to toBeInViewport makes the assertion pass or fail for the wrong element.

Governs: `e2e/specs/shortcut-editor.spec.ts`

### The sticky header sits a border width below the grid edge, so the offset check allows 12 px

In e2e/specs/shortcut-editor.spec.ts, the sticky section header test requires headerBox top to sit within 12 px of gridBox top. The header's padding box starts a border width below the grid edge in the real layout, so exact equality or a one-pixel tolerance fails. The tolerance separates that offset from a header that scrolled away.

Governs: `e2e/specs/shortcut-editor.spec.ts`

### The sticky header test waits for the Virtualizer to re-lay out after the scroll

In e2e/specs/shortcut-editor.spec.ts, after arrowing up past the top edge the test polls the focused row locator's box against the header locator. React Aria's Virtualizer re-lays out after a scroll, so the first box read still has the row at its pre-scroll position. A one-shot assertion races the re-layout and flakes.

Governs: `e2e/specs/shortcut-editor.spec.ts`

### The phone-width Shortcut Editor measures the visible Single-key shortcuts label, not the hidden switch input

In e2e/specs/shortcut-editor.spec.ts, the phone-width test takes the last Single-key shortcuts text node. src/components/ui/Switch.tsx puts the switch role on a visually hidden input whose accessible name is the sr-only label, then renders a separate visible label beside it. Measuring the role element or the first text node checks a clipped control, so the visible label is what must fit.

Governs: `e2e/specs/shortcut-editor.spec.ts`, `src/components/ui/Switch.ts`

### The sync fault test returns to the Book through the app so this launch's sync state survives

In e2e/specs/sync/sync-faults.spec.ts, openBookInApp presses g b and opens the seeded Book instead of loading its URL. The sync store keeps this launch's state in memory, and a page load would start a new launch. A reload loses the log and the backup state the test is about to assert.

Governs: `e2e/specs/sync/sync-faults.spec.ts` symbol `openBookInApp`

### The Task List test types before moving so the editor has caught up with the arrow keys

In e2e/specs/task-list-menu.spec.ts, the first test presses two ArrowUp keys from the last item, types x, and asserts items reads c1x before runPaletteCommand moves the list. ProseMirror applies the selection change asynchronously, so running the Command at once can act on the old caret. The typed character proves the editor applied the arrows to the intended item.

Governs: `e2e/specs/task-list-menu.spec.ts`

### The Tutorial Settings walk allows 200 Tab presses because the Dictation punctuation list lies on the way

In e2e/specs/tutorial.spec.ts, openSettingsTutorial allows 200 Tab presses to reach Start from the beginning. src/components/settings/settings-sections.ts orders Dictation before Tutorial, and the Spoken punctuation list adds many focusable controls. A smaller budget stops inside Dictation and never reaches the Tutorial controls.

Governs: `e2e/specs/tutorial.spec.ts`, `src/components/settings/settings-sections.ts` symbol `openSettingsTutorial`

### The Tutorial isolation test baselines the launch Daily Backup before it counts the run's backups

In e2e/specs/tutorial.spec.ts, the isolation test waits on countBackups to rise above zero before it records the baseline. The app creates a Daily Backup shortly after launch, so a count taken earlier would leave the launch backup to appear as the Tutorial run's own. The poll separates launch activity from the run.

Governs: `e2e/specs/tutorial.spec.ts`

### The Phrase Recording heard spec uses the "make italic" clip instead of the flaky "press tab" clip

In e2e/specs/voice-record-phrase-heard.spec.ts, the test "a recorded phrase is taken as heard, and the conflict check still decides" plays vendor/moonshine/e2e-voice/record-make-italic.wav through the Chromium fake microphone. The line must reach the field as heard and then be refused by the phrase conflict check, and the clip says "make italic" because the Fast model misheard the rejected "press tab" recording as "pressed hebb" often enough to flake the parallel acceptance run. Reverting to the rejected clip brings back that mishearing, and the spec fails on a sound the product handles correctly.

Governs: `e2e/specs/voice-record-phrase-heard.spec.ts`
