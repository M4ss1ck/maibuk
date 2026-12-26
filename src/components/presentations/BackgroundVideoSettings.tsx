import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { MediaNotes } from "@/components/presentations/MediaSettings";
import { Button } from "@/components/ui/Button";
import type { DeckEditor } from "@/features/presentations/deck-editor";
import { slideVideo } from "@/features/presentations/media";
import { importMedia } from "@/features/presentations/media-import";
import type { Slide } from "@/features/presentations/types";

export function BackgroundVideoSettings({ deck, slide }: { deck: DeckEditor; slide: Slide }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<{ slide: string; text: string } | null>(null);
  const video = slideVideo(slide);

  const choose = async (file: File) => {
    const say = (text: string | null) => setNotice(text ? { slide: slide.id, text } : null);
    try {
      const imported = await importMedia(file, slide.scene.doc);
      if (imported?.layer.mediaType !== "video") {
        say(t("presentations.media.notVideo"));
        return;
      }
      const { media, mime, name, size } = imported.layer;
      deck.setVideo(slide.id, { media, mime, name, size }, imported.poster);
      say(imported.playable ? null : t("presentations.media.cannotPlayHere"));
    } catch (error) {
      console.error("Could not add a video background:", error);
      say(t("presentations.media.insertFailed"));
    }
  };

  return (
    <section
      aria-label={t("presentations.media.background")}
      className="flex flex-col items-start gap-2 border-t border-border pt-2"
    >
      <h3 className="text-sm font-medium">{t("presentations.media.background")}</h3>
      {video && (
        <>
          <p className="max-w-full truncate text-sm">{video.name}</p>
          <MediaNotes media={video.media} size={video.size} />
        </>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => input.current?.click()}>
          {t(video ? "presentations.media.replaceBackground" : "presentations.media.addBackground")}
        </Button>
        {video && (
          <Button variant="ghost" size="sm" onClick={() => deck.setVideo(slide.id, null, null)}>
            {t("presentations.media.removeBackground")}
          </Button>
        )}
      </div>
      {notice?.slide === slide.id && (
        <p role="status" className="text-sm">
          {notice.text}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept="video/mp4,video/webm"
        data-testid="slide-background-video-input"
        className="hidden"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) void choose(file);
        }}
      />
    </section>
  );
}
