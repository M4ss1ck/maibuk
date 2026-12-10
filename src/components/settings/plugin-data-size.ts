export type PluginDataSizeTranslate = (
  key: "plugins.management.units.b" | "plugins.management.units.kb" | "plugins.management.units.mb",
  options: { value: string }
) => string;

export function formatPluginDataSize(
  bytes: number,
  locale: string,
  translate: PluginDataSizeTranslate
): string {
  const format = (value: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
  if (bytes >= 1024 * 1024) {
    return translate("plugins.management.units.mb", { value: format(bytes / (1024 * 1024)) });
  }
  if (bytes >= 1024) {
    return translate("plugins.management.units.kb", { value: format(bytes / 1024) });
  }
  return translate("plugins.management.units.b", { value: format(Math.max(0, Math.round(bytes))) });
}
