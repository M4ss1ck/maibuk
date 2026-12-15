import type { ChildProcess, SpawnOptions } from "node:child_process";
import { EventEmitter } from "node:events";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseRunWithEnv, resolveCommand, runWithEnv } from "../../../../scripts/run-with-env.mjs";
import type { SpawnFunction } from "../../../../scripts/run-with-env.mjs";

interface SpawnCall {
  file: string;
  args: string[];
  options: SpawnOptions;
}

function recordingSpawn(code: number | null) {
  const calls: SpawnCall[] = [];
  const child = new EventEmitter();
  const spawnFn: SpawnFunction = (file, args, options) => {
    calls.push({ file, args: [...args], options });
    queueMicrotask(() => child.emit("close", code, null));
    return child as unknown as ChildProcess;
  };
  return { calls, spawnFn };
}

function failingSpawn(message: string) {
  const calls: SpawnCall[] = [];
  const child = new EventEmitter();
  const spawnFn: SpawnFunction = (file, args, options) => {
    calls.push({ file, args: [...args], options });
    queueMicrotask(() => child.emit("error", new Error(message)));
    return child as unknown as ChildProcess;
  };
  return { calls, spawnFn };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("parseRunWithEnv", () => {
  it("parses leading assignments, the command, and its args", () => {
    expect(
      parseRunWithEnv([
        "VITE_BUILD_TARGET=web",
        "MAIBUK_PLUGIN_TOOLING=1",
        "vite",
        "--port",
        "5173",
      ])
    ).toEqual({
      env: { VITE_BUILD_TARGET: "web", MAIBUK_PLUGIN_TOOLING: "1" },
      command: "vite",
      args: ["--port", "5173"],
    });
  });

  it("keeps every = after the first in the value and allows an empty value", () => {
    expect(parseRunWithEnv(["FLAGS=a=b=c", "EMPTY=", "node", "-e", "x"])).toEqual({
      env: { FLAGS: "a=b=c", EMPTY: "" },
      command: "node",
      args: ["-e", "x"],
    });
  });

  it("treats assignments after the command as args", () => {
    expect(parseRunWithEnv(["A=1", "node", "B=2"])).toEqual({
      env: { A: "1" },
      command: "node",
      args: ["B=2"],
    });
  });

  it("allows zero assignments", () => {
    expect(parseRunWithEnv(["vite"])).toEqual({ env: {}, command: "vite", args: [] });
  });

  it("errors when no command was given", () => {
    expect(parseRunWithEnv([])).toMatchObject({ error: expect.stringContaining("no command") });
    expect(parseRunWithEnv(["A=1"])).toMatchObject({
      error: expect.stringContaining("no command"),
    });
  });

  it("errors on an invalid assignment before the command", () => {
    for (const token of ["1BAD=x", "=x", "BAD-KEY=x"]) {
      expect(parseRunWithEnv([token, "vite"]), token).toMatchObject({
        error: expect.stringContaining("invalid"),
      });
    }
  });
});

describe("resolveCommand", () => {
  const root = "/repo";
  const execPath = "/fake/node";

  it("maps vite to its JS entry through the current Node without a shell", () => {
    expect(resolveCommand("vite", root, execPath)).toEqual({
      file: execPath,
      args: [join(root, "node_modules", "vite", "bin", "vite.js")],
    });
  });

  it("maps tsc to its JS entry through the current Node without a shell", () => {
    expect(resolveCommand("tsc", root, execPath)).toEqual({
      file: execPath,
      args: [join(root, "node_modules", "typescript", "bin", "tsc")],
    });
  });

  it("maps tsx to its JS entry through the current Node without a shell", () => {
    expect(resolveCommand("tsx", root, execPath)).toEqual({
      file: execPath,
      args: [join(root, "node_modules", "tsx", "dist", "cli.mjs")],
    });
  });

  it("maps vitest to its JS entry through the current Node without a shell", () => {
    expect(resolveCommand("vitest", root, execPath)).toEqual({
      file: execPath,
      args: [join(root, "node_modules", "vitest", "vitest.mjs")],
    });
  });

  it("maps node to the current Node", () => {
    expect(resolveCommand("node", root, execPath)).toEqual({ file: execPath, args: [] });
  });

  it("passes any other command through unchanged", () => {
    expect(resolveCommand("some-tool", root, execPath)).toEqual({ file: "some-tool", args: [] });
    expect(resolveCommand("constructor", root, execPath)).toEqual({
      file: "constructor",
      args: [],
    });
  });
});

describe("runWithEnv", () => {
  it("overlays the assignments on the base env for the child only and propagates its code", async () => {
    const { calls, spawnFn } = recordingSpawn(7);
    const baseEnv = { PATH: "/bin", VITE_BUILD_TARGET: "tauri" };
    const code = await runWithEnv(["VITE_BUILD_TARGET=web", "vite", "--port", "5173"], {
      spawn: spawnFn,
      execPath: "/fake/node",
      rootDir: "/repo",
      env: baseEnv,
    });
    expect(code).toBe(7);
    expect(calls).toHaveLength(1);
    expect(calls[0].file).toBe("/fake/node");
    expect(calls[0].args).toEqual([
      join("/repo", "node_modules", "vite", "bin", "vite.js"),
      "--port",
      "5173",
    ]);
    expect(calls[0].options.env).toEqual({ PATH: "/bin", VITE_BUILD_TARGET: "web" });
    expect(calls[0].options.shell).toBe(false);
    expect(calls[0].options.stdio).toBe("inherit");
    expect(baseEnv).toEqual({ PATH: "/bin", VITE_BUILD_TARGET: "tauri" });
  });

  it("turns a child closed without a code into exit 1", async () => {
    const { spawnFn } = recordingSpawn(null);
    await expect(runWithEnv(["node", "--version"], { spawn: spawnFn })).resolves.toBe(1);
  });

  it("launches nothing and returns 1 when no command was given", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { calls, spawnFn } = recordingSpawn(0);
    await expect(runWithEnv(["A=1"], { spawn: spawnFn })).resolves.toBe(1);
    expect(calls).toEqual([]);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("no command"));
  });

  it("launches nothing and returns 1 on an invalid assignment", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { calls, spawnFn } = recordingSpawn(0);
    await expect(runWithEnv(["1BAD=x", "vite"], { spawn: spawnFn })).resolves.toBe(1);
    expect(calls).toEqual([]);
  });

  it("returns 1 with a clear error when the child cannot be started", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { spawnFn } = failingSpawn("spawn some-tool ENOENT");
    await expect(runWithEnv(["some-tool"], { spawn: spawnFn })).resolves.toBe(1);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("failed to start"));
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("some-tool"));
  });

  it("runs a real child with the assigned env and propagates its code without a shell", async () => {
    const key = "MAIBUK_RUN_WITH_ENV_TEST_MARKER";
    delete process.env[key];
    const code = await runWithEnv([
      `${key}=present=yes`,
      "node",
      "-e",
      `process.exit(process.env.${key} === "present=yes" ? 3 : 0)`,
    ]);
    expect(code).toBe(3);
    expect(process.env[key]).toBeUndefined();
  });
});
