---
status: accepted
---

# Tutorial decisions

Decisions in the Tutorial (src/components/tutorial/, its Settings section, and src/features/tutorial/), on top of ADR 0009's Joyride and React Aria split. They were recovered from code comments under ADR 0045.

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

### The tutorial controller owns Library and device state while the runner owns screens and focus.

src/features/tutorial/controller.ts requestTutorial, enterRequestedTutorial, and exitTutorial touch the Library and device local tutorial state. The runner component drives screens and focus only. Moving Library switches into the runner lets screen code reach the author Library outside the Tutorial Library switch.

Governs: `src/features/tutorial/controller.ts`

### requestTutorial claims the run before any screen change records a position.

requestTutorial in src/features/tutorial/controller.ts calls setTutorialRunInProgress(true) before beginRun and before enterRequestedTutorial changes screens. isTutorialRunInProgress in library-switch.ts covers the screen changes around the switch, so Reading Position tracking ignores Tutorial destinations. Claiming the run after screen changes records Tutorial screens as the author position.

Governs: `src/features/tutorial/controller.ts`

### exitTutorial returns the start route and leaves release to the caller.

exitTutorial in src/features/tutorial/controller.ts switches back through exitTutorialLibrary and resolves with run.returnTo while the run still suppresses location tracking. The caller shows that route and then calls releaseTutorialRun. Releasing the run inside exitTutorial breaks the caller sequence that shows the start route before reporting the author back.

Governs: `src/features/tutorial/controller.ts`

### isTutorialRunInProgress covers a run from request until the author returns.

isTutorialRunInProgress in src/features/tutorial/library-switch.ts returns true for runInProgress or an active tutorialDatabase. setTutorialRunInProgress(true) runs at request time in controller.ts and releaseTutorialRun clears it after the author returns. Narrowing the flag to the active database only records Tutorial screen changes around the switch as the author Reading Position.

Governs: `src/features/tutorial/library-switch.ts`

### trackAuthorLibraryWork keeps pre-switch author work out of the Tutorial Library.

trackAuthorLibraryWork in src/features/tutorial/library-switch.ts registers fire and forget promises such as an editor close Checkpoint, and settleAuthorLibraryWork in the same file awaits them during a switch. Waiting keeps work that starts in one Library from finishing in the other. Skipping the wait lets a close Checkpoint land in whichever Library is active when it completes.

Governs: `src/features/tutorial/library-switch.ts`

### Sample note content uses updateNoteRow so Links indexing runs.

applySampleNote in src/features/tutorial/sample-library.ts creates the note with empty content, then sends content through updateNoteRow in the editing path. The editing path indexes Links and derives Backlinks for the sample notes. Putting content only in the initial snapshot leaves the Research note link without its Backlink.

Governs: `src/features/tutorial/sample-library.ts`

### Tutorial steps target data-tutorial elements and never labels or classes.

TUTORIAL_SECTIONS in src/features/tutorial/sections.ts defines look only steps that point at elements carrying a data-tutorial attribute with the step id. Labels and classes stay out of the targeting rule because copy and styling change independently. Targeting text or classes breaks steps whenever UI copy or styling changes.

Governs: `src/features/tutorial/sections.ts`

### TUTORIAL_OUT_OF_SCOPE_TERMS accounts for glossary terms outside the steps.

TUTORIAL_OUT_OF_SCOPE_TERMS in src/features/tutorial/sections.ts records a reason for every GLOSSARY.md term that no step teaches. Step term lists plus this record account for the full glossary. A new glossary term in neither place fails the coverage gate.

Governs: `src/features/tutorial/sections.ts`

### A closed Tutorial run keeps lastSection so the next launch offers Continue.

endRun in src/features/tutorial/store.ts clears lastSection for finished and skipped runs and leaves it intact for closed. setPosition in the same file records lastSection during a whole run, and decideTutorialOffer in controller.ts offers continue from that section. Clearing lastSection on closed removes the resume offer after the app closes mid run.

Governs: `src/features/tutorial/store.ts`

### LIBRARY_VIEWS covers every Library-row cache

LIBRARY_VIEWS in src/features/tutorial/tutorial-library.ts lists every store that caches Library rows and reloads it on a switch; a caching store absent from LIBRARY_VIEWS shows rows from the inactive Library while the other Library is active, and metrics views read on mount and cache nothing between screens.

Governs: `src/features/tutorial/tutorial-library.ts`

### EnterTutorialLibraryOptions text mirrors localized sample keys

text in src/features/tutorial/tutorial-library.ts EnterTutorialLibraryOptions reads tutorial.sample.* keys in the author language.

Governs: `src/features/tutorial/tutorial-library.ts`

### enterTutorialLibrary rejects on Flush failure without switching

enterTutorialLibrary in src/features/tutorial/tutorial-library.ts switches to a fresh in-memory Library seeded from localized sample content and rejects with the Flush error while changing nothing when an open editor cannot save.

Governs: `src/features/tutorial/tutorial-library.ts`

### Memory database loads only for Tutorial entry

enterTutorialLibrary in src/features/tutorial/tutorial-library.ts dynamically imports createMemoryDatabase only during Tutorial entry; the desktop Library never loads sqlite-wasm through that path.

Governs: `src/features/tutorial/tutorial-library.ts`

### Second settle closes the Tutorial entry window

enterTutorialLibrary in src/features/tutorial/tutorial-library.ts settles author library work a second time with nothing awaited before the synchronous activateTutorialDatabase call; Plugin calls arrive as MessagePort macrotasks, so none is accepted between that settle and activation and no handler wakes against the sample Library.

Governs: `src/features/tutorial/tutorial-library.ts`

### Tutorial activation suspends author Library work

enterTutorialLibrary in src/features/tutorial/tutorial-library.ts emits available false with reason tutorial on activation; consumers suspend Library work while the Tutorial Library is active.

Governs: `src/features/tutorial/tutorial-library.ts`

### Failed Tutorial entry exits before rethrow

enterTutorialLibrary in src/features/tutorial/tutorial-library.ts calls exitTutorialLibrary when reloadLibraryViews fails; a half-entered Tutorial Library must not outlive a failed start because the caller drops the run and the author would otherwise write into memory.

Governs: `src/features/tutorial/tutorial-library.ts`

### Exit announces availability only after deactivation

exitTutorialLibrary in src/features/tutorial/tutorial-library.ts sets its deactivated flag after deactivateTutorialDatabase returns and emits available true in finally only when that flag holds, even when the switch task throws after deactivation.

Governs: `src/features/tutorial/tutorial-library.ts`

### Exit swallows sample Flush failures

exitTutorialLibrary in src/features/tutorial/tutorial-library.ts catches flushPendingEdits failures on exit; sample editors hold no author content and the failed save concerns only content that exit drops.

Governs: `src/features/tutorial/tutorial-library.ts`

### TutorialIllustrationId replaces image assets with token drawings

TutorialIllustrationId in src/features/tutorial/types.ts names a drawing TutorialCard renders from app tokens and i18n; the drawing follows theme and locale and replaces an image asset.

Governs: `src/features/tutorial/types.ts`

### TutorialOrigin decides ending focus

TutorialOrigin in src/features/tutorial/types.ts records where a Tutorial run came from and decides where focus lands when the run ends.

Governs: `src/features/tutorial/types.ts`

### Skip exit reason covers three dismiss actions

TutorialExitReason in src/features/tutorial/types.ts maps the Skip button, Escape, and the Android back button to skipped.

Governs: `src/features/tutorial/types.ts`

### TutorialStep id mirrors its data-tutorial anchor

id in src/features/tutorial/types.ts TutorialStep holds the section.step value and mirrors the data-tutorial anchor value it points at.

Governs: `src/features/tutorial/types.ts`

### TutorialStep route defaults to its section route

route in src/features/tutorial/types.ts TutorialStep names the screen for a step and defaults to its section route when absent.

Governs: `src/features/tutorial/types.ts`

### TutorialStep image sits above step text as an app asset

image in src/features/tutorial/types.ts TutorialStep optionally holds an app asset URL shown above the step text with localized alt text.

Governs: `src/features/tutorial/types.ts`

### TutorialStep terms mirror Glossary terms for the coverage gate

terms in src/features/tutorial/types.ts TutorialStep lists Glossary terms the step teaches and the coverage gate reads.

Governs: `src/features/tutorial/types.ts`

### TutorialProgress stays device-local under its storage key

TutorialProgress in src/features/tutorial/types.ts is device-local state persisted as maibuk-tutorial and stays out of sync and backups.

Governs: `src/features/tutorial/types.ts`

### TutorialProgress dismissedAt records the first dismiss

dismissedAt in src/features/tutorial/types.ts TutorialProgress holds Unix ms for the first dismiss through Skip, Escape, the back button, or Not now.

Governs: `src/features/tutorial/types.ts`

### TutorialProgress completedAt records a finished run time

completedAt in src/features/tutorial/types.ts TutorialProgress holds Unix ms when a full Tutorial run finishes.

Governs: `src/features/tutorial/types.ts`

### TutorialProgress position resumes the last run

lastSection in src/features/tutorial/types.ts TutorialProgress, with lastStep, holds where the last run stood for Continue the Tutorial and stays null when a run ends.

Governs: `src/features/tutorial/types.ts`

### TutorialProgress skippedAt retains the skip position for tracing

skippedAt in src/features/tutorial/types.ts TutorialProgress holds where the author skipped for the Tutorial outcome trace.

Governs: `src/features/tutorial/types.ts`

### The Tutorial walk waits for the card's visible step to change before it advances

In e2e/specs/tutorial.spec.ts, walkTutorial polls the card's inner text until it differs from the step just left. Consecutive Tutorial cards can share a section or a screen, and Joyride swaps the card after the advance press, so reading it at once returns the previous step. Advancing on the stale text skips a step or loops.

Governs: `e2e/specs/tutorial.spec.ts` symbol `walkTutorial`

### The Tutorial Dictation test waits on Joyride's floater class because the fade wrapper has no accessible name

In e2e/specs/tutorial.spec.ts, the Dictation section test asserts opacity 1 on the [data-tutorial-portal] .react-joyride__floater selector. Joyride fades each card in on its own wrapper after Next, and that wrapper has no accessible name, so no role query can target it. Advancing while the wrapper is still transparent captures a half-faded card or fails the viewport check.

Governs: `e2e/specs/tutorial.spec.ts`
