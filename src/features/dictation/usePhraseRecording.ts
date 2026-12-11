import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { getDictation } from "@/features/dictation/runtime";
import type { PhraseRecordingResult } from "@/features/dictation/session";
import { useDictationStore } from "@/features/dictation/store";
import type { DictationErrorCode, DictationLanguage } from "@/features/dictation/types";
import { useShortcuts } from "@/lib/shortcuts";

export type PhraseRecordingMessage =
  | { kind: "listening"; language: DictationLanguage }
  | { kind: "heard"; text: string }
  | { kind: "cancelled" }
  | { kind: "busy" }
  | { kind: "error"; code: DictationErrorCode; language?: DictationLanguage };

export interface PhraseRecording {
  available: boolean;
  recording: boolean;
  message: PhraseRecordingMessage | null;
  toggle(): void;
  clearMessage(): void;
}

export function usePhraseRecording({
  language,
  fieldRef,
  onHeard,
}: {
  language: DictationLanguage;
  fieldRef: RefObject<HTMLInputElement | null>;
  onHeard: (text: string) => void;
}): PhraseRecording {
  const enabled = useDictationStore((state) => state.enabled);
  const supported = useDictationStore((state) => state.support?.supported === true);
  const available = enabled && supported;
  const [recording, setRecording] = useState(false);
  const [message, setMessage] = useState<PhraseRecordingMessage | null>(null);
  const [fieldFocused, setFieldFocused] = useState(false);
  const recordingRef = useRef(false);
  const onHeardRef = useRef(onHeard);
  onHeardRef.current = onHeard;
  const mounted = useRef(true);

  const cancel = useCallback(() => {
    if (!recordingRef.current) return;
    void getDictation().then((runtime) => runtime.session.cancelRecording());
  }, []);

  const start = useCallback(() => {
    if (recordingRef.current) return;
    recordingRef.current = true;
    setRecording(true);
    setMessage({ kind: "listening", language });
    fieldRef.current?.focus();
    void getDictation()
      .then((runtime) => runtime.session.recordPhrase(language))
      .catch((): PhraseRecordingResult => ({ kind: "error", code: "unsupported" }))
      .then((result) => {
        recordingRef.current = false;
        if (!mounted.current) return;
        setRecording(false);
        if (result.kind === "heard") {
          onHeardRef.current(result.text);
          setMessage({ kind: "heard", text: result.text });
          fieldRef.current?.focus();
        } else if (result.kind === "cancelled") {
          setMessage({ kind: "cancelled" });
        } else if (result.kind === "busy") {
          setMessage({ kind: "busy" });
        } else {
          setMessage(result);
        }
      });
  }, [fieldRef, language]);

  const toggle = useCallback(() => {
    if (recordingRef.current) cancel();
    else start();
  }, [cancel, start]);

  useEffect(() => {
    const doc = fieldRef.current?.ownerDocument ?? document;
    const update = () =>
      setFieldFocused(fieldRef.current !== null && doc.activeElement === fieldRef.current);
    update();
    doc.addEventListener("focusin", update);
    doc.addEventListener("focusout", update);
    return () => {
      doc.removeEventListener("focusin", update);
      doc.removeEventListener("focusout", update);
    };
  }, [fieldRef]);

  useShortcuts([{ id: "dictation.recordPhrase", onTrigger: toggle }], {
    enabled: available && (fieldFocused || recording),
  });

  useEffect(() => {
    if (!recording) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      cancel();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recording, cancel]);

  useEffect(() => cancel, [language, cancel]);
  useEffect(() => {
    if (!available) cancel();
  }, [available, cancel]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const clearMessage = useCallback(() => {
    setMessage((current) => (current === null || current.kind === "listening" ? current : null));
  }, []);

  return { available, recording, message, toggle, clearMessage };
}
