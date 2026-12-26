import type { DesignScene } from "@/features/design/scene/model";
import type { EffectSettings } from "@/features/presentations/effects/catalogue";

export const PRESENTATION_SCHEMA_VERSION = 2;

export const SLIDE_SIZES = {
  "16:9": { width: 1920, height: 1080 },
  "4:3": { width: 1440, height: 1080 },
} as const;

export type SlideSize = keyof typeof SLIDE_SIZES;

export const SLIDE_LAYOUTS = ["title", "titleBody", "image", "quote", "blank"] as const;
export type SlideLayout = (typeof SLIDE_LAYOUTS)[number];

export type BuildPhase = "entrance" | "exit" | "play";

export interface Build {
  layerId: string;
  phase: BuildPhase;
  settings: EffectSettings;
  byItem: boolean;
  withPrevious: boolean;
}

export interface SlideVideo {
  media: string;
  mime: string;
  name: string;
  size: number;
  poster: string | null;
}

export interface Slide {
  id: string;
  scene: DesignScene;
  notes: string;
  transition: EffectSettings;
  builds: Build[];
  video?: SlideVideo;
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
