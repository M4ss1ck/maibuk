---
status: accepted
---

# Link decisions

Decisions in Links and Link Previews (src/features/links/), recovered from code comments under ADR 0045.

## Decisions

### deriveHeadingIds names id-less headings alike for every reader

deriveHeadingIds in src/features/links/heading-ids.ts derives an id from heading text plus the count of preceding id-less headings with that text, so the link picker, resolver, editor, and save name the same heading alike.

Governs: `src/features/links/heading-ids.ts`

### clean keeps preview snippets inert beside the editor

clean in src/features/links/link-preview.ts replaces anchors and headings and strips ids because a Link Preview snippet sits beside the editor and must not be followed, claim editor heading ids, or render at heading size.

Governs: `src/features/links/link-preview.ts`

### FIRST_WINDOW sizes raw HTML reads for previews

FIRST_WINDOW in src/features/links/link-preview.ts starts each raw HTML read at many times the visible budget and renderSection doubles the window until enough text shows.

Governs: `src/features/links/link-preview.ts`

### WINDOW_TAIL_MARGIN keeps garbled tail characters past the cut

WINDOW_TAIL_MARGIN in src/features/links/link-preview.ts keeps the last characters of a cut window past the cut because a mid-tag or mid-entity cut garbles them.

Governs: `src/features/links/link-preview.ts`

### Section starts at its heading

Section in src/features/links/link-preview.ts starts a heading slice at the heading itself so one parse reads the heading text and the following content.

Governs: `src/features/links/link-preview.ts`

### sectionByDerivedId parses every preceding heading

sectionByDerivedId in src/features/links/link-preview.ts parses the whole text because a derived heading id depends on every heading before it.

Governs: `src/features/links/link-preview.ts`

### render reads the sanitized window as a parsed body

render in src/features/links/link-preview.ts passes RETURN_DOM to DOMPurify.sanitize so it receives the parsed body element directly and the window fragment is parsed once.

Governs: `src/features/links/link-preview.ts`

### ensureSubscribed clears every Link Preview on any Change

ensureSubscribed in src/features/links/link-preview.ts clears the whole preview cache on any saved Change because a Change can rename or delete a target and Changes are rare beside hovers.

Governs: `src/features/links/link-preview.ts`

### loadLinkPreview caches until Change, Library switch, or timeout

loadLinkPreview in src/features/links/link-preview.ts keeps a preview until a saved Change, a Library switch, or LINK_PREVIEW_CACHE_MS because a restore emits no Change, and read never rejects.

Governs: `src/features/links/link-preview.ts`

### resolveLink prefers URI then label or title fallback

resolveLink in src/features/links/link-resolver.ts tries the maibuk URI first and falls back to label or raw title for a freshly typed link.

Governs: `src/features/links/link-resolver.ts`

### hasHeading finds headings by derived id

hasHeading in src/features/links/resolve-target.ts finds an id-less heading by the derived id that the editor and link picker assign.

Governs: `src/features/links/resolve-target.ts`

### LinkPreviewSnippet.html is sanitized HTML safe to render

LinkPreviewSnippet in src/features/links/types.ts carries sanitized formatted HTML in html, safe to render, because render in link-preview.ts sanitizes with DOMPurify before storing body.innerHTML.

Governs: `src/features/links/types.ts`
