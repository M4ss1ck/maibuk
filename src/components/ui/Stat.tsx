import type { ReactNode } from "react";

type StatTone = "neutral" | "info" | "success" | "warning" | "danger";

interface StatProps {
  label: string;
  value: ReactNode;
  delta?: string;
  tone?: StatTone;
  className?: string;
}

const toneClasses: Record<StatTone, string> = {
  neutral: "text-muted-foreground",
  info: "text-info-text",
  success: "text-feedback-success-text",
  warning: "text-warning-text",
  danger: "text-feedback-error-text",
};

export function Stat({ label, value, delta, tone = "neutral", className = "" }: StatProps) {
  return (
    <div className={`rounded-lg border border-border bg-card p-4 ${className}`.trim()}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-2 text-3xl font-semibold tabular-nums">{value}</p>
      {delta ? <p className={`mt-1 text-sm ${toneClasses[tone]}`}>{delta}</p> : null}
    </div>
  );
}
