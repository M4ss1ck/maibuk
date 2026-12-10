import { useCallback, useRef } from "react";

import { useSettingsStore } from "@/features/settings/store";

export function useOpeningMarksLanguage(language: string): () => string | null {
  const getLanguage = useWritingLanguageGetter(language);
  return useCallback(
    () => (useSettingsStore.getState().editorOpeningMarks ? getLanguage() : null),
    [getLanguage]
  );
}

export function useWritingLanguageGetter(language: string): () => string {
  const languageRef = useRef(language);
  languageRef.current = language;
  return useCallback(() => languageRef.current, []);
}
