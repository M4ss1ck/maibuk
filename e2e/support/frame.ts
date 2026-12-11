import type { Frame, Locator } from "@playwright/test";

export async function frameOf(iframe: Locator): Promise<Frame> {
  const handle = await iframe.elementHandle();
  const frame = await handle?.contentFrame();
  if (!frame) throw new Error("the Frame did not load");
  return frame;
}
