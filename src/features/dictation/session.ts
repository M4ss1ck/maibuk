import type { LineStats } from "@/features/dictation/stats";
import type { DictationEdit, RouteOptions, RouteResult } from "@/features/dictation/router";
import { findSentenceStartOffset } from "@/features/dictation/interpreter";
import { heardPhrase } from "@/features/dictation/normalize";
import type { VoiceCommandRun, VoiceOutcome } from "@/features/dictation/voice-commands";
import {
  toDictationError,
  type DictationErrorCode,
  type DictationEvent,
  type DictationLanguage,
  type ModelSpec,
  type RecognizerHost,
} from "@/features/dictation/types";
import type { CommandId } from "@/lib/shortcut-registry";
import type { CommandRunOutcome } from "@/lib/command-runner";

export type ScratchOutcome = "removed" | "refused" | "empty";

export type ApplyOutcome = "applied" | "layout_ignored";

export interface DictationTarget {
  id: string;
  language(): DictationLanguage;
  showPartial(text: string): void;
  before(): string;
  // biome-ignore lint/suspicious/noConfusingVoidType: editor targets and fakes that report nothing stay assignable.
  apply(edits: DictationEdit[]): ApplyOutcome | void;
  isAvailable?(): boolean;
  verbatim?(): boolean;
  secret?: boolean;
  voice?(run: VoiceCommandRun): VoiceOutcome;
  scratch?(): ScratchOutcome;
  resetScratch?(): void;
}

export type SessionStatus = "idle" | "loading" | "listening" | "stopping";

export type SessionNotice =
  | { kind: "started"; language: DictationLanguage }
  | { kind: "stopped" }
  | { kind: "error"; code: DictationErrorCode; language?: DictationLanguage }
  | { kind: "orphan_copied" }
  | { kind: "orphan_lost"; text: string }
  | { kind: "scratch_refused" }
  | { kind: "scratch_empty" }
  | ({ kind: "voice_command" } & VoiceCommandRun)
  | { kind: "voice_command_empty"; id: CommandId }
  | { kind: "voice_command_unavailable"; id: CommandId }
  | { kind: "handoff_no_editor" }
  | {
      kind: "voice_command_refused";
      id: CommandId;
      reason: "dialog" | "tutorial" | "dialog_refused";
    }
  | { kind: "caps_lock"; on: boolean }
  | { kind: "voice_that_refused" }
  | { kind: "voice_that_empty" }
  | { kind: "click_pressed"; name: string }
  | { kind: "click_choices"; count: number }
  | { kind: "click_not_found"; name: string }
  | { kind: "field_secret_refused" }
  | { kind: "field_layout_ignored" };

export interface SessionSnapshot {
  status: SessionStatus;
  language: DictationLanguage | null;
  modelId: string | null;
  level: number;
  hasTarget: boolean;
  recording: boolean;
}

export type PhraseRecordingResult =
  | { kind: "heard"; text: string }
  | { kind: "cancelled" }
  | { kind: "busy" }
  | { kind: "error"; code: DictationErrorCode; language?: DictationLanguage };

export interface DictationSession {
  getSnapshot(): SessionSnapshot;
  subscribe(listener: () => void): () => void;
  register(target: DictationTarget): () => void;
  focus(targetId: string): void;
  toggle(): Promise<void>;
  start(): Promise<void>;
  stop(): Promise<void>;
  setLanguage(language: DictationLanguage | null): Promise<void>;
  languageOverride(): DictationLanguage | null;
  recordPhrase(language: DictationLanguage): Promise<PhraseRecordingResult>;
  cancelRecording(): Promise<void>;
}

export const HANDOFF_LIMIT_MS = 4000;

export function editsToOrphanText(edits: DictationEdit[]): string {
  let out = "";
  for (const edit of edits) {
    if (edit.kind === "text") out += edit.text;
    else if (edit.kind === "opener") {
      const at = findSentenceStartOffset(out);
      out = out.slice(0, at) + edit.mark + out.slice(at);
    } else out += "\n";
  }
  return out;
}

export interface ClickDeps {
  pressByName(
    name: string
  ): { kind: "pressed"; name: string } | { kind: "choices"; count: number } | { kind: "not_found" };
  pressChoice(n: number): { kind: "pressed"; name: string } | { kind: "no_choice" };
  clearChoices(): void;
  hasChoices(): boolean;
}

export function createDictationSession(deps: {
  host: RecognizerHost;
  modelFor: (language: DictationLanguage) => ModelSpec | null;
  route: (text: string, before: string, options?: RouteOptions) => RouteResult;
  voiceCommandsAllowed?: () => boolean;
  runCommand?: (id: CommandId) => Promise<CommandRunOutcome>;
  isEditorCommand?: (id: CommandId) => boolean;
  isNavigatingCommand?: (id: CommandId) => boolean;
  notify: (notice: SessionNotice) => void;
  copyText: (text: string) => Promise<void>;
  stats: LineStats;
  isEnabled?: () => boolean;
  click?: ClickDeps;
}): DictationSession {
  const targets = new Map<string, DictationTarget>();
  const focusOrder: string[] = [];
  const listeners = new Set<() => void>();
  let snapshot: SessionSnapshot = {
    status: "idle",
    language: null,
    modelId: null,
    level: 0,
    hasTarget: false,
    recording: false,
  };
  let override: DictationLanguage | null = null;
  let partial = "";
  let stopRequested = false;
  let starting: Promise<void> | null = null;
  let stopping: Promise<void> | null = null;
  interface Recording {
    language: DictationLanguage;
    paused: boolean;
    resume: boolean;
    settle: (result: PhraseRecordingResult) => void;
    startup: Promise<boolean>;
  }
  let recording: Recording | null = null;
  let draining = false;
  let ending: Promise<void> | null = null;
  let claiming: Promise<void> | null = null;
  let quiet = false;

  const set = (patch: Partial<SessionSnapshot>) => {
    let changed = false;
    for (const key of Object.keys(patch) as (keyof SessionSnapshot)[]) {
      if (!Object.is(snapshot[key], patch[key])) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    snapshot = { ...snapshot, ...patch };
    for (const listener of listeners) listener();
  };

  const active = (): DictationTarget | null => {
    for (let i = focusOrder.length - 1; i >= 0; i--) {
      const target = targets.get(focusOrder[i]);
      if (!target) continue;
      if (target.isAvailable?.() === false) continue;
      return target;
    }
    return null;
  };

  const showPartial = (text: string) => {
    partial = text;
    const target = active();
    if (target?.secret) return;
    target?.showPartial(text);
  };

  interface HandoffWindow {
    queue: string[];
    timer: ReturnType<typeof setTimeout> | null;
  }
  let handoff: HandoffWindow | null = null;

  const closeHandoff = () => {
    if (handoff?.timer) clearTimeout(handoff.timer);
    handoff = null;
  };

  const applyFinishedLine = (text: string, target: DictationTarget | null) => {
    const startedAt = performance.now();
    const before = target?.secret ? "" : (target?.before() ?? "");
    const result = deps.route(text, before, {
      verbatim: target?.verbatim?.() === true,
    });
    const interpreterMs = performance.now() - startedAt;
    if (result.kind === "click_number") {
      if (deps.click?.hasChoices()) {
        const outcome = deps.click.pressChoice(result.n);
        if (outcome.kind === "pressed") {
          deps.stats.recordInterpreter(interpreterMs, 0, 0, 1);
          deps.notify({ kind: "click_pressed", name: outcome.name });
        } else {
          deps.stats.recordInterpreter(interpreterMs, 0, 0, 0, 1, 0);
          deps.notify({ kind: "click_not_found", name: String(result.n) });
        }
        return;
      }
      const outcome = deps.click?.pressByName(String(result.n)) ?? { kind: "not_found" as const };
      if (outcome.kind === "pressed") {
        deps.stats.recordInterpreter(interpreterMs, 0, 0, 1);
        deps.notify({ kind: "click_pressed", name: outcome.name });
      } else if (outcome.kind === "choices") {
        deps.stats.recordInterpreter(interpreterMs, 0, 0, 1);
        deps.notify({ kind: "click_choices", count: outcome.count });
      } else {
        deps.stats.recordInterpreter(interpreterMs, 0, 0, 0, 1, 0);
        deps.notify({ kind: "click_not_found", name: String(result.n) });
      }
      return;
    }
    if (result.kind === "click") {
      deps.click?.clearChoices();
      const outcome = deps.click?.pressByName(result.name) ?? { kind: "not_found" as const };
      if (outcome.kind === "pressed") {
        deps.stats.recordInterpreter(interpreterMs, 0, 0, 1);
        deps.notify({ kind: "click_pressed", name: outcome.name });
      } else if (outcome.kind === "choices") {
        deps.stats.recordInterpreter(interpreterMs, 0, 0, 1);
        deps.notify({ kind: "click_choices", count: outcome.count });
      } else {
        deps.stats.recordInterpreter(interpreterMs, 0, 0, 0, 1, 0);
        deps.notify({ kind: "click_not_found", name: result.name });
      }
      return;
    }
    if (deps.click?.hasChoices()) deps.click.clearChoices();
    if (result.kind === "voice_command") {
      const run: VoiceCommandRun = {
        id: result.id,
        polarity: result.polarity,
        ...(result.that ? { that: true as const } : {}),
      };
      if (deps.isEditorCommand?.(result.id) === false && deps.runCommand) {
        const runCommand = deps.runCommand;
        const navigating = deps.isNavigatingCommand?.(result.id) === true;
        const pending: HandoffWindow | null = navigating ? { queue: [], timer: null } : null;
        if (pending) handoff = pending;
        void Promise.resolve(runCommand(result.id)).then((outcome) => {
          if (outcome === "ran") {
            deps.stats.recordInterpreter(interpreterMs, 0, 0, 1);
            deps.notify({ kind: "voice_command", ...run });
          } else if (outcome === "unavailable") {
            deps.stats.recordInterpreter(interpreterMs, 0, 0, 0, 1, 0);
            deps.notify({ kind: "voice_command_unavailable", id: run.id });
          } else if (outcome === "refused-dialog") {
            deps.stats.recordInterpreter(interpreterMs, 0, 0, 0, 0, 1);
            deps.notify({ kind: "voice_command_refused", id: run.id, reason: "dialog" });
          } else if (outcome === "refused-dialog-close") {
            deps.stats.recordInterpreter(interpreterMs, 0, 0, 0, 0, 1);
            deps.notify({
              kind: "voice_command_refused",
              id: run.id,
              reason: "dialog_refused",
            });
          } else {
            deps.stats.recordInterpreter(interpreterMs, 0, 0, 0, 0, 1);
            deps.notify({ kind: "voice_command_refused", id: run.id, reason: "tutorial" });
          }
          if (!pending || handoff !== pending) return;
          if (outcome !== "ran") {
            const queued = pending.queue;
            handoff = null;
            const current = active();
            for (const line of queued) applyFinishedLine(line, current);
            if (targets.size === 0) void stop();
            return;
          }
          pending.timer = setTimeout(onHandoffTimeout, HANDOFF_LIMIT_MS);
        });
        return;
      }
      if (deps.voiceCommandsAllowed?.() === false) {
        deps.stats.recordInterpreter(interpreterMs, 0, 0, 0, 0, 1);
        deps.notify({ kind: "voice_command_refused", id: run.id, reason: "tutorial" });
        return;
      }
      const voice = target?.voice;
      if (!voice) {
        deps.stats.recordInterpreter(interpreterMs, 0, 0, 0, 1, 0);
        deps.notify({ kind: "voice_command_unavailable", id: run.id });
        return;
      }
      const voiceOutcome: VoiceOutcome = voice(run);
      if (voiceOutcome === "unavailable") {
        deps.stats.recordInterpreter(interpreterMs, 0, 0, 0, 1, 0);
        deps.notify({ kind: "voice_command_unavailable", id: run.id });
        return;
      }
      deps.stats.recordInterpreter(interpreterMs, 0, 0, voiceOutcome === "ran" ? 1 : 0);
      if (voiceOutcome === "ran") {
        deps.notify({ kind: "voice_command", ...run });
      } else if (voiceOutcome === "empty") {
        deps.notify(
          run.that ? { kind: "voice_that_empty" } : { kind: "voice_command_empty", id: run.id }
        );
      } else if (voiceOutcome === "refused" && run.that) {
        deps.notify({ kind: "voice_that_refused" });
      }
      return;
    }
    deps.stats.recordInterpreter(
      interpreterMs,
      result.kind === "edits" ? (result.spokenPunctuationCount ?? 0) : 0,
      result.kind === "scratch" ? 1 : 0,
      0
    );
    if (result.kind === "scratch") {
      const outcome = target?.scratch?.() ?? "empty";
      if (outcome === "refused") deps.notify({ kind: "scratch_refused" });
      else if (outcome === "empty") deps.notify({ kind: "scratch_empty" });
      return;
    }
    if (target?.secret && result.edits.length > 0) {
      deps.notify({ kind: "field_secret_refused" });
    } else if (target) {
      const outcome = target.apply(result.edits);
      if (outcome === "layout_ignored") deps.notify({ kind: "field_layout_ignored" });
    } else if (result.edits.length > 0) {
      const orphanText = editsToOrphanText(result.edits);
      deps.copyText(orphanText).then(
        () => deps.notify({ kind: "orphan_copied" }),
        () => deps.notify({ kind: "orphan_lost", text: orphanText })
      );
    }
    if (result.capsLock !== undefined) {
      deps.notify({ kind: "caps_lock", on: result.capsLock });
    }
  };

  const onHandoffTimeout = () => {
    const pending = handoff;
    if (!pending) return;
    handoff = null;
    const queued = pending.queue;
    const current = active();
    if (current) {
      for (const line of queued) applyFinishedLine(line, current);
      return;
    }
    for (const line of queued) applyFinishedLine(line, null);
    void Promise.resolve(stop()).then(() => deps.notify({ kind: "handoff_no_editor" }));
  };

  const onEvent = (event: DictationEvent) => {
    if (recording) {
      onRecordingEvent(recording, event);
      return;
    }
    if (draining) return;
    switch (event.type) {
      case "level":
        set({ level: event.rms });
        return;
      case "partial":
        if (handoff) return;
        showPartial(event.text);
        return;
      case "final": {
        deps.stats.record(event.latencyMs);
        if (handoff) {
          handoff.queue.push(event.text);
          return;
        }
        showPartial("");
        applyFinishedLine(event.text, active());
        return;
      }
      case "error":
        deps.notify({ kind: "error", code: event.code });
        void stop();
        return;
    }
  };

  async function start(): Promise<void> {
    if (deps.isEnabled?.() === false) return;
    if (starting) return starting;
    if (claiming) return;
    if (snapshot.status !== "idle") return;
    const target = active();
    if (!target) {
      deps.notify({ kind: "error", code: "no_target" });
      return;
    }
    const language = override ?? target.language();
    const spec = deps.modelFor(language);
    if (!spec) {
      deps.notify({ kind: "error", code: "model_missing", language });
      return;
    }
    stopRequested = false;
    set({ status: "loading", language, modelId: spec.id });
    starting = (async () => {
      try {
        await deps.host.load(spec, language);
        if (stopRequested || deps.isEnabled?.() === false) {
          set({ status: "idle", level: 0 });
          return;
        }
        await deps.host.start(onEvent);
        if (stopRequested || deps.isEnabled?.() === false) {
          await deps.host.stop();
          showPartial("");
          set({ status: "idle", level: 0 });
          return;
        }
        set({ status: "listening" });
        if (!quiet) deps.notify({ kind: "started", language });
      } catch (error) {
        set({ status: "idle", level: 0 });
        deps.notify({
          kind: "error",
          code: toDictationError(error, "engine_crashed").code,
        });
      }
    })();
    try {
      await starting;
    } finally {
      starting = null;
    }
  }

  async function stop(): Promise<void> {
    if (claiming) await claiming;
    if (recording) {
      const wasRunning = recording.paused;
      recording.resume = false;
      recording.paused = false;
      await endRecording(recording, { kind: "cancelled" });
      if (wasRunning) deps.notify({ kind: "stopped" });
      return;
    }
    if (ending) await ending;
    if (handoff) closeHandoff();
    if (snapshot.status === "loading") {
      stopRequested = true;
      await starting;
      return;
    }
    if (stopping) return stopping;
    if (snapshot.status !== "listening") return;
    set({ status: "stopping" });
    stopping = (async () => {
      try {
        await deps.host.stop();
      } catch (error) {
        deps.notify({
          kind: "error",
          code: toDictationError(error, "engine_crashed").code,
        });
      } finally {
        showPartial("");
        set({ status: "idle", level: 0 });
        if (!quiet) deps.notify({ kind: "stopped" });
      }
    })();
    try {
      await stopping;
    } finally {
      stopping = null;
    }
  }

  const onRecordingEvent = (current: Recording, event: DictationEvent) => {
    switch (event.type) {
      case "level":
        set({ level: event.rms });
        return;
      case "partial":
        return;
      case "final": {
        const text = heardPhrase(event.text, current.language);
        if (text === "") return;
        void endRecording(current, { kind: "heard", text });
        return;
      }
      case "error":
        void endRecording(current, { kind: "error", code: event.code });
        return;
    }
  };

  const endRecording = (current: Recording, result: PhraseRecordingResult): Promise<void> => {
    if (recording !== current) return ending ?? Promise.resolve();
    recording = null;
    draining = true;
    set({ recording: false });
    current.settle(result);
    const run = (async () => {
      quiet = true;
      try {
        const hostStarted = await current.startup;
        if (hostStarted) {
          set({ status: "stopping" });
          try {
            await deps.host.stop();
          } catch {}
        }
        draining = false;
        set({ status: "idle", level: 0, language: null, modelId: null });
        if (current.resume && deps.isEnabled?.() !== false && active()) {
          await start();
        } else if (current.paused) {
          quiet = false;
          deps.notify({ kind: "stopped" });
        }
      } finally {
        draining = false;
        quiet = false;
      }
    })();
    ending = run;
    void run.finally(() => {
      if (ending === run) ending = null;
    });
    return run;
  };

  async function recordPhrase(language: DictationLanguage): Promise<PhraseRecordingResult> {
    if (recording || claiming) return { kind: "busy" };
    if (deps.isEnabled?.() === false) return { kind: "error", code: "unsupported" };
    let release: () => void = () => {};
    claiming = new Promise<void>((resolve) => {
      release = resolve;
    });
    let settle: (result: PhraseRecordingResult) => void = () => {};
    const result = new Promise<PhraseRecordingResult>((resolve) => {
      settle = resolve;
    });
    let spec: ModelSpec | null;
    let current: Recording;
    try {
      if (ending) await ending;
      spec = deps.modelFor(language);
      if (!spec) return { kind: "error", code: "model_missing", language };
      if (starting) await starting;
      if (stopping) await stopping;
      const resume = snapshot.status === "listening";
      if (handoff) closeHandoff();
      if (resume) {
        set({ status: "stopping" });
        try {
          await deps.host.stop();
        } catch {}
        showPartial("");
      }
      current = { language, paused: resume, resume, settle, startup: Promise.resolve(false) };
      recording = current;
      set({ recording: true, status: "loading", language, modelId: spec.id, level: 0 });
    } finally {
      claiming = null;
      release();
    }
    let failure: unknown = null;
    const loaded = spec;
    current.startup = (async () => {
      try {
        await deps.host.load(loaded, language);
        if (recording !== current) return false;
        await deps.host.start(onEvent);
        return true;
      } catch (error) {
        failure = error;
        return false;
      }
    })();
    void current.startup.then((hostStarted) => {
      if (recording !== current) return;
      if (failure !== null) {
        void endRecording(current, {
          kind: "error",
          code: toDictationError(failure, "engine_crashed").code,
        });
      } else if (hostStarted) {
        set({ status: "listening" });
      }
    });
    return result;
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    register(target) {
      targets.set(target.id, target);
      set({ hasTarget: true });
      return () => {
        const wasActive = active()?.id === target.id;
        targets.delete(target.id);
        const index = focusOrder.indexOf(target.id);
        if (index >= 0) focusOrder.splice(index, 1);
        set({ hasTarget: targets.size > 0 });
        if (!wasActive) return;
        const next = active();
        if (next && !next.secret) next.showPartial(partial);
        else if (handoff) return;
        else if (recording) recording.resume = false;
        else if (snapshot.status === "listening" || snapshot.status === "loading") void stop();
      };
    },
    focus(targetId) {
      const target = targets.get(targetId);
      if (!target) return;
      const pending = handoff;
      let previous: DictationTarget | null = null;
      for (let i = focusOrder.length - 1; i >= 0; i--) {
        const candidate = targets.get(focusOrder[i]);
        if (!candidate) continue;
        previous = candidate;
        break;
      }
      const index = focusOrder.indexOf(targetId);
      if (index >= 0) focusOrder.splice(index, 1);
      focusOrder.push(targetId);
      if (pending) {
        if (pending.timer) clearTimeout(pending.timer);
        handoff = null;
        target.resetScratch?.();
        for (const line of pending.queue) applyFinishedLine(line, target);
        return;
      }
      if (previous && previous.id !== targetId) {
        previous.resetScratch?.();
        if (partial) {
          if (!previous.secret) previous.showPartial("");
          const next = targets.get(targetId);
          if (next && !next.secret) next.showPartial(partial);
        }
      }
    },
    async toggle() {
      if (snapshot.status === "idle") await start();
      else await stop();
    },
    start,
    stop,
    async setLanguage(language) {
      override = language;
      if (snapshot.status === "idle") return;
      await stop();
      await start();
    },
    languageOverride: () => override,
    recordPhrase,
    async cancelRecording() {
      if (claiming) await claiming;
      if (recording) await endRecording(recording, { kind: "cancelled" });
    },
  };
}
