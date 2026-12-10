import { SANDBOX_THEME_COLOR_SCHEME, readSandboxThemeTokens } from "@/lib/sandbox/theme-tokens";
import { useThemeStore } from "@/features/theme";

export interface PluginAppearance {
  colorScheme: "light" | "dark";
  eink: boolean;
}

export function currentPluginAppearance(
  root: Element = document.documentElement
): PluginAppearance {
  const colorScheme =
    readSandboxThemeTokens(root)[SANDBOX_THEME_COLOR_SCHEME] === "dark" ? "dark" : "light";
  return { colorScheme, eink: root.classList.contains("eink") };
}

export function onPluginAppearanceChange(
  listener: (appearance: PluginAppearance) => void
): () => void {
  let last = currentPluginAppearance();
  const emitIfChanged = () => {
    const next = currentPluginAppearance();
    if (next.colorScheme === last.colorScheme && next.eink === last.eink) return;
    last = next;
    try {
      listener(next);
    } catch (error) {
      console.error("[plugins] appearance listener failed:", error);
    }
  };
  const observer = new MutationObserver(emitIfChanged);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  const offStore = useThemeStore.subscribe(emitIfChanged);
  const media = window.matchMedia?.("(prefers-color-scheme: dark)") ?? null;
  media?.addEventListener("change", emitIfChanged);
  return () => {
    observer.disconnect();
    offStore();
    media?.removeEventListener("change", emitIfChanged);
  };
}
