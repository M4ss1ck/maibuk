import { Play } from "lucide-react";
import { useTranslation } from "react-i18next";
import { SlideImage } from "@/components/presentations/SlideImage";
import { Button } from "@/components/ui/Button";
import type { PresentationDoc } from "@/features/presentations/types";
import { useShortcuts } from "@/lib/shortcuts";

export interface ReadOnlyPresentationProps {
  doc: PresentationDoc;
  title: string;
  onPresent: () => void;
}

export function ReadOnlyPresentation({ doc, title, onPresent }: ReadOnlyPresentationProps) {
  const { t } = useTranslation();
  useShortcuts([{ id: "presentationEditor.present", onTrigger: onPresent, preventDefault: true }]);
  return (
    <div className="mx-auto flex h-full w-full max-w-4xl flex-col gap-4 overflow-auto p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 data-route-heading className="min-w-0 flex-1 truncate text-xl font-semibold">
          {title}
        </h1>
        <Button onClick={onPresent}>
          <Play className="size-4" aria-hidden="true" />
          {t("presentations.editor.present")}
        </Button>
      </div>
      <p role="status" className="text-muted-foreground">
        {t("presentations.editor.newerReadOnly")}
      </p>
      <ol aria-label={t("presentations.editor.slides")} className="grid gap-4 sm:grid-cols-2">
        {doc.slides.map((slide, index) => (
          <li
            key={slide.id}
            aria-label={t("presentations.editor.slideNumber", { number: index + 1 })}
          >
            <SlideImage scene={slide.scene} className="w-full rounded-lg border border-border" />
          </li>
        ))}
      </ol>
    </div>
  );
}
