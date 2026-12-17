import type { Page } from "@playwright/test";
import type { PluginPermissionId } from "@/features/plugins/types";
import { capture } from "../support/capture";
import { isFocusWithin, pressUntilFocused, tabTo } from "../support/keyboard";
import { seedSettings } from "../support/storage";
import { expect, test } from "../support/test";

const PLUGIN_NAME = "Fixture Everything";
const REQUIRED_PERMISSIONS: PluginPermissionId[] = [
  "library:read",
  "library:write",
  "editor:read",
  "editor:decorate",
  "secrets",
  "network:api.fixture.test",
];
const GRANTED_PERMISSIONS: PluginPermissionId[] = [...REQUIRED_PERMISSIONS, "clipboard"];

const GRANTED_ROUTE = "https://api.fixture.test/**";
const GRANTED_BYTES_ROUTE = "https://api.fixture.test/bytes";
const UNGRANTED_ROUTE = "https://evil.fixture.test/**";
const REMEMBER_LABEL = "Remember credentials on this device";
const SECRET_VALUE = "fixture-secret-7c1f9a";
const CLIPBOARD_MARK = "Clipboard: round trip: fixture clipboard text";

const FIRST_EVENT = `event: first\ndata: ${"a".repeat(40_000)}\n\n`;
const LAST_EVENT = `event: second\ndata: ${"b".repeat(40_000)}END-OF-STREAM\n\n`;
const SSE_BODY = FIRST_EVENT + LAST_EVENT;
const BINARY_BODY = Buffer.from([
  0xff, 0xfe, 0x00, 0x80, 0xc3, 0x28, 0xa0, 0xa1, 0xe2, 0x28, 0xa1, 0xf0, 0x28, 0x8c, 0xbc, 0x00,
]);
const BINARY_LINE = "Binary: 200 16 fffe0080c328a0a1e228a1f0288cbc00";

async function openFixturePage(page: Page): Promise<void> {
  await seedSettings(page, { lastPath: null });
  await page.goto("/plugin/fixture-everything/panel");
  await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
}

async function pressPluginButton(page: Page, name: string): Promise<void> {
  const button = page.getByRole("button", { name, exact: true });
  await expect(button).toBeVisible({ timeout: 15_000 });
  await tabTo(page, button, { max: 60 });
  await page.keyboard.press("Enter");
}

async function readLine(page: Page, prefix: string): Promise<string> {
  const line = page.getByText(new RegExp(`^${prefix}`)).first();
  await expect(line).toBeVisible({ timeout: 15_000 });
  return (await line.textContent()) ?? "";
}

async function openPluginsSection(page: Page): Promise<void> {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  const tree = page
    .getByRole("navigation", { name: "Settings sections" })
    .getByRole("treegrid", { name: "Settings sections" });
  const pluginsEntry = tree.getByRole("row", { name: /^Plugins(, current)?$/ });
  await expect(tree).toBeVisible();
  for (let i = 0; i < 12; i++) {
    if (await isFocusWithin(tree)) break;
    await page.keyboard.press("Shift+Tab");
  }
  await page.keyboard.press("Home");
  await pressUntilFocused(page, "ArrowDown", pluginsEntry, { max: 60 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Plugins" })).toBeFocused();
}

async function expandPluginRow(page: Page): Promise<void> {
  await tabTo(page, page.getByRole("button", { name: new RegExp(`^${PLUGIN_NAME}`) }), {
    max: 30,
  });
  await page.keyboard.press("Enter");
}

async function openPermissions(page: Page): Promise<void> {
  const trigger = page.getByRole("button", { name: /Plugin permissions/ });
  await tabTo(page, trigger, { max: 40 });
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
}

async function setRemembered(page: Page, on: boolean): Promise<void> {
  await openPluginsSection(page);
  await expandPluginRow(page);
  await openPermissions(page);
  const remember = page.getByRole("switch", { name: REMEMBER_LABEL });
  await expect(remember).toBeVisible({ timeout: 15_000 });
  await tabTo(page, remember, { max: 40 });
  await page.keyboard.press("Space");
  await expect(remember).toHaveAttribute("aria-checked", String(on));
}

test.describe("fixture-everything secret header injection @wf:plugins-network-secret @sandbox", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: GRANTED_PERMISSIONS }],
  });

  test("injects the stored secret and streams the whole body", async ({ page }) => {
    const seen: Record<string, string>[] = [];
    await page.route(GRANTED_ROUTE, (route) => {
      seen.push(route.request().headers());
      return route.fulfill({ status: 200, contentType: "text/event-stream", body: SSE_BODY });
    });

    await openFixturePage(page);
    await pressPluginButton(page, "Fetch granted host");

    await expect(page.getByText("Status: 200")).toBeVisible();
    expect(seen).toHaveLength(1);
    const apiKey = seen[0]["x-api-key"];
    expect(apiKey).toBe(SECRET_VALUE);

    await expect(page.getByText(`Bytes: ${SSE_BODY.length}`)).toBeVisible();
    const chunks = await readLine(page, "Chunks: ");
    expect(Number(chunks.replace("Chunks: ", ""))).toBeGreaterThan(1);
    const body = await page.locator("code", { hasText: "END-OF-STREAM" }).textContent();
    expect(body).toBe(SSE_BODY);
    await expect(page.getByText("Leak: absent")).toBeVisible();
  });
});

test.describe("fixture-everything binary response @wf:plugins-network-binary @sandbox", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: GRANTED_PERMISSIONS }],
  });

  test("returns the response body as raw bytes", async ({ page }) => {
    await page.route(GRANTED_BYTES_ROUTE, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/octet-stream",
        body: BINARY_BODY,
      })
    );

    await openFixturePage(page);
    await pressPluginButton(page, "Fetch granted bytes");

    await expect(page.getByText(BINARY_LINE)).toBeVisible({ timeout: 15_000 });
  });
});

test.describe("fixture-everything ungranted host @wf:plugins-network-refused @sandbox", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: GRANTED_PERMISSIONS }],
  });

  test("refuses an ungranted host and sends no request", async ({ page }) => {
    let hits = 0;
    await page.route(UNGRANTED_ROUTE, (route) => {
      hits += 1;
      return route.fulfill({ status: 200, body: "this must never be reached" });
    });

    await openFixturePage(page);
    await pressPluginButton(page, "Fetch ungranted host");

    await expect(page.getByText("Refusal: permission-denied")).toBeVisible();
    expect(hits).toBe(0);
  });
});

test.describe("fixture-everything clipboard @wf:plugins-clipboard @sandbox", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: GRANTED_PERMISSIONS }],
  });

  test("writes and reads the clipboard", async ({ page, context, browserName }) => {
    let granted = false;
    if (browserName === "chromium") {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      granted = true;
    }

    await openFixturePage(page);
    await pressPluginButton(page, "Clipboard round trip");

    const line = page.getByText(/^Clipboard: /).first();
    await expect(line).not.toHaveText("Clipboard: (not run)", { timeout: 15_000 });
    const text = (await line.textContent()) ?? "";
    if (granted) {
      expect(text).toBe(CLIPBOARD_MARK);
      return;
    }
    expect([CLIPBOARD_MARK, "Clipboard: internal-error"]).toContain(text);
  });
});

test.describe("fixture-everything remember switch @wf:plugins-remember-switch @sandbox", () => {
  test.use({
    library: "empty",
    plugins: ["fixture-everything"],
    pluginApprovals: [{ pluginId: "fixture-everything", granted: GRANTED_PERMISSIONS }],
  });

  test("a remembered secret name survives a reload", async ({ page }) => {
    await setRemembered(page, true);
    await capture(page, "plugins-remember-credentials");

    await openFixturePage(page);
    await pressPluginButton(page, "Save secret");
    await expect(page.getByText("Saved: yes")).toBeVisible();

    await page.reload();
    await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
    await pressPluginButton(page, "List secrets");
    await expect(page.getByText("Names: apiKey")).toBeVisible();
  });

  test("an unremembered secret name is gone after a reload", async ({ page }) => {
    await setRemembered(page, true);
    await setRemembered(page, false);

    await openFixturePage(page);
    await pressPluginButton(page, "Save secret");
    await expect(page.getByText("Saved: yes")).toBeVisible();

    await page.reload();
    await expect(page.getByText("Deterministic content")).toBeVisible({ timeout: 15_000 });
    await pressPluginButton(page, "List secrets");
    await expect(page.getByText("Names: (none)")).toBeVisible();
  });
});
