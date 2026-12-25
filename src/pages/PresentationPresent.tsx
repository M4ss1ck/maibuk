import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight, Maximize, MonitorSpeaker, NotebookText, X } from "lucide-react";
import { AudienceStage } from "@/components/presentations/AudienceStage";
import { Button } from "@/components/ui/Button";
import {
  advance,
  formatElapsed,
  retreat,
  slideStart,
  type PlaybackMessage,
  type Position,
} from "@/features/presentations/playback";
import type { PresentationDoc } from "@/features/presentations/types";
import { useNow } from "@/hooks/useNow";
import {
  IS_ANDROID,
  IS_DESKTOP,
  openSpeakerChannel,
  openSpeakerWindow,
  setWindowFullscreen,
  type SpeakerChannel,
} from "@/lib/platform";
import { presentationWriteQueue, readPresentation } from "@/features/presentations/write";
import { useShortcuts } from "@/lib/shortcuts";
import { resumeAlwaysOnTop, suspendAlwaysOnTop } from "@/lib/window/alwaysOnTop";

const SWIPE_PX = 50;
const BACK_ZONE = 0.25;

export function PresentationPresent() {
  const { t } = useTranslation();
  const { presentationId = "" } = useParams<{ presentationId: string }>();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const returnTo = (useLocation().state as { returnTo?: string } | null)?.returnTo;
  const [deck, setDeck] = useState<{ doc: PresentationDoc; title: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [position, setPosition] = useState<Position>({ index: 0, step: 0 });
  const [showNotes, setShowNotes] = useState(false);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const startSlide = Number(params.get("slide") ?? 0) || 0;
  const rootRef = useRef<HTMLDivElement>(null);
  const channel = useRef<SpeakerChannel | null>(null);
  const press = useRef<{ x: number; y: number } | null>(null);
  const now = useNow(showNotes ? 1000 : null);
  const [windowed, setWindowed] = useState(false);

  const stateRef = useRef({ deck, position, startedAt });
  stateRef.current = { deck, position, startedAt };

  useEffect(() => {
    let stale = false;
    presentationWriteQueue
      .enqueue(() => readPresentation(presentationId))
      .then((record) => {
        if (stale) return;
        if (!record) return setFailed(true);
        setDeck({ doc: record.doc, title: record.title });
        setPosition(slideStart(record.doc, startSlide));
      })
      .catch(() => !stale && setFailed(true));
    return () => {
      stale = true;
    };
  }, [presentationId, startSlide]);

  const go = useCallback((direction: 1 | -1) => {
    const doc = stateRef.current.deck?.doc;
    if (!doc) return;
    setPosition((current) => (direction === 1 ? advance(doc, current) : retreat(doc, current)));
  }, []);

  const exit = useCallback(() => {
    navigate(`/presentations/${presentationId}`, {
      replace: true,
      state: { returnTo, slide: stateRef.current.position.index },
    });
  }, [navigate, presentationId, returnTo]);

  useEffect(() => {
    let closed = false;
    const post = (message: PlaybackMessage) => channel.current?.post(message);
    void openSpeakerChannel((raw) => {
      const message = raw as PlaybackMessage;
      const { deck, position, startedAt } = stateRef.current;
      if (message.type === "hello" && deck) {
        post({ type: "deck", doc: deck.doc, title: deck.title, startedAt });
        post({ type: "position", position, startedAt });
      } else if (message.type === "go") go(message.direction);
      else if (message.type === "restartTimer") setStartedAt(Date.now());
    }).then((opened) => {
      if (closed) return opened.close();
      channel.current = opened;
      const { deck, startedAt } = stateRef.current;
      if (deck) post({ type: "deck", doc: deck.doc, title: deck.title, startedAt });
    });
    return () => {
      closed = true;
      post({ type: "end" });
      channel.current?.close();
      channel.current = null;
    };
  }, [go]);

  useEffect(() => {
    if (!deck) return;
    const { doc, title } = deck;
    const { startedAt } = stateRef.current;
    channel.current?.post({ type: "deck", doc, title, startedAt } satisfies PlaybackMessage);
  }, [deck]);

  useEffect(() => {
    if (!deck) return;
    channel.current?.post({ type: "position", position, startedAt } satisfies PlaybackMessage);
  }, [deck, position, startedAt]);

  const enterFullscreen = useCallback(() => {
    void setWindowFullscreen(true);
    document.documentElement.requestFullscreen?.()?.catch(() => {});
  }, []);

  useEffect(() => {
    const onChange = () => setWindowed(!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    enterFullscreen();
    rootRef.current?.focus();
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      void setWindowFullscreen(false);
      void resumeAlwaysOnTop();
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
    };
  }, [enterFullscreen]);

  const speaker = () => {
    if (IS_ANDROID) setShowNotes((shown) => !shown);
    else {
      const title = t("presentations.presenting.speakerTitle");
      if (IS_DESKTOP) void suspendAlwaysOnTop().then(() => openSpeakerWindow(title));
      else void openSpeakerWindow(title);
    }
  };

  const onKey = (run: () => void) => (event?: KeyboardEvent) => {
    const onControl = (event?.target as HTMLElement | null)?.closest?.("button");
    if (onControl && (event?.key === " " || event?.key === "Enter")) return;
    event?.preventDefault();
    run();
  };
  const jump = (index: number) => {
    const doc = stateRef.current.deck?.doc;
    if (doc) setPosition(slideStart(doc, index));
  };

  useShortcuts([
    { id: "presenting.next", onTrigger: onKey(() => go(1)), preventDefault: false },
    { id: "presenting.previous", onTrigger: onKey(() => go(-1)), preventDefault: false },
    { id: "presenting.first", onTrigger: onKey(() => jump(0)), preventDefault: false },
    {
      id: "presenting.last",
      onTrigger: onKey(() => jump(Number.MAX_SAFE_INTEGER)),
      preventDefault: false,
    },
    { id: "presenting.speakerView", onTrigger: speaker, enabled: !IS_ANDROID },
    { id: "presenting.notes", onTrigger: () => setShowNotes((shown) => !shown) },
    { id: "presenting.exit", onTrigger: exit },
    { id: "presenting.fullscreen", onTrigger: enterFullscreen },
  ]);

  const release = (x: number, y: number) => {
    const from = press.current;
    press.current = null;
    if (!from) return;
    const dx = x - from.x;
    if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(y - from.y)) go(dx < 0 ? 1 : -1);
    else if (Math.abs(dx) < SWIPE_PX) go(x < window.innerWidth * BACK_ZONE ? -1 : 1);
  };

  const slide = deck?.doc.slides[position.index];
  const control = (label: string, icon: React.ReactNode, onPress: () => void) => (
    <Button
      variant="ghost"
      size="sm"
      aria-label={label}
      className="text-white hover:bg-white/15"
      onClick={onPress}
    >
      {icon}
    </Button>
  );

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      data-owns-arrows=""
      className="fixed inset-0 z-50 flex flex-col bg-black text-white outline-none"
    >
      <h1 data-route-heading className="sr-only">
        {deck?.title || t("presentations.untitled")}
      </h1>
      {failed && (
        <p role="alert" className="m-auto p-6">
          {t("presentations.editor.missing")}
        </p>
      )}
      <div
        data-testid="audience"
        className="min-h-0 flex-1 cursor-pointer touch-none select-none"
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          press.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerUp={(event) => release(event.clientX, event.clientY)}
      >
        {deck && <AudienceStage doc={deck.doc} position={position} />}
      </div>
      <p aria-live="polite" className="sr-only">
        {deck &&
          t("presentations.presenting.position", {
            number: position.index + 1,
            count: deck.doc.slides.length,
          })}
      </p>
      {showNotes && slide && (
        <aside
          aria-label={t("presentations.editor.notes")}
          className="absolute inset-x-0 bottom-12 max-h-[40%] overflow-auto bg-black/85 p-4"
        >
          <div className="mb-2 flex items-center gap-3">
            <span role="timer" className="text-2xl tabular-nums">
              {formatElapsed(now - startedAt)}
            </span>
            <Button variant="secondary" size="sm" onClick={() => setStartedAt(Date.now())}>
              {t("presentations.presenting.restartTimer")}
            </Button>
          </div>
          <p className="whitespace-pre-wrap">
            {slide.notes || t("presentations.presenting.noNotes")}
          </p>
        </aside>
      )}
      <div className="flex items-center justify-center gap-2 bg-black/70 py-1 opacity-60 focus-within:opacity-100 hover:opacity-100">
        {control(t("presentations.presenting.previous"), <ChevronLeft className="size-5" />, () =>
          go(-1)
        )}
        {control(t("presentations.presenting.next"), <ChevronRight className="size-5" />, () =>
          go(1)
        )}
        {control(t("presentations.presenting.notes"), <NotebookText className="size-5" />, () =>
          setShowNotes((shown) => !shown)
        )}
        {!IS_ANDROID &&
          control(
            t("presentations.presenting.speakerView"),
            <MonitorSpeaker className="size-5" />,
            speaker
          )}
        {windowed &&
          control(
            t("presentations.presenting.fullscreen"),
            <Maximize className="size-5" />,
            enterFullscreen
          )}
        {control(t("presentations.presenting.exit"), <X className="size-5" />, exit)}
      </div>
    </div>
  );
}
