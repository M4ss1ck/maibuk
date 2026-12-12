---
status: accepted
---

# Export decisions

Decisions in the export feature (src/features/export/): its PDF styles and standard-font text support. They were recovered from test comments under ADR 0045.

## Decisions

### Code styles keep Courier first so ASCII stays monospace

In src/features/export/pdf-styles.ts, createPdfStyles puts Courier before the embedded font families for code styles. react-pdf picks the first family that can draw each code point, so Courier first keeps ASCII monospace while the embedded font draws the rest. Reversing the order puts ASCII code in the embedded proportional font.

Governs: `src/features/export/pdf-styles.ts`

### PdfStyles use ratio lineHeight values because react-pdf multiplies by fontSize

In src/features/export/pdf-styles.ts, createPdfStyles sets lineHeight as a ratio such as 1.6. react-pdf resolves lineHeight N as N times fontSize in points, so a point value such as 19 at fontSize 12 produces 228pt lines and hangs the layout. Correct values are desiredPt divided by fontSize.

Governs: `src/features/export/pdf-styles.ts`

### The PDF text decoder mirrors pdfkit WinAnsi encoding

In src/test/unit/features/export/pdf-text-support.test.ts, winAnsi decodes bytes as windows-1252. That encoding mirrors the WinAnsi table pdfkit uses for standard fonts, byte to Unicode. Decoding as another encoding misreads the text a real standard-font render puts in the PDF.

Governs: `src/test/unit/features/export/pdf-text-support.test.ts`

### The character sweep mirrors the Windows-1252 encoder set

In src/test/unit/features/export/pdf-text-support.test.ts, cp1252Specials and the surrounding sweep cover every printable Windows-1252 code point. That keeps builtInFontsCanRender in src/features/export/pdf-text-support.ts from drifting from the encoder, so a character it accepts reads back unchanged from a real render. Narrowing the sweep lets acceptance and encoding disagree silently.

Governs: `src/test/unit/features/export/pdf-text-support.test.ts`

### The character sweep excludes the soft hyphen because it crashes the real renderer layout

In src/test/unit/features/export/pdf-text-support.test.ts, the character sweep for builtInFontsCanRender skips code point 0xad when it builds the accepted set. The soft hyphen crashes the real renderer layout, so including it breaks the round-trip sweep against a real render. Removing the exclusion feeds the soft hyphen to the real renderer and crashes that layout.

Governs: `src/test/unit/features/export/pdf-text-support.test.ts`

### PDF text is sanitized before and after HTML parsing

In src/features/export/pdf-content-renderer.tsx, renderHtmlContent runs sanitizePdfText on the HTML string before DOMParser parses it, then sanitizeTextNodes applies sanitizePdfText to every parsed text node. In src/features/export/pdf-text-support.ts, processPdfHtml sanitizes before processChapterHtml for the same reason, and chapterText sanitizes the extracted body text. The pre-parse call keeps the HTML parser from turning C0 controls and lone surrogates into replacement glyphs that sanitizing could no longer remove; the post-parse call catches characters that only appear after entity decoding. Either call alone leaves one of those paths unsanitized.

Governs: `src/features/export/pdf-content-renderer.tsx`, `src/features/export/pdf-text-support.ts`
