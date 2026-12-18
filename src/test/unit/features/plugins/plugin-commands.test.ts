import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  const items = new Map<string, string>();
  globalThis.localStorage = {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, String(value)),
  };
});

import {
  pluginCommandBindings,
  pluginPageCommandBindings,
  pluginPageCommands,
  runPluginCommand,
  runPluginCommandWarm,
  type PluginItemTarget,
  type PluginSelectionTarget,
} from "@/features/plugins/commands";
import { clearPluginApprovals, savePluginApproval } from "@/features/plugins/approvals";
import { resetPluginContributionsForTests } from "@/features/plugins/contributions-registry";
import { registerPluginContributions } from "@/features/plugins/contributions";
import { readPluginManifest } from "@/features/plugins/runtime";
import type {
  PluginLifecycle,
  PluginLifecycleState,
  PluginPermissionId,
  PluginRuntime,
} from "@/features/plugins/types";
import { registerCommandSource, runCommand } from "@/lib/command-runner";
import type { PluginCommandId } from "@/lib/shortcut-registry";
import { registerRenderedPluginItem, type PluginItemKind } from "@/features/plugins/plugin-items";
import {
  EMPTY_PLUGIN_ITEM_CONTEXT,
  type PluginItemContext,
} from "@/features/plugins/target-context";
import { pluginFolder } from "@/test/support/plugin-fixtures";

const rowKind: PluginItemKind = "plugin.sample.row";

const source = pluginFolder(
  {},
  {
    id: "sample",
    name: "Sample",
    platforms: ["desktop"],
    permissions: { required: ["editor:read"], optional: [] },
    contributes: {
      itemKinds: [{ id: "row" }],
      commands: [
        { id: "open", label: "Open report", contexts: ["global"], navigates: true },
        { id: "report", label: "Report", contexts: ["global"] },
        { id: "digest", label: "Digest", contexts: ["report"], defaults: [["Mod+Alt+j"]] },
        { id: "tag", label: "Tag chapter", contexts: ["chapterItem"], targets: ["chapter"] },
        { id: "stamp", label: "Stamp", contexts: ["global", "chapterItem"], targets: ["chapter"] },
        { id: "quote", label: "Quote selection", contexts: ["editor"], targets: ["selection"] },
        {
          id: "highlight",
          label: "Toggle highlights",
          contexts: ["editor"],
          defaults: [["Alt+F7"]],
        },
        {
          id: "rowOnly",
          label: "Row only",
          contexts: ["plugin.sample.row"],
          targets: ["plugin.sample.row"],
        },
        {
          id: "rowFromPage",
          label: "Row from page",
          contexts: ["rows"],
          targets: ["plugin.sample.row"],
        },
      ],
      pages: [
        { id: "report", title: "Report", command: "open" },
        { id: "rows", title: "Rows", command: "open" },
      ],
      itemMenuEntries: [{ command: "tag" }],
    },
  }
);
const parsed = readPluginManifest(source);
if (!parsed.ok) throw new Error("fixture manifest is invalid");
const manifest = parsed.manifest;

let unregister: (() => void) | null = null;

beforeEach(() => {
  unregister = registerPluginContributions({ manifest, folder: source });
});

afterEach(() => {
  unregister?.();
  unregister = null;
  resetPluginContributionsForTests();
  clearPluginApprovals();
});

const selectionTarget: PluginSelectionTarget = {
  kind: "selection",
  entity: { kind: "chapter", id: "A" },
  range: { from: 1, to: 4 },
  text: "abc",
};

function grant(pluginId: string, permissions: PluginPermissionId[]): void {
  savePluginApproval({
    pluginId,
    pinnedHash: "h1:x",
    granted: permissions,
    enabled: true,
    approvedVersion: "1.0.0",
    approvedPermissions: { required: [], optional: [] },
    approvedFiles: {},
  });
}

function stubLifecycle(
  state: PluginLifecycleState,
  runtime: PluginRuntime | null
): PluginLifecycle {
  const installed = {
    pluginId: "sample",
    approval: { pluginId: "sample", pinnedHash: "h1:x", granted: [] },
    folder: source,
    manifest,
  };
  return {
    installed: () => [installed],
    state: () => state,
    runtime: () => runtime,
  } as unknown as PluginLifecycle;
}

describe("pluginPageCommands", () => {
  it("lists the Commands whose Context is the page's derived Context", () => {
    expect(pluginPageCommands("sample", "report")).toEqual([
      { localId: "digest", id: "plugin.sample.digest" as PluginCommandId },
    ]);
    expect(pluginPageCommands("sample", "elsewhere")).toEqual([]);
  });
});

describe("pluginPageCommandBindings", () => {
  it("binds a page Command disabled before ready and bound once ready", () => {
    const request = vi.fn(async () => null);
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;

    const stopped = pluginPageCommandBindings(
      stubLifecycle({ status: "stopped", reason: null, refusal: null }, null),
      "sample",
      "report"
    );
    expect(stopped.map((binding) => binding.id)).toEqual(["plugin.sample.digest"]);
    expect(stopped[0]?.enabled).toBe(false);

    const ready = pluginPageCommandBindings(
      stubLifecycle({ status: "ready", startReason: "launch" }, runtime),
      "sample",
      "report"
    );
    expect(ready[0]?.enabled).toBe(true);
    ready[0]?.onTrigger();
    expect(request).toHaveBeenCalledWith("command.run", { id: "digest" });
  });
});

describe("pluginCommandBindings", () => {
  it("navigates a page's Command and disables an unready Plugin's worker Command", () => {
    const navigate = vi.fn();
    const bindings = pluginCommandBindings(
      stubLifecycle({ status: "stopped", reason: null, refusal: null }, null),
      navigate
    );

    const open = bindings.find((binding) => binding.id === "plugin.sample.open");
    expect(open?.enabled).toBe(true);
    open?.onTrigger();
    expect(navigate).toHaveBeenCalledWith("/plugin/sample/report");

    const report = bindings.find((binding) => binding.id === "plugin.sample.report");
    expect(report?.enabled).toBe(false);
  });

  it("enables a worker Command only once the Plugin is ready, and never a target Command", () => {
    const request = vi.fn(async () => null);
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const bindings = pluginCommandBindings(
      stubLifecycle({ status: "ready", startReason: "launch" }, runtime),
      vi.fn()
    );

    const report = bindings.find((binding) => binding.id === "plugin.sample.report");
    expect(report?.enabled).toBe(true);
    report?.onTrigger();
    expect(request).toHaveBeenCalledWith("command.run", { id: "report" });

    const tag = bindings.find((binding) => binding.id === "plugin.sample.tag");
    expect(tag?.enabled).toBe(false);
  });

  it("enables a targeted Command when a Chapter is open and runs it with that target", () => {
    const request = vi.fn(async () => null);
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);
    const context: PluginItemContext = { ...EMPTY_PLUGIN_ITEM_CONTEXT, chapter: "A" };

    const bindings = pluginCommandBindings(lifecycle, vi.fn(), () => context);
    const stamp = bindings.find((binding) => binding.id === "plugin.sample.stamp");
    expect(stamp?.enabled).toBe(true);
    stamp?.onTrigger();
    expect(request).toHaveBeenCalledWith("command.run", {
      id: "stamp",
      target: { kind: "chapter", id: "A" },
    });
  });

  it("enables a selection-targeted Command when text is selected and sends the selection", async () => {
    grant("sample", ["editor:read"]);
    const request = vi.fn(async () => null);
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);
    const context: PluginItemContext = {
      ...EMPTY_PLUGIN_ITEM_CONTEXT,
      chapter: "A",
      selection: selectionTarget,
    };

    const quote = pluginCommandBindings(lifecycle, vi.fn(), () => context).find(
      (binding) => binding.id === "plugin.sample.quote"
    );
    expect(quote?.enabled).toBe(true);
    quote?.onTrigger();
    await vi.waitFor(() =>
      expect(request).toHaveBeenCalledWith("command.run", {
        id: "quote",
        target: selectionTarget,
      })
    );

    const withoutSelection = pluginCommandBindings(lifecycle, vi.fn(), () => ({
      ...EMPTY_PLUGIN_ITEM_CONTEXT,
      chapter: "A",
    })).find((binding) => binding.id === "plugin.sample.quote");
    expect(withoutSelection).toBeUndefined();
  });

  it("leaves a selection-only Command unbound until text is selected, then binds it runnable", () => {
    const request = vi.fn(async () => null);
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);

    const withoutSelection = pluginCommandBindings(lifecycle, vi.fn(), () => ({
      ...EMPTY_PLUGIN_ITEM_CONTEXT,
      chapter: "A",
    })).find((binding) => binding.id === "plugin.sample.quote");
    expect(withoutSelection).toBeUndefined();

    const withSelection = pluginCommandBindings(lifecycle, vi.fn(), () => ({
      ...EMPTY_PLUGIN_ITEM_CONTEXT,
      chapter: "A",
      selection: selectionTarget,
    })).find((binding) => binding.id === "plugin.sample.quote");
    expect(withSelection).toBeDefined();
    expect(withSelection?.enabled).toBe(true);
  });

  it("re-reads the selection after the Plugin answers, so a changed selection cancels the run", async () => {
    grant("sample", ["editor:read"]);
    let release: () => void = () => {};
    const request = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        })
    );
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);
    let context: PluginItemContext = {
      ...EMPTY_PLUGIN_ITEM_CONTEXT,
      chapter: "A",
      selection: selectionTarget,
    };
    const readContext = vi.fn(() => context);
    const quote = pluginCommandBindings(lifecycle, vi.fn(), readContext).find(
      (binding) => binding.id === "plugin.sample.quote"
    );

    quote?.onTrigger();
    expect(request).toHaveBeenCalledWith("command.run", {
      id: "quote",
      target: selectionTarget,
    });
    const callsDuringRequest = readContext.mock.calls.length;
    context = {
      ...context,
      selection: { ...selectionTarget, range: { from: 1, to: 5 }, text: "abcd" },
    };
    release();
    await vi.waitFor(() =>
      expect(readContext.mock.calls.length).toBeGreaterThan(callsDuringRequest)
    );
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("keeps a targeted Command disabled, and never runs it, with no context", () => {
    const request = vi.fn(async () => null);
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);

    const bindings = pluginCommandBindings(lifecycle, vi.fn(), () => EMPTY_PLUGIN_ITEM_CONTEXT);
    const stamp = bindings.find((binding) => binding.id === "plugin.sample.stamp");
    expect(stamp?.enabled).toBe(false);
    stamp?.onTrigger?.();
    expect(request).not.toHaveBeenCalled();
  });

  it("lets an editor-context Command run while the author types, but no other Context", () => {
    const runtime = {
      broker: { request: vi.fn(async () => null) },
      stop: vi.fn(),
    } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);
    const bindings = pluginCommandBindings(lifecycle, vi.fn());

    const highlight = bindings.find((binding) => binding.id === "plugin.sample.highlight");
    expect(highlight?.enabled).toBe(true);
    expect(highlight?.allowInInput).toBe(true);

    const allow = (id: string) =>
      bindings.find((binding) => binding.id === id)?.allowInInput ?? false;
    expect(allow("plugin.sample.report")).toBe(false);
    expect(allow("plugin.sample.open")).toBe(false);
    expect(allow("plugin.sample.tag")).toBe(false);
    expect(allow("plugin.sample.stamp")).toBe(false);
  });

  it("keeps an item-menu-only Command item-scoped (its focused row binds it)", () => {
    const runtime = {
      broker: { request: vi.fn(async () => null) },
      stop: vi.fn(),
    } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);
    const context: PluginItemContext = { ...EMPTY_PLUGIN_ITEM_CONTEXT, chapter: "A" };

    const tag = pluginCommandBindings(lifecycle, vi.fn(), () => context).find(
      (binding) => binding.id === "plugin.sample.tag"
    );
    expect(tag?.enabled).toBe(false);
  });

  it("keeps an item-only Plugin Item Kind Command out of the global bindings", () => {
    const runtime = {
      broker: { request: vi.fn(async () => null) },
      stop: vi.fn(),
    } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);
    const release = registerRenderedPluginItem({ kind: rowKind, id: "r1" });
    try {
      const context: PluginItemContext = {
        ...EMPTY_PLUGIN_ITEM_CONTEXT,
        pluginItem: { kind: rowKind, id: "r1" },
      };
      const binding = pluginCommandBindings(lifecycle, vi.fn(), () => context).find(
        (candidate) => candidate.id === "plugin.sample.rowOnly"
      );
      expect(binding?.enabled).toBe(false);
    } finally {
      release();
    }
  });

  it("enables a page-context Plugin Item Kind Command only while the focused item is rendered", () => {
    const request = vi.fn(async () => null);
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);
    const context: PluginItemContext = {
      ...EMPTY_PLUGIN_ITEM_CONTEXT,
      pluginItem: { kind: rowKind, id: "r1" },
    };

    const withoutFocus = pluginCommandBindings(lifecycle, vi.fn(), () => ({
      ...EMPTY_PLUGIN_ITEM_CONTEXT,
    })).find((binding) => binding.id === "plugin.sample.rowFromPage");
    expect(withoutFocus?.enabled).toBe(false);

    const release = registerRenderedPluginItem({ kind: rowKind, id: "r1" });
    try {
      const enabled = pluginCommandBindings(lifecycle, vi.fn(), () => context).find(
        (binding) => binding.id === "plugin.sample.rowFromPage"
      );
      expect(enabled?.enabled).toBe(true);
      enabled?.onTrigger();
      expect(request).toHaveBeenCalledWith("command.run", {
        id: "rowFromPage",
        target: { kind: rowKind, id: "r1" },
      });

      release();
      const disabled = pluginCommandBindings(lifecycle, vi.fn(), () => context).find(
        (binding) => binding.id === "plugin.sample.rowFromPage"
      );
      expect(disabled?.enabled).toBe(false);
      request.mockClear();
      disabled?.onTrigger();
      expect(request).not.toHaveBeenCalled();
    } finally {
      release();
    }
  });

  it("captures the target at trigger time and never redirects it when the context changes", async () => {
    let release: () => void = () => {};
    const request = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        })
    );
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);
    let context: PluginItemContext = { ...EMPTY_PLUGIN_ITEM_CONTEXT, chapter: "A" };

    const stamp = pluginCommandBindings(lifecycle, vi.fn(), () => context).find(
      (binding) => binding.id === "plugin.sample.stamp"
    );
    stamp?.onTrigger();
    context = { ...EMPTY_PLUGIN_ITEM_CONTEXT, chapter: "B" };
    release();
    await Promise.resolve();

    expect(request).toHaveBeenCalledWith("command.run", {
      id: "stamp",
      target: { kind: "chapter", id: "A" },
    });
  });

  it("does not run when the target vanished before the trigger", () => {
    const request = vi.fn(async () => null);
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);
    let context: PluginItemContext = { ...EMPTY_PLUGIN_ITEM_CONTEXT, chapter: "A" };

    const stamp = pluginCommandBindings(lifecycle, vi.fn(), () => context).find(
      (binding) => binding.id === "plugin.sample.stamp"
    );
    context = EMPTY_PLUGIN_ITEM_CONTEXT;
    stamp?.onTrigger();

    expect(request).not.toHaveBeenCalled();
  });

  it("does not run a targeted Command while the Plugin is not ready, even with a context", () => {
    const request = vi.fn(async () => null);
    const lifecycle = stubLifecycle({ status: "stopped", reason: null, refusal: null }, null);
    const context: PluginItemContext = { ...EMPTY_PLUGIN_ITEM_CONTEXT, chapter: "A" };

    const bindings = pluginCommandBindings(lifecycle, vi.fn(), () => context);
    const stamp = bindings.find((binding) => binding.id === "plugin.sample.stamp");
    expect(stamp?.enabled).toBe(false);
    stamp?.onTrigger();
    expect(request).not.toHaveBeenCalled();
  });

  it("runs through the shared runner the keyboard, palette, and voice all call", async () => {
    const request = vi.fn(async () => null);
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);
    const unregister = registerCommandSource(() => pluginCommandBindings(lifecycle, vi.fn()));
    try {
      expect(await runCommand("plugin.sample.report", { source: "palette" })).toBe("ran");
      expect(request).toHaveBeenCalledWith("command.run", { id: "report" });
    } finally {
      unregister();
    }
  });
});

describe("runPluginCommand", () => {
  it("reports unavailable when the Plugin is not running", async () => {
    const lifecycle = stubLifecycle({ status: "stopped", reason: null, refusal: null }, null);
    expect(await runPluginCommand(lifecycle, "sample", "report")).toBe("unavailable");
  });

  it("cancels rather than guessing when the target is gone", async () => {
    const request = vi.fn(async () => null);
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);

    const outcome = await runPluginCommand(lifecycle, "sample", "tag", {
      readTarget: () => null,
    });

    expect(outcome).toBe("cancelled");
    expect(request).not.toHaveBeenCalled();
  });

  it("sends the target captured before the request, never a target that replaced it", async () => {
    let release: () => void = () => {};
    const request = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        })
    );
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);

    let current: PluginItemTarget | null = { kind: "chapter", id: "A" };
    const pending = runPluginCommand(lifecycle, "sample", "tag", { readTarget: () => current });
    current = { kind: "chapter", id: "B" };
    release();
    await pending;

    expect(request).toHaveBeenCalledWith("command.run", {
      id: "tag",
      target: { kind: "chapter", id: "A" },
    });
  });

  it("refuses a selection target without editor:read granted and sends nothing", async () => {
    grant("sample", ["library:read"]);
    const request = vi.fn(async () => null);
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);

    const outcome = await runPluginCommand(lifecycle, "sample", "quote", {
      target: selectionTarget,
    });

    expect(outcome).toBe("refused");
    expect(request).not.toHaveBeenCalled();
  });

  it("sends a selection target when editor:read is granted", async () => {
    grant("sample", ["editor:read"]);
    const request = vi.fn(async () => null);
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);

    const outcome = await runPluginCommand(lifecycle, "sample", "quote", {
      target: selectionTarget,
    });

    expect(outcome).toBe("ran");
    expect(request).toHaveBeenCalledWith("command.run", {
      id: "quote",
      target: selectionTarget,
    });
  });

  it("runs when the selection target is unchanged after the request", async () => {
    grant("sample", ["editor:read"]);
    const request = vi.fn(async () => null);
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);

    const outcome = await runPluginCommand(lifecycle, "sample", "quote", {
      readTarget: () => selectionTarget,
    });

    expect(outcome).toBe("ran");
    expect(request).toHaveBeenCalledWith("command.run", {
      id: "quote",
      target: selectionTarget,
    });
  });

  it("cancels when any part of the selection target changes while the request is pending", async () => {
    grant("sample", ["editor:read"]);
    const changedTargets: PluginSelectionTarget[] = [
      { ...selectionTarget, entity: { ...selectionTarget.entity, kind: "note" } },
      { ...selectionTarget, entity: { ...selectionTarget.entity, id: "B" } },
      { ...selectionTarget, range: { from: 1, to: 5 } },
      { ...selectionTarget, range: { from: 2, to: 4 } },
      { ...selectionTarget, text: "abce" },
    ];

    for (const changed of changedTargets) {
      let release: () => void = () => {};
      const request = vi.fn(
        () =>
          new Promise<void>((resolve) => {
            release = resolve;
          })
      );
      const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
      const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);
      let current: PluginItemTarget | null = selectionTarget;
      const pending = runPluginCommand(lifecycle, "sample", "quote", {
        readTarget: () => current,
      });
      current = changed;
      release();
      await expect(pending).resolves.toBe("cancelled");
    }
  });

  it("reports cancelled when the target changed while the request was pending", async () => {
    let release: () => void = () => {};
    const request = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        })
    );
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);

    let current: PluginItemTarget | null = { kind: "chapter", id: "A" };
    const pending = runPluginCommand(lifecycle, "sample", "tag", { readTarget: () => current });
    current = { kind: "chapter", id: "B" };
    release();
    await expect(pending).resolves.toBe("cancelled");
    expect(request).toHaveBeenCalledWith("command.run", {
      id: "tag",
      target: { kind: "chapter", id: "A" },
    });
  });

  it("cancels only when the focused Plugin Item target's id changes while pending", async () => {
    let release: () => void = () => {};
    const request = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        })
    );
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    const lifecycle = stubLifecycle({ status: "ready", startReason: "launch" }, runtime);

    const unchangedTarget: PluginItemTarget = { kind: rowKind, id: "r1" };
    const unchanged = runPluginCommand(lifecycle, "sample", "rowFromPage", {
      readTarget: () => unchangedTarget,
    });
    release();
    await expect(unchanged).resolves.toBe("ran");

    request.mockClear();
    let current: PluginItemTarget | null = { kind: rowKind, id: "r1" };
    const changed = runPluginCommand(lifecycle, "sample", "rowFromPage", {
      readTarget: () => current,
    });
    current = { kind: rowKind, id: "r2" };
    release();
    await expect(changed).resolves.toBe("cancelled");
    expect(request).toHaveBeenCalledWith("command.run", {
      id: "rowFromPage",
      target: { kind: rowKind, id: "r1" },
    });
  });
});

describe("warm on intent", () => {
  const intentSource = pluginFolder(
    {},
    {
      id: "intent-sample",
      name: "Intent sample",
      platforms: ["desktop"],
      lifecycle: "on-demand",
      warmStart: "intent",
      contributes: {
        commands: [{ id: "openFile", label: "Open file", contexts: ["global"] }],
      },
    }
  );
  const intentParsed = readPluginManifest(intentSource);
  if (!intentParsed.ok) throw new Error("fixture manifest is invalid");
  const intentManifest = intentParsed.manifest;

  let unregisterIntent: (() => void) | null = null;

  beforeEach(() => {
    unregisterIntent = registerPluginContributions({
      manifest: intentManifest,
      folder: intentSource,
    });
  });

  afterEach(() => {
    unregisterIntent?.();
    unregisterIntent = null;
  });

  function intentLifecycle(startOk = true) {
    const request = vi.fn(async () => null);
    const runtime = { broker: { request }, stop: vi.fn() } as unknown as PluginRuntime;
    let started = false;
    const start = vi.fn(async () => {
      if (!startOk) return { ok: false as const, refusal: { code: "not-installed" as const } };
      started = true;
      return { ok: true as const, startReason: "warmStart" as const };
    });
    const lifecycle = {
      installed: () => [
        {
          pluginId: "intent-sample",
          approval: { pluginId: "intent-sample", pinnedHash: "h1:x", granted: [] },
          folder: intentSource,
          manifest: intentManifest,
        },
      ],
      state: (): PluginLifecycleState =>
        started
          ? { status: "ready", startReason: "warmStart" }
          : { status: "stopped", reason: null, refusal: null },
      runtime: () => (started ? runtime : null),
      start,
    } as unknown as PluginLifecycle;
    return { lifecycle, request, start };
  }

  it("enables the Command while the Plugin is stopped", () => {
    const { lifecycle } = intentLifecycle();
    const binding = pluginCommandBindings(lifecycle, vi.fn()).find(
      (candidate) => candidate.id === ("plugin.intent-sample.openFile" as PluginCommandId)
    );
    expect(binding?.enabled).toBe(true);
  });

  it("warm-starts the Plugin when its Command is triggered, then sends command.run", async () => {
    const { lifecycle, request, start } = intentLifecycle();
    const binding = pluginCommandBindings(lifecycle, vi.fn()).find(
      (candidate) => candidate.id === ("plugin.intent-sample.openFile" as PluginCommandId)
    );

    binding?.onTrigger();
    await vi.waitFor(() => expect(request).toHaveBeenCalledWith("command.run", { id: "openFile" }));

    expect(start).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledWith("intent-sample", "warmStart");
    expect(start.mock.invocationCallOrder[0]).toBeLessThan(request.mock.invocationCallOrder[0]);
  });

  it("runs the Command without a second start when the Plugin is already ready", async () => {
    const { lifecycle, request, start } = intentLifecycle();
    await start();
    start.mockClear();

    const outcome = await runPluginCommandWarm(lifecycle, "intent-sample", "openFile");

    expect(outcome).toBe("ran");
    expect(start).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledWith("command.run", { id: "openFile" });
  });

  it("reports unavailable and sends nothing when the warm start is refused", async () => {
    const { lifecycle, request } = intentLifecycle(false);

    const outcome = await runPluginCommandWarm(lifecycle, "intent-sample", "openFile");

    expect(outcome).toBe("unavailable");
    expect(request).not.toHaveBeenCalled();
  });
});
