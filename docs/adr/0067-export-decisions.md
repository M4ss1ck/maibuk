---
status: accepted
---

# Export decisions

Decisions in the export feature (src/features/export/): its PDF styles, standard-font text support, and EPUB cover chapter. Most were recovered from test comments under ADR 0045; the EPUB cover decision comes from issue #1270 and keeps its explanation here because the comment ratchet allows no source comment.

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

### The render tests keep Node's Uint8Array under jsdom

In src/test/unit/features/export/pdf-text-support.test.ts, nodeUint8Array restores Node's Uint8Array constructor before the real-render tests. jsdom installs its own realm's typed arrays as globals, so a Node Buffer fails `instanceof Uint8Array` inside pdfkit 0.21 and pdfkit stringifies it as UTF-8: every byte above 0x7F becomes U+FFFD and then 0xFD, corrupting the compressed streams. The Blob is not at fault, since its bytes equal the chunks pdfkit emits, and the tests stay in jsdom because that resolves the browser build of @react-pdf/renderer, the one the app ships. Upstream follow-up: drop the stub once pdfkit accepts any ArrayBuffer view (ArrayBuffer.isView) instead of `instanceof Uint8Array`, or once jsdom stops shadowing the typed arrays.

Governs: `src/test/unit/features/export/pdf-text-support.test.ts`
