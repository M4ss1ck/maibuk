---
status: accepted
---

# Presentations share the Cover's design core and do not sync

A Slide is the scene a Cover is (ADR 0044: an SVG stage drawn from JSON) plus Speaker Notes, a transition, and Builds. The scene model, renderer, editor, stage, and panels moved to src/features/design/ and src/components/design/, used by both, with no copies. A Label gained an optional `list` field; Covers never set it, so stored Covers are unchanged.

A Presentation is not a Synced Item, for the reason ADR 0007 gives for Versions: its images make it too heavy to move as a whole document, and no part of it merges. It is in Backup and Restore. A link or Canvas Reference to a Presentation that another device does not hold shows as missing, and is kept as written (ADR 0041, ADR 0075).

## Considered Options

- Store pictures inside the Presentation document, as a Cover does: rejected. Autosave would rewrite every picture on every keystroke of Speaker Notes. They live in `presentation_images`, referenced by id.
- A theme that layers reference by role: rejected. It would change the shared layer model and the Cover's JSON. Switching a Presentation Theme instead rewrites the values that still equal the old theme's, so what the author changed is kept. Every theme therefore keeps its fonts and its colors distinct from each other.
- Speaker View reading the Library in its own window: rejected. The web Library opens in one tab. The audience window sends the document and position to it.

## Consequences

- An author who picks exactly a theme's color by hand has it restyled on the next theme switch.
- Versions and Checkpoints do not cover Presentations; undo lasts for the editing session.

Governs: `src/features/presentations/`, `src/features/design/`
