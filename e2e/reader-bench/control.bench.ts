import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pressUntilFocused, tabTo } from "../support/keyboard";
import { expect, test } from "../support/test";
import { benchOut, heapAfterGc, navOption } from "./support";

const LEAVE_SETTLE_MS = 30_000;

test.use({
  plugins: ["maibuk-reader"],
  builtInPlugins: [{ id: "maibuk-reader" }],
  pluginApprovals: [{ pluginId: "maibuk-reader", enabled: false }],
});

test("control: an in-app visit to Settings and back, then 30 s", async ({ page }) => {
  await page.goto("/");
  await expect(navOption(page, "Books")).toBeVisible({ timeout: 60_000 });
  const baselineHeapBytes = await heapAfterGc(page);

  await tabTo(page, navOption(page, "Books"), { max: 60 });
  await pressUntilFocused(page, "ArrowDown", navOption(page, "Settings"), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();

  await tabTo(page, navOption(page, "Settings"), { max: 60 });
  await pressUntilFocused(page, "ArrowUp", navOption(page, "Books"), { max: 20 });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/$/);

  await page.waitForTimeout(LEAVE_SETTLE_MS);
  const afterLeaveHeapBytes = await heapAfterGc(page);

  writeFileSync(
    resolve(benchOut(), "control.json"),
    `${JSON.stringify({ baselineHeapBytes, afterLeaveHeapBytes, leaveSettleMs: LEAVE_SETTLE_MS }, null, 1)}\n`
  );
});
