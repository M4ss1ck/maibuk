import type en from "@/locales/en.json";
import type { LocaleStringKey } from "@/lib/locale-keys";

export const TUTORIAL_SECTION_IDS = [
  "books",
  "book-editor",
  "cover-designer",
  "notes",
  "canvas-gallery",
  "canvas",
  "ephemeral",
  "dictation",
  "settings",
] as const;

export type TutorialSectionId = (typeof TUTORIAL_SECTION_IDS)[number];

export type TutorialSectionNameKey = `tutorial.sections.${TutorialSectionId}`;

type TutorialStepSections = typeof en.tutorial.steps;

export type TutorialStepId = {
  [Section in Extract<keyof TutorialStepSections, string>]: {
    [Step in Extract<keyof TutorialStepSections[Section], string>]: `${Section}.${Step}`;
  }[Extract<keyof TutorialStepSections[Section], string>];
}[Extract<keyof TutorialStepSections, string>];

export type TutorialStepTitleKey = `tutorial.steps.${TutorialStepId}.title`;

export type TutorialStepBodyKey = `tutorial.steps.${TutorialStepId}.body`;

/**
 * A drawing the TutorialCard renders from app tokens and i18n, so it follows
 * theme and locale; it replaces an image asset.
 */
export type TutorialIllustrationId = "dictation";

/** Where a run came from; decides where focus lands when it ends. */
export type TutorialOrigin = "offer" | "settings" | "help" | "shortcut";

/** Why a run ended. Skip covers the Skip button, Escape, and the Android back button. */
export type TutorialExitReason = "finished" | "skipped" | "closed";

export interface TutorialStepLink {
  href: string;
  labelKey: LocaleStringKey;
}

export interface TutorialStep {
  /** `section.step`, also the value of the `data-tutorial` anchor it points at. */
  id: string;
  /** Screen the step is shown on; defaults to its section's route. */
  route?: string;
  /** i18n keys; `titleKey` and `bodyKey` live under `tutorial.steps`. */
  titleKey: TutorialStepTitleKey;
  bodyKey: TutorialStepBodyKey;
  /** Optional image shown above the text (an app asset URL) with its localized alt text. */
  image?: { src: string; altKey: LocaleStringKey };
  /** Optional illustration the card draws from app tokens and i18n. */
  illustration?: TutorialIllustrationId;
  link?: TutorialStepLink;
  /** Glossary terms (GLOSSARY.md) this step teaches; the coverage gate reads them. */
  terms: readonly string[];
}

export interface TutorialSection {
  id: TutorialSectionId;
  route: string;
  nameKey: TutorialSectionNameKey;
  steps: readonly TutorialStep[];
}

/** One position in a run: a section and a step inside it. */
export interface TutorialPosition {
  section: TutorialSectionId;
  step: number;
}

export interface TutorialSectionProgress {
  completedAt: number | null;
}

/** Device-local Tutorial state, persisted as `maibuk-tutorial` (never synced or backed up). */
export interface TutorialProgress {
  /** Unix ms of the first dismiss (Skip, Escape, back button, or "Not now"). */
  dismissedAt: number | null;
  /** Unix ms when a full run was finished. */
  completedAt: number | null;
  /** Where the last run stood, for "Continue the Tutorial"; null when it ended. */
  lastSection: TutorialSectionId | null;
  lastStep: number | null;
  /** Where the author skipped, kept for the Tutorial's own outcome trace. */
  skippedAt: TutorialPosition | null;
  sections: Partial<Record<TutorialSectionId, TutorialSectionProgress>>;
}
