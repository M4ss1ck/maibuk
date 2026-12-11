import type { DatabaseAdapter } from "@/lib/platform/types";

export const TUTORIAL_ID_PREFIX = "tutorial-";

let tutorialDatabase: DatabaseAdapter | null = null;
let runInProgress = false;
const authorLibraryWork = new Set<Promise<unknown>>();

export function isTutorialLibraryActive(): boolean {
  return tutorialDatabase !== null;
}

export function isTutorialRunInProgress(): boolean {
  return runInProgress || tutorialDatabase !== null;
}

export function setTutorialRunInProgress(value: boolean): void {
  runInProgress = value;
}

export function getTutorialDatabase(): DatabaseAdapter | null {
  return tutorialDatabase;
}

export function activateTutorialDatabase(database: DatabaseAdapter): void {
  tutorialDatabase = database;
}

export function deactivateTutorialDatabase(): DatabaseAdapter | null {
  const previous = tutorialDatabase;
  tutorialDatabase = null;
  return previous;
}

export function isTutorialId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith(TUTORIAL_ID_PREFIX);
}

export class TutorialIdLeakError extends Error {
  constructor(id: string) {
    super(`Refusing to write Tutorial content (${id}) to the author's Library`);
    this.name = "TutorialIdLeakError";
  }
}

export function assertWritableId(id: string | null | undefined): void {
  if (!isTutorialLibraryActive() && typeof id === "string" && isTutorialId(id)) {
    throw new TutorialIdLeakError(id);
  }
}

export function trackAuthorLibraryWork<T>(work: Promise<T>): Promise<T> {
  authorLibraryWork.add(work);
  const release = () => {
    authorLibraryWork.delete(work);
  };
  work.then(release, release);
  return work;
}

export async function settleAuthorLibraryWork(): Promise<void> {
  while (authorLibraryWork.size > 0) {
    await Promise.allSettled([...authorLibraryWork]);
  }
}

export function resetLibrarySwitchForTests(): void {
  tutorialDatabase = null;
  runInProgress = false;
  authorLibraryWork.clear();
}
