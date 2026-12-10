import { PLUGIN_STOP_MESSAGE_KEYS } from "@/features/plugins/stop-messages";
import type { StoppedPluginReason } from "@/features/plugins/stopped";
import type en from "@/locales/en.json";
import type { StringTranslate } from "@/lib/locale-keys";

export type StartupErrorTranslate = StringTranslate;

type StartupErrorSuffix = Extract<keyof typeof en.plugins.startupError, string>;

const STARTUP_ERROR_KEYS: Record<string, StartupErrorSuffix> = {
  incompatible: "incompatible",
  "manifest-invalid": "manifestInvalid",
  "module-refused": "moduleRefused",
  "hash-mismatch": "hashMismatch",
  "startup-timeout": "startupTimeout",
  "data-newer": "dataNewer",
};

const STARTUP_ERROR_CODES = new Set([
  ...Object.keys(STARTUP_ERROR_KEYS),
  "hash-refused",
  "worker-error",
  "health-check-failed",
  "migration-failed",
  "data-version-unavailable",
]);

export function pluginStartupErrorText(value: string, t: StartupErrorTranslate): string {
  const suffix = STARTUP_ERROR_KEYS[value];
  if (suffix !== undefined) return t(`plugins.startupError.${suffix}`);
  return STARTUP_ERROR_CODES.has(value) ? t("plugins.startupError.generic") : value;
}

export function pluginStoppedReasonText(
  reason: StoppedPluginReason,
  name: string,
  t: StartupErrorTranslate
): string {
  if (reason.kind === "limit") return t(PLUGIN_STOP_MESSAGE_KEYS[reason.reason], { name });
  if (reason.kind === "review") return t("plugins.startupError.hashMismatch");
  return pluginStartupErrorText(reason.startupError, t);
}
