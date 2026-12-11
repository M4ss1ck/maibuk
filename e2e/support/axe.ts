import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { expect, type Frame } from "@playwright/test";

const require = createRequire(import.meta.url);
const AXE_SOURCE = readFileSync(require.resolve("axe-core/axe.min.js"), "utf8");

export interface AxeNode {
  target: string[];
  failureSummary: string | null;
}

export interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  helpUrl: string;
  nodes: AxeNode[];
}

interface RawAxeViolation {
  id: string;
  impact: string | null;
  help: string;
  helpUrl: string;
  nodes: { target: unknown[]; failureSummary: string | null }[];
}

export async function axeViolations(frame: Frame): Promise<AxeViolation[]> {
  await frame.evaluate(`(() => {
if (window.axe) return true;
${AXE_SOURCE}
if (typeof axe !== "undefined" && !window.axe) window.axe = axe;
return typeof window.axe !== "undefined";
})()`);
  return frame.evaluate(async () => {
    const axe = (
      window as unknown as {
        axe?: {
          run: (context: Document, options: unknown) => Promise<{ violations: RawAxeViolation[] }>;
        };
      }
    ).axe;
    if (!axe) throw new Error("axe did not install in the Frame");
    const results = await axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"],
      },
      resultTypes: ["violations"],
    });
    return results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      helpUrl: violation.helpUrl,
      nodes: violation.nodes.map((node) => ({
        target: node.target.map(String),
        failureSummary: node.failureSummary,
      })),
    }));
  });
}

function formatViolations(violations: AxeViolation[]): string {
  return violations
    .map((violation) => {
      const targets = violation.nodes.map((node) => node.target.join(" ")).join("\n    ");
      return `${violation.id} (${violation.impact ?? "unknown"}): ${violation.help}\n  ${targets}\n  ${violation.helpUrl}`;
    })
    .join("\n\n");
}

export async function expectNoAxeViolations(frame: Frame): Promise<void> {
  const violations = await axeViolations(frame);
  expect(violations, `axe violations in the Frame:\n${formatViolations(violations)}`).toEqual([]);
}
