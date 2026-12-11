import { waitForIdleWork } from "../support/idle";
import { expect, test } from "../support/test";

const LEAK_URL = "https://tracer.invalid/leak";

test.describe("Plugin sandbox tracer @wf:plugins-sandbox-tracer @sandbox", () => {
  test.use({ plugins: ["tracer"] });

  test("starts the seeded Plugin and observes a broker round trip", async ({ page }) => {
    const requests: string[] = [];
    await page.route(`${LEAK_URL}*`, (route) => {
      requests.push(route.request().url());
      return route.abort();
    });

    await page.goto("/");
    const toast = page.getByRole("status").filter({ hasText: "Tracer Fixture" });
    await expect(toast).toContainText(/tracer ready; direct fetch: refused \([A-Za-z]+Error:/);
    expect(requests).toEqual([]);
  });
});

test.describe("Plugin sandbox tracer with no Plugins @wf:plugins-sandbox-tracer @sandbox", () => {
  test("launch creates no sandbox frame", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "My Books", level: 1 })).toBeVisible();
    await waitForIdleWork(page);
    expect(await page.locator("iframe").count()).toBe(0);
  });
});
