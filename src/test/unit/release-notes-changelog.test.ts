// The guard reads the shipped changelogs from disk and expects every Release
// to follow the Release Notes rules.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { checkChangelog, loadContext } from "../../../scripts/release-notes-check.mjs";

const ROOT = resolve(import.meta.dirname, "../../..");
const CTX = loadContext(ROOT);

describe("Release Notes changelog guard", () => {
  it("reports no failing Release in either changelog", () => {
    const english = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8");
    const spanish = readFileSync(join(ROOT, "CHANGELOG.es.md"), "utf8");

    expect(checkChangelog(english, "en", CTX)).toEqual([]);
    expect(checkChangelog(spanish, "es", CTX)).toEqual([]);
  });

  it("reports a bad Release in a synthetic changelog", () => {
    const text = [
      "# Changelog",
      "## [9.9.9] - 2026-12-04",
      "### Fixed",
      "- Reader plugin: a lowercase Plugin",
    ].join("\n");

    const failing = checkChangelog(text, "en", CTX);

    expect(failing.map((release) => release.version)).toEqual(["9.9.9"]);
    expect(failing[0].violations.map((violation) => violation.rule)).toEqual(["prefix"]);
  });
});
