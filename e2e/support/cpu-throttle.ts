import type { Page } from "@playwright/test";

export async function withCpuThrottle(
  page: Page,
  rate: number,
  run: () => Promise<void>
): Promise<void> {
  const session = await page.context().newCDPSession(page);
  try {
    await session.send("Emulation.setCPUThrottlingRate", { rate });
    await run();
  } finally {
    await session.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await session.detach();
  }
}
