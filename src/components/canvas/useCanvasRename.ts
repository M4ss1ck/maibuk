import { useCallback, useRef, useState } from "react";
import type { Canvas } from "@/features/canvas/types";

export interface CanvasRenameSession {
  id: string;
  draft: string;
}

interface UseCanvasRenameOptions {
  canvases: readonly Canvas[];
  onRename: (id: string, title: string) => void;
  onFinished: (id: string, renamed: boolean) => void;
}

export function useCanvasRename({ canvases, onRename, onFinished }: UseCanvasRenameOptions) {
  const [rename, setRename] = useState<CanvasRenameSession | null>(null);
  const renameRef = useRef<CanvasRenameSession | null>(null);

  const startRename = useCallback((canvas: Canvas) => {
    const session = { id: canvas.id, draft: canvas.title };
    renameRef.current = session;
    setRename(session);
  }, []);

  const changeDraft = useCallback((draft: string) => {
    if (renameRef.current === null) return;
    renameRef.current = { ...renameRef.current, draft };
    setRename(renameRef.current);
  }, []);

  const finishRename = useCallback(
    (save: boolean) => {
      const session = renameRef.current;
      if (session === null) return;
      renameRef.current = null;
      setRename(null);
      const canvas = canvases.find((item) => item.id === session.id);
      const renamed = save && canvas !== undefined && session.draft !== canvas.title;
      if (renamed) onRename(session.id, session.draft);
      onFinished(session.id, renamed);
    },
    [canvases, onRename, onFinished]
  );

  return { rename, startRename, changeDraft, finishRename };
}
