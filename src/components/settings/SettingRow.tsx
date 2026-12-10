import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { findSettingsRow, type SettingsRowId } from "@/components/settings/settings-sections";

interface SettingRowProps {
  id: SettingsRowId;
  children: ReactNode;
  className?: string;
  labelWrapperClassName?: string;
  labelClassName?: string;
  labelHidden?: boolean;
  labelExtra?: ReactNode;
  descriptionOverride?: ReactNode;
  onBlur?: (event: React.FocusEvent<HTMLDivElement>) => void;
  visuallyHiddenLabel?: boolean;
}

export function SettingRow({
  id,
  children,
  className,
  labelWrapperClassName,
  labelClassName,
  labelExtra,
  descriptionOverride,
  visuallyHiddenLabel = false,
  labelHidden = false,
  onBlur,
}: SettingRowProps) {
  const { t } = useTranslation();
  const translate = t as unknown as (key: string) => string;
  const found = findSettingsRow(id);
  const row = found?.row;
  const label = row
    ? "labelKey" in row && row.labelKey
      ? translate(row.labelKey)
      : "label" in row && typeof row.label === "string"
        ? row.label
        : id
    : id;
  const descriptionKey = row && "descriptionKey" in row ? row.descriptionKey : undefined;
  const descriptionLiteral =
    row && "description" in row && typeof row.description === "string"
      ? row.description
      : undefined;
  if (labelHidden) {
    return (
      <div data-settings-row={id} className={className} onBlur={onBlur}>
        <p className="sr-only">{label}</p>
        {descriptionOverride ??
          (descriptionKey ? (
            <p className="text-sm text-muted-foreground">{translate(descriptionKey)}</p>
          ) : descriptionLiteral ? (
            <p className="text-sm text-muted-foreground">{descriptionLiteral}</p>
          ) : null)}
        {labelExtra}
        {children}
      </div>
    );
  }
  const hidden = visuallyHiddenLabel ? "sr-only" : undefined;

  return (
    <div data-settings-row={id} className={className} onBlur={onBlur}>
      <div className={labelWrapperClassName}>
        <p className={hidden ?? labelClassName ?? "font-medium"}>{label}</p>
        {descriptionOverride ??
          (descriptionKey ? (
            <p className={hidden ?? "text-sm text-muted-foreground"}>{translate(descriptionKey)}</p>
          ) : descriptionLiteral ? (
            <p className={hidden ?? "text-sm text-muted-foreground"}>{descriptionLiteral}</p>
          ) : null)}
        {labelExtra}
      </div>
      {children}
    </div>
  );
}
