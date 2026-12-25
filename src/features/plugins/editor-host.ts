import {
  type Content,
  type CreateNodeFromContentOptions,
  type Editor,
  type JSONContent,
  createNodeFromContent,
  selectionToInsertionEnd,
} from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { Fragment, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import {
  type PlainTextMap,
  buildPlainTextMap,
  plainOffsetToPm,
  plainRangeToPmRange,
  pmRangeToPlainRange,
} from "@/components/editor/plain-text-offsets";
import type { PluginSelectionTarget } from "@/features/plugins/commands";
import { type PluginContentFragment, sanitizePluginHtml } from "@/features/plugins/library";
import type {
  PluginApiInput,
  PluginEditorApplied,
  PluginEditorContentResult,
  PluginEditorEntity,
  PluginEditorSelectionResult,
  PluginEntityTarget,
  PluginHighlightKind,
  PluginHighlightSet,
  PluginRevealRange,
} from "@/features/plugins/types";
import { PluginApiError } from "@/plugin-sdk/protocol";
import { benchMarksEnabled, pluginHighlightsMeasureName } from "@/lib/bench-marks";
import { isOutsideLayer } from "@/lib/top-layer";

export const EDITOR_CONTENT_EVENT_MS = 300;

export const PENDING_REVEAL_TTL_MS = 5_000;

export const PLUGIN_EDITOR_READY_TIMEOUT_MS = 5_000;

export interface PluginEditorRegistration {
  id: string;
  editor: Editor;
  entity: PluginEditorEntity;
  language: string;
}

type HighlightMeta =
  | { type: "set"; pluginId: string; set: PluginHighlightSet }
  | { type: "clear"; pluginId: string }
  | { type: "clearAll" };

interface HighlightsState {
  sets: Map<string, PluginHighlightEntry>;
  decorations: DecorationSet;
}

interface PluginHighlightEntry {
  pluginId: string;
  set: PluginHighlightSet;
}

function highlightSetKey(pluginId: string, kind: PluginHighlightKind): string {
  return `${pluginId}\u0000${kind}`;
}

interface EditorEntry {
  id: string;
  entity: PluginEditorEntity;
  language: string;
  editor: Editor;
  key: PluginKey<HighlightsState>;
  contentTimer: ReturnType<typeof setTimeout> | null;
  dispose: () => void;
}

interface PendingReveal {
  range: PluginRevealRange;
  at: number;
}

interface EditorReadyWaiter {
  entity: PluginEntityTarget;
  timer: ReturnType<typeof setTimeout>;
  settle: (ready: boolean) => void;
}

const editors = new Map<string, EditorEntry>();
const pendingReveals = new Map<string, PendingReveal>();
const revealedEntities = new WeakMap<Editor, string>();
const editorReadyWaiters = new Set<EditorReadyWaiter>();
const contentListeners = new Set<(entity: PluginEditorEntity) => void>();
const focusListeners = new Set<(entity: PluginEditorEntity | null) => void>();
const selectionListeners = new Set<() => void>();

let focusedId: string | null = null;
let lastTargetKey: string | null = null;
let targetAnnouncementPending = false;
let lastSelectionTarget: PluginSelectionTarget | null = null;

function entityKey(entity: PluginEditorEntity): string {
  return `${entity.kind}:${entity.id}`;
}

const plainTextMaps = new WeakMap<ProseMirrorNode, PlainTextMap>();

function plainTextMapFor(doc: ProseMirrorNode): PlainTextMap {
  let map = plainTextMaps.get(doc);
  if (map === undefined) {
    map = buildPlainTextMap(doc);
    plainTextMaps.set(doc, map);
  }
  return map;
}

function isUsable(entry: EditorEntry): boolean {
  return !entry.editor.isDestroyed && !isOutsideLayer(entry.editor.view.dom);
}

function resolveTargetEditor(): EditorEntry | null {
  const focused = focusedId === null ? undefined : editors.get(focusedId);
  if (focused !== undefined) return isUsable(focused) ? focused : null;
  let only: EditorEntry | null = null;
  for (const entry of editors.values()) {
    if (!isUsable(entry)) continue;
    if (only !== null) return null;
    only = entry;
  }
  return only;
}

function findEditorForEntity(entity: PluginEditorEntity): EditorEntry | null {
  const key = entityKey(entity);
  for (const entry of editors.values()) {
    if (entityKey(entry.entity) === key && isUsable(entry)) return entry;
  }
  return null;
}

function announceTarget(): void {
  targetAnnouncementPending = false;
  const entity = resolveTargetEditor()?.entity ?? null;
  const key = entity === null ? null : entityKey(entity);
  if (lastTargetKey === key) return;
  lastTargetKey = key;
  for (const listener of [...focusListeners]) listener(entity);
  notifySelectionChanged();
}

export function commitPluginEditorTarget(): void {
  if (!targetAnnouncementPending) return;
  if (focusedId !== null && !editors.has(focusedId)) focusedId = null;
  announceTarget();
}

function setFocused(id: string | null): void {
  focusedId = id;
  announceTarget();
}

function notifySelectionChanged(): void {
  for (const listener of [...selectionListeners]) listener();
}

function notifyContentChanged(entry: EditorEntry): void {
  if (contentListeners.size === 0) return;
  if (entry.contentTimer !== null) clearTimeout(entry.contentTimer);
  entry.contentTimer = setTimeout(() => {
    entry.contentTimer = null;
    if (!editors.has(entry.id)) return;
    for (const listener of [...contentListeners]) listener(entry.entity);
  }, EDITOR_CONTENT_EVENT_MS);
}

function highlightColorStyle(color: string): string {
  return `background-color: color-mix(in srgb, ${color} 22%, transparent); text-decoration-color: ${color};`;
}

function buildHighlightDecorations(
  doc: ProseMirrorNode,
  sets: Map<string, PluginHighlightEntry>
): DecorationSet {
  if (sets.size === 0) return DecorationSet.empty;
  const map = plainTextMapFor(doc);
  const decorations: Decoration[] = [];
  for (const { pluginId, set } of sets.values()) {
    for (const range of set.ranges) {
      const pm = plainRangeToPmRange(map, range.from, range.to);
      if (pm === null) continue;
      decorations.push(
        Decoration.inline(pm.from, pm.to, {
          nodeName: "span",
          class: `plugin-highlight plugin-highlight--${set.kind}`,
          role: "mark",
          "data-plugin-highlight": pluginId,
          ...(range.label
            ? { "aria-description": range.label, "data-plugin-highlight-label": range.label }
            : {}),
          ...(range.color ? { style: highlightColorStyle(range.color) } : {}),
        })
      );
    }
  }
  return decorations.length > 0 ? DecorationSet.create(doc, decorations) : DecorationSet.empty;
}

function createHighlightsPlugin(entryId: string): {
  key: PluginKey<HighlightsState>;
  plugin: Plugin<HighlightsState>;
} {
  const key = new PluginKey<HighlightsState>(`pluginHighlights-${entryId}`);

  const plugin = new Plugin<HighlightsState>({
    key,
    state: {
      init: () => ({ sets: new Map(), decorations: DecorationSet.empty }),
      apply: (tr, value) => {
        const mapped = tr.docChanged
          ? { sets: value.sets, decorations: value.decorations.map(tr.mapping, tr.doc) }
          : value;
        const meta = tr.getMeta(key) as HighlightMeta | undefined;
        if (!meta) return mapped;
        if (meta.type === "clearAll") {
          return { sets: new Map(), decorations: DecorationSet.empty };
        }
        const sets = new Map(mapped.sets);
        if (meta.type === "clear") {
          let changed = false;
          for (const [key, entry] of sets) {
            if (entry.pluginId === meta.pluginId) {
              sets.delete(key);
              changed = true;
            }
          }
          if (!changed) return mapped;
        } else if (meta.set.ranges.length === 0) {
          const key = highlightSetKey(meta.pluginId, meta.set.kind);
          if (!sets.has(key)) return mapped;
          sets.delete(key);
        } else {
          sets.set(highlightSetKey(meta.pluginId, meta.set.kind), {
            pluginId: meta.pluginId,
            set: meta.set,
          });
        }
        return { sets, decorations: buildHighlightDecorations(tr.doc, sets) };
      },
    },
    props: {
      decorations(state) {
        return key.getState(state)?.decorations ?? DecorationSet.empty;
      },
    },
  });
  return { key, plugin };
}

function applyReveal(entry: EditorEntry, range: PluginRevealRange): void {
  const map = plainTextMapFor(entry.editor.state.doc);
  const pos = plainOffsetToPm(map, range.from, "start");
  entry.editor.chain().focus().setTextSelection(pos).scrollIntoView().run();
  revealedEntities.set(entry.editor, entityKey(entry.entity));
}

export function hasPluginReveal(editor: Editor, entity: PluginEditorEntity): boolean {
  return revealedEntities.get(editor) === entityKey(entity);
}

function isPendingRevealStale(pending: PendingReveal, now: number): boolean {
  return now - pending.at > PENDING_REVEAL_TTL_MS;
}

function consumePendingReveal(entry: EditorEntry): void {
  const key = entityKey(entry.entity);
  const pending = pendingReveals.get(key);
  if (pending === undefined) return;
  pendingReveals.delete(key);
  if (isPendingRevealStale(pending, Date.now())) return;
  applyReveal(entry, pending.range);
}

export function registerPluginEditor(input: PluginEditorRegistration): () => void {
  const hadFocus = focusedId === input.id;
  editors.get(input.id)?.dispose();

  const { key, plugin } = createHighlightsPlugin(input.id);
  const entry: EditorEntry = {
    id: input.id,
    entity: input.entity,
    language: input.language,
    editor: input.editor,
    key,
    contentTimer: null,
    dispose: () => {},
  };

  const onUpdate = () => notifyContentChanged(entry);
  const onFocus = () => {
    setFocused(entry.id);
    notifySelectionChanged();
  };
  const onBlur = () => notifySelectionChanged();
  const onSelectionUpdate = () => notifySelectionChanged();

  input.editor.on("update", onUpdate);
  input.editor.on("focus", onFocus);
  input.editor.on("blur", onBlur);
  input.editor.on("selectionUpdate", onSelectionUpdate);
  input.editor.registerPlugin(plugin);
  editors.set(entry.id, entry);
  if (!hasPluginReveal(entry.editor, entry.entity)) revealedEntities.delete(entry.editor);
  if (hadFocus || input.editor.isFocused) focusedId = entry.id;
  targetAnnouncementPending = true;
  notifyEditorReadyWaiters(entry);
  consumePendingReveal(entry);

  entry.dispose = () => {
    if (entry.contentTimer !== null) clearTimeout(entry.contentTimer);
    input.editor.off("update", onUpdate);
    input.editor.off("focus", onFocus);
    input.editor.off("blur", onBlur);
    input.editor.off("selectionUpdate", onSelectionUpdate);
    if (!input.editor.isDestroyed) input.editor.unregisterPlugin(key);
    editors.delete(entry.id);
    targetAnnouncementPending = true;
  };
  return entry.dispose;
}

export function requestEditorReveal(entity: PluginEntityTarget, range: PluginRevealRange): void {
  const entry = findEditorForEntity(entity);
  if (entry) {
    applyReveal(entry, range);
    return;
  }
  const now = Date.now();
  for (const [key, pending] of pendingReveals) {
    if (isPendingRevealStale(pending, now)) pendingReveals.delete(key);
  }
  pendingReveals.set(entityKey(entity), { range, at: now });
}

function waiterMatches(waiterEntity: PluginEntityTarget, registered: PluginEditorEntity): boolean {
  if (waiterEntity.kind === "book") return registered.kind === "chapter";
  return registered.kind === waiterEntity.kind && registered.id === waiterEntity.id;
}

function notifyEditorReadyWaiters(entry: EditorEntry): void {
  if (editorReadyWaiters.size === 0 || !isUsable(entry)) return;
  for (const waiter of [...editorReadyWaiters]) {
    if (waiterMatches(waiter.entity, entry.entity)) waiter.settle(true);
  }
}

export function waitForPluginEditor(
  entity: PluginEntityTarget,
  timeoutMs: number = PLUGIN_EDITOR_READY_TIMEOUT_MS
): Promise<boolean> {
  if (entity.kind === "canvas") return Promise.resolve(false);
  if (entity.kind !== "book" && findEditorForEntity(entity) !== null) {
    return Promise.resolve(true);
  }
  return new Promise<boolean>((resolve) => {
    let waiter: EditorReadyWaiter;
    const timer = setTimeout(() => waiter.settle(false), timeoutMs);
    waiter = {
      entity,
      timer,
      settle: (ready) => {
        clearTimeout(waiter.timer);
        editorReadyWaiters.delete(waiter);
        resolve(ready);
      },
    };
    editorReadyWaiters.add(waiter);
  });
}

export function flushPendingEditorReveal(id: string): void {
  const entry = editors.get(id);
  if (entry) consumePendingReveal(entry);
}

export function getPluginEditorContent(): PluginEditorContentResult {
  const entry = resolveTargetEditor();
  if (!entry) return { status: "no-target" };
  return {
    status: "ok",
    entity: entry.entity,
    language: entry.language,
    content: {
      text: entry.editor.getText(),
      html: sanitizePluginHtml(entry.editor.getHTML()),
    },
  };
}

export function getPluginEditorSelection(): PluginEditorSelectionResult {
  const entry = resolveTargetEditor();
  if (!entry) return { status: "no-target" };
  const map = plainTextMapFor(entry.editor.state.doc);
  const { from, to } = entry.editor.state.selection;
  const range = pmRangeToPlainRange(map, from, to);
  return { status: "ok", entity: entry.entity, range, text: map.text.slice(range.from, range.to) };
}

export function readPluginSelectionTarget(): PluginSelectionTarget | null {
  const entry = resolveTargetEditor();
  let next: PluginSelectionTarget | null = null;
  if (
    entry !== null &&
    !entry.editor.state.selection.empty &&
    (entry.entity.kind === "chapter" || entry.entity.kind === "note")
  ) {
    const map = plainTextMapFor(entry.editor.state.doc);
    const { from, to } = entry.editor.state.selection;
    const range = pmRangeToPlainRange(map, from, to);
    if (range.from !== range.to) {
      const text = map.text.slice(range.from, range.to);
      if (
        lastSelectionTarget !== null &&
        lastSelectionTarget.entity.kind === entry.entity.kind &&
        lastSelectionTarget.entity.id === entry.entity.id &&
        lastSelectionTarget.range.from === range.from &&
        lastSelectionTarget.range.to === range.to &&
        lastSelectionTarget.text === text
      ) {
        return lastSelectionTarget;
      }
      next = {
        kind: "selection",
        entity: { kind: entry.entity.kind, id: entry.entity.id },
        range: { from: range.from, to: range.to },
        text,
      };
    }
  }
  lastSelectionTarget = next;
  return next;
}

export function revealInFocusedEditor(range: PluginRevealRange): PluginEditorApplied {
  const entry = resolveTargetEditor();
  if (!entry) return { status: "no-target" };
  applyReveal(entry, range);
  return { status: "applied" };
}

function resolvePluginRange(
  entry: EditorEntry,
  range: PluginRevealRange
): { from: number; to: number } {
  const map = plainTextMapFor(entry.editor.state.doc);
  if (range.from < 0 || range.from > range.to || range.to > map.text.length) {
    throw new PluginApiError({
      code: "invalid-params",
      message: `range ${range.from}-${range.to} is outside the editor's text (0-${map.text.length})`,
    });
  }
  const from = plainOffsetToPm(map, range.from, "start");
  return { from, to: Math.max(from, plainOffsetToPm(map, range.to, "end")) };
}

function plainTextInlineContent(text: string): JSONContent[] {
  const nodes: JSONContent[] = [];
  text.split("\n").forEach((line, index) => {
    if (index > 0) nodes.push({ type: "hardBreak" });
    if (line.length > 0) nodes.push({ type: "text", text: line });
  });
  return nodes;
}

function fragmentFromContent(
  editor: Editor,
  content: Content,
  options?: CreateNodeFromContentOptions
): Fragment {
  const parsed = createNodeFromContent(content, editor.schema, options);
  return parsed instanceof Fragment ? parsed : Fragment.from(parsed);
}

function plainTextContent(editor: Editor, text: string): Fragment {
  const blocks = text.split(/\n{2,}/);
  if (blocks.length <= 1)
    return fragmentFromContent(editor, plainTextInlineContent(blocks[0] ?? ""));
  return fragmentFromContent(
    editor,
    blocks.map((block) => ({ type: "paragraph", content: plainTextInlineContent(block) }))
  );
}

function fragmentContent(editor: Editor, fragment: PluginContentFragment): Fragment {
  if ("html" in fragment) {
    return fragmentFromContent(editor, sanitizePluginHtml(fragment.html), {
      parseOptions: { preserveWhitespace: "full" },
    });
  }
  return plainTextContent(editor, fragment.text);
}

function applyEditorFragment(
  entry: EditorEntry,
  from: number,
  to: number,
  content: Fragment
): void {
  const { editor } = entry;
  let onlyText = true;
  let onlyBlocks = true;
  content.forEach((node) => {
    node.check();
    if (onlyText) onlyText = node.isText && node.marks.length === 0;
    if (onlyBlocks) onlyBlocks = node.isBlock;
  });

  const tr = closeHistory(editor.state.tr);
  let start = from;
  let end = to;
  if (start === end && onlyBlocks) {
    const { parent } = tr.doc.resolve(start);
    if (parent.isTextblock && !parent.type.spec.code && parent.childCount === 0) {
      start -= 1;
      end += 1;
    }
  }
  if (onlyText) {
    let text = "";
    content.forEach((node) => {
      text += node.text ?? "";
    });
    tr.insertText(text, start, end);
  } else {
    tr.replaceWith(start, end, content);
  }
  selectionToInsertionEnd(tr, tr.steps.length - 1, -1);
  editor.view.dispatch(tr);
  editor.view.dispatch(closeHistory(editor.state.tr));
}

export function insertInFocusedEditor(fragment: PluginContentFragment): PluginEditorApplied {
  const entry = resolveTargetEditor();
  if (!entry) return { status: "no-target" };
  const { from, to } = entry.editor.state.selection;
  applyEditorFragment(entry, from, to, fragmentContent(entry.editor, fragment));
  return { status: "applied" };
}

export function replaceInFocusedEditor(
  range: PluginRevealRange,
  fragment: PluginContentFragment
): PluginEditorApplied {
  const entry = resolveTargetEditor();
  if (!entry) return { status: "no-target" };
  const { from, to } = resolvePluginRange(entry, range);
  applyEditorFragment(entry, from, to, fragmentContent(entry.editor, fragment));
  return { status: "applied" };
}

export function setPluginEditorHighlights(
  pluginId: string,
  input: PluginApiInput<"editor.setHighlights">
): PluginEditorApplied {
  const entry = resolveTargetEditor();
  if (!entry) return { status: "no-target" };
  const measured = benchMarksEnabled();
  const startedAt = measured ? performance.now() : 0;
  entry.editor.view.dispatch(
    entry.editor.state.tr.setMeta(entry.key, {
      type: "set",
      pluginId,
      set: { kind: input.kind, ranges: input.ranges },
    } satisfies HighlightMeta)
  );
  if (measured) benchHighlightMeasure(pluginId, startedAt);
  return { status: "applied" };
}

function benchHighlightMeasure(pluginId: string, startedAt: number): void {
  if (typeof performance === "undefined" || typeof performance.measure !== "function") return;
  try {
    performance.measure(pluginHighlightsMeasureName(pluginId), {
      start: startedAt,
      end: performance.now(),
    });
  } catch {}
}

export function clearPluginHighlights(pluginId: string): void {
  for (const entry of editors.values()) {
    const sets = entry.key.getState(entry.editor.state)?.sets;
    if (!sets || !hasPluginSet(sets, pluginId)) continue;
    entry.editor.view.dispatch(
      entry.editor.state.tr.setMeta(entry.key, { type: "clear", pluginId } satisfies HighlightMeta)
    );
  }
}

function hasPluginSet(sets: Map<string, PluginHighlightEntry>, pluginId: string): boolean {
  for (const entry of sets.values()) {
    if (entry.pluginId === pluginId) return true;
  }
  return false;
}

export function invalidatePluginEditorWork(): void {
  const clearAll = { type: "clearAll" } satisfies HighlightMeta;
  for (const entry of editors.values()) {
    if (entry.contentTimer !== null) {
      clearTimeout(entry.contentTimer);
      entry.contentTimer = null;
    }
    entry.editor.view.dispatch(entry.editor.state.tr.setMeta(entry.key, clearAll));
  }
  pendingReveals.clear();
}

export function setPluginEditorLanguage(id: string, language: string): void {
  const entry = editors.get(id);
  if (entry === undefined || entry.language === language) return;
  entry.language = language;
  notifyContentChanged(entry);
}

export function pluginEditorTargetKey(): string | null {
  return lastTargetKey;
}

export function onEditorContentChanged(listener: (entity: PluginEditorEntity) => void): () => void {
  contentListeners.add(listener);
  return () => {
    contentListeners.delete(listener);
  };
}

export function onEditorFocusChanged(
  listener: (entity: PluginEditorEntity | null) => void
): () => void {
  focusListeners.add(listener);
  return () => {
    focusListeners.delete(listener);
  };
}

export function onPluginSelectionChanged(listener: () => void): () => void {
  selectionListeners.add(listener);
  return () => {
    selectionListeners.delete(listener);
  };
}

export function resetPluginEditorHostForTests(): void {
  for (const entry of [...editors.values()]) entry.dispose();
  editors.clear();
  pendingReveals.clear();
  for (const waiter of [...editorReadyWaiters]) waiter.settle(false);
  contentListeners.clear();
  focusListeners.clear();
  selectionListeners.clear();
  focusedId = null;
  lastTargetKey = null;
  targetAnnouncementPending = false;
  lastSelectionTarget = null;
}
