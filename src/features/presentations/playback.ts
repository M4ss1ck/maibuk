import { buildSteps } from "@/features/presentations/builds";
import type { MediaStatus } from "@/features/presentations/media";
import type { PresentationDoc } from "@/features/presentations/types";

export interface Position {
  index: number;
  step: number;
}

const stepCount = (doc: PresentationDoc, index: number) => buildSteps(doc.slides[index]).length;

export function advance(doc: PresentationDoc, { index, step }: Position): Position {
  if (step < stepCount(doc, index)) return { index, step: step + 1 };
  return index < doc.slides.length - 1 ? { index: index + 1, step: 0 } : { index, step };
}

export function retreat(doc: PresentationDoc, { index, step }: Position): Position {
  if (step > 0) return { index, step: step - 1 };
  return index > 0 ? { index: index - 1, step: stepCount(doc, index - 1) } : { index, step };
}

export function slideStart(doc: PresentationDoc, index: number): Position {
  return { index: Math.min(Math.max(index, 0), doc.slides.length - 1), step: 0 };
}

export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const clock = [Math.floor(total / 60) % 60, total % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  return hours > 0 ? `${hours}:${clock}` : clock;
}

export type PlaybackMessage =
  | { type: "hello" }
  | { type: "deck"; doc: PresentationDoc; title: string; startedAt: number }
  | { type: "position"; position: Position; startedAt: number }
  | { type: "go"; direction: 1 | -1 }
  | { type: "media"; media: MediaStatus[] }
  | { type: "mediaControl"; id: string; action: "play" | "pause" }
  | { type: "restartTimer" }
  | { type: "end" };
