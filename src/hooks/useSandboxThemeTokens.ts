import { useCallback, useEffect, useState } from "react";
import { useSettingsStore } from "@/features/settings/store";
import { useThemeStore } from "@/features/theme";
import { readSandboxThemeTokens } from "@/lib/sandbox/theme-tokens";

function tokensEqual(a: Record<string, string>, b: Record<string, string>): boolean {
  const names = Object.keys(a);
  if (names.length !== Object.keys(b).length) return false;
  for (const name of names) {
    if (a[name] !== b[name]) return false;
  }
  return true;
}

export function useSandboxThemeTokens(): Record<string, string> {
  const theme = useThemeStore((state) => state.theme);
  const primaryColor = useSettingsStore((state) => state.primaryColor);
  const appFontSize = useSettingsStore((state) => state.appFontSize);
  const appFont = useSettingsStore((state) => state.appFont);

  const [tokens, setTokens] = useState<Record<string, string>>(() =>
    typeof document === "undefined" ? {} : readSandboxThemeTokens()
  );

  const recompute = useCallback(() => {
    setTokens((previous) => {
      const next = readSandboxThemeTokens();
      return tokensEqual(previous, next) ? previous : next;
    });
  }, []);

  useEffect(() => {
    const observer = new MutationObserver(recompute);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "style", "data-theme", "data-motion"],
    });
    return () => observer.disconnect();
  }, [recompute]);

  useEffect(() => {
    recompute();
  }, [recompute, theme, primaryColor, appFontSize, appFont]);

  useEffect(() => {
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => recompute();
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [recompute, theme]);

  return tokens;
}
