---
status: accepted
---

# Metrics decisions

Decisions in the Metrics tests (src/test/unit/features/metrics/): the sync crypto seam and the prose counting fixture. They were recovered from test comments under ADR 0045.

## Decisions

### The crypto mock passes through the real base64 helpers

In src/test/unit/features/metrics/metrics-sync.test.ts, the mock factory for src/features/sync/crypto returns the actual uint8ArrayToBase64 and base64ToUint8Array alongside the mocked encrypt and decrypt. The codec fallback reaches those helpers through the re-export in src/features/sync/sync-codec-handlers.ts, so replacing them breaks mocked encrypt and decrypt round-trips.

Governs: `src/test/unit/features/metrics/metrics-sync.test.ts`

### The prose fixture excludes Han and kana to pin unchanged counting

In src/test/unit/features/metrics/word-count.test.ts, PROSE holds ten lines of English and Spanish prose with em dashes, curly quotes, inverted punctuation, hyphens, and ellipses. None of it is Han or kana, so the fixture pins counting for non-CJK text exactly as before. Adding Han or kana routes those lines through CJK counting and stops pinning the unchanged path.

Governs: `src/test/unit/features/metrics/word-count.test.ts`
