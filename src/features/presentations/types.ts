import type { DesignScene } from "@/features/design/scene/model";

export const PRESENTATION_SCHEMA_VERSION = 1;

export const SLIDE_SIZES = {
  "16:9": { width: 1920, height: 1080 },
  "4:3": { width: 1440, height: 1080 },
} as const;

export type SlideSize = keyof typeof SLIDE_SIZES;

export const SLIDE_LAYOUTS = ["title", "titleBody", "image", "quote", "blank"] as const;
export type SlideLayout = (typeof SLIDE_LAYOUTS)[number];

export const TRANSITIONS = ["none", "fade", "push"] as const;
export type Transition = (typeof TRANSITIONS)[number];

export type BuildEffect = "appear" | "fade";

export interface Build {
  layerId: string;
  effect: BuildEffect;
  byItem: boolean;
}

export interface Slide {
  id: string;
  scene: DesignScene;
  notes: string;
  transition: Transition;
  builds: Build[];
}

export interface PresentationDoc {
  schemaVersion: number;
  size: SlideSize;
  themeId: string;
  slides: Slide[];
}

export interface Presentation {
  id: string;
  title: string;
  bookId: string | null;
  doc: PresentationDoc;
  pinned: boolean;
  order: number;
  createdAt: number;
  updatedAt: number;
}
