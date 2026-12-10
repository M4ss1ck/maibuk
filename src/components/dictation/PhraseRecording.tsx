import { useTranslation } from "react-i18next";
import { Mic } from "lucide-react";
import type { PhraseRecording } from "@/features/dictation/usePhraseRecording";

export function RecordPhraseButton({
  recording,
  label,
}: {
  recording: PhraseRecording;
  label?: string;
}) {
  const { t } = useTranslation();
  if (!recording.available) return null;
  const name = label ?? t("dictation.recordPhrase");
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      aria-pressed={recording.recording}
      onClick={recording.toggle}
      data-command="dictation.recordPhrase"
      className={`rounded-md p-1 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary pointer-coarse:p-2 ${
        recording.recording
          ? "bg-primary text-primary-foreground"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      <Mic className={`h-4 w-4 ${recording.recording ? "animate-pulse" : ""}`} aria-hidden="true" />
    </button>
  );
}

export function PhraseRecordingStatus({
  recording,
  className = "",
}: {
  recording: PhraseRecording;
  className?: string;
}) {
  const { t } = useTranslation();
  const message = recording.message;
  let status = "";
  let error = "";
  if (message?.kind === "listening") {
    status = t("dictation.phraseRecording.listening", {
      language: t(`dictation.languageNames.${message.language}`),
    });
  } else if (message?.kind === "heard") {
    status = t("dictation.phraseRecording.heard", { phrase: message.text });
  } else if (message?.kind === "cancelled") {
    status = t("dictation.phraseRecording.cancelled");
  } else if (message?.kind === "busy") {
    status = t("dictation.phraseRecording.busy");
  } else if (message?.kind === "error") {
    error = t(`dictation.errors.${message.code}`, {
      language: message.language ? t(`dictation.languages.${message.language}`) : "",
    });
  }
  if (!recording.available && message === null) return null;
  return (
    <>
      <p role="status" className={`text-xs text-muted-foreground ${className}`}>
        {status}
      </p>
      {error && (
        <div
          role="alert"
          className={`rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-xs text-foreground ${className}`}
        >
          {error}
        </div>
      )}
    </>
  );
}
