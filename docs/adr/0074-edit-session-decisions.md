---
status: accepted
---

# Edit Session decisions

Decisions in the Edit Session (src/features/edit-session/), recovered from code comments under ADR 0045. They refine ADR 0001.

## Decisions

### External content shows only without newer unsaved edits

src/features/edit-session/create-edit-session.ts EditSessionOptions.onExternal fires only for outside content when no newer edit stays unsaved.

Governs: `src/features/edit-session/create-edit-session.ts`

### Held input hands over before flush

src/features/edit-session/create-edit-session.ts EditSessionOptions.beforeFlush hands held editor input to the session synchronously before a flush, and the useEditSession hook in src/features/edit-session/useEditSession.ts passes held input through the same handover.

Governs: `src/features/edit-session/create-edit-session.ts`

### Saves share the item queue

src/features/edit-session/create-edit-session.ts EditSessionOptions.queue serializes saves with other writes to the same item.

Governs: `src/features/edit-session/create-edit-session.ts`

### External content defers to newer unsaved edits

src/features/edit-session/create-edit-session.ts EditSession.externalContent ignores the session echo and adopts outside content only without a newer unsaved edit.

Governs: `src/features/edit-session/create-edit-session.ts`

### Post-disposal updates save at once

src/features/edit-session/create-edit-session.ts EditSession.dispose flushes and closes and content after disposal saves at once.

Governs: `src/features/edit-session/create-edit-session.ts`

### Stored mirrors the last known store value

src/features/edit-session/create-edit-session.ts createEditSession stored mirrors the last save result or adopted outside content for echo checks.

Governs: `src/features/edit-session/create-edit-session.ts`

### Edit counts guard saved marking

src/features/edit-session/create-edit-session.ts createEditSession counts edits so a save marks only edits present at its start as saved.

Governs: `src/features/edit-session/create-edit-session.ts`

### Queued saves read content at run time

src/features/edit-session/create-edit-session.ts createEditSession runSave reads content inside the queued task so queued saves carry the newest text.

Governs: `src/features/edit-session/create-edit-session.ts`

### Mid-save content waits for the stored result

src/features/edit-session/create-edit-session.ts createEditSession decidePendingIncoming waits for the stored result before judging mid-save content.

Governs: `src/features/edit-session/create-edit-session.ts`

### Held input counts as newest before adoption

src/features/edit-session/create-edit-session.ts createEditSession adoptIfOutside hands over held editor input before adopting incoming content so the held input counts as the newest text.

Governs: `src/features/edit-session/create-edit-session.ts`

### Newer edits win over incoming content

src/features/edit-session/create-edit-session.ts createEditSession adoptIfOutside keeps newer author edits and lets their pending save write over incoming content.

Governs: `src/features/edit-session/create-edit-session.ts`

### Disposed updates save without a timer

src/features/edit-session/create-edit-session.ts createEditSession update saves immediately after disposal instead of scheduling a timer.

Governs: `src/features/edit-session/create-edit-session.ts`

### Echoes clear while outside changes defer

src/features/edit-session/create-edit-session.ts createEditSession externalContent defers outside changes during a save and drops echoes of landed saves.

Governs: `src/features/edit-session/create-edit-session.ts`

### Queue identity stays stable

src/features/edit-session/useEditSession.ts UseEditSessionOptions.queue stays stable and shares write ordering for the item.

Governs: `src/features/edit-session/useEditSession.ts`

### Session ref is read at event time

src/features/edit-session/useEditSession.ts UseEditSessionResult.sessionRef points at the open Edit Session and callers read it at event time as it changes with sessionKey.

Governs: `src/features/edit-session/useEditSession.ts`

### Session ref survives cleanup for the unmount drain

src/features/edit-session/useEditSession.ts useEditSession sessionRef keeps pointing at the closed session so unmount input reaches that session.

Governs: `src/features/edit-session/useEditSession.ts`

### Closed sessions stay registered until saved

src/features/edit-session/useEditSession.ts useEditSession keeps a closed session registered until its text saves so the next flush retries a failed close save.

Governs: `src/features/edit-session/useEditSession.ts`
