import type { HTMLAttributes, ReactNode } from "react";
import type { SETTINGS_SECTIONS } from "@/components/settings/settings-sections";

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]["id"];

export const SETTINGS_ROWS_CLASS =
  "divide-y divide-border [&>*:first-child]:pt-0 [&>*:last-child]:pb-0";

export const SETTINGS_ROW_CLASS =
  "flex flex-col @lg:flex-row @lg:items-center justify-between py-3 gap-2 @lg:gap-4";

interface SettingsSectionProps extends Omit<HTMLAttributes<HTMLElement>, "title" | "className"> {
  sectionId: SettingsSectionId;
  title: ReactNode;
  description?: ReactNode;
  tone?: "primary" | "destructive";
  titleHidden?: boolean;
  titleAttributes?: Record<`data-${string}`, string>;
  renderTitle?: (heading: ReactNode) => ReactNode;
  children?: ReactNode;
}

export function SettingsSection({
  sectionId,
  title,
  description,
  tone = "primary",
  titleHidden = false,
  titleAttributes,
  renderTitle,
  children,
  ...rest
}: SettingsSectionProps) {
  const heading = (
    <h2
      {...titleAttributes}
      tabIndex={-1}
      data-settings-section={sectionId}
      className={
        titleHidden
          ? "sr-only"
          : `text-lg font-medium ${tone === "destructive" ? "text-destructive" : "text-primary"}`
      }
    >
      {title}
    </h2>
  );

  const hasRows = children !== undefined && children !== null && children !== false;
  const showHeader = !titleHidden || description;

  return (
    <section {...rest} className="mb-6 @lg:mb-8 rounded-xl border border-border p-4 @lg:p-5">
      {showHeader ? (
        <div className={hasRows ? "mb-3" : undefined}>
          {renderTitle ? renderTitle(heading) : heading}
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        </div>
      ) : (
        heading
      )}
      {hasRows && <div className={SETTINGS_ROWS_CLASS}>{children}</div>}
    </section>
  );
}
