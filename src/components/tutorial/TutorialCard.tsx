import { useId, useLayoutEffect, useRef } from "react";
import { FocusScope } from "react-aria";
import { Dialog, Heading } from "react-aria-components";
import { useTranslation } from "react-i18next";
import { ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { TutorialIllustration } from "@/components/tutorial/TutorialIllustration";
import type { TutorialStep } from "@/features/tutorial/types";

export interface TutorialCardProps {
  step: TutorialStep;
  sectionName: string;
  stepNumber: number;
  stepCount: number;
  canGoBack: boolean;
  isLast: boolean;
  onBack: () => void;
  onNext: () => void;
  onSkip: () => void;
}

export function TutorialCard({
  step,
  sectionName,
  stepNumber,
  stepCount,
  canGoBack,
  isLast,
  onBack,
  onNext,
  onSkip,
}: TutorialCardProps) {
  const { t } = useTranslation();
  const bodyId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.contains(document.activeElement)) return;
    (nextRef.current ?? dialog).focus({ preventScroll: true });
  }, []);
  const translate = t as unknown as (key: string) => string;

  return (
    <FocusScope contain autoFocus restoreFocus={false}>
      <Dialog
        ref={dialogRef}
        aria-describedby={bodyId}
        data-tutorial-card=""
        className="tutorial-card w-[min(24rem,calc(100vw-2rem))] rounded-lg border border-border bg-card p-4 text-foreground shadow-xl outline-none"
      >
        <p className="mb-1 flex items-center justify-between gap-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          <span className="text-primary">{sectionName}</span>
          <span>{t("tutorial.card.progress", { current: stepNumber, total: stepCount })}</span>
        </p>
        <Heading slot="title" className="text-lg font-semibold tracking-tight">
          {translate(step.titleKey)}
        </Heading>
        {step.illustration && (
          <div className="mt-3">
            <TutorialIllustration id={step.illustration} />
          </div>
        )}
        {step.image && (
          <img
            src={step.image.src}
            alt={translate(step.image.altKey)}
            className="mt-3 max-h-40 w-full rounded-md border border-border object-contain"
          />
        )}
        <p id={bodyId} className="mt-2 text-sm leading-relaxed text-foreground/90">
          {translate(step.bodyKey)}
        </p>
        {step.link && (
          <a
            href={step.link.href}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex items-center gap-1 text-sm text-primary underline-offset-2 hover:underline"
          >
            {translate(step.link.labelKey)}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        )}
        <div className="mt-4 flex items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={onSkip}>
            {t("tutorial.card.skip")}
          </Button>
          <span className="flex-1" />
          {canGoBack && (
            <Button type="button" variant="secondary" size="sm" onClick={onBack}>
              {t("tutorial.card.back")}
            </Button>
          )}
          <Button ref={nextRef} type="button" size="sm" onClick={onNext}>
            {isLast ? t("tutorial.card.finish") : t("tutorial.card.next")}
          </Button>
        </div>
      </Dialog>
    </FocusScope>
  );
}
