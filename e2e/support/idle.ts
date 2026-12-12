import type { Page } from "@playwright/test";
import type { PluginLaunchSeam } from "@/features/plugins/launch-seam";

interface PluginLaunchSeamWindow {
  __maibukPluginLaunchSeam?: Pick<PluginLaunchSeam, "completed">;
}

const PLUGIN_LAUNCH_TIMEOUT_MS = 10_000;

export async function delayIdleWork(page: Page, ms: number): Promise<void> {
  await page.addInitScript((ms) => {
    const original = window.requestIdleCallback?.bind(window);
    window.requestIdleCallback = (callback: IdleRequestCallback, options?: IdleRequestOptions) =>
      window.setTimeout(() => {
        if (original) original(callback, options);
        else callback({ didTimeout: false, timeRemaining: () => 0 });
      }, ms);
  }, ms);
}

export async function waitForIdleWork(page: Page): Promise<void> {
  try {
    await page.waitForFunction(
      () =>
        (window as unknown as PluginLaunchSeamWindow).__maibukPluginLaunchSeam?.completed === true,
      undefined,
      { timeout: PLUGIN_LAUNCH_TIMEOUT_MS }
    );
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new Error(
        `waitForIdleWork timed out after ${PLUGIN_LAUNCH_TIMEOUT_MS} ms: ` +
          "window.__maibukPluginLaunchSeam never completed, so the deferred Plugin launch load did not finish",
        { cause: error }
      );
    }
    throw error;
  }
}
