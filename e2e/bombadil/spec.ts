import { always } from "@antithesishq/bombadil";
import { isAction, type Range } from "@antithesishq/bombadil/actions";
import {
  actions,
  extract,
  type Point,
  registerCustomAction,
  weighted,
} from "@antithesishq/bombadil/browser";
import {
  back,
  clicks,
  forward,
  hovers,
  inputs,
  reload,
  scroll,
  waitOnce,
} from "@antithesishq/bombadil/browser/defaults/actions";
import { noResourceLeak } from "@antithesishq/bombadil/browser/extras/resources";

export * from "@antithesishq/bombadil/browser/defaults/properties";

const BOOK = "/book/d389320a-673f-48ed-a57b-05285bb4185d";
const NOTE = "/notes/9576a488-b655-41de-91bc-bb31e0933eed";

const path = extract((state) => state.window.location.pathname);
const loaded = extract((state) => state.document.querySelectorAll("button").length > 2);
const inScope = () => /^\/(book\/[^/]+|notes(\/[^/]+)?)?$/.test(path.current);

const SETTLE_MS = 600;

// Keeps the last text shown as saved in sessionStorage, and compares it with the
// first text the same Chapter or Note shows after the page loads again.
const reloadCheck = extract((state) => {
  const win = state.window as any;
  const dom = state.document.querySelector(".ProseMirror") as any;
  const save = state.document.querySelector("[data-save-state]")?.getAttribute("data-save-state");
  if (!dom?.editor || !save) return null;
  const fiberKey = Object.keys(dom.parentElement).find((key) => key.startsWith("__reactFiber$"));
  let fiber = fiberKey ? dom.parentElement[fiberKey] : null;
  while (fiber && !fiber.memoizedProps?.pluginEntity) fiber = fiber.return;
  if (!fiber) return null;
  const { kind, id } = fiber.memoizedProps.pluginEntity;
  const key = `bombadil:${kind}:${id}`;
  const text: string = dom.editor.getText();
  win.__bombadilSeen ??= {};
  const firstSight = !win.__bombadilSeen[key];
  win.__bombadilSeen[key] = true;
  const before = win.sessionStorage.getItem(key);
  const lost = firstSight && before !== null && before !== text ? { key, before, after: text } : null;
  // The editor holds an edit for 300 ms before Save Status shows it as pending,
  // so a text counts as saved only once it has stood unchanged for longer.
  const now = win.performance.now();
  if (win.__bombadilLast?.key !== key || win.__bombadilLast.text !== text) {
    win.__bombadilLast = { key, text, since: now };
    if (!firstSight) win.sessionStorage.removeItem(key);
  }
  const settled = now - win.__bombadilLast.since > SETTLE_MS;
  if (save !== "saved" && save !== "idle") win.sessionStorage.removeItem(key);
  else if (settled) win.sessionStorage.setItem(key, text);
  return { key, save, text, compared: firstSight && before !== null, lost };
});

export const savedTextSurvivesReload = always(() => !reloadCheck.current?.lost);

const undoResult = extract((state) => (state.window as any).__bombadilUndo ?? null);
const undoRedo = registerCustomAction("undoRedo", async (document, window, steps: number) => {
  const editor = (document.querySelector(".ProseMirror") as any)?.editor;
  if (!editor) return;
  const before = editor.getText();
  let undone = 0;
  while (undone < steps && editor.can().undo() && editor.commands.undo()) undone++;
  const middle = editor.getText();
  for (let i = 0; i < undone; i++) editor.commands.redo();
  (window as any).__bombadilUndo = { undone, before, middle, after: editor.getText() };
});

export const undoThenRedoKeepsText = always(
  () => undoResult.current === null || undoResult.current.before === undoResult.current.after
);

export const noDomLeak = noResourceLeak({
  metric: "dom_nodes",
  growthLimit: 30_000,
  windowMillis: 60_000,
});
export const noListenerLeak = noResourceLeak({
  metric: "js_event_listeners",
  growthLimit: 25_000,
  windowMillis: 60_000,
});

const outOfScopeRects = extract((state) =>
  [...state.document.querySelectorAll("a[href], [data-tutorial='book-editor.cover']")]
    .filter((element) => {
      const href = element.getAttribute("href");
      return href === null || !/^\/(book\/[^/]+|notes(\/[^/]+)?)?$/.test(href);
    })
    .map((element) => {
      const { left, top, right, bottom } = element.getBoundingClientRect();
      return { left, top, right, bottom };
    })
);
const isOutOfScope = ({ x, y }: Point<Range>) =>
  outOfScopeRects.current.some(
    (rect) =>
      typeof x === "number" &&
      typeof y === "number" &&
      x >= rect.left &&
      x <= rect.right &&
      y >= rect.top &&
      y <= rect.bottom
  );

const editorFocused = extract(
  (state) => state.document.activeElement?.classList.contains("ProseMirror") ?? false
);
const hasEditor = extract((state) => state.document.querySelector(".ProseMirror") !== null);
const goTo = registerCustomAction("goTo", async (_document, window, to: string) => {
  window.location.assign(to);
});
const focusEditor = registerCustomAction("focusEditor", async (document) => {
  (document.querySelector(".ProseMirror") as any)?.editor?.commands.focus();
});

const settle = registerCustomAction("settle", async (document, window) => {
  const state = () =>
    document.querySelector("[data-save-state]")?.getAttribute("data-save-state");
  const end = window.performance.now() + 5_000;
  await new Promise((resolve) => window.setTimeout(resolve, 700));
  while (state() === "pending" && window.performance.now() < end) {
    await new Promise((resolve) => window.setTimeout(resolve, 100));
  }
});

const key = (code: number, modifiers: { ctrl?: boolean; shift?: boolean } = {}) => ({
  PressKey: { code, ...modifiers },
});
const typing = actions(() => [
  { TypeText: { text: { Text: [1, 30] as [number, number] } } },
  { TypeText: { text: { Regexp: "[a-z]{1,8} [a-z]{1,8}[.,?!] " } } },
  { TypeText: { text: { Regexp: "(# |- |1\\. |> |/|\\[\\[|\\*\\*b\\*\\*|```)" } } },
  key(13),
  key(8),
  key(37),
  key(38),
  key(39),
  key(40),
  key(37, { shift: true }),
  key(38, { shift: true }),
  key(90, { ctrl: true }),
  key(90, { ctrl: true, shift: true }),
  key(66, { ctrl: true }),
  key(83, { ctrl: true }),
  key(65, { ctrl: true }),
  key(27),
]).when(editorFocused);

const explore = weighted([
  [40, clicks.filter((a) => !(isAction(a, "Click") && isOutOfScope(a.Click.point)))],
  [60, typing],
  [15, actions(() => [focusEditor()]).when(() => hasEditor.current && !editorFocused.current)],
  [8, actions(() => [1, 3, 8].map((steps) => undoRedo(steps))).when(hasEditor)],
  [10, inputs],
  [3, actions(() => [settle()]).when(hasEditor)],
  [3, hovers],
  [3, scroll],
  [3, reload],
  [3, back],
  [2, forward],
  [10, waitOnce],
  [2, actions(() => [goTo(BOOK), goTo(NOTE)])],
]).when(() => loaded.current && inScope());

const comeBack = actions(() =>
  loaded.current ? [goTo(BOOK), goTo(NOTE)] : []
).when(() => !inScope());
const waitForApp = actions(() => ["Wait" as const]).when(() => !loaded.current);

export const everything = weighted([
  [1, explore],
  [1, comeBack],
  [1, waitForApp],
]);
