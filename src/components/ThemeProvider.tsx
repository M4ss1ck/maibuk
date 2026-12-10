import { useEffect, useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { useThemeStore, applyTheme, writeBootTheme, syncWindowBackground } from "@/features/theme";
import { isEmbedPath } from "@/lib/embed";
import { applyMotion, REDUCED_MOTION_QUERY } from "@/lib/motion";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useThemeStore((state) => state.theme);
  const eink = useThemeStore((state) => state.eink);
  const { pathname } = useLocation();
  const onEmbed = isEmbedPath(pathname);
  const einkOn = eink && !onEmbed;

  useLayoutEffect(() => {
    const mediaQuery = window.matchMedia?.(REDUCED_MOTION_QUERY);
    const handler = () => applyMotion((mediaQuery?.matches ?? false) || einkOn);
    handler();
    if (!mediaQuery) return;
    mediaQuery.addEventListener("change", handler);
    return () => mediaQuery.removeEventListener("change", handler);
  }, [einkOn]);

  useEffect(() => {
    document.documentElement.classList.toggle("eink", einkOn);
  }, [einkOn]);

  useEffect(() => {
    if (onEmbed) return;
    applyTheme(theme);
    syncWindowBackground();
    writeBootTheme({ mode: theme, eink });

    if (theme === "system") {
      const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
      const handler = () => {
        applyTheme("system");
        syncWindowBackground();
      };
      mediaQuery.addEventListener("change", handler);
      return () => mediaQuery.removeEventListener("change", handler);
    }
  }, [theme, eink, onEmbed]);

  return <>{children}</>;
}
