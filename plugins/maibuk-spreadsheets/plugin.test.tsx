import { readFileSync } from "node:fs";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { parsePluginManifest } from "@/features/plugins/manifest-validate";
import { createTestHost } from "@/features/plugins/test-kit";
import type { TestHost } from "@/features/plugins/types";
import { createPluginClient } from "@/plugin-sdk";
import { servePluginUi } from "@/plugin-sdk/ui-serve";
import en from "./locales/runtime/en.json";
import { format } from "./i18n";
import { SPREADSHEETS_PAGE_ID, SPREADSHEET_PAGE_ID, startSpreadsheets } from "./runtime";
import { INDEX_KEY, documentKey, type SpreadsheetIndexEntry } from "./spreadsheets";

type User = ReturnType<typeof userEvent.setup>;

const hosts: TestHost[] = [];
afterEach(async () => {
  for (const host of hosts.splice(0)) await host.stop();
});

function hostFor(storage: Map<string, unknown>) {
  const parsed = parsePluginManifest(readFileSync(join(__dirname, "manifest.json"), "utf8"), {
    builtIn: true,
  });
  if (!parsed.ok) throw new Error(JSON.stringify(parsed.problems));
  const host = createTestHost({ manifest: parsed.manifest, storage, language: "en" });
  hosts.push(host);
  const runtime = startSpreadsheets(createPluginClient(host.port), servePluginUi);
  return { host, runtime };
}

function seeded(title = "Stats"): Map<string, unknown> {
  const row = { id: "s1", title, createdAt: 1, updatedAt: 1 };
  return new Map<string, unknown>([
    [INDEX_KEY, [row]],
    [documentKey("s1"), { ...row, charts: [], ext: { ironcalc: null } }],
  ]);
}

function titles(storage: Map<string, unknown>): string[] {
  return ((storage.get(INDEX_KEY) ?? []) as SpreadsheetIndexEntry[]).map((row) => row.title);
}

async function tabTo(user: User, element: HTMLElement): Promise<void> {
  for (let i = 0; i < 30 && document.activeElement !== element; i++) await user.tab();
  expect(element).toHaveFocus();
}

async function press(user: User, element: HTMLElement): Promise<void> {
  await tabTo(user, element);
  await user.keyboard("{Enter}");
}

async function chooseAction(user: User, title: string, action: string): Promise<void> {
  const trigger = await screen.findByRole("button", {
    name: format(en["list.actions"], { title }),
  });
  await press(user, trigger);
  await press(user, await screen.findByRole("button", { name: action }));
}

describe("Spreadsheets page", () => {
  it("creates a Spreadsheet by keyboard alone and opens it", async () => {
    const storage = new Map<string, unknown>();
    const { host, runtime } = hostFor(storage);
    const list = await host.renderPage(SPREADSHEETS_PAGE_ID);
    await screen.findByText(en["list.emptyTitle"]);
    const user = userEvent.setup({ delay: null });

    await press(user, screen.getByRole("button", { name: en["list.new"] }));
    const dialog = await screen.findByRole("dialog", { name: en["create.title"] });
    expect(await within(dialog).findByRole("textbox", { name: en["create.name"] })).toHaveFocus();
    await user.keyboard("Levels");
    await press(user, within(dialog).getByRole("button", { name: en["create.submit"] }));
    await waitFor(() => expect(titles(storage)).toEqual(["Levels"]));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await press(user, await screen.findByRole("button", { name: /Levels.*Edited/ }));
    await waitFor(() =>
      expect(host.pageNavigations).toEqual([
        expect.objectContaining({ pageId: SPREADSHEET_PAGE_ID }),
      ])
    );
    expect(runtime.currentId).not.toBeNull();
    await list.unmount();

    const editor = await host.renderPage(SPREADSHEET_PAGE_ID);
    await screen.findByRole("heading", { name: "Levels" });
    await press(user, screen.getByRole("button", { name: en["editor.back"] }));
    await waitFor(() => expect(runtime.currentId).toBeNull());
    await editor.unmount();
  });

  it("keeps the dialog open with an error when the title is empty", async () => {
    const storage = new Map<string, unknown>();
    const { host } = hostFor(storage);
    const page = await host.renderPage(SPREADSHEETS_PAGE_ID);
    const user = userEvent.setup({ delay: null });

    await press(user, await screen.findByRole("button", { name: en["list.new"] }));
    const dialog = await screen.findByRole("dialog");
    await press(user, await within(dialog).findByRole("button", { name: en["create.submit"] }));
    await within(dialog).findByText(en["dialog.emptyName"]);
    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(storage.has(INDEX_KEY)).toBe(false);
    await page.unmount();
  });

  it("renames, duplicates, and deletes by keyboard alone", async () => {
    const storage = seeded();
    const { host } = hostFor(storage);
    const page = await host.renderPage(SPREADSHEETS_PAGE_ID);
    const user = userEvent.setup({ delay: null });

    await chooseAction(user, "Stats", en["list.rename"]);
    await screen.findByRole("dialog", { name: en["rename.title"] });
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: format(en["list.actions"], { title: "Stats" }) })
      ).toHaveFocus()
    );

    await chooseAction(user, "Stats", en["list.rename"]);
    const dialog = await screen.findByRole("dialog", { name: en["rename.title"] });
    const field = await within(dialog).findByRole("textbox", { name: en["create.name"] });
    await waitFor(() => expect(field).toHaveFocus());
    await user.keyboard("{Control>}a{/Control}Currencies");
    await press(user, within(dialog).getByRole("button", { name: en["rename.submit"] }));
    await waitFor(() => expect(titles(storage)).toEqual(["Currencies"]));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await chooseAction(user, "Currencies", en["list.duplicate"]);
    await waitFor(() => expect(titles(storage)).toContain("Currencies (copy)"));

    await chooseAction(user, "Currencies (copy)", en["list.delete"]);
    const confirm = await screen.findByRole("alertdialog");
    await press(user, within(confirm).getByRole("button", { name: en["delete.confirm"] }));
    await waitFor(() => expect(titles(storage)).toEqual(["Currencies"]));
    await page.unmount();
  });

  it("says a damaged Spreadsheet cannot be opened and leaves it as it is", async () => {
    const storage = seeded();
    storage.set(documentKey("s1"), { id: "s1" });
    const { host } = hostFor(storage);
    const page = await host.renderPage(SPREADSHEETS_PAGE_ID);
    const user = userEvent.setup({ delay: null });

    await press(user, await screen.findByRole("button", { name: /Stats.*Edited/ }));

    await screen.findByText(en["list.damaged"]);
    expect(host.pageNavigations).toEqual([]);
    expect(storage.get(documentKey("s1"))).toEqual({ id: "s1" });
    await page.unmount();
  });

  it("shows a load error instead of an empty list", async () => {
    const { host } = hostFor(new Map<string, unknown>([[INDEX_KEY, "broken"]]));
    const page = await host.renderPage(SPREADSHEETS_PAGE_ID);

    await screen.findByText(en["list.loadFailed"]);
    expect(screen.queryByText(en["list.emptyTitle"])).toBeNull();
    await page.unmount();
  });
});
