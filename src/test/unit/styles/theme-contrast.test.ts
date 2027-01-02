import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { accentColorVars } from "@/features/settings/accent-color";
import { DEFAULT_PRIMARY_COLOR } from "@/features/settings/types";
import { contrastRatio } from "@/lib/color";

const css = readFileSync(join(process.cwd(), "src/index.css"), "utf8");

function tokensIn(header: string): Map<string, string> {
  const start = css.indexOf(`\n${header} {`);
  const body = css.slice(start, css.indexOf("\n}", start));
  return new Map(
    [...body.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value])
  );
}

const light = tokensIn("@theme");
const themes = { light, dark: new Map([...light, ...tokensIn(".dark")]) };

function toLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function toHexChannel(linear: number): string {
  const value = Math.min(1, Math.max(0, linear));
  const encoded = value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
  return Math.round(encoded * 255)
    .toString(16)
    .padStart(2, "0");
}

function raiseLightness(hex: string, minLightness: number, maxChroma: number): string {
  const [red, green, blue] = [1, 3, 5].map((offset) =>
    toLinear(Number.parseInt(hex.slice(offset, offset + 2), 16) / 255)
  );
  const long = Math.cbrt(0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue);
  const medium = Math.cbrt(0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue);
  const short = Math.cbrt(0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue);
  const lightness = 0.2104542553 * long + 0.793617785 * medium - 0.0040720468 * short;
  const a = 1.9779984951 * long - 2.428592205 * medium + 0.4505937099 * short;
  const b = 0.0259040371 * long + 0.7827717662 * medium - 0.808675766 * short;
  const chroma = Math.hypot(a, b);
  const scale = chroma === 0 ? 0 : Math.min(chroma, maxChroma) / chroma;
  const raised = Math.max(lightness, minLightness);
  const l = (raised + 0.3963377774 * a * scale + 0.2158037573 * b * scale) ** 3;
  const m = (raised - 0.1055613458 * a * scale - 0.0638541728 * b * scale) ** 3;
  const s = (raised - 0.0894841775 * a * scale - 1.291485548 * b * scale) ** 3;
  return `#${[
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
    .map(toHexChannel)
    .join("")}`;
}

function darkAccentText(accent: string): string {
  const value = themes.dark.get("--color-primary-text") ?? "";
  const match = value.match(
    /^oklch\(from var\(--color-primary\) max\(l, ([\d.]+)\) min\(c, ([\d.]+)\) h\)$/
  );
  if (!match) throw new Error(`unexpected dark --color-primary-text: ${value}`);
  return raiseLightness(accent, Number(match[1]), Number(match[2]));
}

function token(theme: keyof typeof themes, name: string): string {
  const value = themes[theme].get(name);
  if (!value) throw new Error(`${name} is missing from the ${theme} theme`);
  return value;
}

describe("accent fill", () => {
  it.each(["light", "dark"] as const)("starts as the default accent in the %s theme", (theme) => {
    for (const [name, value] of Object.entries(accentColorVars(DEFAULT_PRIMARY_COLOR))) {
      expect(token(theme, name).toUpperCase(), name).toBe(value.toUpperCase());
    }
  });
});

describe("accent text", () => {
  it("is the accent itself in the light theme", () => {
    expect(token("light", "--color-primary-text")).toBe("var(--color-primary)");
  });

  it.each(["#2563EB", "#3B82F6", "#1E3A8A", "#7C3AED", "#B91C1C", "#000000", "#FFFF55"])(
    "keeps %s readable as text on the dark page and cards",
    (accent) => {
      const text = darkAccentText(accent);
      for (const surface of ["--color-background", "--color-card"]) {
        expect(contrastRatio(text, token("dark", surface)), surface).toBeGreaterThanOrEqual(4.5);
      }
    }
  );

  it("backs the text, ring, and outline utilities", () => {
    const aliases = tokensIn("@theme inline");
    for (const utility of ["text", "ring", "outline"]) {
      expect(aliases.get(`--${utility}-color-primary`)).toBe("var(--color-primary-text)");
    }
  });
});

describe("logo", () => {
  it("keeps the accent itself, as the startup screen draws it", () => {
    expect(tokensIn("@theme inline").get("--text-color-logo")).toBe("var(--color-primary)");
  });

  it.each(["light", "dark"] as const)("stands out from the %s page", (theme) => {
    expect(
      contrastRatio(token(theme, "--color-primary"), token(theme, "--color-background"))
    ).toBeGreaterThanOrEqual(3);
  });
});

describe("destructive fill", () => {
  it.each(["light", "dark"] as const)("takes white text in the %s theme", (theme) => {
    for (const name of ["--color-destructive", "--color-destructive-hover"]) {
      expect(contrastRatio("#FFFFFF", token(theme, name)), name).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("destructive text", () => {
  it.each(["light", "dark"] as const)("is readable on the %s page and cards", (theme) => {
    for (const surface of ["--color-background", "--color-card"]) {
      expect(
        contrastRatio(token(theme, "--color-destructive-text"), token(theme, surface)),
        surface
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("backs the text utility", () => {
    expect(tokensIn("@theme inline").get("--text-color-destructive")).toBe(
      "var(--color-destructive-text)"
    );
  });
});
