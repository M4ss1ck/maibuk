import type { Frame, Locator } from "@playwright/test";

export const SELF_NAVIGATION_SETTLED = "data:text/html,self-navigation-settled";

export async function frameOf(iframe: Locator): Promise<Frame> {
  const handle = await iframe.elementHandle();
  const frame = await handle?.contentFrame();
  if (!frame) throw new Error("the Frame did not load");
  return frame;
}
