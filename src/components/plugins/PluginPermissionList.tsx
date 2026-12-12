import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { pluginPermissionCopy } from "@/components/plugins/plugin-permission-copy";
import { asStringTranslate } from "@/lib/locale-keys";
import { Checkbox } from "@/components/ui/Checkbox";
import type { PluginPermissionId } from "@/features/plugins/types";

export interface PluginPermissionRowInfo {
  isRequired: boolean;
  checked: boolean;
  detail: string;
}

export interface PluginPermissionListProps {
  declared: readonly PluginPermissionId[];
  required: readonly PluginPermissionId[];
  checked(permission: PluginPermissionId): boolean;
  onToggle(permission: PluginPermissionId, next: boolean): void;
  disabled?(permission: PluginPermissionId): boolean;
  labelSuffix?(permission: PluginPermissionId): string | null;
  renderAction?(permission: PluginPermissionId): ReactNode;
  renderDetail?(permission: PluginPermissionId, info: PluginPermissionRowInfo): ReactNode;
  className?: string;
  rowClassName?: string;
  rowFlexClassName?: string;
}

export function PluginPermissionList({
  declared,
  required,
  checked,
  onToggle,
  disabled,
  labelSuffix,
  renderAction,
  renderDetail,
  className,
  rowClassName = "border-b border-border py-3 last:border-b-0",
  rowFlexClassName = "flex items-start gap-2",
}: PluginPermissionListProps) {
  const { t } = useTranslation();
  const translate = asStringTranslate(t);

  return (
    <div className={className}>
      {declared.map((permission) => {
        const isRequired = required.includes(permission);
        const isChecked = checked(permission);
        const isDisabled = disabled ? disabled(permission) : isRequired;
        const copy = pluginPermissionCopy(permission, translate);
        const suffix = labelSuffix?.(permission) ?? null;
        const label = `${copy.title} · ${t(
          isRequired ? "plugins.permissions.requiredLabel" : "plugins.permissions.optionalLabel"
        )}${suffix !== null ? ` · ${suffix}` : ""}`;
        return (
          <div key={permission} className={rowClassName}>
            <div className={rowFlexClassName}>
              <Checkbox
                checked={isChecked}
                disabled={isDisabled}
                label={label}
                onChange={(next) => {
                  if (isDisabled) return;
                  onToggle(permission, next);
                }}
              />
              <span className="min-w-0 flex-1 font-medium">{label}</span>
              {renderAction ? <span className="shrink-0">{renderAction(permission)}</span> : null}
            </div>
            {renderDetail ? (
              renderDetail(permission, { isRequired, checked: isChecked, detail: copy.detail })
            ) : (
              <p className="mt-1 pl-6 text-sm text-muted-foreground">{copy.detail}</p>
            )}
          </div>
        );
      })}
    </div>
  );
}
