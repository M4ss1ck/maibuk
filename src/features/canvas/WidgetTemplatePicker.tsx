import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { WIDGET_TEMPLATES, type WidgetTemplate } from "@/features/canvas/widgetTemplates";

const TEMPLATE_COPY = {
  blank: { label: "canvas.widgetTemplateBlank", hint: "canvas.widgetTemplateBlankHint" },
  calculator: {
    label: "canvas.widgetTemplateCalculator",
    hint: "canvas.widgetTemplateCalculatorHint",
  },
  dice: { label: "canvas.widgetTemplateDice", hint: "canvas.widgetTemplateDiceHint" },
} as const;

/** A drawn miniature of each template, in theme tokens so it follows light and dark. */
function TemplateThumbnail({ id }: { id: WidgetTemplate["id"] }) {
  if (id === "blank") {
    return (
      <svg viewBox="0 0 60 80" className="h-full" aria-hidden="true">
        <rect
          x="1.5"
          y="1.5"
          width="57"
          height="77"
          rx="6"
          className="fill-card stroke-muted-foreground/50"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />
        <path
          d="M30 30v20M20 40h20"
          className="stroke-muted-foreground transition-colors group-hover:stroke-primary group-focus-visible:stroke-primary"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (id === "calculator") {
    const keys = [0, 1, 2, 3].flatMap((col) => [0, 1, 2, 3].map((row) => ({ col, row })));
    return (
      <svg viewBox="0 0 60 80" className="h-full drop-shadow-sm" aria-hidden="true">
        <rect x="0.5" y="0.5" width="59" height="79" rx="6" className="fill-card stroke-border" />
        {/* The paper tape, torn along its lower edge. */}
        <path
          d="M4 4h52v17l-2.6 2-2.6-2-2.6 2-2.6-2-2.6 2-2.6-2-2.6 2-2.6-2-2.6 2-2.6-2-2.6 2-2.6-2-2.6 2-2.6-2-2.6 2-2.6-2-2.6 2-2.6-2-2.6 2-2.6-2z"
          className="fill-muted/25"
        />
        <path
          d="M30 9h22M34 15h18"
          className="stroke-muted-foreground/60"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <text x="54" y="36" textAnchor="end" className="fill-foreground font-serif" fontSize="11">
          12
        </text>
        {keys.map(({ col, row }) => (
          <rect
            key={`${col}-${row}`}
            x={5 + col * 13}
            y={42 + row * 9}
            width="11"
            height="7"
            rx="2"
            className={col === 3 ? "fill-primary/35" : "fill-muted/30"}
          />
        ))}
        <rect x="5" y="69" width="24" height="7" rx="2" className="fill-muted/30" />
        <rect x="31" y="69" width="11" height="7" rx="2" className="fill-muted/30" />
        <rect x="44" y="69" width="11" height="7" rx="2" className="fill-primary" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 60 80" className="h-full drop-shadow-sm" aria-hidden="true">
      <rect x="0.5" y="0.5" width="59" height="79" rx="6" className="fill-card stroke-border" />
      <rect x="4" y="4" width="52" height="40" rx="3" className="fill-muted/25" />
      {/* A d20 and a d6, mid-tumble. */}
      <g className="fill-card stroke-foreground" strokeWidth="1.4" strokeLinejoin="round">
        <path d="M22 12l10 6v12l-10 6-10-6V18z" />
        <path d="M22 12v8l10-2M22 20l-10-2M22 20l-6 13M22 20l6 13M16 33h12" fill="none" />
        <rect x="34" y="24" width="13" height="13" rx="2.5" transform="rotate(14 40.5 30.5)" />
      </g>
      <g className="fill-foreground">
        <circle cx="37.6" cy="27.4" r="1.2" />
        <circle cx="40.5" cy="30.5" r="1.2" />
        <circle cx="43.4" cy="33.6" r="1.2" />
      </g>
      {/* The die picker row and the Roll button. */}
      {[0, 1, 2, 3, 4].map((index) => (
        <rect
          key={index}
          x={6 + index * 10}
          y="50"
          width="8"
          height="8"
          rx="2"
          className={index === 4 ? "fill-primary/35" : "fill-muted/30"}
        />
      ))}
      <rect x="5" y="64" width="36" height="11" rx="3" className="fill-primary" />
      <rect x="44" y="64" width="11" height="11" rx="3" className="fill-muted/30" />
    </svg>
  );
}

function TemplateCard({
  template,
  onPick,
}: {
  template: WidgetTemplate;
  onPick: (template: WidgetTemplate) => void;
}) {
  const { t } = useTranslation();
  const hintId = useId();
  const copy = TEMPLATE_COPY[template.id];

  return (
    <button
      type="button"
      onClick={() => onPick(template)}
      aria-describedby={hintId}
      className="group flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-card p-2 text-left outline-none transition-[border-color,box-shadow,transform] hover:border-primary/60 hover:shadow-md focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 motion-safe:hover:-translate-y-0.5 motion-reduce:transition-none @md:flex-col @md:items-stretch @md:gap-0 @md:p-0"
    >
      <span className="flex h-20 w-24 shrink-0 items-center justify-center rounded-md bg-muted/10 p-2 @md:h-40 @md:w-auto @md:rounded-b-none @md:border-b @md:border-border @md:p-5">
        <TemplateThumbnail id={template.id} />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5 @md:px-3 @md:py-2.5">
        <span className="text-sm font-medium text-foreground">{t(copy.label)}</span>
        <span id={hintId} aria-hidden="true" className="text-xs text-muted-foreground">
          {t(copy.hint)}
        </span>
      </span>
    </button>
  );
}

/** Every Widget insert goes through one of the starting points, in list order. */
export function WidgetTemplatePicker({
  isOpen,
  onPick,
  onClose,
}: {
  isOpen: boolean;
  onPick: (template: WidgetTemplate) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={t("canvas.widgetPickerTitle")}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t("common.cancel")}
        </Button>
      }
    >
      <div className="@container">
        <div className="grid grid-cols-1 gap-2 @md:grid-cols-3 @md:gap-4">
          {WIDGET_TEMPLATES.map((template) => (
            <TemplateCard key={template.id} template={template} onPick={onPick} />
          ))}
        </div>
      </div>
    </Modal>
  );
}
