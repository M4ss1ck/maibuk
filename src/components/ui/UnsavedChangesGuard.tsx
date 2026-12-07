import { useCallback, useEffect, useRef, useState } from "react";
import { useBlocker } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui";
import { IS_WEB } from "@/lib/platform";
import { setCloseGuard } from "@/lib/window/closeHandler";

interface UnsavedChangesGuardProps {
  dirty: boolean;
  /** Resolves true when the changes were saved, false when saving failed. */
  onSave: () => Promise<boolean>;
}

export function UnsavedChangesGuard({ dirty, onSave }: UnsavedChangesGuardProps) {
  const { t } = useTranslation();
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && currentLocation.pathname !== nextLocation.pathname
  );
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  const [closePrompt, setClosePrompt] = useState(false);
  const closeResolveRef = useRef<((allowed: boolean) => void) | null>(null);

  useEffect(() => {
    if (!dirty) {
      setCloseGuard(null);
      return;
    }
    const guard = () =>
      new Promise<boolean>((resolve) => {
        closeResolveRef.current = resolve;
        setClosePrompt(true);
      });
    setCloseGuard(guard);
    return () => setCloseGuard(null);
  }, [dirty]);

  useEffect(() => {
    if (!IS_WEB || !dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const settle = useCallback((allowed: boolean) => {
    const resolve = closeResolveRef.current;
    if (resolve) {
      closeResolveRef.current = null;
      setClosePrompt(false);
      resolve(allowed);
      return;
    }
    const current = blockerRef.current;
    if (current.state === "blocked") {
      if (allowed) current.proceed();
      else current.reset();
    }
  }, []);

  const save = useCallback(async () => {
    try {
      settle(await onSaveRef.current());
    } catch {
      settle(false);
    }
  }, [settle]);

  const isOpen = blocker.state === "blocked" || closePrompt;

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => settle(false)}
      title={t("common.unsavedChangesTitle")}
      footer={
        <>
          <Button variant="ghost" onClick={() => settle(false)}>
            {t("common.cancel")}
          </Button>
          <Button variant="ghost" onClick={() => settle(true)}>
            {t("common.discard")}
          </Button>
          <Button variant="primary" onClick={save}>
            {t("common.save")}
          </Button>
        </>
      }
    >
      <p className="text-sm text-muted-foreground">{t("common.unsavedChangesBody")}</p>
    </Modal>
  );
}
