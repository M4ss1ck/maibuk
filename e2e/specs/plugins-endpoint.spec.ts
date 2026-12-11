import type { Page } from "@playwright/test";
import { dispatchEndpoint } from "../support/endpoint";
import type { PluginSeed } from "../support/storage";
import { expect, test } from "../support/test";

const ENDPOINT = "fixture-endpoint";
const OTHER_WITH_ENDPOINT: PluginSeed[] = ["fixture-healthy", ENDPOINT];
const HELLO = `/plugin/${ENDPOINT}/hello`;
const STREAM = `/plugin/${ENDPOINT}/stream`;
const RECEIVED = `/plugin/${ENDPOINT}/received`;

const running = (page: Page) =>
  page.getByRole("status").filter({ hasText: "endpoint fixture running" });

async function started(page: Page): Promise<void> {
  await page.goto("/");
  await expect(running(page)).toBeVisible();
}

test.describe("Plugin Endpoint @wf:plugins-endpoint", () => {
  test.describe("a Plugin granted the serve Plugin Permission", () => {
    test.use({
      plugins: [ENDPOINT],
      pluginApprovals: [{ pluginId: ENDPOINT, granted: ["serve"] }],
    });

    test("answers its own path with a whole answer", async ({ page }) => {
      await started(page);

      const answer = await dispatchEndpoint(page, ENDPOINT, HELLO);

      expect(answer.status).toBe(200);
      expect(answer.text).toBe("hello");
      expect(answer.chunks).toEqual([]);
      expect(answer.headers).toContainEqual(["content-type", "text/plain; charset=utf-8"]);
    });

    test("streams its answer as three chunks in order", async ({ page }) => {
      await started(page);

      const answer = await dispatchEndpoint(page, ENDPOINT, STREAM);

      expect(answer.status).toBe(200);
      expect(answer.chunks).toEqual(["one ", "two ", "three "]);
      expect(answer.text).toBe("one two three ");
    });
  });

  test.describe("a Plugin without the serve grant", () => {
    test.use({
      plugins: [ENDPOINT],
      pluginApprovals: [{ pluginId: ENDPOINT, granted: [] }],
    });

    test("answers 404 while the Plugin itself runs", async ({ page }) => {
      await started(page);

      const answer = await dispatchEndpoint(page, ENDPOINT, HELLO);

      expect(answer.status).toBe(404);
      expect(answer.text).toBe("");
    });
  });

  test.describe("a request naming another Plugin", () => {
    test.use({
      plugins: OTHER_WITH_ENDPOINT,
      pluginApprovals: [{ pluginId: ENDPOINT, granted: ["serve"] }],
    });

    test("answers 404 for the Plugin that holds no serve grant", async ({ page }) => {
      await started(page);

      const refused = await dispatchEndpoint(page, "fixture-healthy", HELLO);
      expect(refused.status).toBe(404);

      const served = await dispatchEndpoint(page, ENDPOINT, HELLO);
      expect(served.status).toBe(200);
    });

    test("never reaches the endpoint fixture's handler", async ({ page }) => {
      await started(page);

      expect((await dispatchEndpoint(page, "fixture-healthy", HELLO)).status).toBe(404);
      expect((await dispatchEndpoint(page, ENDPOINT, HELLO)).status).toBe(200);

      const answer = await dispatchEndpoint(page, ENDPOINT, RECEIVED);

      expect(answer.status).toBe(200);
      expect(JSON.parse(answer.text)).toEqual([HELLO]);
    });
  });
});
