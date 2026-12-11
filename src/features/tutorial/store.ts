import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  TutorialExitReason,
  TutorialOrigin,
  TutorialPosition,
  TutorialProgress,
  TutorialSectionId,
} from "@/features/tutorial/types";

export type TutorialStatus = "idle" | "entering" | "running" | "exiting";

export interface TutorialRun {
  only: TutorialSectionId | null;
  position: TutorialPosition;
  origin: TutorialOrigin;
  returnTo: string;
}

export const EMPTY_TUTORIAL_PROGRESS: TutorialProgress = {
  dismissedAt: null,
  completedAt: null,
  lastSection: null,
  lastStep: null,
  skippedAt: null,
  sections: {},
};

interface TutorialStore {
  progress: TutorialProgress;
  status: TutorialStatus;
  run: TutorialRun | null;
  setStatus: (status: TutorialStatus) => void;
  beginRun: (run: TutorialRun) => void;
  setPosition: (position: TutorialPosition) => void;
  markSectionCompleted: (section: TutorialSectionId, at?: number) => void;
  endRun: (reason: TutorialExitReason, at?: number) => void;
  dismiss: (at?: number) => void;
  resetProgress: () => void;
}

export const useTutorialStore = create<TutorialStore>()(
  persist(
    (set) => ({
      progress: EMPTY_TUTORIAL_PROGRESS,
      status: "idle",
      run: null,

      setStatus: (status) => set({ status }),

      beginRun: (run) => set({ run }),

      setPosition: (position) =>
        set((state) => ({
          run: state.run ? { ...state.run, position } : state.run,
          progress:
            state.run?.only === null
              ? { ...state.progress, lastSection: position.section, lastStep: position.step }
              : state.progress,
        })),

      markSectionCompleted: (section, at = Date.now()) =>
        set((state) => ({
          progress: {
            ...state.progress,
            sections: { ...state.progress.sections, [section]: { completedAt: at } },
          },
        })),

      endRun: (reason, at = Date.now()) =>
        set((state) => {
          const run = state.run;
          if (!run) return state;
          const progress = { ...state.progress };
          if (reason === "finished") {
            if (run.only === null) progress.completedAt = at;
            progress.lastSection = null;
            progress.lastStep = null;
          } else if (reason === "skipped") {
            progress.skippedAt = run.position;
            progress.lastSection = null;
            progress.lastStep = null;
            if (run.origin === "offer" && progress.dismissedAt === null) {
              progress.dismissedAt = at;
            }
          }
          return { progress, run: null };
        }),

      dismiss: (at = Date.now()) =>
        set((state) => ({
          progress: {
            ...state.progress,
            dismissedAt: state.progress.dismissedAt ?? at,
            lastSection: null,
            lastStep: null,
          },
        })),

      resetProgress: () => set({ progress: EMPTY_TUTORIAL_PROGRESS }),
    }),
    {
      name: "maibuk-tutorial",
      version: 1,
      partialize: (state) => ({ progress: state.progress }),
    }
  )
);

export function isTutorialStatusActive(status: TutorialStatus): boolean {
  return status !== "idle";
}

export function isTutorialProgressEmpty(progress: TutorialProgress): boolean {
  return (
    progress.dismissedAt === null &&
    progress.completedAt === null &&
    progress.lastSection === null &&
    Object.keys(progress.sections).length === 0
  );
}
