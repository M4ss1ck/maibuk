---
status: accepted
---

# Library screen decisions

Decisions in the smaller Library screens: the projects page, Export, Metrics, Release Notes, and the Version panel. They were recovered from code comments under ADR 0045.

## Decisions

### The default Book Status filter on the projects page leaves out Archived

DEFAULT_STATUS_FILTER in src/components/project/book-list-model.ts lists Draft, In Progress, and Completed but not Archived. Hiding Archived Books by default is what makes archiving a Book declutter the projects page; adding Archived to the default would make archiving change nothing visible.

Governs: `src/components/project/book-list-model.ts`

### A busy export refuses every close path of the Export dialog

ExportDialog's handleClose in src/components/export/ExportDialog.tsx returns without closing while the export is preparing or saving. Closing mid-export would let the download fire after the dialog is gone and would let a navigating Command leave the screen during the export (issue #328), so the guard covers every close path, not only the Cancel button.

Governs: `src/components/export/ExportDialog.tsx`

### The PDF text warning re-reads the installed PDF fonts from storage before deciding

usePdfTextWarning in src/components/export/PdfTextWarning.tsx calls usePdfFonts.getState().refresh() before checking pdfFontPlan, even when the store already lists the fonts as installed. On the web, storage eviction can delete the font files behind the store's back; trusting the cached list would skip the warning and export a PDF whose text the fonts cannot render.

Governs: `src/components/export/PdfTextWarning.tsx`

### The Heatmap emits its cells in weekday-major order

placeByWeek in src/components/metrics/Heatmap.tsx lays the year out as week columns but emits cells row by row (all Mondays, then all Tuesdays). React Aria's grid keyboard delegate walks document order for Left/Right and real cell rectangles for Up/Down, so this order makes Left/Right move to the same weekday of the next week and Up/Down to the next day; emitting cells week by week would scramble arrow navigation.

Governs: `src/components/metrics/Heatmap.tsx`

### The Release Notes dialog loads the app language's bundled changelog at mount and on each language change, not on open

ReleaseNotesDialog in src/components/releases/ReleaseNotesDialog.tsx is mounted app-wide and loads the bundled Release Notes for the current language in an effect keyed on the language, then renders from cachedBundledReleaseNotes on the first render. Deferring the load until the author opens the dialog would render the English BUNDLED_RELEASES first and flash English to a non-English author.

Governs: `src/components/releases/ReleaseNotesDialog.tsx`

### The Version list's focus tracker counts only its own rows, and a wrapper carries aria-busy

In src/components/versions/VersionPanel.tsx, the div around the Version GridList tracks the focused row in onFocusCapture, filtering to rows of this list because React focus events bubble through portals such as a row's tooltips. The same wrapper carries aria-busy because GridList does not forward it. Without the filter, focus in a portaled tooltip retargets r, Delete, and F2; moving aria-busy onto the GridList drops it.

Governs: `src/components/versions/VersionPanel.tsx`
