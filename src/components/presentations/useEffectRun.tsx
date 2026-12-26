import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BACKDROP_ID } from "@/components/presentations/BackdropVideo";
import type { MediaPlayers } from "@/components/presentations/MediaPlayer";
import type { DesignReveal } from "@/features/design/scene/svg";
import { revealAt } from "@/features/presentations/builds";
import {
  type EffectAction,
  effectsBetween,
  revealWithout,
} from "@/features/presentations/effects/actions";
import { createEffectPainter, type EffectJob } from "@/features/presentations/effects/painter";
import { makeSprite, type Sprite } from "@/features/presentations/effects/sprite";
import type { Position } from "@/features/presentations/playback";
import type { PresentationDoc } from "@/features/presentations/types";
import { prefersReducedMotion } from "@/lib/motion";

const PREPARE_MS = 2000;
const MAX_WIDTH = 2560;

interface Running {
  action: EffectAction;
  job: EffectJob;
}

interface Shown {
  position: Position;
  running: readonly Running[];
}

export interface EffectRun {
  shown: Position;
  reveal: DesignReveal;
  busy: ReadonlySet<string | null>;
  finish: () => boolean;
  canvasOver: (layerId: string | null) => ReactNode;
}

const same = (a: Position, b: Position) => a.index === b.index && a.step === b.step;

const inTime = <T,>(work: Promise<T>): Promise<T> =>
  Promise.race([
    work,
    new Promise<never>((_, reject) => {
      window.setTimeout(() => reject(new Error("The Effect took too long to prepare")), PREPARE_MS);
    }),
  ]);

function pageWidth({ width, height }: { width: number; height: number }): number {
  const fit = Math.min(window.innerWidth, (window.innerHeight * width) / height);
  return Math.round(Math.min(MAX_WIDTH, fit * window.devicePixelRatio));
}

async function prepare(
  doc: PresentationDoc,
  from: Position,
  to: Position,
  actions: readonly EffectAction[],
  players: ReadonlyMap<string, HTMLMediaElement>
): Promise<Running[]> {
  const sprite = ({ index, step }: Position, { layerId, item }: EffectAction) => {
    const slide = doc.slides[index];
    const frames = new Map<string, HTMLVideoElement>();
    for (const layer of slide.scene.layers) {
      const player = players.get(`${slide.id}:${layer.id}`);
      if (player instanceof HTMLVideoElement) frames.set(layer.id, player);
    }
    const backdrop = players.get(`${slide.id}:${BACKDROP_ID}`);
    return makeSprite({
      scene: slide.scene,
      reveal: revealAt(slide, step),
      layerId,
      item,
      width: pageWidth(slide.scene.doc),
      frames,
      backdrop: backdrop instanceof HTMLVideoElement ? backdrop : null,
    });
  };
  return Promise.all(
    actions.map(async (action) => {
      const nothing = Promise.resolve<Sprite | null>(null);
      const [leaving, arriving] = await Promise.all([
        action.use === "entrance" ? nothing : sprite(from, action),
        action.use === "exit" ? nothing : sprite(to, action),
      ]);
      const { use, settings } = action;
      return { action, job: { use, settings, leaving, arriving } };
    })
  );
}

export function useEffectRun(
  doc: PresentationDoc,
  position: Position,
  players: MediaPlayers,
  onSettled?: () => void
): EffectRun {
  const [shown, setShown] = useState<Shown>({ position, running: [] });
  const target = useRef(position);
  const attempt = useRef(0);
  const waiting = useRef(false);
  const [painter] = useState(createEffectPainter);
  const canvases = useRef(new Map<string | null, HTMLCanvasElement>());
  const settled = useRef(onSettled);
  settled.current = onSettled;

  const show = useCallback((next: Shown) => {
    waiting.current = false;
    setShown(next);
  }, []);

  useLayoutEffect(() => {
    const from = target.current;
    if (same(from, position)) return;
    target.current = position;
    attempt.current += 1;
    const mine = attempt.current;
    const actions = prefersReducedMotion() ? [] : effectsBetween(doc, from, position);
    if (actions.length === 0) {
      show({ position, running: [] });
      return;
    }
    setShown({ position: from, running: [] });
    waiting.current = true;
    inTime(prepare(doc, from, position, actions, players.current))
      .catch((error: unknown) => {
        console.warn("Could not play an Effect:", error);
        return [];
      })
      .then((running) => {
        if (attempt.current === mine) show({ position, running });
      });
  }, [doc, position, players, show]);

  const { running } = shown;
  const isRunning = running.length > 0;
  const began = useRef(0);
  const batch = useRef<readonly Running[]>(running);

  useLayoutEffect(() => {
    if (running.length === 0) return;
    if (!running.every((entry) => batch.current.includes(entry))) began.current = 0;
    batch.current = running;
    let frame = 0;
    const tick = (now: number) => {
      if (began.current === 0) began.current = now;
      const elapsed = now - began.current;
      const left = running.filter(({ action }) => elapsed < action.settings.duration);
      if (left.length < running.length) {
        setShown((current) =>
          current.running === running ? { ...current, running: left } : current
        );
        return;
      }
      for (const { action, job } of running) {
        const canvas = canvases.current.get(action.layerId);
        if (canvas) painter.draw(canvas, job, elapsed / action.settings.duration);
      }
      frame = requestAnimationFrame(tick);
    };
    tick(performance.now());
    return () => cancelAnimationFrame(frame);
  }, [running, painter]);

  useEffect(() => () => painter.release(), [painter]);

  useEffect(() => {
    if (!isRunning) painter.release();
  }, [isRunning, painter]);

  useEffect(() => {
    if (!isRunning && same(shown.position, position)) settled.current?.();
  }, [isRunning, shown.position, position]);

  const finish = useCallback(() => {
    if (!waiting.current && !isRunning) return false;
    attempt.current += 1;
    show({ position: target.current, running: [] });
    return true;
  }, [isRunning, show]);

  const index = Math.min(shown.position.index, doc.slides.length - 1);
  const slide = doc.slides[index];
  const { step } = shown.position;
  const reveal = useMemo(
    () =>
      revealWithout(
        revealAt(slide, step),
        running.map(({ action }) => action)
      ),
    [slide, step, running]
  );
  const busy = useMemo(() => new Set(running.map(({ action }) => action.layerId)), [running]);
  const width = pageWidth(slide.scene.doc);
  const canvasOver = (layerId: string | null) =>
    busy.has(layerId) ? (
      <canvas
        ref={(node) => {
          if (node) canvases.current.set(layerId, node);
          else canvases.current.delete(layerId);
        }}
        width={width}
        height={Math.round((width * slide.scene.doc.height) / slide.scene.doc.width)}
        data-testid="effect"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />
    ) : null;
  return { shown: shown.position, reveal, busy, finish, canvasOver };
}
