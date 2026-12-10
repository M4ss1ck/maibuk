---
status: accepted
---

# Tutorial decisions

Decisions in the Tutorial (src/components/tutorial/ and its Settings section), on top of ADR 0009's Joyride and React Aria split. They were recovered from code comments under ADR 0045.

## Decisions

### The Settings Tutorial buttons stay enabled during a run and rely on requestTutorial to refuse a second request

TutorialSection in src/components/settings/TutorialSection.tsx never disables its start buttons while a Tutorial run is under way; requestTutorial refuses a second request instead. Disabling the controls would drop keyboard focus from the button that started the run.

Governs: `src/components/settings/TutorialSection.tsx`

### A Tutorial card claims focus itself on mount instead of waiting for React Aria's dialog autofocus

TutorialCard in src/components/tutorial/TutorialCard.tsx focuses its Next button (or the dialog) in an effect when it mounts, while FocusScope keeps Tab inside. React Aria focuses a new dialog only after every CSS transition on the page ends, measured at 300 to 500 ms between steps in Chromium, leaving focus on body meanwhile. Relying on React Aria's autofocus breaks walking through steps with Enter or Space.

Governs: `src/components/tutorial/TutorialCard.tsx`

### The Tutorial passes Joyride a 1 ms scroll duration under reduced motion, never 0

TutorialRunner in src/components/tutorial/TutorialRunner.tsx sets Joyride's scrollDuration to 1 when reduced motion is on. Joyride skips scrolling entirely at 0 ms, which left Settings targets below the fold. Changing it to 0 makes reduced-motion steps point at off-screen targets.

Governs: `src/components/tutorial/TutorialRunner.tsx`

### TutorialBoundary sets inert imperatively and restores it if anything clears it

TutorialBoundary in src/components/tutorial/TutorialRunner.tsx sets the inert attribute on the app from a layout effect rather than a JSX inert prop, and puts it back if it is removed while a run is active. React Aria sets and restores inert on content outside an open Modal; a Modal closing as a run starts (the Tutorial offer, the Command Palette) clears React's attribute, and React never writes it again. A JSX prop leaves the app interactive under the Tutorial.

Governs: `src/components/tutorial/TutorialRunner.tsx`
