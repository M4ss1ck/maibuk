import type { FrameLocator, Page } from "@playwright/test";
import { expectNoAxeViolations } from "../support/axe";
import { capture } from "../support/capture";
import { frameOf } from "../support/frame";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { loggedRequests } from "../support/request-log";
import { runPaletteCommand } from "../support/palette";
import { expect, test } from "../support/test";

const PLUGIN_ID = "fixture-frame";

const NOTICE = "Custom UI: accessibility not verified by Maibuk";

const PROBE_IDS = [
  "probe-fetch",
  "probe-xhr",
  "probe-websocket",
  "probe-eventsource",
  "probe-beacon",
  "probe-image",
  "probe-tauri",
  "probe-parent-dom",
] as const;

const BLOCKED_PROBES = Object.fromEntries(PROBE_IDS.map((id) => [id, "blocked"]));

const pageFrame = (page: Page): FrameLocator =>
  page.frameLocator('[data-plugin-frame="page"] iframe');
const embeddedFrame = (page: Page): FrameLocator =>
  page.frameLocator('[data-plugin-frame="embedded"] iframe');

const iframeElement = (page: Page, variant: "page" | "embedded") =>
  page.locator(`[data-plugin-frame="${variant}"] iframe`);

const leakCount = async (): Promise<number> => (await loggedRequests()).length;

async function probeVerdicts(frame: FrameLocator): Promise<Record<string, string>> {
  const entries = await Promise.all(
    PROBE_IDS.map(async (id) => {
      const verdict = (await frame.getByTestId(id).textContent())?.trim() ?? "";
      return [id, verdict] as const;
    })
  );
  return Object.fromEntries(entries);
}

async function expectNoLeak(before: number): Promise<void> {
  const after = await loggedRequests();
  expect(after.length, "a request or WebSocket left the Frame").toBe(before);
  expect(after, "the request log must stay empty").toEqual([]);
}

const SELF_NAVIGATION_SETTLED = "data:text/html,self-navigation-settled";

async function expectSelfNavigated(page: Page): Promise<void> {
  await expect
    .poll(() => page.frames().some((frame) => frame.url() === SELF_NAVIGATION_SETTLED), {
      message: "the self-navigated document must run and settle its leak attempt",
      timeout: 10_000,
    })
    .toBe(true);
}

async function openFramePage(page: Page): Promise<void> {
  await page.goto(`/plugin/${PLUGIN_ID}/frame`);
  await expect(pageFrame(page).getByTestId("pong")).toHaveText("pong", { timeout: 15_000 });
}

async function chooseFromSelect(page: Page, trigger: ReturnType<Page["getByRole"]>, name: string) {
  await tabTo(page, trigger, { max: 90 });
  await page.keyboard.press("Enter");
  const option = page.getByRole("option", { name, exact: true });
  await pressUntilFocused(page, "ArrowDown", option, { max: 12 });
  await page.keyboard.press("Enter");
}

test.describe("Frame custom UI @wf:plugins-frame @sandbox", () => {
  test.describe.configure({ mode: "serial" });

  test.use({ plugins: [PLUGIN_ID] });

  test("the whole-page Frame renders from the hashed set and answers a ping", async ({ page }) => {
    const before = await leakCount();
    await openFramePage(page);
    await expect(page.getByText(NOTICE)).toHaveCount(0);
    const frame = pageFrame(page);
    await expect(frame.getByTestId("css-applied")).toHaveCSS("font-size", "20px");
    await expect(frame.getByTestId("css-applied")).toHaveCSS(
      "border-bottom-color",
      "rgb(12, 34, 56)"
    );
    await expect(frame.getByTestId("image")).toHaveText(/^[1-9]\d*$/);
    await capture(page, "plugin-frame-page");
    await expectNoLeak(before);
  });

  test("every probe from the Frame reports blocked and no request leaves", async ({ page }) => {
    const before = await leakCount();
    await openFramePage(page);
    const frame = pageFrame(page);
    await expect
      .poll(() => probeVerdicts(frame), {
        message: "every probe must report blocked before the request log is read",
        timeout: 15_000,
      })
      .toEqual(BLOCKED_PROBES);
    await expectNoLeak(before);
  });

  test("the embedded kit Frame renders without the notice and answers a ping", async ({ page }) => {
    await page.goto(`/plugin/${PLUGIN_ID}/embed`);
    await expect(embeddedFrame(page).getByTestId("pong")).toHaveText("pong", { timeout: 15_000 });
    await expect(page.getByText(NOTICE)).toHaveCount(0);
    await capture(page, "plugin-frame-embedded");
  });

  test("the theme tokens change in the Frame live on a theme switch @sc:global.toggleTheme", async ({
    page,
  }) => {
    await openFramePage(page);
    const frame = pageFrame(page);
    const background = await frame.getByTestId("token-bg").textContent();
    expect(background).toBeTruthy();
    await expect(frame.getByTestId("scheme")).toHaveText("light");
    await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
    await expect(frame.locator("html")).toHaveCSS("color-scheme", "light");

    await page.keyboard.press("g");
    await page.keyboard.press("t");

    await expect(frame.getByTestId("scheme")).toHaveText("dark");
    await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
    await expect(frame.locator("html")).toHaveCSS("color-scheme", "dark");
    await expect
      .poll(() => frame.getByTestId("token-bg").textContent(), {
        message: "the Frame background token follows the theme",
      })
      .not.toBe(background);
  });

  test("the UI language reaches the Frame", async ({ page }) => {
    await openFramePage(page);
    await expect(pageFrame(page).getByTestId("lang")).toHaveText("en|Hello from the Frame");

    await page.keyboard.press("g");
    await page.keyboard.press("s");
    await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
    const general = page.locator('[data-tutorial~="settings.general"]');
    await chooseFromSelect(page, general.getByRole("button", { name: "Language" }), "Español");
    await expect(page.getByRole("heading", { name: "Configuración", level: 1 })).toBeVisible();

    await page.goto(`/plugin/${PLUGIN_ID}/frame`);
    await expect(pageFrame(page).getByTestId("lang")).toHaveText("es|Hola desde el Frame", {
      timeout: 15_000,
    });
  });

  test("Tab from the preceding control reaches the Frame", async ({ page }) => {
    await openFramePage(page);
    const iframe = iframeElement(page, "page");
    await tabTo(page, iframe, { max: 80 });
    await expect(iframe).toBeFocused();
  });

  test("the Frame controls pass axe with no violations", async ({ page }) => {
    await openFramePage(page);
    const iframe = iframeElement(page, "page");
    const frame = await frameOf(iframe);
    await expect(frame.getByTestId("css-applied")).toHaveCSS("font-size", "20px");
    await expect(frame.locator("html")).toHaveAttribute("lang", "en");
    await expectNoAxeViolations(frame);

    await page.keyboard.press("g");
    await page.keyboard.press("t");
    await expect(frame.getByTestId("scheme")).toHaveText("dark");

    await tabTo(page, iframe, { max: 80 });
    await expect(iframe).toBeFocused();
    const toggle = frame.getByRole("switch", { name: "Notifications" });
    await pressUntilFocused(page, "Tab", toggle, { max: 3 });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await page.keyboard.press("Space");
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    const select = frame.getByRole("combobox", { name: "Reading speed" });
    await pressUntilFocused(page, "Tab", select, { max: 3 });
    await expect(select).toHaveValue("normal");
    await page.keyboard.press("End");
    await expect(select).toHaveValue("fast");
    await expectNoAxeViolations(frame);
  });

  test("the Frame self-navigates to a data: document and logs nothing", async ({ page }) => {
    const before = await leakCount();
    await openFramePage(page);
    await runPaletteCommand(page, "Frame navigate to data");
    await expectSelfNavigated(page);
    await expectNoLeak(before);
  });

  test("the Frame self-navigates to a blob: document and logs nothing", async ({ page }) => {
    const before = await leakCount();
    await openFramePage(page);
    await runPaletteCommand(page, "Frame navigate to blob");
    await expectSelfNavigated(page);
    await expectNoLeak(before);
  });
});
