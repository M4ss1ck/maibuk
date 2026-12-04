import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { mergePatch, releaseTauriConfig } from "../support/tauri-release-config";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const read = (path: string) => readFileSync(join(root, path), "utf8");
const FLAG = "--config src-tauri/tauri.release.conf.json";
const ICONS = [
  "icons/32x32.png",
  "icons/128x128.png",
  "icons/128x128@2x.png",
  "icons/icon.icns",
  "icons/icon.ico",
];

/** Desktop `tauri build` lines that do not pass the release overlay. Android is exempt. */
function bareTauriBuildLines(text: string): string[] {
  return text
    .split("\n")
    .filter(
      (line) =>
        /\btauri build\b/.test(line) &&
        !/\btauri android build\b/.test(line) &&
        !line.includes(FLAG)
    );
}

/** `args:` lines of tauri-action steps that do not pass the release overlay. */
function bareTauriActionArgs(text: string): string[] {
  return text
    .split(/\n(?=\s+- )/)
    .filter((step) => /\buses:\s*tauri-apps\/tauri-action@/.test(step))
    .flatMap((step) =>
      step.split("\n").filter((line) => /\bargs:/.test(line) && !line.includes(FLAG))
    );
}

function scriptFiles(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? scriptFiles(path) : [path];
  });
}

function workflowFiles(): string[] {
  return readdirSync(join(root, ".github/workflows"))
    .filter((name) => name.endsWith(".yml"))
    .map((name) => `.github/workflows/${name}`);
}

describe("dev build identity", () => {
  it("passes the release overlay on every desktop tauri build", () => {
    const sources = [
      ["package.json", read("package.json")],
      ...scriptFiles("scripts").map((path) => [path, read(path)]),
    ];
    const bare = sources.flatMap(([path, text]) =>
      bareTauriBuildLines(text).map((line) => `${path}: ${line.trim()}`)
    );
    expect(bare).toEqual([]);
  });

  it("passes the release overlay in every tauri-action args line", () => {
    const bare = workflowFiles().flatMap((path) =>
      bareTauriActionArgs(read(path)).map((line) => `${path}: ${line.trim()}`)
    );
    expect(bare).toEqual([]);
  });

  it("the build-line scan rejects a bare build in memory", () => {
    expect(
      bareTauriBuildLines('"build:deb": "tauri build --target x86_64-unknown-linux-gnu"')
    ).toEqual(['"build:deb": "tauri build --target x86_64-unknown-linux-gnu"']);
    expect(bareTauriBuildLines("pnpm tauri android build --apk")).toEqual([]);
    expect(bareTauriBuildLines(`tauri build ${FLAG}`)).toEqual([]);
  });

  it("the tauri-action args scan rejects a bare args line in memory", () => {
    const step = [
      "      - name: Build",
      "        uses: tauri-apps/tauri-action@v0",
      "        with:",
      "          args: --target x86_64-unknown-linux-gnu",
    ].join("\n");
    expect(bareTauriActionArgs(step)).toEqual([
      "          args: --target x86_64-unknown-linux-gnu",
    ]);
    expect(bareTauriActionArgs(step.replace("args: --target", `args: ${FLAG} --target`))).toEqual(
      []
    );
  });

  it("merges to the shipping identity for desktop release builds", () => {
    const release = releaseTauriConfig(root);
    expect(release.identifier).toBe("com.massick.maibuk");
    expect(release.productName).toBe("Maibuk");
    expect(release.bundle.icon).toEqual(ICONS);
    expect(release.app.windows).toEqual([
      {
        title: "Maibuk",
        width: 1200,
        height: 800,
        minWidth: 800,
        minHeight: 600,
        visible: false,
      },
    ]);
  });

  it("keeps the base config as the dev identity", () => {
    const base = JSON.parse(read("src-tauri/tauri.conf.json"));
    expect(base.identifier).toBe("com.massick.maibuk.dev");
    expect(base.productName).toBe("Maibuk Dev");
    expect(base.bundle.icon).toEqual(["icons-dev/icon.png", "icons-dev/icon.ico"]);
  });

  it("keeps the dev window icon small enough for X11 to carry", () => {
    // The first PNG is the window icon. GDK drops a _NET_WM_ICON over the X
    // request size (a 512px icon is), and the panel then draws nothing.
    const png = readFileSync(join(root, "src-tauri/icons-dev/icon.png"));
    const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
    expect(Math.max(width, height)).toBeLessThanOrEqual(128);
  });

  it("pins the shipping identity in the Android config", () => {
    const android = JSON.parse(read("src-tauri/tauri.android.conf.json"));
    expect(android.identifier).toBe("com.massick.maibuk");
    expect(android.productName).toBe("Maibuk");
  });
});

describe("mergePatch", () => {
  it("merges objects, replaces arrays, deletes null keys, and leaves the target intact", () => {
    const target = {
      identifier: "com.massick.maibuk.dev",
      app: { security: { csp: null }, windows: [{ title: "Maibuk (Dev)" }] },
      bundle: { icon: ["icons-dev/icon.png"], active: true },
    };
    const patch = {
      identifier: "com.massick.maibuk",
      app: { windows: [{ title: "Maibuk" }] },
      bundle: { icon: ICONS, active: null },
    };
    expect(mergePatch(target, patch)).toEqual({
      identifier: "com.massick.maibuk",
      app: { security: { csp: null }, windows: [{ title: "Maibuk" }] },
      bundle: { icon: ICONS },
    });
    expect(target.bundle.active).toBe(true);
  });
});
