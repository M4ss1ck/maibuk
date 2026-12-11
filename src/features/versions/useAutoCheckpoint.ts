import { useRef, useEffect } from "react";
import { useVersionStore } from "@/features/versions/store";
import { isTutorialLibraryActive } from "@/features/tutorial/library-switch";
import {
  VERSION_CHECKPOINT_WORD_THRESHOLD,
  VERSION_CHECKPOINT_IDLE_MS,
  VERSION_CHECKPOINT_MIN_INTERVAL_MS,
} from "@/constants";

export function useAutoCheckpoint(params: {
  bookId: string | undefined;
  wordCount: number;
  enabled?: boolean;
}): void {
  const { bookId, wordCount, enabled = true } = params;
  const lastCheckpointWordCount = useRef<number>(0);
  const lastCheckpointAt = useRef<number>(0);
  const baselineInitialized = useRef<boolean>(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    baselineInitialized.current = false;
    lastCheckpointAt.current = 0;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [bookId]);

  useEffect(() => {
    if (!enabled || !bookId) return;

    if (!baselineInitialized.current) {
      if (wordCount > 0) {
        lastCheckpointWordCount.current = wordCount;
        baselineInitialized.current = true;
      }
      return;
    }

    const delta = Math.abs(wordCount - lastCheckpointWordCount.current);
    const now = Date.now();

    if (
      delta >= VERSION_CHECKPOINT_WORD_THRESHOLD &&
      now - lastCheckpointAt.current >= VERSION_CHECKPOINT_MIN_INTERVAL_MS
    ) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }

      timerRef.current = setTimeout(async () => {
        if (isTutorialLibraryActive()) {
          timerRef.current = null;
          return;
        }
        const created = await useVersionStore
          .getState()
          .createVersion({ bookId, triggerType: "auto-idle" });

        if (created) {
          lastCheckpointWordCount.current = wordCount;
          lastCheckpointAt.current = Date.now();
        }

        timerRef.current = null;
      }, VERSION_CHECKPOINT_IDLE_MS);
    }

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [wordCount, bookId, enabled]);
}
