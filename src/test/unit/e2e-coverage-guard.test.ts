import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkCoverage } from "../../../e2e/guards/coverage";
import { collectGuardInputs } from "../../../e2e/guards/inputs";

const root = fileURLToPath(new URL("../../..", import.meta.url));

describe("E2E coverage guard", () => {
  it("covers every route, shortcut, and GLOSSARY.md term with a row and a tagged spec", () => {
    const problems = checkCoverage({ ...collectGuardInputs(root), allowPlanned: false });
    const detail = problems.map((p) => `[${p.code}] ${p.message}`).join("\n");
    expect(
      problems,
      `E2E coverage guard: ${problems.length} problem(s)\n${detail}\n\nEvery new route, registry shortcut, and GLOSSARY.md term needs a row in e2e/coverage-matrix.ts and a tagged spec; see CODING_STANDARDS.md, E2E.`
    ).toEqual([]);
  });
});
