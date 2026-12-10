import type { Page } from "@playwright/test";
import { DOT_PNG_BASE64 } from "./fixtures/images";

export async function liveBlobImageUrl(page: Page): Promise<string> {
  return page.evaluate(async (base64) => {
    const response = await fetch(`data:image/png;base64,${base64}`);
    return URL.createObjectURL(await response.blob());
  }, DOT_PNG_BASE64);
}

export async function expiredBlobImageUrl(page: Page): Promise<string> {
  return page.evaluate((base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }));
    URL.revokeObjectURL(url);
    return url;
  }, DOT_PNG_BASE64);
}
