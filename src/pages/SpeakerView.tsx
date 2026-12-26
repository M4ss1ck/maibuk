import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BackdropVideo } from "@/components/presentations/BackdropVideo";
import { FollowerVideo } from "@/components/presentations/FollowerVideo";
import { MediaControls } from "@/components/presentations/MediaControls";
import { type MediaStatus, slideVideo } from "@/features/presentations/media";
import { SlideFrame } from "@/components/presentations/SlideFrame";
import { Button } from "@/components/ui/Button";
import { revealAt } from "@/features/presentations/builds";
import {
  formatElapsed,
  type PlaybackMessage,
  type Position,
} from "@/features/presentations/playback";
import type { PresentationDoc } from "@/features/presentations/types";
import { useNow } from "@/hooks/useNow";
import { closeSpeakerWindow, openSpeakerChannel, type SpeakerChannel } from "@/lib/platform";

export function SpeakerView() {
  const { t } = useTranslation();
  const [deck, setDeck] = useState<{ doc: PresentationDoc; title: string } | null>(null);
  const [position, setPosition] = useState<Position>({ index: 0, step: 0 });
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [media, setMedia] = useState<MediaStatus[]>([]);
  const channel = useRef<SpeakerChannel | null>(null);
  const now = useNow(1000);
  const post = (message: PlaybackMessage) => channel.current?.post(message);

  useEffect(() => {
    let closed = false;
    void openSpeakerChannel((raw) => {
      const message = raw as PlaybackMessage;
      if (message.type === "deck") setDeck({ doc: message.doc, title: message.title });
      if (message.type === "deck" || message.type === "position") setStartedAt(message.startedAt);
      if (message.type === "position") setPosition(message.position);
      if (message.type === "media") setMedia(message.media);
      if (message.type === "end") void closeSpeakerWindow();
    }).then((opened) => {
      if (closed) return opened.close();
      channel.current = opened;
      opened.post({ type: "hello" } satisfies PlaybackMessage);
    });
    return () => {
      closed = true;
      channel.current?.close();
      channel.current = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const onControl = (event.target as HTMLElement | null)?.closest?.("button");
      if (onControl && (event.key === " " || event.key === "Enter")) return;
      const direction = ["ArrowRight", "ArrowDown", "PageDown", " "].includes(event.key)
        ? 1
        : ["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(event.key)
          ? -1
          : null;
      if (direction === null) return;
      event.preventDefault();
      channel.current?.post({ type: "go", direction } satisfies PlaybackMessage);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const slide = deck?.doc.slides[position.index];
  const next = deck?.doc.slides[position.index + 1];
  const reveal = useMemo(
    () => (slide ? revealAt(slide, position.step) : undefined),
    [slide, position.step]
  );

  const backdrop = slide ? slideVideo(slide) : null;

  if (!deck || !slide) {
    return (
      <p role="status" className="p-6 text-muted-foreground">
        {t("presentations.presenting.waiting")}
      </p>
    );
  }

  return (
    <main className="grid h-dvh grid-rows-[auto_1fr] gap-3 bg-background p-3 text-foreground">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 flex-1 truncate font-semibold">
          {deck.title || t("presentations.untitled")}
        </h1>
        <span>
          {t("presentations.presenting.position", {
            number: position.index + 1,
            count: deck.doc.slides.length,
          })}
        </span>
        <span role="timer" className="text-2xl tabular-nums">
          {formatElapsed(now - startedAt)}
        </span>
        <Button variant="secondary" size="sm" onClick={() => post({ type: "restartTimer" })}>
          {t("presentations.presenting.restartTimer")}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          aria-label={t("presentations.presenting.previous")}
          onClick={() => post({ type: "go", direction: -1 })}
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </Button>
        <Button
          size="sm"
          aria-label={t("presentations.presenting.next")}
          onClick={() => post({ type: "go", direction: 1 })}
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
        <MediaControls
          media={media}
          onControl={(id, action) => post({ type: "mediaControl", id, action })}
        />
      </header>
      <div className="grid min-h-0 gap-3 md:grid-cols-[3fr_2fr]">
        <section
          aria-label={t("presentations.presenting.current")}
          className="min-h-0 rounded-lg bg-black"
        >
          <SlideFrame
            scene={slide.scene}
            reveal={reveal}
            backdrop={
              backdrop && (
                <BackdropVideo
                  key={backdrop.media}
                  video={backdrop}
                  background={slide.scene.background}
                  frozen={false}
                />
              )
            }
            media={(layer) => (
              <FollowerVideo
                key={layer.media}
                layer={layer}
                poster={layer.poster === null ? undefined : slide.scene.images[layer.poster]}
                status={media.find(({ id }) => id === `${slide.id}:${layer.id}`)}
              />
            )}
          />
        </section>
        <div className="flex min-h-0 flex-col gap-3">
          <section
            aria-label={t("presentations.presenting.upNext")}
            className="h-2/5 shrink-0 rounded-lg bg-black text-white"
          >
            {next ? (
              <SlideFrame scene={next.scene} />
            ) : (
              <p className="p-4">{t("presentations.presenting.lastSlide")}</p>
            )}
          </section>
          <section
            aria-label={t("presentations.editor.notes")}
            className="min-h-0 flex-1 overflow-auto rounded-lg border border-border p-3 text-lg whitespace-pre-wrap"
          >
            {slide.notes || t("presentations.presenting.noNotes")}
          </section>
        </div>
      </div>
    </main>
  );
}
