---
status: accepted
---

# Plugin Commands can target the Plugin's own Plugin Item Kinds

Command targets and Item Menu entries only covered Maibuk's own items (Book, Chapter, Note, Canvas, Canvas node, selection). A Plugin that shows its own items, such as the rows of its page, had to build a second menu in its UI, and its Commands could not act on "the row with focus" from a Shortcut, the Command Palette, or a Voice Command. Decided in the #1463 grilling, part of #1443.

The rules:

- A Plugin declares `contributes.itemKinds: [{ id }]`. The host derives the kind's full id as `plugin.<pluginId>.<id>` (ADR 0022). A kind id may not equal one of the Plugin's page ids, because both become Shortcut Contexts. There is no `label`: Maibuk names no Shortcut Context in its UI today, so a label would show nowhere.
- A Command's `targets` names a Plugin Item Kind by its full id, beside the built-in kinds. Validation refuses a bare name that is not a built-in kind, another Plugin's kind, and a kind the manifest does not declare. Commands from other Plugins never target a Plugin's kinds; opening that up later would need its own decision and probably a Plugin Permission.
- Each Plugin Item Kind is also a Shortcut Context with the same full id, active while one of its Plugin Items has focus, the way `noteItem` is for Notes. A Command that lists it in `contexts` and `targets` has a Shortcut that works only then.
- Host-rendered UI marks a Plugin Item with an `itemKind` prop on `CollectionRow`; the row's `id` is the item id. Maibuk adds the Commands that target that kind to the row's Item Menu (⋯, long-press, right click), after the Plugin's own `menuItems`, and shows ⋯ even when `menuItems` is empty. A row with `isDisabled` offers no Plugin Commands and is never a target.
- The target the Command receives is `{ kind, id }` with the full kind id.
- The target is the focused Plugin Item, or the one that had focus right before the Command Palette or a Voice Command took it. Focus moving anywhere except into a dialog (the Command Palette is one), or the row no longer being rendered, clears it. Scoping this to "the Plugin's surface" would need a wrapper element around the renderer, and a `display: contents` wrapper broke fill Frames. A focused Plugin Item wins over every built-in target.
- A Plugin Item is live while the Plugin's current rendered UI still has a `CollectionRow` with that `itemKind` and `id`. The host checks this before the Command runs and again when the Plugin answers, like the Library re-check in ADR 0049.

## Considered Options

- A wrapper node (`<Item kind id>`) around any element: rejected for now. It would need its own ⋯ affordance, focus, long-press, and touch handling, all of which `CollectionRow` already ships. Other components can take the prop later.
- Asking the Plugin with a new broker request (`items.isLive`): rejected. The Plugin's rendered tree already is its answer, with no round trip or timeout, and a Plugin Item off screen cannot be the target anyway because the target comes from focus.
- No host liveness check: rejected. A row removed while the Item Menu was open would still run the Command, unlike every built-in target.
- Naming kinds by bare local id in `targets`: rejected. A Plugin's `book` would read as Maibuk's Book.
- One declaration shared with Canvas Reference sources (ADR 0041): rejected for now. It would change a shipped manifest key, and a Canvas Reference source and a Plugin Item Kind need not line up one to one.
- Only the Item Menu, no Palette or Shortcut target: rejected. Maibuk is keyboard-first, and built-in item Commands work from all three.

## Consequences

- No new Plugin Permission: a Plugin only targets what it shows itself.
- The target resolver gains a fourth source of context, the Plugin surface's focused row, ranked first.
- A Built-in Plugin adopting Plugin Item Kinds (Maps, Reader) is follow-up work; the `fixture-everything` test Plugin proves the path first.
