// Image fixtures, built from this source at global setup into
// e2e/.output/fixtures/ (binaries stay out of git). The dot is a real 8x8 PNG:
// the editor, image dialog, and Cover Designer accept it everywhere a file is
// chosen through native UI.

import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

export const IMAGE_FIXTURE_DIR = resolve(import.meta.dirname, "../../.output/fixtures");

export const DOT_PNG = "dot.png";

// 8x8 opaque red square (RGB). Every chunk's CRC is checked by
// src/test/unit/e2e-image-fixtures.test.ts: WebKit refuses a PNG Chromium
// forgives, so a broken fixture only failed the WebKit lane.
export const DOT_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEUlEQVR42mP4z8CAFTEMLQkAKP8/wc53yE8AAAAASUVORK5CYII=";

export const WIDE_PNG = "wide.png";

// 400x250 opaque RGB: blue on the left half, orange on the right. Wider than
// it is tall and large enough to keep a real size on a Cover, so its drawn box
// tells its width from its height and a misplaced outline shows (#1113).
export const WIDE_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAZAAAAD6CAIAAAAAxYYTAAAChElEQVR42u3UIQEAIAwAQSANIUgytaTTxCIBbvIuwoufO+6AbnVSBNotCQDDAjAswLAADAvAsADDAjAsAMMCDAvAsAAMCzAsAMMCMCzAsAAMC8CwAMMCMCwAwwIMC8CwAAwLMCwAwwIwLMCwAAwLMCwAwwIwLMCwAAwLwLAAwwIwLADDAgwLwLAADAswLADDAjAswLAADAvAsADDAjAsAMMCDAvAsAAMCzAsAMMCMCzAsAAMCzAsAMMCMCzAsAAMC8CwAMMCMCwAwwIMC8CwAAwLMCwAwwIwLMCwAAwLwLAAwwIwLADDAgwLwLAADAswLADDAjAswLAADAswLADDAjAswLAADAvAsADDAjAsAMMCDAvAsAAMCzAsAMMCMCzAsAAMC8CwAMMCMCwAwwIMC8CwAAwLMCwAwwIwLMCwAAwLMCwAwwIwLMCwAAwLwLAAwwIwLADDAgwLwLAADAswLADDAjAswLAADAvAsADDAjAsAMMCDAvAsAAMCzAsAMMCMCzAsAAMCzAsAMMCMCzAsAAMC8CwAMMCMCwAwwIMC8CwAAwLMCwAwwIwLMCwAAwLwLAAwwIwLADDAgwLwLAADAswLADDAjAswLAADAswLADDAjAswLAADAvAsADDAjAsAMMCDAvAsAAMCzAsAMMCMCzAsAAMC8CwAMMCMCwAwwIMC8CwAAwLMCwAwwIwLMCwAAwLMCwAwwIwLMCwAAwLwLAAwwIwLADDAgwLwLAADAswLADDAjAswLAADAvAsADDAjAsAMMCDAvAsAAMCzAsAMMCMCzAsAAMCzAsAMMCMCzAsAAMC8CwAMMCMCwAwwIMC8CwAAwLMCwAwwIwLMCwAAwL4O8ByZgEmBz3R30AAAAASUVORK5CYII=";

export async function writeImageFixtures(): Promise<void> {
  await mkdir(IMAGE_FIXTURE_DIR, { recursive: true });
  await writeFile(resolve(IMAGE_FIXTURE_DIR, DOT_PNG), Buffer.from(DOT_PNG_BASE64, "base64"));
  await writeFile(resolve(IMAGE_FIXTURE_DIR, WIDE_PNG), Buffer.from(WIDE_PNG_BASE64, "base64"));
}
