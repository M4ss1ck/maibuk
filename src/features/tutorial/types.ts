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

export type TutorialIllustrationId = "dictation";

export type TutorialOrigin = "offer" | "settings" | "help" | "shortcut";

export type TutorialExitReason = "finished" | "skipped" | "closed";

export interface TutorialStepLink {
  href: string;
  labelKey: LocaleStringKey;
}

export interface TutorialStep {
  id: string;
  route?: string;
  titleKey: TutorialStepTitleKey;
  bodyKey: TutorialStepBodyKey;
  image?: { src: string; altKey: LocaleStringKey };
  illustration?: TutorialIllustrationId;
  link?: TutorialStepLink;
  terms: readonly string[];
}

export interface TutorialSection {
  id: TutorialSectionId;
  route: string;
  nameKey: TutorialSectionNameKey;
  steps: readonly TutorialStep[];
}

export interface TutorialPosition {
  section: TutorialSectionId;
  step: number;
}

export interface TutorialSectionProgress {
  completedAt: number | null;
}

export interface TutorialProgress {
  dismissedAt: number | null;
  completedAt: number | null;
  lastSection: TutorialSectionId | null;
  lastStep: number | null;
  skippedAt: TutorialPosition | null;
  sections: Partial<Record<TutorialSectionId, TutorialSectionProgress>>;
}
