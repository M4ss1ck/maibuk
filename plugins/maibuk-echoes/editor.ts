import type { PluginApiEventId, PluginApiEvents, PluginClient } from "@/plugin-sdk";
import { type EchoPaletteId } from "./colors";
import { findEchoesWithTokens } from "./find-echoes";
import {
  ECHO_HIGHLIGHT_KINDS,
  ECHO_PAINT_LIMIT,
  type EchoHighlightSets,
  type EchoNavigationEntry,
  type EchoTranslate,
  type PluginEchoHighlightKind,
  buildEchoList,
  createEchoTranslator,
  echoAnnouncement,
  echoHighlightSets,
  echoHighlightsOff,
  echoNoEchoes,
  paintWindow,
  stepFrom,
} from "./highlights";
import {
  readColorByEcho,
  readEchoPalette,
  readEchoesSettings,
  readEditorKinds,
  readHighlightsOn,
  toEditorFindOptions,
  writeHighlightsOn,
} from "./settings";

const RECOMPUTE_RING_MAX = 200;
const RECOMPUTE_MEASURE = "echoes.recompute";
const recomputeDurations: number[] = [];
(globalThis as unknown as { __maibukEchoesRecomputeMs?: number[] }).__maibukEchoesRecomputeMs =
  recomputeDurations;

function nowMs(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function"
    ? performance.now()
    : 0;
}

function recordRecompute(startedAt: number): void {
  const endedAt = nowMs();
  recomputeDurations.push(endedAt - startedAt);
  if (recomputeDurations.length > RECOMPUTE_RING_MAX) recomputeDurations.shift();
  if (typeof performance === "undefined" || typeof performance.measure !== "function") return;
  try {
    performance.clearMeasures?.(RECOMPUTE_MEASURE);
    performance.measure(RECOMPUTE_MEASURE, { start: startedAt, end: endedAt });
  } catch {}
}

export interface EchoEditorClient {
  editor: Pick<PluginClient["editor"], "getContent" | "getSelection" | "reveal" | "setHighlights">;
  notifications: Pick<PluginClient["notifications"], "show">;
  toolbar: Pick<PluginClient["toolbar"], "setPressed">;
  language: Pick<PluginClient["language"], "get">;
  storage: Pick<PluginClient["storage"], "get" | "set" | "delete" | "keys">;
  on: PluginClient["on"];
}

type ContentResult = Awaited<ReturnType<EchoEditorClient["editor"]["getContent"]>>;

type ContentOk = Extract<ContentResult, { status: "ok" }>;

type EntityTarget = ContentOk["entity"];

type SelectionResult = Awaited<ReturnType<EchoEditorClient["editor"]["getSelection"]>>;

export interface EchoEditorController {
  toggleHighlights(): Promise<void>;
  nextEcho(): Promise<void>;
  previousEcho(): Promise<void>;
  refresh(): Promise<void>;
  readonly ready: Promise<void>;
}

interface EchoEditorState {
  on: boolean;
  entity: EntityTarget | null;
  list: readonly EchoNavigationEntry[];
  window: { start: number; end: number };
  empty: Record<PluginEchoHighlightKind, boolean>;
  index: number | null;
  uiLanguage: string;
  detectionLanguage: string;
}

function sameEntity(a: EntityTarget, b: EntityTarget): boolean {
  return a.kind === b.kind && a.id === b.id;
}

function languageOrNull(value: string | null | undefined): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

export function createEchoEditor(client: EchoEditorClient): EchoEditorController {
  const state: EchoEditorState = {
    on: false,
    entity: null,
    list: [],
    window: { start: 0, end: 0 },
    empty: { repetition: false, info: false, warning: false },
    index: null,
    uiLanguage: "en",
    detectionLanguage: "en",
  };

  let focusEpoch = 0;
  let lastFocused: EntityTarget | null = null;

  let toggledByAuthor = false;

  let running = false;
  let pending = false;

  const translate = (): EchoTranslate => createEchoTranslator(state.uiLanguage);

  function detectionLanguageOf(content: ContentOk): string {
    return languageOrNull(content.language) ?? state.uiLanguage;
  }

  async function notify(message: string): Promise<void> {
    try {
      await client.notifications.show({ variant: "info", message });
    } catch {}
  }

  async function paint(
    sets: EchoHighlightSets,
    entity?: EntityTarget,
    force = false
  ): Promise<void> {
    if (
      entity !== undefined &&
      (!state.on || state.entity === null || !sameEntity(state.entity, entity))
    ) {
      return;
    }
    const tasks: Promise<void>[] = [];
    for (const kind of ECHO_HIGHLIGHT_KINDS) {
      const ranges = sets[kind];
      const isEmpty = ranges.length === 0;
      if (!force && isEmpty && state.empty[kind]) continue;
      state.empty[kind] = isEmpty;
      tasks.push(
        (async () => {
          try {
            await client.editor.setHighlights({ kind, ranges: [...ranges] });
          } catch {}
        })()
      );
    }
    await Promise.all(tasks);
  }

  async function enabledKinds(): Promise<{
    settings: Awaited<ReturnType<typeof readEchoesSettings>>;
    kinds: Awaited<ReturnType<typeof readEditorKinds>>;
    colors: boolean;
    palette: EchoPaletteId;
  }> {
    const [settings, kinds, colors, palette] = await Promise.all([
      readEchoesSettings(client),
      readEditorKinds(client),
      readColorByEcho(client),
      readEchoPalette(client),
    ]);
    return { settings, kinds, colors, palette };
  }

  async function apply(text: string, entity: EntityTarget, caret: number): Promise<void> {
    const { settings, kinds, colors, palette } = await enabledKinds();
    if (!state.on || state.entity === null || !sameEntity(state.entity, entity)) return;
    const t = translate();
    const startedAt = nowMs();
    const { echoes, chapters } = findEchoesWithTokens(
      text,
      state.detectionLanguage,
      toEditorFindOptions(settings, kinds)
    );
    const list = buildEchoList(echoes, kinds, text, chapters);
    const { start, end } = paintWindow(list, caret, ECHO_PAINT_LIMIT);
    const sets = echoHighlightSets(list.slice(start, end), t, { colors, palette });
    recordRecompute(startedAt);
    await paint(sets, entity);
    if (!state.on || state.entity === null || !sameEntity(state.entity, entity)) return;
    state.list = list;
    state.window = { start, end };
  }

  async function recomputeOnce(): Promise<void> {
    const [content, selection] = await Promise.all([
      client.editor.getContent(),
      client.editor.getSelection(),
    ]);
    if (content.status !== "ok") return;
    if (!state.on || state.entity === null || !sameEntity(content.entity, state.entity)) return;
    const caret = selection.status === "ok" ? selection.range.from : 0;
    state.detectionLanguage = detectionLanguageOf(content);
    await apply(content.content.text, content.entity, caret);
  }

  async function recompute(): Promise<void> {
    if (!state.on) return;
    if (running) {
      pending = true;
      return;
    }
    running = true;
    try {
      do {
        pending = false;
        await recomputeOnce();
      } while (pending && state.on);
    } finally {
      running = false;
    }
  }

  async function clear(): Promise<void> {
    await paint({ repetition: [], info: [], warning: [] }, undefined, true);
  }

  function setOn(value: boolean): void {
    state.on = value;
    void client.toolbar.setPressed({ button: "toggleHighlights", pressed: value }).catch(() => {});
  }

  function forget(): void {
    state.entity = null;
    state.list = [];
    state.window = { start: 0, end: 0 };
    state.index = null;
    state.empty = { repetition: false, info: false, warning: false };
  }

  function resetState(): void {
    setOn(false);
    forget();
  }

  function turnOff(): Promise<void> {
    resetState();
    return clear();
  }

  async function activate(content: ContentOk, selection: SelectionResult): Promise<void> {
    forget();
    state.entity = content.entity;
    state.detectionLanguage = detectionLanguageOf(content);
    const caret = selection.status === "ok" ? selection.range.from : 0;
    await apply(content.content.text, content.entity, caret);
  }

  async function readFocused(): Promise<{ content: ContentOk; selection: SelectionResult } | null> {
    const epoch = focusEpoch;
    const [content, selection] = await Promise.all([
      client.editor.getContent(),
      client.editor.getSelection(),
    ]);
    if (content.status !== "ok") return null;
    if (
      focusEpoch !== epoch &&
      (lastFocused === null || !sameEntity(lastFocused, content.entity))
    ) {
      return null;
    }
    return { content, selection };
  }

  async function repaintAround(index: number): Promise<void> {
    if (!state.on || state.entity === null) return;
    const caret = state.list[index]?.from ?? 0;
    const { start, end } = paintWindow(state.list, caret, ECHO_PAINT_LIMIT);
    state.window = { start, end };
    const sets = echoHighlightSets(state.list.slice(start, end), translate());
    await paint(sets, state.entity);
  }

  async function step(direction: "next" | "previous"): Promise<void> {
    const t = translate();
    if (!state.on) {
      await notify(echoHighlightsOff(t));
      return;
    }
    if (state.list.length === 0) {
      await notify(echoNoEchoes(t));
      return;
    }
    const selection = await client.editor.getSelection();
    const caret = selection.status === "ok" ? selection.range.from : null;
    const index = stepFrom(state.list, caret, direction, state.index);
    if (index === null) return;
    state.index = index;
    const entry = state.list[index];
    await client.editor.reveal({ range: { from: entry.from, to: entry.to } });
    if (index < state.window.start || index >= state.window.end) await repaintAround(index);
    await notify(echoAnnouncement(state.list, index, t));
  }

  async function closeIfNoEditor(): Promise<void> {
    if (state.entity === null) return;
    const epoch = focusEpoch;
    const content = await client.editor.getContent().catch(() => null);
    if (focusEpoch !== epoch) return;
    if (
      content !== null &&
      content.status === "ok" &&
      state.entity !== null &&
      sameEntity(content.entity, state.entity)
    ) {
      return;
    }
    forget();
  }

  async function switchTo(entity: EntityTarget, epoch: number): Promise<void> {
    const previous = state.entity;
    forget();
    if (previous !== null) await clear();
    const [content, selection] = await Promise.all([
      client.editor.getContent(),
      client.editor.getSelection(),
    ]);
    if (focusEpoch !== epoch || !state.on || state.entity !== null) return;
    if (content.status !== "ok" || !sameEntity(content.entity, entity)) return;
    await activate(content, selection);
  }

  async function restore(): Promise<void> {
    const on = await readHighlightsOn(client);
    if (!on || toggledByAuthor) return;
    setOn(true);
    const focused = await readFocused();
    if (focused === null || !state.on || state.entity !== null) return;
    await activate(focused.content, focused.selection);
  }

  function listen<E extends PluginApiEventId>(
    event: E,
    handler: (payload: PluginApiEvents[E]) => void | Promise<void>
  ): void {
    void client.on(event, handler).catch(() => {});
  }

  listen("editor.contentChanged", (payload) => {
    if (!state.on || state.entity === null || !sameEntity(payload.entity, state.entity)) return;
    return recompute();
  });

  listen("editor.focusChanged", (payload) => {
    focusEpoch++;
    const epoch = focusEpoch;
    lastFocused = payload.entity;
    if (payload.entity === null) {
      return closeIfNoEditor();
    }
    if (!state.on || (state.entity !== null && sameEntity(payload.entity, state.entity))) return;
    return switchTo(payload.entity, epoch);
  });

  listen("language.changed", (payload) => {
    state.uiLanguage = payload.language;
    return recompute();
  });

  void client.language
    .get()
    .then((value) => {
      state.uiLanguage = value.language;
    })
    .catch(() => {});

  const ready = restore().catch(() => {});

  return {
    async toggleHighlights() {
      toggledByAuthor = true;
      try {
        if (state.on) {
          await turnOff();
          await writeHighlightsOn(client, false);
          return;
        }
        const focused = await readFocused();
        if (focused === null) return;
        setOn(true);
        await activate(focused.content, focused.selection);
        await writeHighlightsOn(client, true);
        if (state.on && state.list.length === 0) await notify(echoNoEchoes(translate()));
      } catch {}
    },

    async nextEcho() {
      try {
        await step("next");
      } catch {}
    },

    async previousEcho() {
      try {
        await step("previous");
      } catch {}
    },

    async refresh() {
      await recompute();
    },

    ready,
  };
}
