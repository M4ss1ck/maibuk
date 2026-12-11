import i18n from "i18next";
import { getAuthorDatabase } from "@/lib/db";
import { enterTutorialLibrary, exitTutorialLibrary } from "@/features/tutorial/tutorial-library";
import { setTutorialRunInProgress } from "@/features/tutorial/library-switch";
import { isTutorialProgressEmpty, useTutorialStore } from "@/features/tutorial/store";
import {
  getSection,
  nextPosition,
  previousPosition,
  sectionsForRun,
} from "@/features/tutorial/sections";
import type { SampleText } from "@/features/tutorial/sample-library";
import type {
  TutorialExitReason,
  TutorialOrigin,
  TutorialPosition,
  TutorialSectionId,
} from "@/features/tutorial/types";

export interface StartTutorialOptions {
  section?: TutorialSectionId | null;
  origin: TutorialOrigin;
  returnTo: string;
  resumeAt?: TutorialPosition | null;
}

export function sampleTextFor(language: string): SampleText {
  return (key) => i18n.t(`tutorial.sample.${key}`, { lng: language });
}

function currentLanguage(): string {
  return i18n.resolvedLanguage ?? i18n.language ?? "en";
}

export function requestTutorial(options: StartTutorialOptions): boolean {
  const store = useTutorialStore.getState();
  if (store.status !== "idle") return false;
  const only = options.section ?? null;
  const first = sectionsForRun(only)[0];
  const position = options.resumeAt ?? { section: first.id, step: 0 };
  setTutorialRunInProgress(true);
  store.beginRun({ only, position, origin: options.origin, returnTo: options.returnTo });
  store.setStatus("entering");
  return true;
}

export function cancelTutorialRequest(): void {
  if (useTutorialStore.getState().status !== "entering") return;
  useTutorialStore.setState({ status: "idle", run: null });
  setTutorialRunInProgress(false);
}

export async function enterRequestedTutorial(): Promise<void> {
  const store = useTutorialStore.getState();
  const run = store.run;
  if (store.status !== "entering" || !run) return;
  try {
    const language = currentLanguage();
    await enterTutorialLibrary({ text: sampleTextFor(language), language });
  } catch (error) {
    cancelTutorialRequest();
    throw error;
  }
  const running = useTutorialStore.getState();
  running.setPosition(run.position);
  running.setStatus("running");
}

export async function startTutorial(options: StartTutorialOptions): Promise<boolean> {
  if (!requestTutorial(options)) return false;
  await enterRequestedTutorial();
  return true;
}

export function goToNextStep(): "moved" | "finished" {
  const { run, setPosition, markSectionCompleted } = useTutorialStore.getState();
  if (!run) return "finished";
  const next = nextPosition(run.position, run.only);
  if (!next || next.section !== run.position.section) {
    markSectionCompleted(run.position.section);
  }
  if (!next) return "finished";
  setPosition(next);
  return "moved";
}

export function goToPreviousStep(): void {
  const { run, setPosition } = useTutorialStore.getState();
  if (!run) return;
  const previous = previousPosition(run.position, run.only);
  if (previous) setPosition(previous);
}

export async function exitTutorial(reason: TutorialExitReason): Promise<string | null> {
  const store = useTutorialStore.getState();
  const run = store.run;
  if (!run || store.status === "exiting" || store.status === "idle") return null;
  store.setStatus("exiting");
  store.endRun(reason);
  try {
    await exitTutorialLibrary();
  } finally {
    useTutorialStore.getState().setStatus("idle");
  }
  return run.returnTo;
}

export function releaseTutorialRun(): void {
  setTutorialRunInProgress(false);
}

export async function authorLibraryIsEmpty(): Promise<boolean> {
  const db = await getAuthorDatabase();
  const rows = await db.select<{ total: number }[]>(
    `SELECT (SELECT COUNT(*) FROM books) + (SELECT COUNT(*) FROM notes) +
            (SELECT COUNT(*) FROM canvases) AS total`
  );
  return Number(rows[0]?.total ?? 0) === 0;
}

export type TutorialOffer = { kind: "start" } | { kind: "continue"; position: TutorialPosition };

export function decideTutorialOffer(libraryEmpty: boolean): TutorialOffer | null {
  const { progress, status } = useTutorialStore.getState();
  if (status !== "idle" || progress.dismissedAt !== null) return null;
  if (progress.lastSection !== null) {
    const section = getSection(progress.lastSection);
    return { kind: "continue", position: { section: section.id, step: 0 } };
  }
  if (libraryEmpty && isTutorialProgressEmpty(progress)) return { kind: "start" };
  return null;
}
