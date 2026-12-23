import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(join(process.cwd(), "src/index.css"), "utf8");

function colorSchemeOf(selector: string): string | undefined {
  const start = source.indexOf(`\n${selector} {`);
  if (start === -1) return undefined;
  const body = source.slice(source.indexOf("{", start) + 1, source.indexOf("}", start));
  return /color-scheme:\s*([^;]+);/.exec(body)?.[1].trim();
}

describe("Canvas color scheme", () => {
  it("names light and dark so compiled light-dark() colors follow the app theme, not the system", () => {
    expect(colorSchemeOf(".react-flow")).toBe("light");
    expect(colorSchemeOf(".dark .react-flow")).toBe("dark");
  });

  it("keeps the e-ink Canvas light on the white palette and dark on the black one", () => {
    expect(colorSchemeOf(".eink .react-flow")).toBe("light");
    expect(colorSchemeOf(".eink.dark .react-flow")).toBe("dark");
  });
});
