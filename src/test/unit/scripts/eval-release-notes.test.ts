import { describe, expect, it } from "vitest";
import { scoreRun } from "../../../../scripts/eval-release-notes.mjs";

const CTX = {
  plugins: ["Clock", "Maps", "MCP Server", "Reader"],
  banned: ["worker", "dashboard"],
};

function score(section: string, taggedPlugins: string[] = ["Reader"]) {
  return scoreRun({ section, taggedPlugins, ctx: CTX });
}

const TARGET = `### Added
- Reader Plugin: Shelf rows show each Document's file size and time left

### Changed
- Reader Plugin: a Document's menu shows its author, format, file size, progress, and time left
- Reader Plugin: large PDFs open faster

### Fixed
- Note and Chapter cards on a Canvas grow to show whole lines of their title and preview
- On launch, Maibuk opens straight to where you left off
- Reader Plugin: popovers and menus close when you press outside them
- Reader Plugin: on Android, the Tap Zone picker explains volume-key page turns
- Reader Plugin: the side panel button is named Contents, Bookmarks and Highlights
- Reader Plugin: Remove from Shelf names the Document's reading time
`;

describe("scoreRun", () => {
  it("passes a clean section whose tagged Plugin has a bullet", () => {
    expect(score("### Added\n- Reader Plugin: Shelf rows show time left")).toEqual({
      pass: true,
      problems: [],
    });
  });

  it("passes the 0.27.4 target section with its tag", () => {
    expect(score(TARGET)).toEqual({ pass: true, problems: [] });
  });

  it("reports checkSection violations as problems", () => {
    const result = score("### Added\n- Reader plugin: Shelf rows", []);

    expect(result.pass).toBe(false);
    expect(result.problems).toEqual([
      'prefix: - Reader plugin: Shelf rows (use "Plugin" with a capital P)',
    ]);
  });

  it("reports a banned word from checkSection", () => {
    const result = score("### Fixed\n- A dashboard of Books", []);

    expect(result.problems).toEqual([
      'banned: - A dashboard of Books (avoid the word "dashboard")',
    ]);
  });

  it("requires a bullet for each tagged Plugin, including names with spaces", () => {
    expect(score("### Added\n- A Maibuk change", ["Reader", "Reader"]).problems).toEqual([
      'tagged Plugin "Reader" has no Reader Plugin: bullet',
    ]);
    expect(score("### Added\n- MCP Server Plugin: Tools can list books", ["MCP Server"])).toEqual({
      pass: true,
      problems: [],
    });
  });

  it.each([
    ["Shelf", "Shelf rows show time left"],
    ["Shelves", "Shelves show time left"],
    ["Tap Zone", "The Tap Zone picker"],
    ["Collection", "A Collection of books"],
    ["Highlights", "Highlights are stored"],
    ["Look up", "Look up a word"],
    ["Timer", "A Timer counts down"],
    ["Pomodoro", "Pomodoro sessions"],
    ["Alarm", "An Alarm rings"],
    ["Stopwatch", "The Stopwatch runs"],
  ])("flags %s in an unprefixed bullet", (word, bullet) => {
    const result = score(`### Fixed\n- ${bullet}`, []);

    expect(result.pass).toBe(false);
    expect(result.problems).toEqual([`unprefixed bullet uses Plugin word "${word}": - ${bullet}`]);
  });

  it("matches Plugin words case-insensitively", () => {
    expect(score("### Fixed\n- The shelf rows are wider", []).problems).toEqual([
      'unprefixed bullet uses Plugin word "shelf": - The shelf rows are wider',
    ]);
  });

  it("leaves prefixed bullets, similar words, and an empty section alone", () => {
    expect(score("### Added\n- Reader Plugin: Shelf rows and Tap Zones", ["Reader"])).toEqual({
      pass: true,
      problems: [],
    });
    expect(score("### Added\n- Plugin API: Plugins can list a Shelf", [])).toEqual({
      pass: true,
      problems: [],
    });
    expect(score("### Fixed\n- Shelving books is faster\n- Highlighted text is kept", [])).toEqual({
      pass: true,
      problems: [],
    });
    expect(score("", [])).toEqual({ pass: true, problems: [] });
  });

  it("collects every kind of problem in one run", () => {
    const result = score(
      [
        "### Added",
        "- Reader plugin: Shelf rows",
        "- A dashboard change",
        "- Timers are quiet",
      ].join("\n"),
      ["Maps"]
    );

    expect(result.pass).toBe(false);
    expect(result.problems).toEqual([
      'prefix: - Reader plugin: Shelf rows (use "Plugin" with a capital P)',
      'banned: - A dashboard change (avoid the word "dashboard")',
      'tagged Plugin "Maps" has no Maps Plugin: bullet',
      'unprefixed bullet uses Plugin word "Timers": - Timers are quiet',
    ]);
  });
});
