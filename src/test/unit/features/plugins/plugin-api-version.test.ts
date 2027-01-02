import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PLUGIN_API_VERSION } from "@/features/plugins/api-table";
import { checkPluginCompatibility } from "@/features/plugins/manifest-compat";
import { validateManifestValue } from "@/features/plugins/manifest-validate";
import type { PluginManifest } from "@/features/plugins/types";

function manifestWith(apiVersion: string): PluginManifest {
  const result = validateManifestValue({
    manifestVersion: 1,
    id: "echoes",
    name: "Echoes",
    description: "Highlights overused words.",
    author: "Andy",
    version: "1.0.0",
    apiVersion,
    entry: "dist/index.js",
    platforms: ["desktop", "web", "android"],
    lifecycle: "on-demand",
    defaultLanguage: "en",
    permissions: { required: ["library:read"], optional: [] },
  });
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.manifest;
}

const APP = "0.12.0";

describe("Plugin API patch compatibility (ADR 0029)", () => {
  it("the host reports Plugin API 0.1.29", () => {
    expect(PLUGIN_API_VERSION).toBe("0.1.29");
  });

  it("a ^0.1.28 Plugin still loads against the 0.1.29 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.28"), {
      apiVersion: "0.1.29",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.29 Plugin is refused by a 0.1.28 host with the usual message", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.29"), {
      apiVersion: "0.1.28",
      appVersion: APP,
    });
    expect(verdict).toEqual({
      verdict: "needs-newer-app",
      reason: "api-version",
      message: "Needs Plugin API ^0.1.29; this app provides 0.1.28",
    });
  });

  it("a ^0.1.27 Plugin still loads against the 0.1.28 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.27"), {
      apiVersion: "0.1.28",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.28 Plugin is refused by a 0.1.27 host with the usual message", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.28"), {
      apiVersion: "0.1.27",
      appVersion: APP,
    });
    expect(verdict).toEqual({
      verdict: "needs-newer-app",
      reason: "api-version",
      message: "Needs Plugin API ^0.1.28; this app provides 0.1.27",
    });
  });

  it("a ^0.1.26 Plugin still loads against the 0.1.27 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.26"), {
      apiVersion: "0.1.27",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.27 Plugin is refused by a 0.1.26 host with the usual message", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.27"), {
      apiVersion: "0.1.26",
      appVersion: APP,
    });
    expect(verdict).toEqual({
      verdict: "needs-newer-app",
      reason: "api-version",
      message: "Needs Plugin API ^0.1.27; this app provides 0.1.26",
    });
  });

  it("a ^0.1.25 Plugin still loads against the 0.1.26 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.25"), {
      apiVersion: "0.1.26",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.26 Plugin is refused by a 0.1.25 host with the usual message", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.26"), {
      apiVersion: "0.1.25",
      appVersion: APP,
    });
    expect(verdict).toEqual({
      verdict: "needs-newer-app",
      reason: "api-version",
      message: "Needs Plugin API ^0.1.26; this app provides 0.1.25",
    });
  });

  it("a ^0.1.24 Plugin still loads against the 0.1.25 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.24"), {
      apiVersion: "0.1.25",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.25 Plugin is refused by a 0.1.24 host with the usual message", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.25"), {
      apiVersion: "0.1.24",
      appVersion: APP,
    });
    expect(verdict).toEqual({
      verdict: "needs-newer-app",
      reason: "api-version",
      message: "Needs Plugin API ^0.1.25; this app provides 0.1.24",
    });
  });

  it("a ^0.1.23 Plugin still loads against the 0.1.24 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.23"), {
      apiVersion: "0.1.24",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.24 Plugin is refused by a 0.1.23 host with the usual message", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.24"), {
      apiVersion: "0.1.23",
      appVersion: APP,
    });
    expect(verdict).toEqual({
      verdict: "needs-newer-app",
      reason: "api-version",
      message: "Needs Plugin API ^0.1.24; this app provides 0.1.23",
    });
  });

  it("a ^0.1.22 Plugin still loads against the 0.1.23 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.22"), {
      apiVersion: "0.1.23",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.21 Plugin still loads against the 0.1.22 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.21"), {
      apiVersion: "0.1.22",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.20 Plugin still loads against the 0.1.21 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.20"), {
      apiVersion: "0.1.21",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.22 Plugin is refused by a 0.1.21 host with the usual message", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.22"), {
      apiVersion: "0.1.21",
      appVersion: APP,
    });
    expect(verdict).toEqual({
      verdict: "needs-newer-app",
      reason: "api-version",
      message: "Needs Plugin API ^0.1.22; this app provides 0.1.21",
    });
  });

  it("a ^0.1.23 Plugin is refused by a 0.1.22 host with the usual message", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.23"), {
      apiVersion: "0.1.22",
      appVersion: APP,
    });
    expect(verdict).toEqual({
      verdict: "needs-newer-app",
      reason: "api-version",
      message: "Needs Plugin API ^0.1.23; this app provides 0.1.22",
    });
  });

  it("a ^0.1.19 Plugin still loads against the 0.1.20 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.19"), {
      apiVersion: "0.1.20",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.18 Plugin still loads against the 0.1.19 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.18"), {
      apiVersion: "0.1.19",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.17 Plugin still loads against the 0.1.18 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.17"), {
      apiVersion: "0.1.18",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.16 Plugin still loads against the 0.1.18 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.16"), {
      apiVersion: "0.1.18",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.15 Plugin still loads against the 0.1.16 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.15"), {
      apiVersion: "0.1.16",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.13 Plugin still loads against the 0.1.14 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.13"), {
      apiVersion: "0.1.14",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.12 Plugin still loads against the 0.1.13 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.12"), {
      apiVersion: "0.1.13",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.13 Plugin is refused by a 0.1.12 host with the usual message", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.13"), {
      apiVersion: "0.1.12",
      appVersion: APP,
    });
    expect(verdict).toEqual({
      verdict: "needs-newer-app",
      reason: "api-version",
      message: "Needs Plugin API ^0.1.13; this app provides 0.1.12",
    });
  });

  it("a ^0.1.9 Plugin still loads against the 0.1.10 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.9"), {
      apiVersion: "0.1.10",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.10 Plugin is refused by a 0.1.9 host with the usual message", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.10"), {
      apiVersion: "0.1.9",
      appVersion: APP,
    });
    expect(verdict).toEqual({
      verdict: "needs-newer-app",
      reason: "api-version",
      message: "Needs Plugin API ^0.1.10; this app provides 0.1.9",
    });
  });

  it("a ^0.1.7 Plugin still loads against the 0.1.9 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.7"), {
      apiVersion: "0.1.9",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.6 Plugin still loads against the 0.1.9 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.6"), {
      apiVersion: "0.1.9",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.5 Plugin still loads against the 0.1.9 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.5"), {
      apiVersion: "0.1.9",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.4 Plugin still loads against the 0.1.9 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.4"), {
      apiVersion: "0.1.9",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.3 Plugin still loads against the 0.1.9 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.3"), {
      apiVersion: "0.1.9",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.2 Plugin still loads against the 0.1.9 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.2"), {
      apiVersion: "0.1.9",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.1 Plugin still loads against the 0.1.9 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.1"), {
      apiVersion: "0.1.9",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1 Plugin still loads against the 0.1.1 host", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1"), {
      apiVersion: "0.1.1",
      appVersion: APP,
    });
    expect(verdict.verdict).toBe("ok");
  });

  it("a ^0.1.1 Plugin is refused by a 0.1.0 host with the usual message", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.1"), {
      apiVersion: "0.1.0",
      appVersion: APP,
    });
    expect(verdict).toEqual({
      verdict: "needs-newer-app",
      reason: "api-version",
      message: "Needs Plugin API ^0.1.1; this app provides 0.1.0",
    });
  });

  it("a ^0.1.7 Plugin is refused by a 0.1.6 host with the usual message", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.7"), {
      apiVersion: "0.1.6",
      appVersion: APP,
    });
    expect(verdict).toEqual({
      verdict: "needs-newer-app",
      reason: "api-version",
      message: "Needs Plugin API ^0.1.7; this app provides 0.1.6",
    });
  });

  it("a ^0.1.6 Plugin is refused by a 0.1.5 host with the usual message", () => {
    const verdict = checkPluginCompatibility(manifestWith("^0.1.6"), {
      apiVersion: "0.1.5",
      appVersion: APP,
    });
    expect(verdict).toEqual({
      verdict: "needs-newer-app",
      reason: "api-version",
      message: "Needs Plugin API ^0.1.6; this app provides 0.1.5",
    });
  });

  it("the Echoes manifest is 0.4.1 and needs Plugin API ^0.1.2", () => {
    const text = readFileSync(
      join(process.cwd(), "plugins", "maibuk-echoes", "manifest.json"),
      "utf8"
    );
    const json = JSON.parse(text) as { version: string; apiVersion: string };
    expect(json.version).toBe("0.4.1");
    expect(json.apiVersion).toBe("^0.1.2");
  });
});
