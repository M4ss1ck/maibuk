import { Megaphone } from "lucide-react";
import { useTranslation } from "react-i18next";
import { APP_VERSION } from "@/constants";
import { Tooltip } from "@/components/ui";
import { useReleaseStore } from "@/features/releases/store";
import { updateProgressPercent } from "@/features/update/progress";
import { useUpdateStore } from "@/features/update/store";

interface ReleaseBadgeProps {
  variant: "sidebar" | "about" | "compact";
  className?: string;
}

const VARIANT_CLASS = {
  sidebar: "px-2 py-0.5 text-sm text-muted-foreground",
  about: "px-2.5 py-0.5 text-lg text-foreground",
  compact: "h-9 w-9 justify-center p-0 text-muted-foreground",
} as const;

export function NewReleaseChip({ className = "" }: { className?: string }) {
  const { t } = useTranslation();
  const state = useUpdateStore((store) => store.state);
  const percent = updateProgressPercent(state);
  const label =
    state.phase === "downloading" && percent !== null
      ? t("update.badgeProgress", { percent: Math.floor(percent) })
      : state.phase === "installed" || state.phase === "downloaded"
        ? t("update.badgeReady")
        : t("releases.new");
  return (
    <span
      className={`inline-flex items-center rounded-full border border-update-border bg-update-bg px-1.5 text-[0.6875rem] leading-4 font-semibold uppercase tracking-wide text-update-text ${className}`}
    >
      {label}
    </span>
  );
}

export function ReleaseBadge({ variant, className = "" }: ReleaseBadgeProps) {
  const { t } = useTranslation();
  const hasUpdate = useReleaseStore((state) => state.newerReleases.length > 0);
  const openNotes = useReleaseStore((state) => state.openNotes);
  const label = t(hasUpdate ? "releases.badgeWithUpdate" : "releases.badge", {
    release: APP_VERSION,
  });
  const button = (
    <button
      type="button"
      onClick={openNotes}
      data-command="global.openReleaseNotes"
      aria-label={label}
      className={`inline-flex min-w-0 shrink-0 items-center gap-1.5 rounded-full border border-border bg-card font-medium tabular-nums transition-colors hover:bg-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-primary pointer-coarse:min-h-10 ${VARIANT_CLASS[variant]} ${className}`}
    >
      {variant === "compact" ? (
        <span className="relative inline-flex items-center justify-center">
          <Megaphone className="h-4 w-4" aria-hidden="true" />
          {hasUpdate && (
            <span
              aria-hidden="true"
              data-release-update-dot=""
              className="absolute -right-1.5 -top-1.5 h-2 w-2 rounded-full bg-update-border ring-2 ring-background"
            />
          )}
        </span>
      ) : (
        <>
          <span>{APP_VERSION}</span>
          {hasUpdate && <NewReleaseChip />}
        </>
      )}
    </button>
  );

  if (variant === "compact") {
    return (
      <Tooltip content={label} side="right">
        {button}
      </Tooltip>
    );
  }

  return button;
}
