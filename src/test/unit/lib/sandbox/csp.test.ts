import { describe, expect, it } from "vitest";
import { FRAME_CSP } from "@/features/plugins/frame";
import { buildCsp } from "@/lib/sandbox/csp";

describe("buildCsp()", () => {
  it("joins directives in insertion order as `name value` pairs", () => {
    expect(buildCsp({ "default-src": "'none'", "script-src": "'unsafe-inline' blob:" })).toBe(
      "default-src 'none'; script-src 'unsafe-inline' blob:"
    );
  });
});

describe("FRAME_CSP", () => {
  it("is still the exact D4 literal", () => {
    expect(FRAME_CSP).toBe(
      "default-src 'none'; script-src 'unsafe-inline' blob: 'wasm-unsafe-eval'; style-src 'unsafe-inline' blob: data:; img-src blob: data:; font-src blob: data:; media-src blob: data:; connect-src 'none'; frame-src 'none'; worker-src 'none'; form-action 'none'; base-uri 'none'; object-src 'none'"
    );
  });

  it("lets a Frame compile WebAssembly without allowing string evaluation", () => {
    expect(FRAME_CSP).toContain("'wasm-unsafe-eval'");
    expect(FRAME_CSP).not.toContain("'unsafe-eval'");
  });
});
