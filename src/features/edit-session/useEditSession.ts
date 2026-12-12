import { useEffect, useRef, useState, type RefObject } from "react";
import type { AsyncQueue } from "@/lib/async-queue";
import { registerPendingEditsFlush } from "@/features/sync/pending-edits";
import {
  createEditSession,
  type EditSession,
  type EditSessionStatus,
} from "@/features/edit-session/create-edit-session";

export interface UseEditSessionOptions<T> {
  sessionKey: string;
  content: T;
  save: (content: T, sessionKey: string) => Promise<T>;
  beforeFlush?: () => void;
  queue?: AsyncQueue;
}

export interface UseEditSessionResult<T> {
  sessionRef: RefObject<EditSession<T> | null>;
  status: EditSessionStatus;
  hasUnsavedChanges: boolean;
  editorContent: T;
}

const ignore = () => {};

export function useEditSession<T>({
  sessionKey,
  content,
  save,
  beforeFlush,
  queue,
}: UseEditSessionOptions<T>): UseEditSessionResult<T> {
  const sessionRef = useRef<EditSession<T> | null>(null);
  const saveRef = useRef(save);
  saveRef.current = save;
  const beforeFlushRef = useRef(beforeFlush);
  beforeFlushRef.current = beforeFlush;
  const contentRef = useRef(content);
  contentRef.current = content;

  const [status, setStatus] = useState<EditSessionStatus>("idle");
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [shown, setShown] = useState({ key: sessionKey, content });
  if (shown.key !== sessionKey) setShown({ key: sessionKey, content });

  useEffect(() => {
    const key = sessionKey;
    const session = createEditSession<T>({
      initial: contentRef.current,
      save: (next) => saveRef.current(next, key),
      beforeFlush: () => beforeFlushRef.current?.(),
      onExternal: (next) => setShown({ key, content: next }),
      queue,
    });
    sessionRef.current = session;
    setStatus(session.getStatus());
    setHasUnsavedChanges(session.hasUnsavedChanges());
    const stopStatus = session.subscribe(setStatus);
    const stopPending = session.subscribePending(setHasUnsavedChanges);

    const unregister = registerPendingEditsFlush(() => session.flush());
    const releaseIfSaved = () => {
      if (!session.isDisposed() || session.hasUnsavedChanges()) return;
      if (session.getStatus() === "saving") return;
      unregister();
      stopRelease();
    };
    const stopRelease = session.subscribe(releaseIfSaved);

    return () => {
      stopStatus();
      stopPending();
      session.dispose().then(releaseIfSaved, ignore);
    };
  }, [sessionKey, queue]);

  useEffect(() => {
    sessionRef.current?.externalContent(content);
  }, [content]);

  return {
    sessionRef,
    status,
    hasUnsavedChanges,
    editorContent: shown.key === sessionKey ? shown.content : content,
  };
}
