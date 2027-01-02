# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.35.1] - 2027-01-02

### Added
- Plugin API: A Plugin can now declare tools that other Plugins can list, describe and call

### Changed
- White text on primary and destructive buttons now stays readable in light and dark themes
- The default accent is a deeper blue, and a saved old default updates to it once
- Links, icons and the logo now use their own accent colors so they read clearly
- Book Status and export format now show clearly which option is selected
- MCP Server Plugin: Three tools replace eighteen and can list, describe and call any tool, including tools from other Plugins

### Fixed
- Spaces at the end of a paragraph are kept after reloading
- Backspace no longer causes an error just before a Scene Break
- Creating a Note from the empty Notes page now works
- Restoring a backup now keeps text that contains a null character

## [0.35.0] - 2026-12-31

### Added
- Galleries gain List and Small cards layouts, with zoom by keyboard, wheel, and pinch, and one shared Sort for every gallery
- Every Gallery List now includes a header menu and columns you can resize
- Books List shows Book Status, word count, and dates; Notes List shows preview, Book, Tags, and dates
- Canvases and Presentations Lists include actions for each entry

### Changed
- Dictation model cards no longer show the speed and memory hint or the Languages line

### Fixed
- Items with no Book now follow the chosen Sort direction in the Books List
- The Book Status control shows in full in the Books List and stays whole in the default window
- The Books toolbar stays on one row
- Long Book names and Tags stay inside their List cells, and short Book names stay whole
- Tags that do not fit show a +N count instead of being cut off
- Zoom no longer changes the page on an empty Gallery or inside open menus
- The gap around the Book ring in Presentations now matches the theme
- Resizing columns keeps focus on the Book title in the Books List

## [0.34.0] - 2026-12-30

### Added
- Dictation now works on Windows
- Presentations can now play video and audio on Slides
- 28 new Effects are available for Slides, entrances and exits
- You can now sync the open Note from the sync panel
- Sync now asks how to resolve conflicts
- Presentations and their media now sync across devices
- Canvas Gallery can now be sorted and filtered, with Pinned Notes kept first

### Changed
- TinyASR is now the recommended Dictation model, with English and Spanish, capitals and punctuation in a 34 MB download
- Installing a Dictation model no longer replaces the model already in use
- Pictures in Presentations are now stored with media files and included in Backups and sync
- Documents from a newer release open read-only
- Exporting a Presentation now shows each Slide after its last click, or one page per click

### Fixed
- Stopping Dictation keeps the last words you spoke
- Text typed while a sync is backing up or downloading is kept
- Saving a Presentation no longer fails when one of its pictures cannot be moved
- Background videos and moving pictures now explain what is wrong and can be played
- Plugins that open a Note now show the requested spot instead of a saved position
- Plugins can insert content right after an opened Chapter even when it is reopened

## [0.33.2] - 2026-12-25

### Added
- Slide menus now let you reorder slides by dragging and recolor or restyle the slide being presented
- The Slide editor remembers which panels you had open
- Speaker View is now easier to reach during a presentation

### Fixed
- A Slide menu now opens beside the slide it belongs to
- On desktop, pressing Escape once now leaves a presentation

## [0.33.0] - 2026-12-25

### Added
- Presentations: build slide decks with themes, layouts, Builds, speaker notes, and undo
- Create and edit slides with a sorter, transitions, themes, and list labels
- Present full screen with Speaker View, or export decks to PDF and PNG with every Build shown
- Link to a presentation from notes, chapters, and text boxes, and place decks on a canvas
- Browse decks in a gallery, create new ones from a dialog, and open them from the sidebar
- Presentations are included in backups and restores and detach when a book is deleted

### Fixed
- Fixed several issues found during testing

## [0.32.0] - 2026-12-24

### Added
- Export a Canvas from its card or header to a file, and import it from the Gallery to restore it
- Canvas exports wait for pending edits and refuse a file that would not import again
- Canvas cards now show the size of each Canvas
- Symbols now includes 19 new emoji, and saved emoji are updated to the newer form
- Spreadsheets Plugin: create and edit spreadsheets with automatic saving, undo and series fill
- Spreadsheets Plugin: add line, bar and radar charts, import and export CSV, and insert tables and charts into a Chapter
- Plugin API: Plugins can now run WebAssembly code, letting them offer richer tools inside Maibuk

### Changed
- Find and Replace now shows only the find row until you expand it, and remembers that choice
- Note cards now stack their tags and date on separate rows
- On a Canvas, selected items and their Connections now draw above other items, and Fit view leaves a slightly different margin
- The Canvas now follows the system light or dark theme by default
- A small pointer movement on a Canvas now counts as a click rather than a pan
- Search now ranks whole-word matches above partial matches
- Plugin API: Plugins can use backtick imports; their components now take text as strings and refuse children, ref, key or raw HTML

### Fixed
- A Sync Conflict now opens above the Sync panel and can always be answered
- Exporting to EPUB no longer fails
- Task items in Notes keep their drag handle, and Task checkboxes line up with their text
- Opening a temporary note in a browser no longer crashes the app
- Books and maps now block more unsafe content when opened
- Tab now stays on a Canvas card's delete confirmation

### Removed
- Support for Safari versions before 16.4 has been removed
- Plugin API: Plugin manifests no longer accept icon names that were removed from the icon set

## [0.31.1] - 2026-12-20

### Fixed
- Tables fit narrow screens better, with icon-only actions, a more compact pager, and a search field that shrinks

## [0.31.0] - 2026-12-20

### Added
- New table view for lists with sorting, filtering, search, paging and row selection for bulk actions
- Columns can be pinned, resized and reordered, and tables fill their space with compact page buttons
- Rows can be grouped with totals, or shown as an expandable tree with more loaded on demand
- Cells can be edited in place, and the whole table can be exported to a CSV file
- Tables work fully from the keyboard: typing to jump to a row, arrow keys, resizing and column menus
- New Diagnostics section in Settings with a diagnostic log and a problem report you can share with support
- MCP Server Plugin: new `create_canvas`, `rename_canvas` and `delete_canvas` tools let assistants manage Canvases
- Plugin API: Plugins can create, rename and delete Canvases with `library.canvases.create`, `update` and `delete`
- Plugin API: Plugins can render tables with `maibuk-data-table`: sorting, grouping, tree rows, in-place editing and CSV export

### Changed
- Backups and MCP activity lists now use the new table view with sorting and filtering

### Fixed
- Settings sidebar options now fill the full width of their row
- Settings page is now centered on wide screens instead of sticking to one side

## [0.30.1] - 2026-12-18

### Added
- When text is selected, Plugin commands that act on the selection appear in a single menu
- Plugins can ask you to approve a web address, and approved addresses are listed in Settings
- MCP Server Plugin: `read_canvas` and `edit_canvas` tools let MCP clients inspect and update Canvas items and connections
- MCP Server Plugin: Canvas search results now include enough information to locate the matching item
- Plugin API: Plugins can add commands that target their own item kinds or the current selection, which needs `editor:read`
- Plugin API: Plugins can read Canvas items and connections and update individual items through `library.canvases`
- Plugin API: `library.books.create` adds a book, and `library.books.importEpub` imports an EPUB from a file grant
- Plugin API: `network.requestHost` lets Plugins ask for a network host; approved hosts remain while `hosts:request` is held
- Plugin API: `network.fetch` adds binary `responseType` and `secretPlaceholders` for saved secrets in the URL path, query, and body
- Plugin API: Plugins can show bar, line, area, pie, donut, and radar charts, plus Stat, Badge, Card, and Timeline components
- Plugin API: Plugins can use Strong, Emphasis, Code, and Link inline marks inside Text

### Changed
- The hidden sidebar now opens from a slim edge handle, and resting the pointer on it opens it without moving focus

### Fixed
- Link previews no longer vanish when the interface language changes while one is loading
- Plugins with ongoing work no longer stop after five idle minutes in the middle of a task
- Plugin API: `network.fetch` now works on Android and desktop, including hosts on non-default ports

## [0.30.0] - 2026-12-16

### Added
- Desktop sidebar now has Full, Compact, and Hidden modes, with a narrow icon rail and a temporary drawer for Hidden
- Canvas widgets can now be shown full screen within the current window

### Changed
- Resource Usage in Window settings now shows CPU and memory bars and a storage breakdown by app, data, backups, and plugins

## [0.29.4] - 2026-12-15

### Fixed
- Setting up the plugin authoring skill no longer deletes an existing real folder or file there, and warns instead
- Setting up the plugin authoring skill now works reliably on Windows

## [0.29.3] - 2026-12-14

### Added
- Plugin API: `client.activated` resolves once startup is handled, with or without a reason, or when the Plugin stops first

### Changed
- Mobile layouts are tighter: settings and Plugin pages use less padding, and top bars are more compact
- Canvas tools now sit along the bottom on narrow screens, and long Canvas titles show an ellipsis while unfocused
- The app window can now be narrowed to 360 px wide and 640 px high
- EPUB exports now remove author font settings so e-readers can apply their own typography
- Plugin API: `navigation.openEntity` now resolves once the target editor is ready, or after 5 seconds if none appears

### Fixed
- Sync now brings back an item deleted on this device after another device chose Keep & Push
- The Sync conflict dialog now stays open until you choose an option, and a pending conflict no longer stalls later Sync runs
- Pinning or reordering a Canvas is no longer treated as a content change during Sync
- Sync review and dialogs now tell same-title and untitled items apart, and snapshots without a title no longer stop a pull
- Saving a chapter explicitly now shows an error if it fails, instead of silently doing nothing
- Word Lookup now uses the settled selection, so it opens with the text you selected
- Opening the app from a link now honors slow startup links instead of dropping them after a fixed wait
- Import and reset now stop with an error if the safety backup cannot be created
- Pictures whose temporary link has expired now show a missing-image placeholder instead of a broken picture
- Pasted pictures now report read failures and are captured reliably even when they arrive slowly
- Copying a code block now shows an error if the clipboard write fails
- Choosing files or folders in the web app now works reliably when you change or cancel
- Installing a web Plugin now verifies files and recovers from an interrupted update
- Opening a Library now reports setup or upgrade failures instead of continuing silently
- Jumping to a footnote in another chapter now scrolls to it once that chapter is ready
- Image export now captures from an off-screen copy, leaving the page unchanged while it saves
- Selection actions now follow the selected text immediately
- Clock Plugin: Pomodoro alerts now re-arm correctly for each phase
- Maps Plugin: a warning now appears when map assets fail to load, so custom stamps, images, and fills do not silently disappear
- Reader Plugin: Code view now shows an unavailable message when a section's source cannot be read
- Reader Plugin: Import reports now separate storage and file-access failures from unreadable files, and hide View report on failure
- Reader Plugin: failed saves and document deletes now show errors instead of being silent
- Reader Plugin: folder imports now warn when documents reach the Shelf but cannot join their Collection

## [0.29.2] - 2026-12-08

### Added
- Cover design now has a full drawing tool set: pencil, pen, shapes, text, fill, and eraser
- Add pictures, fills, labels, lines, and shapes to covers, with controls for each
- Choose a template and size preset when starting or changing a cover
- Export covers as PNG, JPEG, PDF, or SVG with a selectable resolution
- Drag layers on a cover and snap them to the page edges, centres, and other layers

### Changed
- The cover design screen has a new layout with easier access to tools, layers, properties, zoom, templates, export, and save
- Covers made by a newer version now open read-only with a clear notice
- Leaving cover design with unsaved changes now asks to save, discard, or cancel
- The desktop app now asks before quitting when a cover has unsaved changes
- Cover labels now fit their text more accurately, including when a chosen font is not installed
- Cover design now fits on phones, with the top bar and tool set scrolling sideways
- Cover tool defaults now let authors edit stroke width for new lines and shapes

### Fixed
- Pasting cleaned text no longer leaves leftover highlight styling when a highlight colour is removed
- Custom paste-cleanup rules now remove only the exact colour values they name
- Paste-cleanup rules for highlights now match the original pasted styling
- The writing area no longer crashes after a file is dropped into it
- Moved pictures stay in place on the cover, and resized labels stay where the preview shows them
- Cover drag handles, property fields, and snap guides are more reliable

## [0.29.1] - 2026-12-06

### Added
- Canvas Labels let you write directly on the Canvas and style font, size, color, weight, and alignment
- Canvas Labels can be resized, scaled, and turned with handles or the keyboard; their card can restore automatic width
- A one-line Canvas Label can bend along a curve with its Bend field or bend handle
- Canvas items snap to nearby items with alignment guides while moving or resizing; hold Alt to turn snapping off
- Stacking controls move Canvas items forward, backward, to front, or to back from the item menu or shortcuts
- Canvas items can be duplicated from the item menu or shortcut; the copy is selected and offset
- Canvas items lock and unlock from the item menu; locked items show a lock badge and cannot be moved, resized, deleted, or edited

### Changed
- The Canvas text item is now called Text Box in the app and Tutorial

### Fixed
- A locked Canvas stays locked after you leave and reopen it
- Locked Label and Text Box controls now appear disabled and do not accept edits
- The dictation bar now sits in the Canvas right column and no longer covers inspector cards
- Tall inspector cards scroll so their buttons stay reachable
- The Widget drag strip is hidden on a locked Canvas

## [0.29.0] - 2026-12-05

### Added
- Canvas Widgets let you add interactive tools to a Canvas and edit their HTML, CSS, and JavaScript with a live preview
- You can insert a Widget from the Canvas toolbar, choose Blank, Calculator, or Dice roller, or paste full HTML to create one
- Widget Settings let you set size, Fit to content, Live behavior, and network access from the Widget toolbar or Item Menu
- Widget code opens in a centered window with HTML, CSS, JavaScript, and Raw tabs, plus Save, Help, and a live preview
- A Widget console strip and error marker help you spot code problems while editing
- Canvas Widgets keep their own data across reloads, so simple tools like the Calculator remember what you entered
- You can activate a Widget by double-click, tap, Enter, or Activate, drag it by its handle, and press Esc to return to the Canvas
- Right-clicking anywhere on the Canvas, including inside a Widget, opens its menu at the pointer

### Changed
- Canvas Widgets load only when visible and zoomed in, with a labeled placeholder otherwise, so large Canvases stay responsive

### Fixed
- What's new now keeps showing newer releases when GitHub limits update checks, instead of relying only on the update request
- Pressing Esc in the network notice no longer closes the Widget code window
- Widget console labels are clickable and announced once by screen readers
- The Dice roller template and picker fit narrow Widgets without clipping
- Canvases that contain Widgets now restore correctly from backups

## [0.28.0] - 2026-12-04

### Added
- Added an outline rail beside the editor for jumping between headings, with a setting to show or hide it

### Changed
- Empty Notes and Canvas galleries now fade in, matching the empty Library

## [0.27.5] - 2026-12-04

### Fixed
- Text typed immediately after a link now stays outside the link label
- On Linux, a closed permissions panel no longer reappears at its old open height
- Clock Plugin: Skipping a Pomodoro that is running or paused now counts it toward Pomodoros today

## [0.27.4] - 2026-12-03

### Added
- Reader Plugin: Shelf rows show each Document's file size and time left

### Changed
- Reader Plugin: a Document's menu shows its author, format, file size, progress, and time left
- Reader Plugin: large PDFs open faster

### Fixed
- Note and Chapter cards on a Canvas grow to show whole lines of their title and preview
- On launch, Maibuk opens straight to where you left off
- Reader Plugin: popovers and menus close when you press outside them
- Reader Plugin: on Android, the Tap Zone picker explains volume-key page turns
- Reader Plugin: the side panel button is named Contents, Bookmarks and Highlights
- Reader Plugin: Remove from Shelf names the Document's reading time

## [0.27.3] - 2026-11-30

### Fixed
- The Download Page button now shows an external-link icon
- Reader Plugin: reading bars stay visible until you dismiss them with Escape, M, Enter, or a center click
- Reader Plugin: the By Document table's Finished cell stays aligned with its row

## [0.27.2] - 2026-11-30

### Fixed
- Reader Plugin: the Contents and Bookmarks panel, search bar, and password card now use Maibuk's theme colors
- Reader Plugin: bookmark ribbons, load and error messages, and PDF highlight note dots now use the right theme colors

## [0.27.1] - 2026-11-30

### Fixed
- Reader Plugin: bars and menus use Maibuk's theme; only the status bar, the menu for selected text, and Look up keep the Reading Theme

## [0.27.0] - 2026-11-30

### Added
- Sticky notifications now have a close button and take you to what they are about
- Reader Plugin: the Shelf shows your Library in a grid, list, or compact view, with sort, filters, search, and a saved view
- Reader Plugin: Collections group Documents, with a rail, a picker, dialogs, and drag and drop
- Reader Plugin: import files or a folder in the background, with a progress card, a report, and covers added later
- Reader Plugin: imports offer Keep both, Replace, and Skip for collisions, and can file a folder into a Collection
- Reader Plugin: read with just the page and a status bar, and bring up reading bars with a center tap, M, or Enter
- Reader Plugin: Tap Zone Layouts and swipes turn pages, with a picker that previews each layout
- Reader Plugin: Reading Themes for Light, Sepia, Dark, and Black, plus an E-ink mode
- Reader Plugin: text settings for size, line height, margins, alignment, hyphenation, and paragraph spacing, for all Documents or one
- Reader Plugin: choose Publisher, bundled, system, and imported fonts
- Reader Plugin: add your own CSS to a Document with Custom Style; unsafe rules are removed and reported by line
- Reader Plugin: Code view shows a section as it is in the file or as displayed, with copy to clipboard
- Reader Plugin: Bookmarks and a side panel, opened with B, Shift+B, or T
- Reader Plugin: Highlights with notes, stored per Document, and a menu that appears for selected text
- Reader Plugin: Highlights work in PDFs that have a text layer
- Reader Plugin: a Highlights list with Send to Note and Export Markdown
- Reader Plugin: Look up shows a definition and a Wiktionary link for the selected word
- Reader Plugin: a Stats tab and per-Document reading stats, including words per minute
- Reader Plugin: Reading Sessions and time-left estimates in the status bar
- Reader Plugin: turn pages with the volume keys on Android
- Plugin API: Plugins can pick a folder or several files, look up a word, read a Document's appearance, and claim the Android volume keys

### Changed
- Plugins on Android run apart from the app, so a stuck Plugin no longer freezes it
- Reader Plugin: reading controls now live in More reading options, and the top and bottom bars replace the Reader toolbar
- Reader Plugin: full screen now also hides Android's system bars

### Fixed
- A Built-in Plugin update interrupted by an app kill no longer leaves the Plugin stuck on review
- On Android, the file picker no longer hides CBZ files
- Maibuk no longer shows a blank screen if a page dies in the background
- Plugins are no longer marked unresponsive when Maibuk itself was busy
- Reader Plugin: clicking or tapping a Shelf row opens its Document, as Enter does
- Reader Plugin: Enter and Space open the focused Contents entry
- Reader Plugin: shortcuts work again after closing Find or another panel
- Reader Plugin: the menu for selected text opens below Find instead of covering it
- Reader Plugin: bookmark rows and Highlight chips and buttons are readable in the dark theme
- Reader Plugin: Find in Document responds to Ctrl/Cmd+F, and Shelf search follows Custom Shortcuts
- Reader Plugin: Escape from a search with no matches brings you back to the Shelf row
- Reader Plugin: Shelf grid cards at Small and Large sizes show their badge, title, and details in place
- Reader Plugin: a second copy of a file in one import reports the same outcome as the first
- Reader Plugin: PDFs show their real title instead of a chapter name
- Reader Plugin: Import report Details are reachable with Tab, and Sheets are no longer covered by the Import card

## [0.26.2] - 2026-11-22

### Fixed
- Pressing Enter waits for the word you are composing to finish in a text field
- Renaming a Chapter or Note in a list keeps arrow-key navigation and mouse selection
- Reader Plugin: image-heavy EPUBs open on slow e-ink devices without the Reader stopping

## [0.26.1] - 2026-11-22

### Fixed
- The switches for enabling a Plugin and Remember keep their pill shape and track size on touch screens, with bigger tap targets
- The Echoes, Maps, and MCP Server pages no longer show a redundant title row, and keep an accessible heading

## [0.26.0] - 2026-11-22

### Added
- E-ink Mode: grayscale colors, flat surfaces, and no color-only cues, with a switch in The app, a Command, and an Appearance tutorial step
- Reduced Motion follows changes to your system setting and turns off animations, transitions, and smooth scrolling across Maibuk

### Changed
- Sync status now has its own icon as well as a color
- Plugin API: Plugins can read the author's motion setting to match what they show

### Fixed
- Plugin pages use the available height correctly in stretched layouts and beside other content
- While you drag a toolbar row, the buttons for adding a divider stay out of the way
- The E-ink Mode switch and pressed buttons show their state correctly
- Maps Plugin: Maps work on Android, with reliable file transfer and saving
- Reader Plugin: PDFs open on Android, including password-protected ones, with access to files you pick
- Reader Plugin: a PDF that fails to load says so, and a Document that times out stays openable

## [0.25.0] - 2026-11-21

### Added
- Scheduled notifications from Plugins arrive on time on Android
- Clock Plugin: a Timer, Pomodoro cycles, a Stopwatch, and Alarms
- Clock Plugin: Pomodoro cycles with alerts, a toggle button, a daily count, and settings with reset to defaults
- Clock Plugin: a Stopwatch with Laps that stay after a restart
- Clock Plugin: Alarms repeat on weekdays and keep their time across daylight saving changes
- Clock Plugin: a missed-alarm notice at startup and a check before you Delete
- Clock Plugin: a 24-hour clock setting, on by default, on the Alarms tab and in the Alarm editor
- Plugin API: Plugins can send System Notifications at once or at a chosen time, with your permission

### Changed
- Each Plugin can queue up to 20 notifications; times already past show right away
- Clock Plugin: the Clock page follows the app theme, with clearer focus, larger text, and a phone layout
- Clock Plugin: opens on Pomodoro and remembers your last tab on each device
- Clock Plugin: the Alarm editor checks hours and minutes, points at the first bad field, and lets you save once fixed
- Clock Plugin: the next-alarm line leaves out zero units, so it reads "in 2 h"
- Clock Plugin: lighter shadows on the Alarm, Delete, and Pomodoro settings dialogs
- Clock Plugin: scrollbars follow the app theme, including its dark look on Linux
- Plugin API: a Plugin's scheduled notifications stop if it is disabled, removed, or loses permission

### Fixed
- Tapping a notification on Android opens the right Plugin, even from a cold start
- Denied notification permission and clashing notification IDs across Plugins are handled cleanly
- Clock Plugin: Pomodoro alerts sound when a phase ends, and the daily count resets at local midnight
- Clock Plugin: the Stopwatch skips negative Laps if the clock moves backward
- Clock Plugin: arrow keys stay inside Clock fields, and the Alarm editor keeps its focus after a click outside
- Clock Plugin: Timer lengths past 99:59:59 are refused

## [0.24.1] - 2026-11-20

### Changed
- The Shortcut Editor draws faster with voice phrases kept ready for each language

### Fixed
- On a phone, closing the Chapters panel while it opens no longer pulls the cursor into it
- Switching between Maibuk and Plugin pages keeps the cursor where you left it
- Clicking a field just as a Plugin window closes keeps the cursor there

## [0.24.0] - 2026-11-19

### Added
- The Canvas Reference picker has tabs for Notes, Books, Chapters, Canvases, Maps, Documents, and Plugins
- Deleted Maps and Documents removed from the Shelf show a missing state on Canvas References
- Canvas Reference cards show Books, Chapters, Canvases, Maps, Documents, and Notes, with present, missing, unavailable, and unresolved states
- Plugin sources get a generic Canvas Reference card with a source icon, title, subtitle, and Open action
- Canvas Reference cards fit landscape and portrait previews
- A Back link returns to the Canvas that opened a Book, Chapter, Canvas, Map, Reading page, or Plugin page
- Maps Plugin: Canvas Reference cards show a preview of the Map
- Reader Plugin: Canvas Reference cards show a Document's cover
- Plugin API: Plugins can offer Canvas References and go back via `navigation.return`, `navigation.returnTargetChanged`, `pluginPage.back`

### Changed
- Canvas References replace old note links; saved links, Shortcuts, and voice phrases now use Add reference
- Disabled Plugins show an unavailable Canvas Reference without changing the Canvas; it resolves when the Plugin returns
- Maps and Reading pages use their own Back control to return to the Canvas after you save
- Canvas Reference connection ports stay visible, and Book covers move with their cards

### Fixed
- The current Canvas is saved before another opens, so edits survive and stale Canvases do not load
- Chapter deep links wait until the target Book's Chapters have loaded
- Canvas Reference labels stay when their target changes, and Open is disabled for missing or unavailable References
- Canvas References are asked again when a Plugin returns, and old present answers no longer linger
- A Document Canvas Reference fails only when the Shelf cannot be read, not when it goes missing
- Failed Note or Plugin reads and failed opens no longer mark every Reference missing, and retries work

## [0.23.1] - 2026-11-18

### Added
- Reader Plugin: Drop a file on the Shelf or on an open Document to read it
- Plugin API: Plugins receive files dropped on their pages on web and desktop, with access limited to the last drop

### Fixed
- A saved Reading Position stays with its Document when you switch Documents
- Table borders stay visible when you hover over a row
- Dropping a file on a dialog over a Plugin page no longer sends it to the Plugin

## [0.23.0] - 2026-11-16

### Added
- Place a picture on a Canvas from the toolbar or with the I key
- Add, replace, and edit alt text for Canvas Images in one dialog
- Drop image files on a Canvas to place them there
- Paste a picture from any source onto a Canvas or into a Chapter, including from desktop file managers
- Give Canvas Connections a color, a thickness, and a solid, dashed, or dotted line style
- Reset a Connection color to the theme default, with a live preview and one undo step per change
- Canvas Image Commands have voice phrases

### Changed
- Wide book editor title bars label Export, Design Cover, and Book Settings
- EPUB and PDF exports keep a picture's alignment and width
- New pictures sit on the left; pictures you saved keep their alignment
- Width controls for pictures with no stored width start from what is drawn and wait for the picture to load
- Picture toolbars sit beside the picture and size to their contents
- Selected Connections show a halo so their color stays visible
- Connection arrowheads and dash spacing grow with line thickness

### Fixed
- Pasted pictures keep their own width instead of filling the page
- Corner dragging no longer doubles the move for pictures aligned left or right
- Canvas Text Nodes keep pictures pasted into them
- Pictures in resting Canvas Text Nodes keep the size they have in the editor
- A paste that begins in a Text Node never creates a Canvas Image
- A failed picture paste shows a notice instead of failing silently
- With a picture selected, the Selection Toolbar steps aside inside Text Nodes
- Uncolored arrowheads and selected Connections keep the theme's line color
- Markdown code blocks no longer italicize text after intraword underscores
- Replacing a Canvas Image keeps its alt text

## [0.22.2] - 2026-11-15

### Fixed
- Clear a Plugin's stale update notice when you replace, keep, review, or remove it in Settings
- The Dictionary dialog loads images and pronunciation audio over HTTPS

## [0.22.1] - 2026-11-14

### Added
- Maps Plugin: A new Map Label uses the font last chosen for that Map, falling back to IM Fell English without clearing the choice

### Fixed
- Changes in Plugin panels apply in the order they happened
- Plugin pages no longer grow by a pixel each time their panels are measured
- Maps Plugin: Map items clip to the page, and new items, text, fills, and strokes start within it
- Maps Plugin: Items placed with the keyboard snap to the page when the view is panned away

## [0.22.0] - 2026-11-14

### Added
- Maps Plugin: A Map list with previews, Book filters, create, rename, delete, an empty state, and a Book Item Menu entry
- Maps Plugin: A full-page Map editor with tools, undo and redo, autosave, zoom, pan, an Elements list, Properties, and Shortcuts
- Maps Plugin: Map Lines with line styles, Pen and Eraser tools, Roughen, erase, split, and drag to move
- Maps Plugin: Ellipse, Rectangle, and Polygon tools with editable geometry
- Maps Plugin: Bucket Fills and Area Fills with Soft Edge, texture, scatter, and live face tracking
- Maps Plugin: Stamps and an Insert grid with scale bars, recoloring, and uploads for Custom Stamps, Custom Fills, and Map Images
- Maps Plugin: Map Labels with bundled fonts, bend handles, fixed or automatic width, and editing on the Map
- Maps Plugin: Handles and two-finger gestures to move, resize, and turn Map items
- Maps Plugin: Map Styles with per-item color overrides and Style swatches
- Maps Plugin: Map Templates with a Start from picker, including a Cuba template
- Maps Plugin: PNG and SVG export, and Maps placed in Chapters or Notes
- Maps Plugin: A Hand tool for panning, a floating desktop editor, and a narrow layout
- Plugin API: Plugin pages get Slider and color picker controls, and Plugins can save files on desktop, web, and Android

### Changed
- The Books Shortcut is now G B
- Maps Plugin: Open a Map by clicking its card, with a hover icon instead of a separate Open button
- Maps Plugin: New Map Labels start empty with a localized italic placeholder
- Maps Plugin: Properties sits above the zoom controls, scrolls, and minimises to one restore button
- Maps Plugin: Layers rows show the name over the kind, with an eye toggle and a More actions menu
- Maps Plugin: Switching from Select to any other tool clears the current selection
- Maps Plugin: Panning moves the view at once and commits the final position when you let go

### Fixed
- Shortcut keys and arrow keys reach the Commands on a Plugin page
- Maps Plugin: Typing right after placing a Map Label writes into it, and double-click edits it
- Maps Plugin: Map Label placeholders and multiline selection outlines no longer clip or cross text
- Maps Plugin: Map Label handles line up with the label baseline
- Maps Plugin: Stamp tiles fill their grid columns in the Linux desktop app
- Maps Plugin: Handles stay visible at every zoom with consistent box and aspect-ratio behavior
- Maps Plugin: The Bucket refuses locked Fills
- Maps Plugin: Lifting a finger off the Map no longer turns the next tap into a pan
- Maps Plugin: Book filters and rename or delete dialog focus stay where you left them
- Maps Plugin: Real-geography Map Templates fit the page, and compass roses follow Map Style colors

## [0.21.0] - 2026-11-06

### Added
- Canvas Text Nodes and the Ephemeral run editor Shortcuts and Command palette Commands
- New Commands cover Find and Replace, Insert Link, images, footnotes, Symbols, and Look up
- More Commands cover horizontal rules, first-line indent, removing formatting, Spell Check, dictionaries, and text color
- Add Text Color, Font, Line Height, and alignment as Selection Toolbar controls
- Canvas Text Nodes get editor menus, Link dialogs, and Link actions, with long press on touch
- Open a Text Node's menu with Shift+F10 and move through format bubbles with Alt+F10 and the arrow keys

### Changed
- Editor Shortcuts and Command palette Commands act on the editor you used last
- Canvas Text Nodes stay in edit mode while Find or a dialog is open
- The Ephemeral's Find bar docks at the top and gets its own line in narrow side panels
- The Canvas Find bar sits above the Canvas, clear of the Tools column
- The editor Selection Toolbar scrolls sideways when its controls do not fit
- Font and Line Height fields commit on Enter or a list pick, with predictable keyboard focus

### Fixed
- Links in resting Text Nodes no longer trap Tab
- Selections made right after opening a Text Node stay, including Home and Shift+Arrow
- Connect and Delete work from a focused Canvas node, and an open Text Node becomes the editor for Command palette Commands
- Escape in the Find bar no longer closes the Book side panel too
- Editor Toolbar Size, Font, and Line Height fields stop reapplying a held value on blur, Escape, or Enter
- Text Color, Highlight, and Canvas pen contrast are checked against the current theme and Canvas background
- Format bubbles in Text Nodes stay focused while you press a field and commit text when you leave for the Canvas
- Editor menus anchor at the caret inside Text Nodes, and unlinking removes only the right duplicate Link
- Text Node padding no longer shows the browser menu, and Inspect and Look up are hidden from Text Node menus

## [0.20.0] - 2026-11-04

### Added
- PDF export can download and embed Noto Serif and Noto Serif CJK fonts for text the built-in fonts cannot show
- PDF export warns before unreadable text, suggests EPUB or Markdown when no font covers it, and offers continue or cancel
- Spell Check can download verified dictionaries for ten languages and keep them until removed

### Changed
- Spell Check now uses Hunspell WASM, with better handling of German and Dutch compound words
- Spell Check reports when a language has no Spell Check Dictionary and skips words outside its script
- Word counts treat each Han or kana letter as one word; English and Spanish counts stay the same
- Past Metrics stay unchanged, and stored Chapter counts update on the next save
- Whole word search handles Unicode letters, marks, numbers, underscores, Han, and kana
- Regex mode keeps its old ASCII boundaries for patterns that need them
- Writing Language keeps exact tags such as pt-BR for Books and Notes, apart from the app language
- Spell Check, Word Lookup, and Dictation use the Writing Language's base subtag; Typography uses it for French and German quotes
- Spell Check and the Book's Language picker show a saved tag even when it is not in the list

### Fixed
- PDF exports no longer print a copyright sign for endnote Backlinks
- Search no longer counts an empty range inside decomposed kana or Hangul characters
- Notes keep their Writing Language when moved

## [0.19.5] - 2026-11-03

### Added
- Checked Task List items move to the top or bottom from the editor menu or the ⋯ button, and dictation positions survive undo and redo
- Text Nodes and Note References can be placed on a Canvas with armed tools; placing one returns to Select and opens the new item
- New empty Text Nodes stay out of history and saves until they contain text

### Fixed
- The Ephemeral's spell check language applies across the editor, toolbar, Opening Marks, and Embed for the whole session
- Spell check language options can be reached with the keyboard
- An Ephemeral no longer opens to a blank page
- Modal scroll locks apply only when the page can move, avoiding extra restyling and slowdowns on dense Canvases
- The Task List ⋯ button stays available through editor redraws
- Editor menus open at the pointer when clicked near the bottom of the screen
- Opening a note from a Canvas shows loading feedback at once instead of hanging on long notes
- Note previews read only the start of the text, so long notes do no extra layout work
- A failed note open returns to the gallery instead of showing the old note under the new address

## [0.19.4] - 2026-11-01

### Fixed
- Cards, dialogs, and fields have visible outlines again in the dark theme
- Dark-theme borders are softened for better contrast with the background
- Table borders, the update chip, and status badges match the light theme
- The dark update chip has an opaque background so it reads over the Settings wordmark

## [0.19.3] - 2026-11-01

### Fixed
- The delete prompt stays inside the fixed-height Canvas card, so its buttons no longer overflow or wrap

## [0.19.2] - 2026-11-01

### Added
- A visual Customize toolbar editor with separate Toolbar and Selection layouts
- Keyboard move mode reorders toolbar buttons: Enter picks up and drops, arrows move, Escape cancels
- Toolbar buttons can be arranged by pointer drag and drop
- A tray hides toolbar buttons

### Changed
- The Selection Toolbar keeps its own button order, separate from the main toolbar
- Wrapped toolbar grids move Left/Right in reading order and Up/Down by position

### Fixed
- Dropping a button removes only dividers the move makes redundant, keeping stored edge dividers and those beside hidden buttons
- Escape leaves the arrangement preview before closing the Customize toolbar dialog

## [0.19.1] - 2026-11-01

### Added
- Canary and Nemotron Dictation models are available on desktop through the sherpa-onnx engine
- Installed Dictation models no longer in the catalog stay in the list with a Remove option

### Changed
- Dictation model rows show the model name, supported languages, a live preview, and its source
- Idle memory use drops: Sync and spell check pause, the Dictation model unloads after use, and idle app resources use less
- Launch is faster and the app smaller, with screens loaded on first visit and a leaner release build
- The Book Editor opens faster because PDF and image export tools load only when an export runs

### Fixed
- Restart brings the main window back when Maibuk was started at login
- Saved Sync sessions are checked at launch so Auto Sync starts at once instead of waiting for window focus or the keep-alive interval

## [0.19.0] - 2026-10-31

### Added
- Optional Resource Usage in Settings > Window shows Maibuk's CPU, RAM, and storage use in the tray and Settings

### Changed
- The tray menu is fully localized

### Fixed
- Native scrollbars and controls follow the dark theme, with consistent scrollbars across scrollable areas
- Resource Usage counts only Maibuk's own data and the approved Backup Directory
- Resource Usage no longer shows stale values after a quick off/on toggle
- Reader Plugin: in Firefox, Shift+Tab now moves focus out of the page instead of trapping it

## [0.18.0] - 2026-10-30

### Added
- In-app updates on Linux and Windows, from What's new or the Update Maibuk command
- An update badge shows download progress, with a percentage beside the bar
- On Windows, the update downloads and verifies the installer, then offers Restart to update or Later
- Restart flushes pending edits and waits for Backup and Sync before restarting or installing an update

### Changed
- The update download bar uses the New chip's amber styling and respects reduced motion
- Windows updates install in passive mode so the installer shows its own progress
- Choosing Later keeps the update on offer and closes What's new
- What's new can be reopened from the update badge while a download runs

### Fixed
- Update failures show the updater's real error messages and clearer guidance for cancelled sign-in and failed installs
- Restart explains when the last edit cannot be saved and keeps the restart option available
- Retry is hidden for updates that cannot be recovered
- Update Maibuk is hidden from the Command Palette when no update is possible
- The download percentage stays beside the progress bar instead of scrolling away

## [0.17.0] - 2026-10-29

### Added
- A Note Filter in the Notes list sidebar
- Reader Plugin: open PDF, EPUB, MOBI, AZW3, FB2, and CBZ files you pick, with a cover-grid Shelf
- Reader Plugin: Continuous scroll for PDFs, toggled from the toolbar or a Command
- Reader Plugin: full-screen reading from the toolbar or F, with Escape leaving first
- Reader Plugin: mouse-wheel paging at page edges, Ctrl+wheel zoom, and touch taps and swipes
- Reader Plugin: an icon toolbar with tooltips and previous/next page buttons
- Plugin API: a Plugin can ask to read a file the author picks and release it when done

### Changed
- Plugins use less memory when they start
- Reader Plugin: flowing text follows the live theme, with no dark colours baked in
- Plugin API: a Plugin can wait until its page is opened to load, and can ask the app to fill the screen

### Fixed
- The Plugin directory watch ignores file reads, so Plugins no longer reload in a loop
- A reopened palette keeps focus when the last Command starts
- The Note Filter popover has tooltips, a Tag list you can use with the keyboard, a badge, and label icons
- The Note Filter keeps focus after Clear, works with a shortcut outside the editor, and closes Tag lists with Tab
- Reader Plugin: PDF pages repaint when shown again instead of going blank
- Reader Plugin: relaunching onto the Reading page reopens the Document that was open
- Reader Plugin: the current search match is highlighted and moves with Next and Previous
- Reader Plugin: releasing a picked file refuses unknown files and reports write failures; empty Documents no longer read past their end

## [0.16.0] - 2026-10-24

### Added
- Library Search looks through the whole Library and shows snippets, result counts, and indexing progress
- The command palette opens Commands with `>` and Library Search with no prefix
- Match case, Whole word, and Regex are available in the Library Search field
- A Library Search result opens at its first match in Find and Replace, or opens its Note’s Canvas from the card
- Release Notes are available in every app language, with the author’s language as a fallback for newer Releases
- Plugin API: Plugins can search the Library with `library.search`, and MCP gains a `search_library` tool

### Changed
- The web Library now stores data and searches more reliably
- Library Search and Find and Replace ignore accents

### Fixed
- The web Library loads its bundled database code instead of fetching it online, avoiding load errors
- The Tutorial Library opens correctly after EPUB export has loaded
- The desktop Library opens with its search index ready
- Reset all in the Shortcut Editor leaves the focus in the search field
- Dragging a Note in a sorted list no longer removes it from the sidebar
- A Library Search typed while the index is rebuilt runs again once indexing finishes
- Plugin API: searching the Library by Book through `library.search` returns exact pages

## [0.15.2] - 2026-10-23

### Changed
- The startup screen uses the chosen theme right away, with a saved startup theme and loading text in the app’s language
- The desktop window opens on the theme background instead of white

### Fixed
- The main window appears only after its page has loaded, with a fallback, so opening the app shows no white flash
- Embedded views apply their own theme right away

## [0.15.1] - 2026-10-22

### Added
- Stopped Plugins show a warning marker and the reason in the sidebar on desktop and mobile
- A Stopped Plugin panel shows the reason with Try again and Review in Settings actions
- Saved sidebar entries for enabled Plugins that were refused stay marked for the next launch
- Notes edited today show the time of day in sidebar rows, with the full date on hover and for the focused row

### Changed
- The Link dialog calls internal targets “In Maibuk” instead of “In this book”

### Fixed
- Restored window focus no longer shows keyboard focus rings after Alt+Tab, taskbar clicks, or unminimizing with the mouse
- Deleting a Book or Chapter also deletes what depends on it on every platform: links, metadata, styles, assets, and Chapters
- The Notes Gallery, the Library, and Canvas galleries no longer reorder themselves
- Sidebar entries for enabled Plugins appear right away instead of waiting for launch sync or session checks

## [0.15.0] - 2026-10-22

### Changed
- Versions now share their unchanged Chapter and Cover text, so each piece is saved once and the Library takes less space
- All devices and the sync server keep the same Version Retention: the 10 newest Checkpoints from the last day
- Version Retention keeps one Checkpoint per day for 14 days and one per week for 8 weeks
- Named Versions, Checkpoints from before a Restore, and Plugin Checkpoints are always kept
- Version Retention runs before a Pull during sync, and the Checkpoints it drops never come back
- On launch, the Library upgrades its storage after a safety Backup: stray data is removed and older Version data is converted in batches
- A failed safety Backup leaves the data untouched and tells the author
- The storage upgrade also runs after a Restore, a Database File load, a Reset, or the Tutorial
- Backups and Database Files stay self-contained, and an older whole-Book entry loaded over shared content stays whole

### Fixed
- Checkpoints removed by Version Retention no longer return during sync

## [0.14.1] - 2026-10-21

### Fixed
- Keep sidebar row focus rings fully visible inside the scrolling destinations area
- Let sidebar keyboard navigation reach pinned destinations such as Metrics and Settings

## [0.14.0] - 2026-10-21

### Added
- Plugins that receive HTTP requests get a stable Endpoint address, with a permission the author must grant
- MCP Server Plugin: a page for connection keys, agent snippets, live connections, and an activity log
- MCP Server Plugin: connections read Books, Chapters, and Notes with filters, excerpts, windows, and format options
- MCP Server Plugin: connections read a Book's details and the structure of its Chapters
- MCP Server Plugin: connections create, edit, move, and delete Chapters, and write Notes
- MCP Server Plugin: connections can be read-only, and a Checkpoint is made before a connection first writes to a Book
- Plugin API: Plugins can read and write Book, Chapter, and Note fields, reorder Chapters, file Notes with Tags, and create Checkpoints

### Changed
- A Plugin Endpoint keeps its address across launches and moves only if another app is using it
- Writes from Plugins and connections never overwrite edits the author made more recently
- MCP Server Plugin: key regeneration, missing keys, connection durations, and activity times are clearer on the page

### Fixed
- A Plugin Endpoint stops cleanly and handles requests that are abandoned or return no content
- Checkpoints made by Plugins stay, rather than being removed with older ones
- MCP Server Plugin: connections work in more browser setups

## [0.13.2] - 2026-10-20

### Added
- A Spanish Opening Marks setting inserts ¿ and ¡ around questions and exclamations as you type
- A picked Symbol can be copied from the Symbols dialog, with Insert and Copy in its Item Menu

### Fixed
- A dictation placeholder no longer shows behind a partial word on an empty Chapter or Note

## [0.13.1] - 2026-10-19

### Added
- Settings shows each Plugin's version beside its name

### Changed
- Long Notes lists, the Notes tree, the Gallery, and Chapter lists stay responsive in large Libraries
- The editor waits for a typing burst to settle before updating, so writing stays smooth
- The Command Palette opens and responds faster
- Resizing the Chapter list stays smooth
- Panning a Canvas stays smooth, with its watermark drawn once per zoom level
- Reordering Chapters with the keyboard stays smooth

### Fixed
- Closing the editor's Item Menu no longer steals focus or closes a menu that just reopened
- Keyboard navigation reaches the edges of the Notes tree and Gallery
- Notes tree group headers can be focused and toggled with Enter, and focus returns after an inline rename
- Command Palette rows on touch screens no longer overlap
- After deleting a Chapter, keyboard focus reaches the next Chapter even off screen
- Drag-and-drop reordering and row animations work in long lists

## [0.13.0] - 2026-10-18

### Added
- The Notes sidebar and Gallery have a Sort control with Custom Order, A to Z, Z to A, and Last Edited
- An arrow grip makes the Custom Order choice read as a sort
- Echoes Plugin: each Echo gets its own highlight color from an adapted Okabe-Ito palette
- Echoes Plugin: a palette menu offers Okabe-Ito, Vivid, and Soft colors
- Echoes Plugin: the echo highlight switch stays on across editors, restarts, and Plugin stops
- Echoes Plugin: its own icon appears in the toolbar
- Plugin API: Plugins can draw icons on a 24 by 24 grid and add up to 12 color swatches to Select choices

### Changed
- Plugin API: Plugins can declare which version of the API they need

### Fixed
- Book, Note, and Canvas cards show a pointer cursor, and Canvas cards darken on hover instead of lifting
- The spelling menu no longer closes the app when suggestions change
- Echoes Plugin: highlights work before you place the cursor and in the Ephemeral editor
- Echoes Plugin: the highlight switch responds on the first click after launching
- Echoes Plugin: report rows always show the word, with the full text on hover or keyboard focus

## [0.12.0] - 2026-10-17

### Added
- Maibuk has a Plugin system: install, enable, and manage Plugins in Settings, with filters, add, remove, reinstall, delete data, and status
- Permissions are approved after a review of a Plugin's files, with a development mode that reloads on changes
- Plugins can add Commands, pages, sidebar entries, Settings rows, toolbar buttons, and Item Menus
- Plugins can show their own pages and controls in Maibuk's look and theme
- Plugins run on Android when their author opts in, within memory limits
- Toggle Buttons for Plugin toolbar controls show whether the Plugin is ready
- Plugin authors have a template, a guide, and an Agent Skill to start from
- Echoes Plugin: finds repeated words and phrases, with a report, editor highlights, and next and previous echo buttons
- Plugin API: Plugins can read and write the Library, use the editor, store data, navigate, notify, and use the network, clipboard, secrets

### Changed
- Built-in Plugins start disabled with their permissions already granted, and Echoes is off by default
- Settings rows for Plugins show a badge, an on/off switch, their name in the app language, and permissions
- Plugin entries appear after the main sidebar destinations, with Metrics and Settings pinned at the bottom
- Views update when a Plugin writes data, or after an import or a Restore

### Fixed
- On Android, a crash in the app's page no longer closes Maibuk
- Signing in on Linux no longer shows two tray icons
- Focus moves to a Plugin's Settings row only after its control appears
- A Plugin's write saves open editors first and stops clearly if saving fails
- Echoes Plugin: its report stays responsive in long Books

## [0.11.0] - 2026-10-09

### Added
- Link Preview shows where a link goes without opening it when you hover or rest the cursor on it
- Link Preview covers Notes, Chapters, headings, Books, and web addresses with the relevant details
- Right-click or long-press a link to open Edit Link
- Screen readers announce where a link goes

### Changed
- Link Preview loads its details when you need them and refreshes after a change, a Library switch, or 30 seconds
- Link Preview no longer shows a kind icon for Notes, Chapters, headings, and Books
- Edit Link shows the link's current destination

### Fixed
- Typing [[ now creates a normal link, so text selection, right-click editing, and previews work
- Choosing a link suggestion uses the closing brackets already typed, and typing ] closes the list
- Link suggestions look up Notes and Books when opened, so new items appear
- Closing a dialog returns focus without scrolling away from the link
- Ending a drag selection inside a link no longer opens the link
- Link Preview icons line up with the first line
- The link suggestion list scrolls to keep the highlighted choice in view

## [0.10.4] - 2026-10-08

### Added
- Dictation Bar sizes (Hidden, Compact, Full) and a collapse arrow that shrinks it to the microphone; Full stays the default
- Arrow keys move between controls and panels, with F6 to enter a panel and a visible focus ring
- Every panel has a resize handle you can use with arrow keys, hear its width, or drag by touch

### Changed
- Lists and card grids are one Tab stop; arrow keys reach the buttons in each row or card
- Dragging a resize handle changes the panel width right away
- Arrow keys stay responsive in long lists and galleries

### Fixed
- The Dictation Bar's settings button opens the Dictation section, not Editor
- The panel focus ring hides while you type, use the mouse, or press Escape, until keyboard focus moves again
- Escape on a resize handle returns focus to the control you came from
- The Notes list puts the most recently edited date group first
- Arrow keys keep outline headings with their Chapter row, let Left leave a Settings section, and land in the text, not the font size control

## [0.10.3] - 2026-10-03

### Changed
- The Command Palette opens faster
- Reordering Chapters, Notes, and toolbar Settings with the keyboard stays smooth

### Fixed
- Settings targets stay visible in the Command Palette while the Backup list loads
- Moving between Settings sections stays smooth during fast scrolling
- Notes row buttons such as Edit, Duplicate, and Delete respond to Enter and Space instead of opening the Note
- In the Notes tree, Enter opens a Note, Shift+F10 opens its Item Menu, and focus returns after a rename
- Saying "new item" adds a list item, and "scratch that" removes the new line without deleting the sentence above
- Closing the last dialog no longer triggers a Command with the same key

## [0.10.2] - 2026-10-02

### Added
- Release Notes open from the Release number in the sidebar or Settings → About, with new Releases marked New and a download link
- The `global.openReleaseNotes` Command works from the Command Palette and by voice

### Changed
- Update checks use published Releases, so the New badge appears only once builds for every platform are out
- Settings sections now animate smoothly instead of snapping

### Fixed
- On Linux, the tray icon restores hidden or minimized windows, including the first click before the main window opens

## [0.10.1] - 2026-10-02

### Added
- Settings has a searchable list of sections and a compact section menu in narrow panels

### Changed
- Settings sections now share one card and title style
- Scrolling through Settings sections stays smooth

### Fixed
- Text and image menus stay beside the control that opened them
- The Tutorial keeps the app quiet while it runs, even when it starts from a closing dialog
- Adding, editing, and deleting a footnote are each their own undo step
- Settings sections have accessible expand controls
- After you move the cursor, shortcuts and delete keys use its new position
- Escape right after extending a selection keeps the last step

## [0.10.0] - 2026-10-01

### Added
- Command Palette opens with F1 or Mod+Shift+P and searches Commands, Books, Chapters, Notes, Canvases, and recent choices
- Offline dictation on the web and Linux desktop with English and Spanish models, a page control, and settings in Settings → Dictation
- Voice commands format text, move around the app, and keep working across pages as you dictate
- Dictation also understands spoken punctuation, "scratch that", numerals, all-caps, Click by Name, and focus keys
- Dictation Vocabulary and Spoken Punctuation settings for each language let you choose what you say and what gets written
- Each Dictation language can have its own voice commands, and the Shortcut Editor lets you set Shortcuts for every Command
- One accessible color picker works in Settings, the editor, the Canvas, and the Cover Designer, with contrast warnings and a live preview
- Alt+F10 opens the selection toolbar
- Footnotes can be edited and deleted from the Footnotes lists
- Chapter Status appears in each Chapter's Item Menu
- The Notes list can be reordered with the keyboard
- A phrase can be recorded by saying it once in a voice command field
- Dictation works in plain text fields, with undo and no dictation in password fields
- Shortcut help shows the current Voice Commands while Dictation is on

### Changed
- The Book Editor and Note editor have a full-width title bar
- Book and Note cards no longer lift when you hover over them
- Maibuk now needs Android 8.0 or newer
- In the web app, Maibuk can only reach the author's own Library
- Dictation settings use one language tab group and a compact language picker

### Fixed
- Loading a Database File, importing, and restoring a Backup either finish fully or leave the Library unchanged
- A failed Library open shows an error and Try again, not an empty Library, and deleting on desktop no longer removes items it should keep
- The Reading Position stays put while a newly opened Chapter loads its images
- Line height also tightens list spacing and paragraph spacing after Enter
- Links to Note headings scroll to their target, and missing targets are reported
- The Export button has its right colors in dark mode
- An export in progress cannot be closed until the file is ready
- Screen readers keep hearing status messages while a dialog is open
- Spanish "pulsar tap" is understood as the Tab key
- The Dictation Bar appears on the Ephemeral page
- Escape stops dictation in the Book Editor
- New Books and Notes use the app language or the Book's language
- Focus returns more reliably, and Enter activates the right button in dialogs, menus, toolbars, and forms

## [0.9.0] - 2026-09-25

### Added
- A guided Tutorial walks you through Maibuk with sample content; you can start it again from Settings or the keyboard
- Select several Backups at once and delete them together, with a confirmation and a report if any fail
- Notes, Chapters, Notes gallery cards, and Canvas items have Item Menus you can open by touch, right-click, or the ⋯ button
- Connect items on a Canvas by keyboard or touch, with a picker for what to connect them to
- A button leaves Focus Mode on touch screens, and Android's Back button works too

### Changed
- The Backup directory field shows the folder Maibuk uses; Enter or moving away saves it, Escape undoes, and the picker opens there
- A custom Backup folder needs your confirmation; Maibuk keeps that choice safe and accepts only full paths
- The Backup Date column follows the app language and shows time in the format that language uses
- The Book status menu opens from the status pill instead of a button that only showed on hover
- On touch screens, dragging a Note or Chapter starts at the grip; a long press on the row opens its Item Menu
- Deleting a Note asks you to confirm before it goes
- Add divider below is now a button you can always see in the toolbar settings
- Hover actions stay as they are on desktop; touch controls appear only on touch screens

### Fixed
- A custom Backup folder keeps working after you restart Maibuk
- Item Menus open against the right Note or Chapter and move to the next item on a second right-click
- Saved Canvas drawings appear again instead of showing as blank
- The editor toolbar scrolls only when its buttons really run out of room
- Reloading a nested page no longer opens a blank screen
- A Tutorial card puts the cursor on Next, so Enter or Space moves to the next step

## [0.8.1] - 2026-09-16

### Changed
- No visible changes in this release

## [0.8.0] - 2026-09-16

### Added
- Canvases sync as items of their own, with their own scope and a review before deletions
- A help dialog lists the shortcuts that work on the screen you are on, grouped by area

### Changed
- A manual sync starts with the scope of the editor you are in
- A Book's Last Edited time now moves only when its text or title changes, not when you pin or reorder it
- Labels in English and Spanish now use the same words throughout Maibuk

### Fixed
- On Android, you can delete at the start of a Task List item with the on-screen keyboard
- Leaving a Note or Book saves what you typed, retries failed saves, and shows Not saved instead of losing the edit
- Backups now include Canvases, and a Restore replaces them only when the Backup has them
- Warnings for Reset, Restore, and failed Restores now say what is kept, replaced, or can be recovered

## [0.7.1] - 2026-09-14

### Added
- The Sync Log now shows writes that were refused

### Fixed
- Sync no longer brings back Notes or Books you deleted on another device

## [0.7.0] - 2026-09-12

### Added
- Auto Sync is on by default and runs at launch and 30 seconds after you stop editing, when you are signed in and online

### Changed
- Sync applies changes from one side on its own and asks you only when both sides changed
- Auto Sync sets Conflicts aside and carries on past deletions waiting for review
- Opening a Book no longer counts as an edit for sync

### Fixed
- Your sync sign-in stays active while Maibuk runs and refreshes when you reconnect, instead of asking you to sign in again
- After a Pull, the open Book, Chapter, or Note updates in place instead of showing old text or reopening the editor

## [0.6.2] - 2026-09-12

### Fixed
- The saved badge stays put when you save again before the previous reset finished

## [0.6.1] - 2026-09-12

### Fixed
- A pending Save Status reset no longer changes an editor you already closed

## [0.6.0] - 2026-09-12

### Changed
- A maintenance release with no new features

## [0.5.3] - 2026-09-12

### Changed
- Typing stays fast in long Chapters

## [0.5.2] - 2026-09-07

### Fixed
- The Android app now closes cleanly when you leave it
- Backups made when you close Maibuk are at least six hours apart
- The daily Backup no longer slows down launch or makes an extra copy of your Library
- Maibuk no longer crashes at launch or closes when you press Back

## [0.5.1] - 2026-09-07

### Added
- Links that open Maibuk now work from other apps and the browser

### Fixed
- Sync on phones stays responsive and handles one edit at a time

## [0.5.0] - 2026-08-13

### Added
- Maibuk now runs on Android, with layouts that fit the screen, a Back button, and support for files and pictures
- Books can now be Archived, a fourth status you can filter by in the Gallery
- Gallery filters and search for Notes, Canvases, and Books stay put between visits
- A Note Filter can exclude Notes that have certain Tags
- Canvas text and background colors have accessible presets checked for contrast, plus your own colors
- New Canvas Text Nodes are larger and selected as soon as you add them

### Changed
- Book cards use a status menu now: set Draft, In Progress, Completed, or Archived right in the Gallery
- Settings and shortcut hints meant for desktop are hidden on phones
- Mobile layouts fit the screen better, including full-page editors and bottom bars

### Fixed
- On Android, the system bar no longer covers content or doubles scrolling and Back actions
- The Notes filter panel fits narrow screens, with its button beside the search box
- On Android, pasting pictures, resizing by touch, and Canvas toolbar buttons work better

## [0.4.20] - 2026-07-18

### Added
- Drop Markdown files into Maibuk to create Notes and Chapters, with a marker showing where they land
- A Justify button in the editor toolbar lines up text; Ctrl+Shift+J does the same

### Fixed
- Long Chapter titles no longer run off the page or hide their action buttons
- The editor no longer shows two markers when you drop a file
- Dragging Chapters into a new order works after you clear the list
- Chapter action buttons no longer squeeze titles when they appear over them

## [0.4.19] - 2026-07-17

### Added
- You can turn on automatic closing of brackets and quotes as you type
- Typing a colon suggests emojis you can insert
- A Symbols dialog (Ctrl+Shift+O) finds and inserts characters and emojis, with your recent picks
- Look up a word with Ctrl+Shift+D; Maibuk asks which word if none is selected

### Fixed
- Deleting a Canvas asks for confirmation inside Maibuk rather than in a browser window
- The toolbar's shortcut help lists the shortcuts that are actually available

## [0.4.18] - 2026-07-16

### Added
- The Ephemeral is a scratch space that is never saved; open it from the navigation or with `g e`, and clear it or turn it into a Note

### Fixed
- The cursor no longer jumps when a save returns older text while you are typing

## [0.4.17] - 2026-07-15

### Added
- You can reach dialogs, menus, side panels, and editor controls with the keyboard alone
- You can transform text into mirrored, upside-down, reversed, or leetspeak styles without losing its formatting

### Changed
- Controls across Maibuk are more accessible and behave more consistently

### Fixed
- Typing after inline code leaves the code style without adding an extra space
- Turning several lines into a code block makes one block, not one per line
- The cursor stays where you were when a save adds heading links to your text
- An unwanted shadow around the page edge is gone
- One click is enough to navigate the sidebar
- The Chapter Outline sits under the Chapter you are in and jumps with the arrow keys
- Screen readers announce controls correctly, and the focus follows the control you use

## [0.4.16] - 2026-07-12

### Added
- Toolbar tips show the shortcut and Markdown syntax for each formatting button

### Changed
- Arrange the editor toolbar your way: reorder groups by drag or keyboard, pick which controls to show, and let it fold on narrow screens

## [0.4.15] - 2026-07-06

### Added
- Tips across the editor, Canvas, Notes, and Settings show shortcuts as keycap badges
- On desktop, Maibuk reopens with the window size and position you left
- The tray icon shows when a sync is running

### Changed
- The shortcut help shows keycap badges, like the tips do

### Fixed
- Two-key shortcuts show as two adjacent keycaps, without an arrow between them

## [0.4.14] - 2026-06-28

### Added
- A help button in the editor toolbar lists the shortcuts that work on the current screen
- A Canvas gives you an endless surface for text, freehand drawing, connections, and tools you can tuck away
- Page padding controls how wide the writable area is, with preset and custom sizes
- Pick a language for a code block to color its syntax; without one, code stays plain

### Changed
- Tag badges use colors and soft borders so different Tags are easier to tell apart

## [0.4.13] - 2026-06-24

### Added
- Choose the Spell Check language for the Chapter or Note you are editing
- The Notes Gallery has a Sort menu for date or title, and remembers your choice
- Set how wide the text area is with presets or a slider, with side borders to match
- Select text in the source view to make a Paste Cleanup rule from it

### Changed
- A Note's Last Edited time moves when its text changes, not when you tag or pin it
- Paste Cleanup rules use a box that grows as you type, without a preview that could overflow

## [0.4.12] - 2026-06-22

### Added
- Code blocks in the editor now show colored syntax
- Notes have a new layout

### Changed
- Pasting and typing Markdown in the editor work better

### Fixed
- The theme cycle now follows your device's light or dark setting

> Older releases are listed on the [GitHub Releases](https://github.com/M4ss1ck/maibuk/releases) page.
