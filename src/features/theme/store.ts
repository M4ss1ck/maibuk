import { create } from "zustand";
import { persist } from "zustand/middleware";

type Theme = "light" | "dark" | "system";

interface ThemeStore {
  theme: Theme;
  eink: boolean;
  setTheme: (theme: Theme) => void;
  setEink: (eink: boolean) => void;
}

export const useThemeStore = create<ThemeStore>()(
  persist(
    (set) => ({
      theme: "system",
      eink: false,
      setTheme: (theme) => set({ theme }),
      setEink: (eink) => set({ eink }),
    }),
    {
      name: "maibuk-theme",
    }
  )
);

export function getCycledTheme(theme: Theme, prefersDark: boolean): Theme {
  if (theme === "light") return "dark";
  if (theme === "dark") return "light";
  return prefersDark ? "light" : "dark";
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement;

  if (theme === "system") {
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    root.classList.toggle("dark", prefersDark);
  } else {
    root.classList.toggle("dark", theme === "dark");
  }
}

export function useTheme() {
  const { theme, setTheme } = useThemeStore();

  if (typeof window !== "undefined") {
    applyTheme(theme);
  }

  return { theme, setTheme };
}
