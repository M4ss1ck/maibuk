/** @jsxImportSource preact */

import { useEffect, useState } from "preact/hooks";
import { Button } from "./controls";

const TONE_COUNT = 8;

function classes(...values: Array<string | undefined>): string {
  return values.filter((value) => value !== undefined && value !== "").join(" ");
}

export interface CoverProps {
  title: string;
  author: string;
  format: string;
  width?: number;
  tone?: number;
  src?: string;
  pending?: boolean;
  missing?: boolean;
  class?: string;
}

function toneNumber(tone: number): number {
  return (((Math.round(tone) % TONE_COUNT) + TONE_COUNT) % TONE_COUNT) + 1;
}

export function Cover({
  title,
  author,
  format,
  width = 128,
  tone = 0,
  src,
  pending = false,
  missing = false,
  class: extra,
}: CoverProps) {
  const height = Math.round(width * 1.5);
  const pad = Math.max(6, Math.round(width * 0.09));
  const gap = Math.round(pad * 0.7);
  const titleSize = Math.max(9, Math.round(width * 0.15));
  const authorSize = Math.max(7, Math.round(width * 0.075));
  const pendingTitleSize = Math.max(9, Math.round(width * 0.1));
  const toneIndex = toneNumber(tone);

  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  useEffect(() => {
    setFailedSrc((current) => (current === null ? current : null));
  }, [src]);

  const showImage = src !== undefined && src !== "" && !pending && src !== failedSrc;

  return (
    <div
      class={classes("kit-cover", extra)}
      style={{ width: `${width}px`, height: `${height}px`, opacity: missing ? 0.4 : 1 }}
    >
      {pending ? (
        <div class="kit-cover__pending" style={{ padding: `${pad}px` }}>
          <span class="kit-cover__format">{format}</span>
          <span class="kit-cover__pending-title" style={{ fontSize: `${pendingTitleSize}px` }}>
            {title}
          </span>
        </div>
      ) : (
        <div
          class="kit-cover__generated"
          style={{
            background: `var(--cover-tone-${toneIndex}-bg)`,
            color: `var(--cover-tone-${toneIndex}-ink)`,
            padding: `${pad}px`,
            gap: `${gap}px`,
          }}
        >
          <span class="kit-cover__rule" aria-hidden="true" />
          <span class="kit-cover__title" style={{ fontSize: `${titleSize}px` }}>
            {title}
          </span>
          <span class="kit-cover__author" style={{ fontSize: `${authorSize}px` }}>
            {author}
          </span>
        </div>
      )}
      {showImage ? (
        <img class="kit-cover__image" src={src} alt="" onError={() => setFailedSrc(src ?? null)} />
      ) : null}
    </div>
  );
}

export interface ProgressCardProps {
  title: string;
  completed: number;
  total: number;
  countText: string;
  cancelLabel: string;
  viewReportLabel: string;
  onCancel: () => void;
  onViewReport: () => void;
  complete: boolean;
  reportable?: boolean;
  class?: string;
}

export function ProgressCard({
  title,
  completed,
  total,
  countText,
  cancelLabel,
  viewReportLabel,
  onCancel,
  onViewReport,
  complete,
  reportable = true,
  class: extra,
}: ProgressCardProps) {
  return (
    <div class={classes("kit-progress-card", extra)}>
      <p class="kit-progress-card__title">{title}</p>
      {complete ? null : (
        <progress class="kit-progress-card__bar" aria-label={title} value={completed} max={total} />
      )}
      <div class="kit-progress-card__row">
        <span class="kit-progress-card__count">{countText}</span>
        {complete ? (
          reportable ? (
            <Button variant="secondary" onClick={onViewReport}>
              {viewReportLabel}
            </Button>
          ) : null
        ) : (
          <Button variant="ghost" onClick={onCancel}>
            {cancelLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
