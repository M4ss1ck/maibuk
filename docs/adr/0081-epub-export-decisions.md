---
status: accepted
---

# EPUB export decisions

Decisions in the EPUB exporter (`src/features/export/`). They keep the exporter on the package's browser mappings instead of its browserified bundle.

## Decisions

### The EPUB exporter loads epub-gen-memory through its normal entry

`loadEpubGen` in `src/features/export/load-epub-gen.ts` imports `epub-gen-memory`, never `epub-gen-memory/bundle`. The bundle installs a `SharedArrayBuffer` stub when it evaluates, which replaced the real constructor that the SQLite WASM database checks with `instanceof`. The normal entry lets Vite pick the package's `browser` field mappings, so the exporter runs on the browser fetch and returns a Blob.

Governs: `src/features/export/load-epub-gen.ts`

### The main entry's Buffer typing is narrowed at the loader

The package's main types describe the Node build, `Promise<Buffer>`, while the browser mappings the app builds return a Blob. `loadEpubGen` resolves to a `BrowserEpubGen` that returns `Promise<Blob>`; the cast sits at that boundary because the published typings cannot describe both builds.

Governs: `src/features/export/load-epub-gen.ts`

### A POSIX path shim serves ejs in browser builds

ejs calls `path.basename`, `path.extname`, `path.dirname`, and `path.resolve`. Vite's browser stub for `path` implements none of them, so generation fails. `scripts/shims/path.ts` implements those four as POSIX-style functions, rooted at `/` because a browser has no working directory, aliased for bare `path` in the app build only; the Vitest run keeps Node's path.

Governs: `scripts/shims/path.ts`, `vite.config.ts`

### Exporter unit tests mock loadEpubGen

Vitest resolves the package's main entry to the Node build, which returns a Buffer and rejects `data:` image URLs through node-fetch. `src/test/unit/features/export/epub-generator.test.ts` mocks `loadEpubGen`, so it tests the exporter's mapping rather than the library's Node build; the loader's own test checks that it leaves `SharedArrayBuffer` alone.

Governs: `src/test/unit/features/export/epub-generator.test.ts`, `src/test/unit/features/export/load-epub-gen.test.ts`
