# Design and Styling

Read this before UI, styling, or layout work: a new screen, a component's markup or classes, `src/index.css`, or a design token. The keyboard, touch, and screenshot requirements for the same work are in `CODING_STANDARDS.md`, "Keyboard and accessibility".

## Design context

### Users

Indie book authors — power users who value minimalism and craft. They come to Maibuk in **creative flow** mode: they want to disappear into their writing, not manage a project. The interface should remove friction, stay out of the way during writing, and feel satisfying during the moments they do interact with it (organizing chapters, exporting, designing covers). These are people who chose a dedicated writing tool over Google Docs — they care about the experience.

### Brand personality

**Bold · Creative · Modern**

Maibuk is confident, not timid. It has opinions about how writing software should feel. It's modern without being trendy — no chasing aesthetic fads. It's creative in the sense that it respects the creative process: it knows when to be invisible (writing) and when to delight (interactions, transitions, feedback). It never feels corporate, generic, or template-driven.

### Aesthetic direction

- **Warm, grounded palette**: Stone-based neutrals (`stone-50` → `stone-950`) with user-customizable primary accent. The warmth is intentional — it avoids the cold, clinical feel of pure grays. Keep it.
- **Editorial confidence**: Typography-driven hierarchy, generous whitespace during writing, tight purposeful density in toolbars and sidebars. Think magazine editorial layout sensibility applied to a tool.
- **Own identity**: Maibuk should never look like "a React template" or "another Electron app." Every design decision should feel intentional. If a user showed the interface to someone, they should recognize it as _Maibuk_, not "some writing app."
- **No anti-references needed** — the directive is simply: never be generic.
- **Theme**: Light and dark modes via CSS variable swap (`.dark` class). No `dark:` Tailwind prefixes. The warm stone palette already provides good differentiation between themes.

### Design principles

1. **Flow first** — The writing experience is sacred. The editor should feel like a blank page with superpowers hidden beneath the surface. Progressive disclosure: simple by default, powerful on demand.
2. **Intentional density** — Toolbars, sidebars, and settings can be dense, but every element must earn its space. No decorative padding, no filler icons, no redundant labels. Tight where it should be tight, spacious where it should be spacious.
3. **Confident restraint** — Bold doesn't mean loud. The interface should feel decisive — clear hierarchy, strong primary actions, no ambiguity about what to do next. But it achieves this through restraint: fewer elements with more purpose, not more elements with less.
4. **Tangible feedback** — Every interaction should feel responsive and real. Save status, sync state, export progress, drag-and-drop reordering — these moments are where trust is built. Invest in making them feel right.
5. **Never generic** — Before adding any UI element, ask: "Would this look the same in a generic template?" If yes, reconsider. Maibuk's identity comes from the accumulation of small, intentional choices — a distinctive empty state, a satisfying hover effect, a well-crafted transition.

## Styling conventions

### Tailwind CSS 4 with semantic tokens

All styling uses Tailwind utility classes inline. There are **no separate CSS files per component**.

Design tokens are defined as CSS custom properties in `src/index.css` under `@theme`:

| Token                 | Light     | Dark      | Usage                        |
| --------------------- | --------- | --------- | ---------------------------- |
| `--color-primary`     | `#2563eb` | `#2563eb` | `bg-primary`; the default accent, and white text on it clears 4.5:1 |
| `--color-primary-foreground` | `#ffffff` | `#ffffff` | `text-primary-foreground` on any `bg-primary` fill (derived from the accent at runtime; never `text-white`) |
| `--color-primary-text` | the accent | the accent, lightened | Backs `text-primary`, `ring-primary`, and `outline-primary`; use it instead of `--color-primary` for CSS text. `MaibukLogo` takes `text-logo`, the accent itself |
| `--color-destructive-text` | `#dc2626` | `#f87171` | Backs `text-destructive` |
| `--color-background`  | `#fafaf9` | `#1c1917` | `bg-background`              |
| `--color-foreground`  | `#1c1917` | `#fafaf9` | `text-foreground`            |
| `--color-muted`       | `#7a6f63` | `#44403c` | `bg-muted`                   |
| `--color-border`      | `#e7e5e4` | `#292524` | `border-border`              |
| `--color-card`        | `#ffffff` | `#292524` | `bg-card`                    |
| `--color-destructive` | `#dc2626` | `#dc2626` | `bg-destructive` under `text-white` |
| `--color-success`     | `#22c55e` | `#4ade80` | `text-success`               |
| `--color-chart-1`     | `#2563eb` | `#60a5fa` | Resource Usage storage: App; Chart series 1 |
| `--color-chart-2`     | `#16a34a` | `#4ade80` | Resource Usage storage: Data; Chart series 2 |
| `--color-chart-3`     | `#d97706` | `#fbbf24` | Resource Usage storage: Backups; Chart series 3 |
| `--color-chart-4`     | `#7c3aed` | `#a78bfa` | Resource Usage storage: Plugins; Chart series 4 |
| `--color-chart-5`     | `#db2777` | `#f472b6` | Chart series 5 |
| `--color-chart-6`     | `#0891b2` | `#22d3ee` | Chart series 6 |

### Rules

- **Always use semantic tokens** (`bg-primary`, `text-foreground`, `border-border`) — never raw color values in components
- **Dark mode** is handled by toggling the `.dark` class on `<html>`, which swaps CSS variable values. No `dark:` prefixes needed in components
- **Both themes share token equalities**: two `--color-*` tokens that are equal in one theme must be equal in the other, and two that differ must differ, or the themes draw different UI (dark `border` once equalled `card`, so cards lost their outline). Dark `border` stays subtle, close to the background: `#36312d`, between `background` and `card` in lightness. `primary*` is exempt because the accent color rewrites it, and `destructive-text` is exempt because text needs a lighter red than a fill does in dark
- **Spacing**: Use Tailwind spacing scale (`gap-2`, `px-4`, `py-2`). Custom spacing tokens: `--spacing-sidebar: 280px`, `--spacing-editor-max: 720px`
- **Typography**: Three font families defined — `font-sans` (Inter), `font-serif` (Literata), `font-mono`
- **Button variants**: `primary`, `secondary`, `ghost`, `destructive` — use the existing `Button` component, don't create ad-hoc button styles
- **Border radius**: Consistently `rounded-lg` across the codebase
- **Clickable cards show the pointer**: put `cursor-pointer` on the card's `GridListItem`. A `<button>` inside the card does not inherit it (the browser sets `cursor: default` on buttons), so a button that opens the card also needs `cursor-pointer`, and an `<input>` inside needs `cursor-text`. See `src/components/canvas/CanvasCard.tsx`
- **Update download bars**: a `<progress>` for an Update takes `progress-update` (`src/index.css`): the New chip's amber, a fill that clears 3:1 in both themes, and a moving band when the size is unknown, which `appearance: none` would otherwise leave blank in WebKit
- **Resource Usage bars**: CPU and RAM horizontal bars use `bg-primary` with a `bg-muted` track and a subtle motion-safe width transition. The Storage composition bar uses `bg-chart-1` to `bg-chart-4` in App, Data, Backups, Plugins order, with 2px gaps and a 2px minimum width for nonzero segments. E-ink mode adds monochrome patterns through `.eink [data-resource-segment="..."]` so color never carries meaning alone, and the always-visible legend names each segment
- **Scrollbars follow the theme by themselves**: `src/index.css` sets `color-scheme` on `:root` and `.dark` and styles every scroll container's scrollbar globally, so a new scroll box needs no class. Do not set `scrollbar-color` or `scrollbar-width` on a box: Chromium then drops the `::-webkit-scrollbar` styling and draws its default bar
- **Panel layout responds to its container, not the viewport**: content sits beside a resizable sidebar, so a viewport breakpoint (`md:`) does not describe the space a panel actually has. Mark the wrapper `@container` and use container variants (`@md:`, `@3xl:`) for anything laid out inside the main content area — see the notes filter panel in `src/pages/NotesGallery.tsx`. Viewport breakpoints stay correct for the outermost page shell. Exception: the Book editor's `<main>` is not a container, because the Chapter pane drag resizes it every frame and a size container there misses the WebKit frame budget (`CODING_STANDARDS.md`, "Known footguns", "Resizing a pane beside the editor")
- **Touch compatibility**: No hover-only controls (`CODING_STANDARDS.md`, "Keyboard and accessibility", item 7). Use `pointer-coarse:` for touch-only visibility and larger touch targets, never a viewport breakpoint; desktop hover affordances stay as they are
- **Keyboard compatibility**: Any UI feature with interactive controls must meet "Keyboard and accessibility" and its test gate in `CODING_STANDARDS.md` — this is a definition-of-done item, not a styling preference

## Frame theme tokens

A `Frame` is a Plugin's own sandboxed document (ADR 0021, the second UI path).
It has an opaque origin, so the app's `:root` variables do not reach it. The
host resolves them and the shim writes them onto the Frame's `<html>` as the
public `--maibuk-*` properties below (the table is
`SANDBOX_THEME_TOKENS` in `src/lib/sandbox/theme-tokens.ts`). The host
sends them on `frame-load` and re-sends changes as a `frame-theme` message, so a
Frame that uses these properties follows a light/dark flip, an accent change,
and a font change live.

**These public names are a Plugin-facing contract.** They are stable and
independent of the internal variables that back them: an internal variable may be
renamed or reorganized, but a public name only changes if the contract itself
changes. Status, table, update, and preview variables are app internals and are
not part of the contract.

| Public name                        | Meaning                                             |
| ---------------------------------- | --------------------------------------------------- |
| `--maibuk-color-primary`           | Primary accent (the user's chosen color)            |
| `--maibuk-color-primary-hover`     | Primary accent on hover                             |
| `--maibuk-color-primary-foreground`| Text/icon color on a primary fill                   |
| `--maibuk-color-primary-text`      | The accent as text or an icon, readable in both themes |
| `--maibuk-color-secondary`         | Secondary accent                                    |
| `--maibuk-color-background`        | Page background                                     |
| `--maibuk-color-foreground`        | Default text color                                  |
| `--maibuk-color-muted`             | Muted surface (code blocks, subtle fills)           |
| `--maibuk-color-muted-foreground`  | Muted/secondary text                                |
| `--maibuk-color-border`            | Borders and dividers                                |
| `--maibuk-color-card`              | Card/panel surface                                  |
| `--maibuk-color-card-foreground`   | Text on a card surface                              |
| `--maibuk-color-destructive`       | Destructive action / error accent                   |
| `--maibuk-color-destructive-hover` | Destructive accent on hover                         |
| `--maibuk-color-destructive-text`  | Error text, readable in both themes                 |
| `--maibuk-color-success`           | Success accent                                      |
| `--maibuk-color-info-bg`           | Info banner background                              |
| `--maibuk-color-info-text`         | Info banner text                                    |
| `--maibuk-color-warning-bg`        | Warning banner background                           |
| `--maibuk-color-warning-text`      | Warning banner text                                 |
| `--maibuk-color-error-bg`          | Error banner background                             |
| `--maibuk-color-error-text`        | Error banner text                                   |
| `--maibuk-color-success-bg`        | Success banner background                           |
| `--maibuk-color-success-text`      | Success banner text                                 |
| `--maibuk-color-scheme`            | Resolved scheme: `"light"` or `"dark"`              |
| `--maibuk-motion`                  | `"reduce"` or `"no-preference"`, from `data-motion` |
| `--maibuk-font-sans`               | Sans-serif family stack (UI)                        |
| `--maibuk-font-serif`              | Serif family stack (editor)                         |
| `--maibuk-font-mono`               | Monospace family stack                              |
| `--maibuk-font-size`               | The user's chosen body font size                    |
| `--maibuk-spacing-editor-max`      | Editor column max width (a real design measure)     |

Every Frame sets `:root { color-scheme: var(--maibuk-color-scheme, light dark); }`
itself; the shim does not, so a Plugin's own choice is never overridden (#674).
A Frame whose scheme differs from the host's gets an opaque backdrop in its own
scheme and light native controls (`docs/plugins/frame-ui.md`, "Theme tokens").


## CSS decisions recovered from src/index.css comments

These rules were recovered from `src/index.css` comments under ADR 0045. Token documentation belongs here, not in an ADR.

### Tailwind scans only src for classes.

In src/index.css the Tailwind import scopes class scanning to src. Scanning the whole repo makes every edit under e2e or docs rebuild the stylesheet in dev and leaks Markdown only theme tokens into the build. Narrowing the source undoes both effects.

Governs: `src/index.css`

### Motion variants follow the root data-motion attribute.

In src/index.css the motion-reduce and motion-safe custom variants key off the root data-motion attribute from src/lib/motion.ts instead of the media query. Every motion utility therefore follows the same app switch as the reduced motion reset. Replacing the attribute with the media query desynchronizes utilities from the reset.

Governs: `src/index.css`

### The update background token stays opaque in light mode.

In src/index.css --color-update-bg stays opaque because the New chip sits over the Settings wordmark. A translucent value lets the wordmark show through the chip. The dark token carries the matching opacity rule.

Governs: `src/index.css`

### The light color-scheme rule precedes the dark rules.

In src/index.css the :root color-scheme rule comes before .dark because both carry one class of specificity. Browsers draw native scrollbars, form controls, date pickers, and select popups from color-scheme rather than app tokens. Moving the rule after .dark lets the dark scheme win in light mode.

Governs: `src/index.css`

### Firefox scrollbar rules stay behind the webkit absence check.

In src/index.css the scrollbar-width and scrollbar-color rules sit inside @supports not selector(::-webkit-scrollbar). Chromium accepts those properties too and then draws arrow buttons and ignores the rounded thumb below. Removing the guard breaks the Chromium thumb in engines that support the webkit pseudo elements.

Governs: `src/index.css`

### The webkit scrollbar corner stays transparent.

In src/index.css ::-webkit-scrollbar-corner sets a transparent background where vertical and horizontal scrollbars meet. The engine otherwise paints the corner white. Removing the rule reintroduces a white square in dark themes.

Governs: `src/index.css`

### Paragraph spacing derives from the line height variable.

In src/index.css .editor-content sets --line-height and derives paragraph and list spacing below from it. Blocks that set their own line height set the variable too. Inlining the spacing or dropping the variable breaks the shared spacing formula.

Governs: `src/index.css`

### Canvas nodes mirror editor table styling within a bounded scope.

In src/index.css the canvas node rules mirror table cell borders and headers because the editor versions scope to .editor-content. Tables, images, footnotes, and scene breaks otherwise share main editor styling through global rules. These selectors never touch resize controls, connection handles, portals, or dialogs, and widening them breaks those controls.

Governs: `src/index.css`

### Dragging a connection reveals every node handle.

In src/index.css .canvas-connecting forces handle opacity to one while a connection drags. Handles are otherwise hover only and text nodes have no border hinting where a connection attaches. Hiding handles during the drag hides the available targets.

Governs: `src/index.css`

### Selected connections keep their color and show a halo.

In src/index.css a selected Connection keeps its own stroke color and reads as a halo through drop-shadow filters. Changing the stroke instead lets a picked color override the selection signal. The halo preserves the author color while showing selection.

Governs: `src/index.css`

### Uncolored selected connections keep the theme line color.

In src/index.css --xy-edge-stroke-selected resolves to the default theme line color for uncolored Connections. The drop-shadow halo on the selected edge path carries the selection signal. Setting the selected stroke to the primary color conflates uncolored lines with the accent color.

Governs: `src/index.css`

### Paragraph margin scales with line height.

In src/index.css paragraph and nested list margins use (var(--line-height) - 1) * 4/3 em. The formula yields exactly 1em at the default 1.75 and 0 at line height 1, so Enter at line height 1 spaces like Shift+Enter lines. A fixed margin breaks spacing at other line heights.

Governs: `src/index.css`

### List items keep line height one and pass the real value inward.

In src/index.css .editor-content li keeps line-height 1 while its p, ul, ol, and div children take var(--line-height). The li marker sits on the first line at the li line height, so a shorter paragraph value would prop the marker open. Setting the real value on the li misaligns the marker.

Governs: `src/index.css`

### The task list menu button reserves space on the first row.

In src/index.css the outermost Task List positions its Item Menu at the right end of the first row with padding reserved on the first child. The reservation keeps the button from covering text. Removing the padding lets the menu overlap the first row content.

Governs: `src/index.css`

### The task checkbox uses an optical vertical offset.

In src/index.css the task list label uses position relative with a -0.3em top offset. The nudge aligns the checkbox with the visual center of the text rather than its baseline. Removing the offset misaligns the checkbox against the rendered text.

Governs: `src/index.css`

### The dictation partial keeps text contrast in both themes.

In src/index.css .dictation-partial uses the muted foreground color at italic style for the in-progress spoken line. The chosen color keeps the partial legible as text at WCAG 4.5:1 in both light and dark themes. A lighter muted value drops the spoken line below text contrast.

Governs: `src/index.css`

### Plugin highlights stack underlines without entering the document.

In src/index.css each plugin-highlight kind carries its own underline shape, color, and offset as view only decorations outside the document. Distinct offsets let overlapping Plugins stack underlines instead of drawing over each other, so every highlight stays discoverable. Sharing one offset hides all but the top highlight.

Governs: `src/index.css`

### Table row hover uses a partial border tint.

In src/index.css tr:hover td fills with 40 percent of --color-table-border through color-mix. A full strength fill hides the cell borders the hover tints. Raising the mix to full strength erases the grid under the pointer.

Governs: `src/index.css`

### Empty image captions collapse until interaction.

In src/index.css an empty image caption collapses to zero height when the figure is neither hovered, selected, nor focus within. The collapse stops a captionless picture from reserving blank space, while hover, focus, or selection reveals the add a caption affordance. Always showing the row reserves blank space under every captionless image.

Governs: `src/index.css`

### Unresized pictures draw at natural width under the page cap.

In src/index.css .natural-width sizes the figure to fit-content capped at 100 percent and resets the img width to auto. A picture never resized therefore draws at its own width, and its caption wraps to the picture instead of widening the figure. The default full width image breaks that sizing.

Governs: `src/index.css`

### Small picture captions wrap between words only.

In src/index.css the natural width caption sets overflow-wrap and word-break to normal with inline size containment. Under a small picture the caption therefore wraps between words and never inside one, unlike the anywhere wrapping of editor body text. Restoring anywhere breaks words mid caption.

Governs: `src/index.css`

### The image toolbar keeps its natural width.

In src/index.css .image-floating-toolbar sets width to max-content. A small picture figure is narrower than its toolbar, so a constrained width wraps or clips the toolbar buttons. Removing max-content squeezes the toolbar to the figure width.

Governs: `src/index.css`

### Link previews render inert editor styled text.

In src/index.css .link-preview-snippet renders the target opening text in editor typography at card size with a bottom fade mask when truncated. Links inside the preview look like Links through .link-preview-link styling but cannot be followed. Making preview links followable or dropping the fade changes the preview contract.

Governs: `src/index.css`

### The footnote section clears floating dictation controls.

In src/index.css .footnote-section reserves 4.5rem bottom padding. The reserve lets the last footnote entry scroll above the floating Dictation controls at the bottom right. Removing the padding hides the last entry behind the controls.

Governs: `src/index.css`

### Focused footnotes scroll clear of dictation controls.

In src/index.css .footnote-item sets scroll-margin-bottom to 4.5rem. A focused entry therefore scrolls clear of the floating Dictation controls instead of landing behind them. Removing the margin hides the focused entry during keyboard navigation.

Governs: `src/index.css`

### Reduced motion keeps end events firing under the attribute reset.

In src/index.css the data-motion reduce reset from src/lib/motion.ts uses 0.01ms durations rather than none. Animation and transition end events therefore still fire for waiting code, and forwards entrances end visible. Switching to none strands listeners and hides forwards entrances.

Governs: `src/index.css`

### Reduced motion keeps a still indeterminate progress band.

In src/index.css the reduced motion progress-update indeterminate state disables the sweep animation and centers the band. A still band in the middle still communicates working with unknown size. Removing the band leaves the indeterminate bar blank under reduced motion.

Governs: `src/index.css`

### The tutorial floater drops the doubled Joyride shadow.

In src/index.css the tutorial portal floater clears filter with !important. The Tutorial card draws its own shadow and the inline Joyride drop-shadow doubles it. Leaving the inline filter in place renders a doubled shadow around the card.

Governs: `src/index.css`

### Kept selections stay painted while focus sits in the toolbar.

In src/index.css .selection-kept paints the toolbar acted range with a tint plus an inset underline. The browser stops painting ::selection once focus leaves the editor text for the selection toolbar. The underline carries the 3:1 non-text contrast while the tint stays a hint, so dropping the decoration loses the range and its contrast.

Governs: `src/index.css`

### E-ink rules follow dark rules at equal specificity.

In src/index.css every .eink rule sits after its .dark source because ThemeProvider toggles class eink on html beside dark. Non-token rules use the polarity tokens where background is paper and foreground is ink, so they invert with .eink.dark. Moving eink rules before dark lets dark tokens win at equal specificity.

Governs: `src/index.css`

### E-ink editor surfaces change only token driven defaults.

In src/index.css the .eink editor overrides restyle uncolored highlights, code blocks, and diffs through tokens. Author colored marks keep their inline style and therefore keep their colors on e-ink. Forcing colors over inline author marks recolors content the author chose.

Governs: `src/index.css`

### E-ink removes shadows and backdrop blur globally.

In src/index.css .eink forces box-shadow, text-shadow, and backdrop-filter to none with !important against Tailwind utilities. Every shadow and backdrop blur reads as a gray smear on e-ink paper. Keeping utility shadows grays the flat paper surface.

Governs: `src/index.css`

### E-ink pins overlay scrims to paper.

In src/index.css .eink pins bg-black, bg-background, and bg-card alpha utilities to the paper background with !important. Alpha washes turn into gray haze on e-ink screens. Leaving the translucent utilities lets overlays smear across the page.

Governs: `src/index.css`

### E-ink muted fills keep an ink edge.

In src/index.css .bg-muted gains a 1px foreground outline under .eink. Muted fills equal the paper background in the e-ink palette, so the outline keeps their edge visible. Removing the outline merges muted regions into the page.

Governs: `src/index.css`

### E-ink switch and toggle state gains ink edges.

In src/index.css .eink .switch-thumb gains a foreground border and pressed toggles gain a foreground outline. State drawn by a white thumb or a shadow alone vanishes on e-ink paper. Without the ink edges the switch position and pressed state have no visible signal.

Governs: `src/index.css`

### E-ink forces the Joyride overlay and spotlight back.

In src/index.css .eink clears the Joyride overlay background and blend mode and restyles the spotlight with !important against inline styles. The scrim and blend mode otherwise hide the Tutorial target on e-ink. Leaving the inline values hides the element the Tutorial points at.

Governs: `src/index.css`

### E-ink carries state with borders instead of color.

In src/index.css .eink destructive, status, and banner utilities swap fills for foreground borders with weight changes. Meaning without color requires borders to carry destructive, status, and banner state on the grayscale palette. Color only fills vanish into the paper tokens.

Governs: `src/index.css`
