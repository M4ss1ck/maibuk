import { useEffect, useRef } from "react";
import { isTypingEvent } from "@/lib/keyboard";
import { isMac } from "@/lib/platform/detect";
import { useModalStore } from "@/components/ui/modal-store";
import { useBoundShortcutIds } from "@/lib/bound-shortcuts";
import { notifyCommandBindingsChanged, registerCommandSource } from "@/lib/command-runner";
import { isTutorialStatusActive, useTutorialStore } from "@/features/tutorial/store";
import { getLiveShortcuts } from "@/lib/command-keys";
import { isIgnoredKeyEvent, stepsFromEvent } from "@/lib/shortcut-keys";
import type { CommandId, Step } from "@/lib/shortcut-registry";

export type ShortcutBinding = {
  id: CommandId;
  onTrigger: (event?: KeyboardEvent) => void;
  preventDefault?: boolean;
  allowInInput?: boolean;
  enabled?: boolean;
  deferToOtherSource?: boolean;
};

type UseShortcutsOptions = {
  enabled?: boolean;
  sequenceTimeout?: number;
};

function isTutorialShortcut(binding: ShortcutBinding): boolean {
  return binding.id === "tutorial.skip";
}

type Candidate = { binding: ShortcutBinding; steps: readonly Step[] };

const handledCommandIds = new WeakMap<KeyboardEvent, Set<CommandId>>();

const shortcutPrevented = new WeakSet<KeyboardEvent>();

type MountedShortcutSource = { getBindings: () => readonly ShortcutBinding[] };
const mountedSources: MountedShortcutSource[] = [];

function anotherSourceBinds(id: CommandId, self: MountedShortcutSource): boolean {
  return mountedSources.some(
    (source) =>
      source !== self &&
      source.getBindings().some((binding) => binding.id === id && binding.enabled !== false)
  );
}

export function useShortcuts(shortcuts: ShortcutBinding[], options: UseShortcutsOptions = {}) {
  const shortcutsRef = useRef(shortcuts);
  const sequenceRef = useRef<{ step: Step; time: number } | null>(null);
  const tutorialRunning = useTutorialStore((s) => isTutorialStatusActive(s.status));
  const isLive = (binding: ShortcutBinding) =>
    binding.enabled !== false && (!tutorialRunning || isTutorialShortcut(binding));

  const boundIds = options.enabled === false ? [] : shortcuts.filter(isLive).map((b) => b.id);
  useBoundShortcutIds(boundIds);

  const tutorialRunningRef = useRef(tutorialRunning);
  const optionsEnabledRef = useRef(options.enabled);
  useEffect(() => {
    shortcutsRef.current = shortcuts;
    tutorialRunningRef.current = tutorialRunning;
    optionsEnabledRef.current = options.enabled;
    notifyCommandBindingsChanged();
  }, [shortcuts, tutorialRunning, options.enabled]);

  const sourceRef = useRef<MountedShortcutSource | null>(null);
  if (sourceRef.current === null) {
    sourceRef.current = {
      getBindings: () => (optionsEnabledRef.current === false ? [] : shortcutsRef.current),
    };
  }

  useEffect(() => {
    const source = sourceRef.current;
    if (source === null) return;
    mountedSources.push(source);
    const unregister = registerCommandSource(source.getBindings);
    return () => {
      unregister();
      const index = mountedSources.indexOf(source);
      if (index >= 0) mountedSources.splice(index, 1);
    };
  }, []);

  useEffect(() => {
    if (options.enabled === false) return;
    const timeout = options.sequenceTimeout ?? 600;
    const mac = isMac();

    const handled = new WeakSet<KeyboardEvent>();

    const trigger = (binding: ShortcutBinding, event: KeyboardEvent) => {
      const self = sourceRef.current;
      if (binding.deferToOtherSource && self !== null && anotherSourceBinds(binding.id, self)) {
        return;
      }
      const alreadyRun = handledCommandIds.get(event);
      if (alreadyRun?.has(binding.id)) return;
      if (alreadyRun) alreadyRun.add(binding.id);
      else handledCommandIds.set(event, new Set([binding.id]));
      handled.add(event);
      if (binding.preventDefault !== false) {
        event.preventDefault();
        shortcutPrevented.add(event);
      }
      binding.onTrigger(event);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (handled.has(event)) return;
      if (isIgnoredKeyEvent(event)) return;
      if (
        event.defaultPrevented &&
        !shortcutPrevented.has(event) &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      )
        return;

      const steps = stepsFromEvent(event, mac);
      if (steps.length === 0) return;

      const isTyping = isTypingEvent(event);
      const now = Date.now();
      const candidates: Candidate[] = shortcutsRef.current
        .filter(
          (binding) =>
            binding.enabled !== false &&
            (!tutorialRunningRef.current || isTutorialShortcut(binding)) &&
            (binding.allowInInput === true || !isTyping)
        )
        .flatMap((binding) =>
          getLiveShortcuts(binding.id).map((shortcut) => ({ binding, steps: shortcut }))
        );

      const find = (predicate: (candidate: Candidate, step: Step) => boolean) => {
        for (const step of steps) {
          const match = candidates.find((candidate) => predicate(candidate, step));
          if (match) return { match, step };
        }
        return null;
      };

      const pending = sequenceRef.current;
      sequenceRef.current = null;
      if (pending && now - pending.time <= timeout) {
        const second = find(
          (candidate, step) =>
            candidate.steps.length === 2 &&
            candidate.steps[0] === pending.step &&
            candidate.steps[1] === step
        );
        if (second) {
          trigger(second.match.binding, event);
          return;
        }
      }

      const starter = find(
        (candidate, step) => candidate.steps.length === 2 && candidate.steps[0] === step
      );
      if (starter) {
        if (starter.match.binding.preventDefault !== false) {
          event.preventDefault();
          shortcutPrevented.add(event);
        }
        sequenceRef.current = { step: starter.step, time: now };
        return;
      }

      const single = find(
        (candidate, step) => candidate.steps.length === 1 && candidate.steps[0] === step
      );
      if (single) trigger(single.match.binding, event);
    };

    const handleCaptureKeyDown = (event: KeyboardEvent) => {
      const functionKey = /^F\d{1,2}$/.test(event.key);
      if (!event.ctrlKey && !event.metaKey && !event.altKey && !functionKey) return;
      handleKeyDown(event);
    };

    const removeListeners = () => {
      window.removeEventListener("keydown", handleCaptureKeyDown, true);
      window.removeEventListener("keydown", handleKeyDown);
    };
    let inFlight: KeyboardEvent | null = null;
    const trackKeyDown = (event: KeyboardEvent) => {
      inFlight = event;
    };
    const syncModalScope = () => {
      removeListeners();
      sequenceRef.current = null;
      if (useModalStore.getState().modalIds.length > 0) return;
      if (inFlight && inFlight.eventPhase !== Event.NONE) handled.add(inFlight);
      window.addEventListener("keydown", handleCaptureKeyDown, true);
      window.addEventListener("keydown", handleKeyDown);
    };
    window.addEventListener("keydown", trackKeyDown, true);
    const unsubscribe = useModalStore.subscribe((state, previous) => {
      if (state.modalIds.length !== previous.modalIds.length) syncModalScope();
    });
    syncModalScope();
    return () => {
      unsubscribe();
      removeListeners();
      window.removeEventListener("keydown", trackKeyDown, true);
    };
  }, [options.enabled, options.sequenceTimeout]);
}
