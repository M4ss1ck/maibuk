import { startTransition, useEffect, useState, type ReactNode } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useSettingsStore } from "@/features/settings/store";
import { getDatabase } from "@/lib/db";
import { LoadingScreen } from "@/components/LoadingScreen";
import { getDeepLinkBootstrap, releaseDeepLinkQueue, resolveBatch } from "@/features/deep-link";
import { forceToastError } from "@/components/ui/Toast";

interface StartupRedirectProps {
  children: ReactNode;
}

export function StartupRedirect({ children }: StartupRedirectProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const lastPath = useSettingsStore((s) => s.lastPath);
  const setLastPath = useSettingsStore((s) => s.setLastPath);

  const [hasHydrated, setHasHydrated] = useState(useSettingsStore.persist.hasHydrated());
  const [checked, setChecked] = useState(location.pathname !== "/");

  useEffect(() => {
    if (useSettingsStore.persist.hasHydrated()) {
      setHasHydrated(true);
    }

    const unsubscribe = useSettingsStore.persist.onFinishHydration(() => {
      setHasHydrated(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!hasHydrated) {
      return;
    }
    if (checked) {
      releaseDeepLinkQueue();
      return;
    }

    async function restore() {
      try {
        if (location.pathname === "/") {
          try {
            const bootstrap = await Promise.race([
              getDeepLinkBootstrap(),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
            ]);
            if (bootstrap && bootstrap.length > 0) {
              const outcome = await resolveBatch(bootstrap);
              if (outcome) {
                if (outcome.to === null) {
                  forceToastError(t(outcome.toastKey));
                } else {
                  if (outcome.toastKey) {
                    forceToastError(t(outcome.toastKey));
                  }
                  navigate(outcome.to, {
                    replace: true,
                    state: outcome.state,
                  });
                  startTransition(() => setChecked(true));
                  return;
                }
              }
            }
          } catch {}
        }

        if (!lastPath || lastPath === "/") {
          setChecked(true);
          return;
        }

        const bookMatch = lastPath.match(/^\/book\/([^/]+)/);
        if (bookMatch) {
          const bookId = bookMatch[1];
          try {
            const db = await getDatabase();
            const result = await db.select<{ id: string }[]>("SELECT id FROM books WHERE id = ?", [
              bookId,
            ]);
            if (result.length === 0) {
              setLastPath(null);
              setChecked(true);
              return;
            }
          } catch (error) {
            console.error("Failed to validate book:", error);
            setLastPath(null);
            setChecked(true);
            return;
          }
        }

        navigate(lastPath, { replace: true });
        startTransition(() => setChecked(true));
      } finally {
        releaseDeepLinkQueue();
      }
    }

    restore();
  }, [hasHydrated, checked, lastPath, navigate, setLastPath, t, location.pathname]);

  if (!hasHydrated || !checked) {
    return <LoadingScreen />;
  }

  return <>{children}</>;
}
