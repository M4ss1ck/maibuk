import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSettings } from "@/features/settings";
import { Switch } from "@/components/ui";
import {
  IS_DESKTOP,
  getResourceUsageSummary,
  isMac,
  onResourceUsageSummary,
  type ResourceUsageSummary,
} from "@/lib/platform";
import { SettingRow } from "@/components/settings/SettingRow";
import { SettingsSection, SETTINGS_ROW_CLASS } from "@/components/settings/SettingsSection";

const MIB = 1024 * 1024;

const STORAGE_SEGMENTS = [
  { key: "app", labelKey: "settings.resourceUsage.app", colorClass: "bg-chart-1" },
  { key: "data", labelKey: "settings.resourceUsage.data", colorClass: "bg-chart-2" },
  { key: "backups", labelKey: "settings.resourceUsage.backups", colorClass: "bg-chart-3" },
  { key: "plugins", labelKey: "settings.resourceUsage.plugins", colorClass: "bg-chart-4" },
] as const;

function clampPercent(share: number): number {
  return Math.min(100, Math.max(0, share * 100));
}

function wholePercent(share: number): number {
  return Math.round(clampPercent(share));
}

function roundHalfEvenTenths(value: number): number {
  const scaled = value * 10;
  const lower = Math.floor(scaled);
  const fraction = scaled - lower;
  if (fraction > 0.5) return (lower + 1) / 10;
  if (fraction < 0.5) return lower / 10;
  return (lower % 2 === 0 ? lower : lower + 1) / 10;
}

function oneDecimalPercent(share: number): number {
  return roundHalfEvenTenths(clampPercent(share));
}

function decimalSeparator(language: string): string {
  return (
    new Intl.NumberFormat(language).formatToParts(1.5).find((part) => part.type === "decimal")
      ?.value ?? "."
  );
}

function oneDecimal(value: number, language: string): string {
  return roundHalfEvenTenths(value).toFixed(1).replace(".", decimalSeparator(language));
}

function formatBytes(bytes: number, language: string): string {
  const mb = Math.round(bytes / MIB);
  if (mb < 1024) return `${mb} MB`;
  return `${oneDecimal(bytes / MIB / 1024, language)} GB`;
}

export function WindowSection() {
  const { t } = useTranslation();
  const {
    launchOnStartup,
    closeToTray,
    trayResourceUsage,
    setLaunchOnStartup,
    setCloseToTray,
    setTrayResourceUsage,
  } = useSettings();

  if (!IS_DESKTOP || isMac()) return null;

  return (
    <SettingsSection
      sectionId="window"
      title={t("settings.window")}
      data-tutorial="settings.window"
    >
      <SettingRow id="launchOnStartup" className={SETTINGS_ROW_CLASS}>
        <Switch
          checked={launchOnStartup}
          onChange={setLaunchOnStartup}
          label={t("settings.launchOnStartup")}
        />
      </SettingRow>

      <SettingRow id="closeToTray" className={SETTINGS_ROW_CLASS}>
        <Switch checked={closeToTray} onChange={setCloseToTray} label={t("settings.closeToTray")} />
      </SettingRow>

      <div className="py-3">
        <SettingRow
          id="trayResourceUsage"
          className="flex flex-col @lg:flex-row @lg:items-center justify-between gap-2 @lg:gap-4"
        >
          <Switch
            checked={trayResourceUsage}
            onChange={setTrayResourceUsage}
            label={t("settings.trayResourceUsage")}
          />
        </SettingRow>
        {trayResourceUsage ? <ResourceUsagePanel /> : null}
      </div>
    </SettingsSection>
  );
}

function ResourceUsagePanel() {
  const { t, i18n } = useTranslation();
  const [summary, setSummary] = useState<ResourceUsageSummary | null>(null);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | null = null;
    void onResourceUsageSummary((next) => {
      if (active) setSummary(next);
    })
      .then((stop) => {
        if (active) unlisten = stop;
        else stop();
        return getResourceUsageSummary();
      })
      .then((current) => {
        if (active && current) setSummary((shown) => shown ?? current);
      })
      .catch(() => {});
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  if (!summary || summary.cpu === null || summary.ram === null || summary.storage.total === null) {
    return null;
  }

  const language = i18n.language;
  const cpuPercent = wholePercent(summary.cpu);
  const ramPercent = oneDecimalPercent(summary.ram.share);
  const total = summary.storage.total;
  const measured = STORAGE_SEGMENTS.reduce(
    (sum, segment) => sum + (summary.storage[segment.key] ?? 0),
    0
  );

  return (
    <div className="mt-3 space-y-3">
      <UsageBar
        label={t("settings.resourceUsage.cpu")}
        value={`${cpuPercent}%`}
        percent={cpuPercent}
        ariaLabel={t("settings.resourceUsage.cpuUsage")}
        ariaValueNow={cpuPercent}
      />
      <UsageBar
        label={t("settings.resourceUsage.ram")}
        value={`${formatBytes(summary.ram.bytes, language)} · ${oneDecimal(ramPercent, language)}%`}
        percent={ramPercent}
        ariaLabel={t("settings.resourceUsage.ramUsage")}
        ariaValueNow={ramPercent}
      />
      <div>
        <div className="flex items-baseline justify-between gap-3 text-xs">
          <span className="font-medium text-foreground">{t("settings.resourceUsage.storage")}</span>
          <span className="text-muted-foreground tabular-nums">{formatBytes(total, language)}</span>
        </div>
        <div
          role="img"
          aria-label={t("settings.resourceUsage.storageBreakdown")}
          className="mt-1 flex h-2 w-full gap-[2px] overflow-hidden rounded-full bg-muted"
        >
          {STORAGE_SEGMENTS.map((segment) => {
            const bytes = summary.storage[segment.key];
            if (bytes === null || bytes <= 0) return null;
            return (
              <div
                key={segment.key}
                data-resource-segment={segment.key}
                className={`min-w-[2px] motion-safe:transition-[flex-grow] motion-safe:duration-300 motion-safe:ease-out ${segment.colorClass}`}
                style={{ flexGrow: measured > 0 ? (bytes / measured) * 100 : 0, minWidth: 2 }}
              />
            );
          })}
        </div>
        <ul className="mt-2 grid grid-cols-1 gap-x-6 gap-y-1 @md:grid-cols-2">
          {STORAGE_SEGMENTS.map((segment) => {
            const bytes = summary.storage[segment.key];
            return (
              <li key={segment.key} className="flex items-center gap-2 text-xs tabular-nums">
                <span
                  aria-hidden="true"
                  data-resource-segment={segment.key}
                  className={`size-2.5 shrink-0 rounded-[2px] ${segment.colorClass}`}
                />
                <span className="min-w-0 flex-1 truncate text-muted-foreground">
                  {t(segment.labelKey)}
                </span>
                <span className="text-muted-foreground">
                  {bytes === null ? t("tray.unknown") : formatBytes(bytes, language)}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

interface UsageBarProps {
  label: string;
  value: string;
  percent: number;
  ariaLabel: string;
  ariaValueNow: number;
}

function UsageBar({ label, value, percent, ariaLabel, ariaValueNow }: UsageBarProps) {
  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 text-xs">
      <span className="font-medium text-foreground whitespace-nowrap">{label}</span>
      <div
        role="progressbar"
        aria-label={ariaLabel}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={ariaValueNow}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-out"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="text-right text-muted-foreground tabular-nums whitespace-nowrap">
        {value}
      </span>
    </div>
  );
}
