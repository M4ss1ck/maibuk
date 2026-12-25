---
status: accepted
---

# Export decisions

Decisions in the export feature (src/features/export/): its PDF styles, standard-font text support, and EPUB cover chapter. Most were recovered from test comments under ADR 0045; the EPUB cover decision comes from issue #1270 and the page number decision from issue #1277, and both keep their explanation here because the comment ratchet allows no source comment.

## Decisions

### The cover chapter keeps an empty title because the EPUB library has no per-chapter title-page switch

In src/features/export/epub-generator.ts, generateEpub unshifts the cover entry onto the EPUB chapter list with an empty title and excludeFromToc. epub-gen-memory renders a title heading for a chapter when chapter titles are prepended, and its per-chapter options are only title, author, content, excludeFromToc, beforeToc, filename and url: there is no per-chapter way to skip that heading. The empty title is what suppresses the cover's title page, so a non-empty title brings the page back. The cover entry stays in the body so the cover image is still part of the book.

Governs: `src/features/export/epub-generator.ts` `generateEpub`

### Code styles keep Courier first so ASCII stays monospace

In src/features/export/pdf-styles.ts, createPdfStyles puts Courier before the embedded font families for code styles. react-pdf picks the first family that can draw each code point, so Courier first keeps ASCII monospace while the embedded font draws the rest. Reversing the order puts ASCII code in the embedded proportional font.

Governs: `src/features/export/pdf-styles.ts`

### PdfStyles use ratio lineHeight values because react-pdf multiplies by fontSize

In src/features/export/pdf-styles.ts, createPdfStyles sets lineHeight as a ratio such as 1.6. react-pdf resolves lineHeight N as N times fontSize in points, so a point value such as 19 at fontSize 12 produces 228pt lines and hangs the layout. Correct values are desiredPt divided by fontSize.

Governs: `src/features/export/pdf-styles.ts`

### PDF text is sanitized before and after HTML parsing

In src/features/export/pdf-content-renderer.tsx, renderHtmlContent runs sanitizePdfText on the HTML string before DOMParser parses it, then sanitizeTextNodes applies sanitizePdfText to every parsed text node. In src/features/export/pdf-text-support.ts, processPdfHtml sanitizes before processChapterHtml for the same reason, and chapterText sanitizes the extracted body text. The pre-parse call keeps the HTML parser from turning C0 controls and lone surrogates into replacement glyphs that sanitizing could no longer remove; the post-parse call catches characters that only appear after entity decoding. Either call alone leaves one of those paths unsanitized.

Governs: `src/features/export/pdf-content-renderer.tsx`, `src/features/export/pdf-text-support.ts`

### PDF page numbers are stamped with pdf-lib after rendering, not drawn by a react-pdf render callback

In src/features/export/pdf-generator.ts, stampPageNumbers draws each number with pdf-lib on the finished PDF. The react-pdf way, a fixed Text with a render callback, breaks when the Text or an ancestor sets lineHeight: the text comes out blank (diegomura/react-pdf#3044, #3566), or a long document crashes the export (#3416). All were open at 4.9.2 in December 2026.

The content page sets no lineHeight, so a callback should work there today (read from the code, not run). It was still rejected: a later lineHeight could break exports, authors would see no difference, and Cover and Slides export need pdf-lib anyway. The price is a second load and save. An upstream fix alone is no reason to switch.

Governs: `src/features/export/pdf-generator.ts` `stampPageNumbers`
