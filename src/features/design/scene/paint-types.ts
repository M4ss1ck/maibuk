export interface DesignDoc {
  width: number;
  height: number;
  dpi: number;
  bleed: number;
  safeMargin: number;
  presetId?: string;
}

export type GradientStop = { offset: number; color: string };

export type Paint =
  | { type: "solid"; color: string }
  | { type: "linear-gradient"; angle: number; stops: GradientStop[] }
  | { type: "radial-gradient"; cx: number; cy: number; r: number; stops: GradientStop[] };

export type Background =
  | { type: "solid"; color: string }
  | { type: "linear-gradient"; angle: number; stops: GradientStop[] }
  | { type: "radial-gradient"; cx: number; cy: number; r: number; stops: GradientStop[] }
  | { type: "image"; src: string; fit: "cover" | "contain" | "stretch"; opacity: number };
