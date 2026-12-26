import { Pause, Play } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import type { MediaStatus } from "@/features/presentations/media";
import { formatElapsed } from "@/features/presentations/playback";

export function MediaControls({
  media,
  onControl,
}: {
  media: readonly MediaStatus[];
  onControl: (id: string, action: "play" | "pause") => void;
}) {
  const { t } = useTranslation();
  if (media.length === 0) return null;
  return (
    <ul aria-label={t("presentations.media.playing")} className="flex flex-wrap gap-x-4 gap-y-1">
      {media.map(({ id, name, playing, left }) => (
        <li key={id} className="flex min-w-0 items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            aria-label={t(playing ? "presentations.media.pause" : "presentations.media.play", {
              name,
            })}
            onClick={() => onControl(id, playing ? "pause" : "play")}
          >
            {playing ? (
              <Pause className="size-4" aria-hidden="true" />
            ) : (
              <Play className="size-4" aria-hidden="true" />
            )}
          </Button>
          <span className="max-w-48 truncate">{name}</span>
          {left !== null && (
            <span className="tabular-nums">
              {t("presentations.media.left", { time: formatElapsed(left * 1000) })}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
