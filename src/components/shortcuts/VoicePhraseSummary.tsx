import { Mic } from "lucide-react";
import { useTranslation } from "react-i18next";
import { phraseWords } from "@/features/dictation/normalize";
import type { DictationLanguage } from "@/features/dictation/types";

export const VOICE_PREVIEW_COUNT = 3;

interface VoicePhraseSummaryProps {
  phrases: readonly string[];
  language: DictationLanguage;
  previewCount?: number;
  hideWhenEmpty?: boolean;
  inactivePhrases?: ReadonlySet<string>;
}

export function VoicePhraseSummary({
  phrases,
  language,
  previewCount = VOICE_PREVIEW_COUNT,
  hideWhenEmpty = false,
  inactivePhrases,
}: VoicePhraseSummaryProps) {
  const { t } = useTranslation();
  if (hideWhenEmpty && phrases.length === 0) return null;
  const shown = phrases.slice(0, previewCount);
  const more = phrases.length - shown.length;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
      <Mic className="h-3 w-3" aria-hidden="true" />
      <span>
        {t("shortcutEditor.voice.rowLabel", {
          language: t(`dictation.languageNames.${language}`),
        })}
      </span>
      {shown.map((phrase) => (
        <span key={phrase} className="rounded-md bg-muted/50 px-1.5 py-0.5 text-foreground">
          {phrase}
          {inactivePhrases?.has(phraseWords(phrase).join(" ")) && (
            <span className="px-1 text-[10px] text-destructive">
              {t("shortcutEditor.inactive")}
            </span>
          )}
        </span>
      ))}
      {more > 0 && <span>{t("shortcutEditor.voice.more", { count: more })}</span>}
      {phrases.length === 0 && <span>{t("shortcutEditor.voice.none")}</span>}
    </p>
  );
}
