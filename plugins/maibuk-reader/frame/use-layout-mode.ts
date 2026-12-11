import { useEffect, useState } from "preact/hooks";

export const WIDE_MIN_WIDTH = 600;

export const COARSE_POINTER_QUERY = "(pointer: coarse)";

export type LayoutMode = "narrow" | "wide";

export interface FrameLayout {
  mode: LayoutMode;
  target: 40 | 44;
}

export function readFrameLayout(
  width: number = window.innerWidth,
  coarse: boolean = window.matchMedia(COARSE_POINTER_QUERY).matches
): FrameLayout {
  const mode: LayoutMode = width >= WIDE_MIN_WIDTH ? "wide" : "narrow";
  const target = mode === "wide" && !coarse ? 40 : 44;
  return { mode, target };
}

export function useLayoutMode(): FrameLayout {
  const [layout, setLayout] = useState<FrameLayout>(readFrameLayout);

  useEffect(() => {
    const update = () => setLayout(readFrameLayout());
    const frameWindow = window;
    const coarse = frameWindow.matchMedia(COARSE_POINTER_QUERY);
    frameWindow.addEventListener("resize", update);
    coarse.addEventListener("change", update);
    return () => {
      frameWindow.removeEventListener("resize", update);
      coarse.removeEventListener("change", update);
    };
  }, []);

  return layout;
}
