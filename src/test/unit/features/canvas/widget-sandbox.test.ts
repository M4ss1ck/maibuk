import { describe, expect, it } from "vitest";
import type { WidgetPermissions } from "@/features/canvas/types";
import { buildWidgetSandbox } from "@/features/canvas/widgetSandbox";

const denyAll: WidgetPermissions = {
  network: false,
  forms: false,
  modals: false,
  popups: false,
  downloads: false,
};

describe("buildWidgetSandbox() sandbox tokens", () => {
  it("forms alone grants allow-forms", () => {
    expect(buildWidgetSandbox({ ...denyAll, forms: true }).sandbox).toBe(
      "allow-scripts allow-forms"
    );
  });

  it("modals alone grants allow-modals", () => {
    expect(buildWidgetSandbox({ ...denyAll, modals: true }).sandbox).toBe(
      "allow-scripts allow-modals"
    );
  });

  it("popups alone grants both popup tokens", () => {
    expect(buildWidgetSandbox({ ...denyAll, popups: true }).sandbox).toBe(
      "allow-scripts allow-popups allow-popups-to-escape-sandbox"
    );
  });

  it("downloads alone grants allow-downloads", () => {
    expect(buildWidgetSandbox({ ...denyAll, downloads: true }).sandbox).toBe(
      "allow-scripts allow-downloads"
    );
  });

  it("network alone grants no extra token", () => {
    expect(buildWidgetSandbox({ ...denyAll, network: true }).sandbox).toBe("allow-scripts");
  });
});

describe("buildWidgetSandbox() csp", () => {
  it("keeps the base policy with eval allowed and no network when everything is off", () => {
    expect(buildWidgetSandbox(denyAll).csp).toBe(
      "default-src 'none'; script-src 'unsafe-inline' blob: 'unsafe-eval' 'wasm-unsafe-eval'; " +
        "style-src 'unsafe-inline' blob: data:; img-src blob: data:; font-src blob: data:; " +
        "media-src blob: data:; connect-src 'none'; frame-src 'none'; worker-src 'none'; " +
        "form-action 'none'; base-uri 'none'; object-src 'none'"
    );
  });

  it("adds https: to network sources and replaces the lone 'none' in connect-src and form-action", () => {
    expect(buildWidgetSandbox({ ...denyAll, network: true }).csp).toBe(
      "default-src 'none'; script-src 'unsafe-inline' blob: 'unsafe-eval' 'wasm-unsafe-eval' https:; " +
        "style-src 'unsafe-inline' blob: data: https:; img-src blob: data: https:; " +
        "font-src blob: data: https:; media-src blob: data: https:; connect-src https:; " +
        "frame-src 'none'; worker-src 'none'; form-action https:; base-uri 'none'; object-src 'none'"
    );
  });
});

describe("buildWidgetSandbox() across all 32 permission combinations", () => {
  const keys: (keyof WidgetPermissions)[] = ["network", "forms", "modals", "popups", "downloads"];

  for (let mask = 0; mask < 32; mask++) {
    const permissions: WidgetPermissions = {
      network: (mask & 1) !== 0,
      forms: (mask & 2) !== 0,
      modals: (mask & 4) !== 0,
      popups: (mask & 8) !== 0,
      downloads: (mask & 16) !== 0,
    };

    it(`is correct for ${keys.filter((key) => permissions[key]).join("+") || "no permissions"}`, () => {
      const { sandbox, csp } = buildWidgetSandbox(permissions);
      const tokens = sandbox.split(" ");

      expect(tokens[0]).toBe("allow-scripts");
      expect(sandbox).not.toContain("allow-same-origin");
      expect(tokens.includes("allow-forms")).toBe(permissions.forms);
      expect(tokens.includes("allow-modals")).toBe(permissions.modals);
      expect(tokens.includes("allow-popups")).toBe(permissions.popups);
      expect(tokens.includes("allow-popups-to-escape-sandbox")).toBe(permissions.popups);
      expect(tokens.includes("allow-downloads")).toBe(permissions.downloads);

      const connectSrc = csp.split("; ").find((directive) => directive.startsWith("connect-src "));
      expect(connectSrc === "connect-src 'none'").toBe(!permissions.network);
    });
  }
});
