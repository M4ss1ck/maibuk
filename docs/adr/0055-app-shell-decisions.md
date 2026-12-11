---
status: accepted
---

# App shell decisions

Decisions in the app frame around every screen: Layout, the routes outside it, and startup routing in src/components/. They were recovered from code comments under ADR 0045.

## Decisions

### FullPageScreen pads routes outside Layout with the safe-area insets, and its pages size their root with h-full

src/components/FullPageScreen.tsx (FullPageScreen) wraps every route rendered outside Layout in an h-dvh box padded with the env(safe-area-inset-*) values, because nothing else reserves the device's safe areas for those pages and their bars would sit under the Android status and navigation bars, untappable. The insets are 0 on desktop and web. Pages inside it size their root with h-full, never h-dvh: the wrapper is already viewport-tall, and h-dvh pushes the page's bottom bar back under the navigation bar.

Governs: `src/components/FullPageScreen.tsx`

### The sidebar's scrolling destinations section pads around its rows and cancels the padding with negative margins so focus rings are not clipped

In src/components/Layout.tsx, the destinations ListBoxSection is an overflow-y-auto scroll box, which clips at its padding box, so a row's 2px outline at 2px offset would be cut off at the first row's top, the last row's bottom, and every row's sides. The section adds padding to give the ring room, negative top and left margins to keep the rows in place, and scroll padding so scrollIntoView never lands a row flush with the clip edge. Removing the padding or the margins clips keyboard focus rings or shifts the sidebar rows.

Governs: `src/components/Layout.tsx`

### StartupRedirect opens its gate in a transition after navigate()

src/components/StartupRedirect.tsx restores the last path with navigate() and then sets its checked gate inside startTransition. React Router updates its location in a transition, so an urgent state update would render the gated children at / first and briefly mount the Library screen before the restored route.

Governs: `src/components/StartupRedirect.tsx`

### Only src/lib/motion.ts names the OS reduced-motion media query

REDUCED_MOTION_QUERY in src/lib/motion.ts is the only JS naming of the OS reduced-motion media query, and prefersReducedMotion in the same file reads the root data-motion attribute. ThemeProvider in src/components/ThemeProvider.tsx sets that attribute from the OS query and author settings, so a direct media query elsewhere bypasses the encoded author choice. The guard test in src/test/unit/lib/motion-readers.test.ts keeps every other JS reader on the attribute.

Governs: `src/lib/motion.ts`
