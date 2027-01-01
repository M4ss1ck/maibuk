import { extract } from "@antithesishq/bombadil/browser";

export const routes = extract((state) => {
  const seeded = state.window.localStorage.getItem("bombadil-seeded");
  return seeded ? (JSON.parse(seeded) as { book: string; note: string }) : null;
});

const SETTLE_MS = 600;

export const reloadCheck = extract((state) => {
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
  const lost =
    firstSight && before !== null && before !== text ? { key, before, after: text } : null;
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
