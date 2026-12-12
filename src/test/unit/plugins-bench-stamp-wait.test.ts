import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { stampEffectShown } from "@/features/plugins/bench/measure";

const root = resolve(__dirname, "../../..");

function source(path: string): string {
  return readFileSync(resolve(root, path), "utf8");
}

function bodyOf(text: string, signature: string): string {
  const start = text.indexOf(signature);
  expect(start, signature).toBeGreaterThan(-1);
  const end = text.indexOf("\n}", start);
  return text.slice(start, end === -1 ? undefined : end);
}

const COMMAND_MEASUREMENTS = [
  { path: "e2e/plugins-bench/plugins.bench.ts", call: "waitForStampToastGone(page)" },
  { path: "src/features/plugins/bench/driver.ts", call: "waitForStampToastGone()" },
] as const;

describe("Plugins bench stamp wait", () => {
  it("reports the stamp effect only while a status element carries it", () => {
    expect(stampEffectShown([{ textContent: "Fixture stamped Book" }], "Fixture stamped")).toBe(
      true
    );
    expect(
      stampEffectShown([{ textContent: "Saved" }, { textContent: null }], "Fixture stamped")
    ).toBe(false);
    expect(stampEffectShown([], "Fixture stamped")).toBe(false);
  });

  it("keeps no fixed rate-limit wait in either commandToEffect measurement", () => {
    for (const { path } of COMMAND_MEASUREMENTS) {
      const text = source(path);
      const body = bodyOf(text, "async function measureCommand");
      expect(body, path).not.toMatch(/waitForTimeout\(\s*[\d_]+/);
      expect(body, path).not.toMatch(/\b5_?300\b/);
      expect(body, path).not.toMatch(/STAMP_GAP_MS/);
      expect(text, path).not.toMatch(/\b5_?300\b/);
    }
  });

  it("waits for the previous stamp toast to leave the DOM before the next press", () => {
    for (const { path, call } of COMMAND_MEASUREMENTS) {
      expect(bodyOf(source(path), "async function measureCommand"), path).toContain(call);
    }
  });
});
