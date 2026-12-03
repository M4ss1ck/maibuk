// The guard reads the shipped changelogs from disk. Releases written before the
// Release Notes rules were enforced stay on an allowlist; a new Release that
// breaks a rule must fail the guard instead of being added to it.
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { checkChangelog, loadContext } from "../../../scripts/release-notes-check.mjs";

const ROOT = resolve(import.meta.dirname, "../../..");
const CTX = loadContext(ROOT);

/** Every Release that fails a rule today. New Releases must not join this list. */
const ALLOWED: Record<string, string[]> = {
  "CHANGELOG.md": [
    "0.27.1",
    "0.27.0",
    "0.26.2",
    "0.26.0",
    "0.25.0",
    "0.24.0",
    "0.22.1",
    "0.22.0",
    "0.21.0",
    "0.20.0",
    "0.19.5",
    "0.19.1",
    "0.19.0",
    "0.17.0",
    "0.15.2",
    "0.15.1",
    "0.15.0",
    "0.14.0",
    "0.13.2",
    "0.13.1",
    "0.13.0",
    "0.12.0",
    "0.10.4",
    "0.10.2",
    "0.10.0",
    "0.9.0",
    "0.5.0",
    "0.4.18",
    "0.4.16",
    "0.4.14",
  ],
  "CHANGELOG.es.md": [],
};

/** The guard's helper: failing Releases that the allowlist does not cover. */
function unallowlisted(text: string, lang: string, allowed: string[]) {
  return checkChangelog(text, lang, CTX).filter((release) => !allowed.includes(release.version));
}

describe("Release Notes changelog guard", () => {
  it("reports no non-allowlisted failing Release in either changelog", () => {
    const english = readFileSync(join(ROOT, "CHANGELOG.md"), "utf8");
    const spanish = readFileSync(join(ROOT, "CHANGELOG.es.md"), "utf8");

    expect(unallowlisted(english, "en", ALLOWED["CHANGELOG.md"])).toEqual([]);
    expect(unallowlisted(spanish, "es", ALLOWED["CHANGELOG.es.md"])).toEqual([]);
  });

  // A Release reworded to pass (the follow-up to #1032) must leave the list,
  // so the allowlist only ever shrinks toward empty.
  it("allowlists only Releases that still fail", () => {
    for (const [file, lang] of [
      ["CHANGELOG.md", "en"],
      ["CHANGELOG.es.md", "es"],
    ]) {
      const failing = checkChangelog(readFileSync(join(ROOT, file), "utf8"), lang, CTX).map(
        (release) => release.version
      );
      expect(
        ALLOWED[file].filter((version) => !failing.includes(version)),
        file
      ).toEqual([]);
    }
  });

  it("reports a new non-allowlisted bad Release in a synthetic changelog", () => {
    const text = [
      "# Changelog",
      "## [9.9.9] - 2026-12-04",
      "### Fixed",
      "- Reader plugin: a lowercase Plugin",
    ].join("\n");

    const failing = unallowlisted(text, "en", ALLOWED["CHANGELOG.md"]);

    expect(failing.map((release) => release.version)).toEqual(["9.9.9"]);
    expect(failing[0].violations.map((violation) => violation.rule)).toEqual(["prefix"]);
  });
});
