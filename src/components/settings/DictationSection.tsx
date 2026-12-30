import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { SettingRow } from "@/components/settings/SettingRow";
import { SETTINGS_ROWS_CLASS } from "@/components/settings/SettingsSection";
import { DictationLanguageTabs } from "@/components/dictation/DictationLanguageTabs";
import { DictationBarSizeRow } from "@/components/settings/DictationBarSizeRow";
import { DictationVocabularySection } from "@/components/settings/DictationVocabularySection";
import { SpokenPunctuationSection } from "@/components/settings/SpokenPunctuationSection";
import { isRecommendedFor, MODEL_CATALOG, modelsFor } from "@/features/dictation/catalog";
import { getDictation } from "@/features/dictation/runtime";
import { recommendedCapabilities } from "@/features/dictation/spoken-punctuation";
import type { LineStatsSummary } from "@/features/dictation/stats";
import { dictationLanguageFor, pickModel, useDictationStore } from "@/features/dictation/store";
import type { DictationLanguage, ModelSpec } from "@/features/dictation/types";
import { dictationPlatform, openExternal } from "@/lib/platform";

const MB = 1_000_000;
const sizeMb = (spec: ModelSpec) =>
  Math.round(spec.files.reduce((sum, f) => sum + f.bytes, 0) / MB);

export function DictationSection() {
  const { t, i18n } = useTranslation();
  const support = useDictationStore((s) => s.support);
  const enabled = useDictationStore((s) => s.enabled);
  const setEnabled = useDictationStore((s) => s.setEnabled);
  const installed = useDictationStore((s) => s.installed);
  const orphans = useDictationStore((s) => s.orphans);
  const downloads = useDictationStore((s) => s.downloads);
  const selected = useDictationStore((s) => s.selectedModel);
  const setSelected = useDictationStore((s) => s.setSelectedModel);
  const [recent, setRecent] = useState<LineStatsSummary | null>(null);
  const override = useDictationStore((s) => s.languageOverride);
  const [chosen, setChosen] = useState<DictationLanguage>(() =>
    dictationLanguageFor(override, i18n.language)
  );

  const [device, setDevice] = useState<string | null>(null);
  const actionRefs = useRef(new Map<string, HTMLButtonElement>());
  const [settled, setSettled] = useState(false);
  const formatMs = (value: number) =>
    new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 3 }).format(value);

  useEffect(() => {
    void getDictation()
      .then(async (r) => {
        setSettled(true);
        setRecent(r.stats.summary());
        setDevice(await r.host.inputDevice());
      })
      .catch(() => setSettled(true));
  }, []);

  const platform = dictationPlatform();
  if (platform && support === null && !settled) return null;
  if (!support?.supported || !platform) {
    return (
      <p
        className="text-sm text-muted-foreground"
        data-tutorial="dictation.models dictation.language dictation.punctuation dictation.vocabulary"
      >
        {t(
          support?.reason === "library_missing"
            ? "dictation.section.libraryMissing"
            : "dictation.section.unsupported"
        )}
      </p>
    );
  }

  const byLanguage = new Map<DictationLanguage, ModelSpec[]>();
  for (const spec of modelsFor(MODEL_CATALOG, platform)) {
    for (const language of spec.languages)
      byLanguage.set(language, [...(byLanguage.get(language) ?? []), spec]);
  }

  const languages = [...byLanguage.keys()];

  return (
    <>
      <div className="py-3">
        <SettingRow
          id="dictationEnabled"
          className="flex items-center justify-between gap-3"
          descriptionOverride={false}
        >
          <Switch checked={enabled} onChange={setEnabled} label={t("dictation.section.title")} />
        </SettingRow>
        <p className="text-sm text-muted-foreground">{t("dictation.section.description")}</p>
      </div>
      {enabled && <DictationBarSizeRow />}
      {languages.length > 0 && (
        <div className="py-3">
          <DictationLanguageTabs
            languages={languages}
            selected={languages.includes(chosen) ? chosen : languages[0]}
            onChange={setChosen}
            ariaLabel={t("dictation.language")}
            tutorialAnchor="dictation.language"
          >
            {(language) => {
              const specs = byLanguage.get(language) ?? [];
              const picked = pickModel(language, specs, installed, selected);
              const capabilities = picked?.capabilities ?? recommendedCapabilities(language);
              return (
                <div className={SETTINGS_ROWS_CLASS}>
                  <SettingRow id="dictationModels" visuallyHiddenLabel className="py-3">
                    <div className="space-y-2" data-tutorial="dictation.models">
                      <h3 className="font-medium">{t("dictation.section.models")}</h3>
                      {specs.map((spec) => {
                        const recommended = isRecommendedFor(spec, language);
                        const name = [
                          spec.name,
                          t(`dictation.section.${spec.tier}`),
                          ...(recommended ? [t("dictation.section.recommended")] : []),
                        ].join(", ");
                        const languageList = new Intl.ListFormat(i18n.language, {
                          style: "long",
                          type: "conjunction",
                        }).format(
                          spec.languages.map((code) => t(`dictation.languageNames.${code}`))
                        );
                        const download = downloads[spec.id];
                        const isInstalled = installed.includes(spec.id);
                        const inUse = picked?.id === spec.id;
                        return (
                          <fieldset
                            key={spec.id}
                            aria-label={name}
                            className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3"
                          >
                            <div className="min-w-48 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <h4 className="font-medium">{spec.name}</h4>
                                {recommended && (
                                  <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-foreground">
                                    {t("dictation.section.recommended")}
                                  </span>
                                )}
                              </div>
                              <div>
                                {t(`dictation.section.${spec.tier}`)} ·{" "}
                                {t("dictation.section.size", { size: sizeMb(spec) })}
                              </div>
                              <div className="text-sm text-muted-foreground">
                                {t(`dictation.section.${spec.tier}Hint`)}
                              </div>
                              <div className="text-sm text-muted-foreground">
                                {t("dictation.section.languages", { languages: languageList })}
                              </div>
                              {spec.installedBytes !== undefined && (
                                <div className="text-sm text-muted-foreground">
                                  {t("dictation.section.installedSize", {
                                    size: Math.round(spec.installedBytes / MB),
                                  })}
                                </div>
                              )}
                              {!spec.capabilities.streaming && (
                                <div className="text-sm text-muted-foreground">
                                  {t("dictation.section.noLivePreview")}
                                </div>
                              )}
                              {!spec.capabilities.punctuation && (
                                <div className="text-sm text-muted-foreground">
                                  {t("dictation.section.noPunctuation")}
                                </div>
                              )}
                              <button
                                type="button"
                                aria-label={t("dictation.section.sourceFor", { name: spec.name })}
                                className="text-sm font-medium text-primary underline-offset-2 hover:underline"
                                onClick={() => void openExternal(spec.source)}
                              >
                                {t("dictation.section.source")}
                              </button>
                            </div>
                            {download && (
                              <progress
                                key="progress"
                                className="h-2 w-40 appearance-none overflow-hidden rounded-lg bg-border [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-border [&::-webkit-progress-value]:bg-primary"
                                max={100}
                                value={Math.round((download.done / download.total) * 100)}
                                aria-valuenow={Math.round((download.done / download.total) * 100)}
                                aria-label={t("dictation.section.progress", {
                                  done: Math.round(download.done / MB),
                                  total: Math.round(download.total / MB),
                                })}
                              />
                            )}
                            {!download && isInstalled && inUse && (
                              <span key="in-use" className="text-sm">
                                {t("dictation.section.inUse", {
                                  language: t(`dictation.languages.${language}`),
                                })}
                              </span>
                            )}
                            {!download && isInstalled && !inUse && (
                              <Button
                                key="use"
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                  setSelected(language, spec.id);
                                  actionRefs.current.get(spec.id)?.focus();
                                }}
                              >
                                {t("dictation.section.useThis", {
                                  language: t(`dictation.languages.${language}`),
                                })}
                              </Button>
                            )}
                            <Button
                              key="action"
                              ref={(el) => {
                                if (el) actionRefs.current.set(spec.id, el);
                                else actionRefs.current.delete(spec.id);
                              }}
                              variant={download ? "secondary" : isInstalled ? "ghost" : "primary"}
                              size="sm"
                              onClick={() =>
                                void getDictation()
                                  .then((r) =>
                                    download
                                      ? r.cancelInstall(spec.id)
                                      : isInstalled
                                        ? r.remove(spec.id)
                                        : r.install(spec)
                                  )
                                  .catch(() => {})
                              }
                            >
                              {t(
                                download
                                  ? "dictation.section.cancel"
                                  : isInstalled
                                    ? "dictation.section.remove"
                                    : "dictation.section.download"
                              )}
                            </Button>
                          </fieldset>
                        );
                      })}
                      {orphans.map((id) => (
                        <fieldset
                          key={id}
                          aria-label={id}
                          className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3"
                        >
                          <div className="min-w-48 flex-1">
                            <h4 className="font-medium">{id}</h4>
                            <div className="text-sm text-muted-foreground">
                              {t("dictation.section.orphan")}
                            </div>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`${t("dictation.section.remove")} ${id}`}
                            onClick={() =>
                              void getDictation()
                                .then((r) => r.remove(id))
                                .catch(() => {})
                            }
                          >
                            {t("dictation.section.remove")}
                          </Button>
                        </fieldset>
                      ))}
                    </div>
                  </SettingRow>
                  <SettingRow id="dictationSpokenPunctuation" visuallyHiddenLabel className="py-3">
                    <div data-tutorial="dictation.punctuation">
                      <SpokenPunctuationSection language={language} capabilities={capabilities} />
                    </div>
                  </SettingRow>
                  <SettingRow id="dictationVocabulary" visuallyHiddenLabel className="py-3">
                    <div data-tutorial="dictation.vocabulary">
                      <DictationVocabularySection language={language} />
                    </div>
                  </SettingRow>
                </div>
              );
            }}
          </DictationLanguageTabs>
        </div>
      )}
      {(device ||
        (recent && (recent.medianLatencyMs !== null || recent.medianInterpreterMs !== null))) && (
        <div className="py-3 space-y-1">
          {device && (
            <p className="text-sm text-muted-foreground">
              {t("dictation.section.device", { device })}
            </p>
          )}
          {recent && recent.medianLatencyMs !== null && (
            <p className="text-sm text-muted-foreground">
              {t("dictation.section.recent", {
                lines: recent.lines,
                ms: recent.medianLatencyMs,
              })}
            </p>
          )}
          {recent && recent.medianInterpreterMs !== null && (
            <p className="text-sm text-muted-foreground">
              {t("dictation.section.interpreter", {
                median: formatMs(recent.medianInterpreterMs),
                max: formatMs(recent.maxInterpreterMs ?? recent.medianInterpreterMs),
                count: recent.spokenPunctuationCount,
                voice: recent.voiceCommandCount,
                scratch: recent.scratchCount,
              })}
            </p>
          )}
          {recent && recent.medianInterpreterMs !== null && (
            <p className="text-sm text-muted-foreground">
              {t("dictation.section.voiceUnavailable", {
                count: recent.voiceCommandUnavailableCount,
              })}{" "}
              {t("dictation.section.voiceRefused", { count: recent.voiceCommandRefusedCount })}
            </p>
          )}
        </div>
      )}
    </>
  );
}
