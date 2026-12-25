---
status: accepted
---

# Reading Position decisions

Decisions in Reading Position (src/features/reading-position/), recovered from code comments under ADR 0045. They refine ADR 0004.

## Decisions

### Reading positions keep at most 200 entries and evict the oldest.

In src/features/reading-position/store.ts, MAX_READING_POSITIONS caps persisted positions and evicts oldest entries by updatedAt. Stale entries are harmless because restore clamps and tolerates positions invalidated by edits. Removing the cap grows the persisted store without bound for every opened item.

Governs: `src/features/reading-position/store.ts`

### Restored reading places hold position while late layout settles.

In src/features/reading-position/useReadingPosition.ts, SETTLE_MS holds the restored top position through holdPosition while images decode and React node views mount. WebKit provides no scroll anchoring to compensate, and author input ends the hold sooner. Shortening or removing the hold lets the restored place drift down on fresh launch.

Governs: `src/features/reading-position/useReadingPosition.ts`

### scrollToPos leaves the scroll position untouched when ProseMirror cannot resolve a stale position

In src/features/reading-position/useReadingPosition.ts, scrollToPos catches coordsAtPos failures and leaves scrollEl.scrollTop unchanged. A position saved before an edit can point past the current document, and ProseMirror throws resolving it. Propagating the throw would break scroll restore and the resize hold that calls it instead of keeping the current scroll.

Governs: `src/features/reading-position/useReadingPosition.ts`

### Reading position restore tolerates positions invalidated by edits.

In src/features/reading-position/useReadingPosition.ts, restore catches failures from TextSelection.create around the clamped caret. Saved positions can become invalid after edits, and restore stays best-effort rather than breaking editor open. Propagating the failure blocks opening the item.

Governs: `src/features/reading-position/useReadingPosition.ts`

### Reading position capture waits for the author to rest.

In src/features/reading-position/useReadingPosition.ts, scheduleCapture debounces stash work by CAPTURE_DEBOUNCE_MS. Reading scroll position and probing the top block forces layout, so a burst of keystrokes or scrolling must not pay it per event. Capturing per event reintroduces layout thrash during typing and scrolling, the failure behind issue #556.

Governs: `src/features/reading-position/useReadingPosition.ts`

### Teardown flushes only a captured reading position that has not saved yet.

In src/features/reading-position/useReadingPosition.ts, the effect cleanup checks capturePending before stash and flush. With no author event since the last capture there is nothing new to save, and probing layout during teardown can overwrite a good saved place with an unsettled one during a quick Chapter switch. Flushing unconditionally loses the settled reading place.

Governs: `src/features/reading-position/useReadingPosition.ts`

### A Plugin reveal wins over the saved Reading Position

The scroll container reaches `useReadingPosition` one commit after the editor mounts, so `restore` runs after `applyReveal` in src/features/plugins/editor-host.ts has placed the caret. `applyReveal` records the revealed entity for that editor, and Editor passes `hasPluginReveal` to the hook as `isSuperseded`, which skips `restore` and ends `holdPosition`. The record survives re-registering the same entity, because StrictMode does that between reveal and restore; registering another entity clears it. `suppressRestore` cannot carry this, since BookEditor clears the route state it comes from. Consuming the record on read would let a second effect run restore over the reveal.

Governs: `src/features/reading-position/useReadingPosition.ts`, `src/features/plugins/editor-host.ts`, `src/components/editor/Editor.tsx`
