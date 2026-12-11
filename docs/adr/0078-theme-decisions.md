---
status: accepted
---

# Theme decisions

Decisions in Theme (src/features/theme/), recovered from code comments under ADR 0045.

## Decisions

### The inline boot script paints the first frame in one guard loop and skips the snapshot for Embed.

bootTheme in src/features/theme/boot-theme-script.js runs inline in the head of index.html before the app loads and applies vars through one guard loop rather than per token code. The Embed route reads its theme from the ?theme query value and never paints the boot snapshot. Per token code bloats the preload script, and painting the snapshot on Embed overrides the theme that the Embed route owns.

Governs: `src/features/theme/boot-theme-script.js`

### The boot script swallows storage and DOM failures so the app still boots.

bootTheme in src/features/theme/boot-theme-script.js wraps storage and DOM access in a try block with an empty catch. Inlined into the head before the app loads, the script has no recovery path beyond leaving default classes and properties in place. Letting storage or DOM exceptions escape blocks the first paint and the app boot.

Governs: `src/features/theme/boot-theme-script.js`

### readVars mirrors the inline boot script vars rule.

readVars in src/features/theme/boot-theme.ts keeps only keys starting with -- and string values, matching the guard loop in boot-theme-script.js. writeBootTheme in the same file stores vars that the inlined script later applies in index.html. Diverging the two rules stores values that the first frame drops or omits values that the script expects.

Governs: `src/features/theme/boot-theme.ts`

### writeBootTheme records a best effort snapshot for the inline boot script.

writeBootTheme in src/features/theme/boot-theme.ts writes BOOT_THEME_KEY to localStorage so the inlined boot script in index.html reads it before the app loads. Storage access stays inside a try block because storage can deny writes or fill up. Propagating those failures breaks theme callers for a snapshot that only shortens the first paint.

Governs: `src/features/theme/boot-theme.ts`

### An off E-ink boot snapshot omits the eink key for legacy records.

writeBootTheme in src/features/theme/boot-theme.ts destructures eink out of the stored record when it is false. Records written before E-ink Mode carry no eink key, and bootTheme in boot-theme-script.js treats only eink === true as on. Writing eink false changes the record shape that older boot paths read.

Governs: `src/features/theme/boot-theme.ts`

### syncWindowBackground serializes window background reports through one queue.

syncWindowBackground in src/features/theme/window-background.ts chains setWindowBackground calls through the module queue promise. Serialization keeps a fast light to dark to light toggle in report order. Firing invokes without the queue lets an older report land last and persist the wrong background color.

Governs: `src/features/theme/window-background.ts`

### syncWindowBackground reports the resolved color to the desktop shell for the next hidden window.

syncWindowBackground in src/features/theme/window-background.ts reads --color-background, normalizes it, and sends it through setWindowBackground to the desktop shell, which keeps it for the hidden window on the next launch (#624). Deduplication through lastReported stops a re-render from writing the same color again. Reporting on every render rewrites shell state for no visible change, and skipping the report leaves the next launch with a stale first frame.

Governs: `src/features/theme/window-background.ts`

### Theme store tests mock matchMedia because jsdom reports no dark preference by default

In src/test/unit/features/theme/theme-store.test.ts, window.matchMedia is replaced before calling applyTheme from src/features/theme/store.ts. jsdom returns false for every query by default, so the system dark case needs the mock to report the dark preference. Without the mock, the dark system case runs as light and proves nothing about prefers-color-scheme.

Governs: `src/test/unit/features/theme/theme-store.test.ts`

### The root color-scheme follows the theme live so native scrollbars and controls match it

In e2e/specs/settings.spec.ts, the theme test asserts that html color-scheme switches with the chosen theme and with the OS preference, without a reload. Browsers draw scrollbars and native form controls from color-scheme, and applyTheme in src/features/theme/store.ts toggles the dark class while src/index.css sets color-scheme on :root and .dark, so a theme change that did not update it leaves white scrollbars in the dark theme (issue #671). Fixing the scheme at boot brings the mismatch back.

Governs: `e2e/specs/settings.spec.ts`, `src/features/theme/store.ts`, `src/index.css`
