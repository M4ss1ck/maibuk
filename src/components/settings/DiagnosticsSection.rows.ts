import type { SettingsSectionDef } from "@/features/settings/rows";

export const DIAGNOSTICS_SECTION = {
  id: "diagnostics",
  labelKey: "settings.diagnostics.title",
  rows: [
    {
      id: "diagnosticLogEnabled",
      labelKey: "settings.diagnostics.enabled",
      descriptionKey: "settings.diagnostics.enabledDescription",
      keywordsKey: "settings.keywords.diagnosticLogEnabled",
    },
    {
      id: "diagnosticsWebViewDebugging",
      labelKey: "settings.diagnostics.webViewDebuggingLabel",
      descriptionKey: "settings.diagnostics.webViewDebuggingDescription",
      platforms: ["android"],
    },
    {
      id: "diagnosticsPreview",
      labelKey: "settings.diagnostics.previewLabel",
      keywordsKey: "settings.keywords.diagnosticsPreview",
    },
    {
      id: "diagnosticsCopy",
      labelKey: "settings.diagnostics.copyLabel",
      keywordsKey: "settings.keywords.diagnosticsCopy",
    },
    {
      id: "diagnosticsSave",
      labelKey: "settings.diagnostics.saveLabel",
      keywordsKey: "settings.keywords.diagnosticsSave",
    },
    {
      id: "diagnosticsReport",
      labelKey: "settings.diagnostics.reportLabel",
      keywordsKey: "settings.keywords.diagnosticsReport",
    },
    {
      id: "diagnosticsClear",
      labelKey: "settings.diagnostics.clearLabel",
      keywordsKey: "settings.keywords.diagnosticsClear",
    },
  ],
} as const satisfies SettingsSectionDef;
