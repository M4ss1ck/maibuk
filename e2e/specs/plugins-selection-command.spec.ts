import type { Page } from "@playwright/test";
import { pressUntilFocused } from "../support/keyboard";
import { openPalette, selectPaletteCommand } from "../support/palette";
import { SEED_CHAPTERS } from "../support/seed/names";
import { type PluginSeedEntry, seedSettings } from "../support/storage";
import { expect, test } from "../support/test";

const QUOTE_PLUGIN_ID = "tracer-quote";
const QUOTE_LABEL = "Quote selection";
const SELECTED = "The storm";
const QUOTED = `tracer quoted "${SELECTED}"`;

const QUOTE_MANIFEST = JSON.stringify(
  {
    manifestVersion: 1,
    id: QUOTE_PLUGIN_ID,
    name: "Tracer Quote Fixture",
    description:
      "The E2E selection target Plugin: one selection Command that toasts the selected text.",
    author: "Maibuk",
    version: "1.0.0",
    apiVersion: "^0.1",
    entry: "index.js",
    platforms: ["web"],
    lifecycle: "persistent",
    defaultLanguage: "en",
    permissions: { required: ["editor:read"], optional: [] },
    contributes: {
      commands: [
        {
          id: "quote",
          label: QUOTE_LABEL,
          contexts: ["editor"],
          targets: ["selection"],
        },
      ],
    },
  },
  null,
  2
);

const QUOTE_INDEX = `
export function setup(port) {
  let nextId = 1;
  let ready = false;

  port.onmessage = (event) => {
    const message = event.data;
    if (typeof message !== "object" || message === null) return;
    if (message.kind !== "request") return;
    if (message.method === "health.check") {
      port.postMessage(
        JSON.stringify({ kind: "reply", id: message.id, ok: true, result: "pong" })
      );
      if (!ready) {
        ready = true;
        port.postMessage(
          JSON.stringify({
            kind: "call",
            id: nextId++,
            method: "notifications.show",
            params: { variant: "info", message: "tracer ready" },
          })
        );
      }
      return;
    }
    if (message.method === "command.run") {
      const params = message.params || {};
      const text =
        params.target && typeof params.target.text === "string" ? params.target.text : "";
      port.postMessage(
        JSON.stringify({
          kind: "call",
          id: nextId++,
          method: "notifications.show",
          params: { variant: "info", message: 'tracer quoted "' + text + '"' },
        })
      );
      port.postMessage(JSON.stringify({ kind: "reply", id: message.id, ok: true, result: null }));
      return;
    }
    port.postMessage(
      JSON.stringify({
        kind: "reply",
        id: message.id,
        ok: false,
        error: { code: "unknown-method", message: message.method },
      })
    );
  };
}

if (
  typeof self !== "undefined" &&
  typeof WorkerGlobalScope !== "undefined" &&
  self instanceof WorkerGlobalScope
) {
  self.onmessage = (event) => {
    const port = event.ports && event.ports[0];
    if (!port) return;
    setup(port);
    self.postMessage({ kind: "maibuk:plugin-ready" });
  };
}
`;

const QUOTE_PLUGIN: PluginSeedEntry = {
  name: QUOTE_PLUGIN_ID,
  from: "tracer",
  files: {
    "manifest.json": QUOTE_MANIFEST,
    "index.js": QUOTE_INDEX,
  },
};

test.use({
  library: "oneBookThreeChapters",
  plugins: [QUOTE_PLUGIN],
  pluginApprovals: [{ pluginId: QUOTE_PLUGIN_ID, granted: ["editor:read"] }],
});

const editorText = (page: Page) => page.getByRole("textbox", { name: /^Text of / });
const toasts = (page: Page) => page.getByRole("status");
const selectionToolbar = (page: Page) =>
  page.getByRole("toolbar", { name: "Selection formatting" });
const pluginActions = (page: Page) =>
  selectionToolbar(page).getByRole("button", { name: "Plugin actions" });
const quotedToast = (page: Page) => toasts(page).filter({ hasText: "tracer quoted" });

async function openChapterEditor(page: Page): Promise<void> {
  await seedSettings(page, { toolbarExpanded: true });
  await page.goto("/");
  await expect(toasts(page).filter({ hasText: "tracer ready" })).toBeVisible({
    timeout: 15_000,
  });
  const card = page.getByRole("grid", { name: "Books" }).getByRole("row");
  await expect(card).toHaveCount(1);
  await page.keyboard.press("1");
  await expect(card).toBeFocused();
  await page.keyboard.press("Enter");
  const editor = editorText(page);
  await expect(editor).toContainText(SEED_CHAPTERS[2].text);
  await expect(editor).toBeFocused();
}

async function selectStormPrefix(page: Page): Promise<void> {
  await page.keyboard.press("Control+Home");
  for (let i = 0; i < SELECTED.length; i += 1) {
    await page.keyboard.press("Shift+ArrowRight");
  }
  await expect(selectionToolbar(page)).toBeVisible();
  await expect(pluginActions(page)).toBeVisible({ timeout: 15_000 });
}

test.describe("Plugin selection Commands @wf:plugins-selection-command", () => {
  test("a selection Command runs from the Selection Toolbar Plugin actions menu by keyboard with the selected text @wf:plugins-selection-command", async ({
    page,
  }) => {
    await openChapterEditor(page);
    await selectStormPrefix(page);

    await page.keyboard.press("Alt+F10");
    await expect(selectionToolbar(page).getByRole("button").first()).toBeFocused();
    await pressUntilFocused(page, "ArrowRight", pluginActions(page), { max: 100 });
    await page.keyboard.press("Enter");

    const menu = page.getByRole("menu", { name: "Plugin actions" });
    await expect(menu).toBeVisible();
    const item = menu.getByRole("menuitem", { name: QUOTE_LABEL });
    await pressUntilFocused(page, "ArrowDown", item, { max: 10 });
    await page.keyboard.press("Enter");

    await expect(quotedToast(page)).toContainText(QUOTED, { timeout: 5_000 });
  });

  test("the Command Palette lists a selection Command only while text is selected and runs it with the selection @wf:plugins-selection-command", async ({
    page,
  }) => {
    await openChapterEditor(page);

    const dialog = await openPalette(page);
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(`>${QUOTE_LABEL}`);
    await expect(dialog.getByRole("option", { name: QUOTE_LABEL, exact: true })).toHaveCount(0);
    await expect(dialog.getByText("No results")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(editorText(page)).toBeFocused();

    await selectStormPrefix(page);
    const reopened = await openPalette(page);
    await selectPaletteCommand(page, reopened, QUOTE_LABEL);
    await page.keyboard.press("Enter");
    await expect(reopened).toBeHidden();

    await expect(quotedToast(page)).toContainText(QUOTED, { timeout: 5_000 });
  });

  test.describe("touch", () => {
    test("Touch runs a selection Command from the Selection Toolbar Plugin actions menu @wf:plugins-selection-command @touch", async ({
      page,
    }) => {
      await seedSettings(page, { toolbarExpanded: false, spellCheckEnabled: false });
      await page.goto("/");
      await expect(toasts(page).filter({ hasText: "tracer ready" })).toBeVisible({
        timeout: 15_000,
      });
      await page.getByRole("grid", { name: "Books" }).getByRole("row").tap();
      const editor = editorText(page);
      await expect(editor).toContainText(SEED_CHAPTERS[2].text);
      await editor.tap();
      await expect(editor).toBeFocused();

      await selectStormPrefix(page);
      await pluginActions(page).tap();
      const menu = page.getByRole("menu", { name: "Plugin actions" });
      await expect(menu).toBeVisible();
      await menu.getByRole("menuitem", { name: QUOTE_LABEL }).tap();

      await expect(quotedToast(page)).toContainText(QUOTED, { timeout: 5_000 });
    });
  });
});
