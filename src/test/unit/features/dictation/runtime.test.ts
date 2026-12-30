// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createUnsupportedHost, unsupportedModelFiles } from "@/lib/platform/unsupported-dictation";
import { useTutorialStore } from "@/features/tutorial/store";
import {
  DictationError,
  type DictationEvent,
  type DictationLanguage,
  type ModelFiles,
  type ModelSpec,
  type ModelTier,
  type RecognizerHost,
} from "@/features/dictation/types";
import { withIdleUnload } from "@/features/dictation/runtime";

const { createRecognizerHost, getModelFiles } = vi.hoisted(() => ({
  createRecognizerHost: vi.fn(),
  getModelFiles: vi.fn(),
}));
vi.mock("@/lib/platform", () => ({
  dictationPlatform: () => "web",
  createRecognizerHost,
  getModelFiles,
}));

const { getDictation, resetDictationForTests } = await import("@/features/dictation/runtime");
const { useDictationStore } = await import("@/features/dictation/store");
const { MODEL_CATALOG } = await import("@/features/dictation/catalog");
const { useShortcutSettingsStore } = await import("@/features/settings/shortcut-store");
const { DEFAULT_SHORTCUT_SETTINGS } = await import("@/lib/shortcut-resolve");
const librarySwitch = await import("@/features/tutorial/library-switch");

function catalogModel(language: DictationLanguage, tier: ModelTier): ModelSpec {
  const spec = MODEL_CATALOG.find(
    ({ languages, tier: candidateTier }) =>
      languages.length === 1 && languages[0] === language && candidateTier === tier
  );
  if (!spec) throw new Error(`no ${tier} ${language} model in the catalog`);
  return spec;
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

function fakeModelFiles(initiallyComplete: string[] = []) {
  const complete = new Set<string>(initiallyComplete);
  const held = new Map<string, Promise<void>>();
  const files: ModelFiles = {
    install: async (spec, _onProgress, signal) => {
      const gate = held.get(spec.id);
      if (gate) {
        await Promise.race([
          gate,
          new Promise((_settle, reject) =>
            signal.addEventListener("abort", () => reject(new Error("aborted")))
          ),
        ]);
      }
      complete.add(spec.id);
    },
    isComplete: async (spec) => complete.has(spec.id),
    listInstalled: async () => [...complete],
    remove: async (id) => {
      complete.delete(id);
    },
  };
  return {
    files,
    hold: (id: string) => {
      const gate = deferred();
      held.set(id, gate.promise);
      return gate;
    },
  };
}

function listeningHost() {
  return {
    ...createUnsupportedHost("platform"),
    load: vi.fn(async () => {}),
    start: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
  };
}

beforeEach(() => {
  resetDictationForTests();
  librarySwitch.resetLibrarySwitchForTests();
  useDictationStore.setState({
    enabled: true,
    installed: [],
    orphans: [],
    downloads: {},
    selectedModel: {},
  });
  useTutorialStore.setState({ status: "idle" });
  useShortcutSettingsStore.setState({ shortcuts: structuredClone(DEFAULT_SHORTCUT_SETTINGS) });
  createRecognizerHost.mockReset();
  getModelFiles.mockReset();
  getModelFiles.mockResolvedValue(unsupportedModelFiles);
});

describe("getDictation()", () => {
  it("turning Dictation off releases an active microphone and keeps models", async () => {
    const host = {
      ...createUnsupportedHost("platform"),
      load: vi.fn(async () => {}),
      start: vi.fn(async () => {}),
      stop: vi.fn(async () => {}),
    };
    createRecognizerHost.mockResolvedValue(host);
    const { session } = await getDictation();
    useDictationStore.setState({ installed: [MODEL_CATALOG[0].id] });
    session.register({
      id: "chapter",
      language: () => "en",
      showPartial() {},
      before: () => "",
      apply() {},
    });
    session.focus("chapter");
    await session.start();
    expect(session.getSnapshot().status).toBe("listening");
    useDictationStore.getState().setEnabled(false);
    await vi.waitFor(() => expect(host.stop).toHaveBeenCalledTimes(1));
    expect(session.getSnapshot().status).toBe("idle");
    expect(useDictationStore.getState().installed).toEqual([MODEL_CATALOG[0].id]);
    useDictationStore.getState().setEnabled(true);
    await session.start();
    expect(host.start).toHaveBeenCalledTimes(2);
    await session.stop();
  });
  it("refuses to load a model or open the microphone while Dictation is off", async () => {
    const host = {
      ...createUnsupportedHost("platform"),
      load: vi.fn(async () => {}),
      start: vi.fn(async () => {}),
    };
    createRecognizerHost.mockResolvedValue(host);
    const { session } = await getDictation();
    useDictationStore.setState({ installed: [MODEL_CATALOG[0].id], enabled: false });
    session.register({
      id: "chapter",
      language: () => "en",
      showPartial() {},
      before: () => "",
      apply() {},
    });
    session.focus("chapter");
    await session.start();
    await session.toggle();
    expect(host.load).not.toHaveBeenCalled();
    expect(host.start).not.toHaveBeenCalled();
    expect(session.getSnapshot().status).toBe("idle");
  });
  it("blocks Voice Commands while a Tutorial run is under way", async () => {
    const control: { listener: ((event: DictationEvent) => void) | null } = { listener: null };
    const host = {
      ...createUnsupportedHost("platform"),
      load: vi.fn(async () => {}),
      start: vi.fn(async (listener: (event: DictationEvent) => void) => {
        control.listener = listener;
      }),
      stop: vi.fn(async () => {}),
    };
    createRecognizerHost.mockResolvedValue(host);
    const { session } = await getDictation();
    const esFast = MODEL_CATALOG.find((m) => m.languages[0] === "es" && m.tier === "fast");
    if (!esFast) throw new Error("no Spanish model in the catalog");
    useDictationStore.setState({ installed: [esFast.id] });
    const voice = vi.fn(() => "ran" as const);
    session.register({
      id: "chapter",
      language: () => "es",
      showPartial() {},
      before: () => "",
      apply() {},
      voice,
    });
    session.focus("chapter");
    await session.start();

    useTutorialStore.setState({ status: "running" });
    control.listener?.({ type: "final", text: "poner negrita" });
    expect(voice).not.toHaveBeenCalled();

    useTutorialStore.setState({ status: "idle" });
    control.listener?.({ type: "final", text: "poner negrita" });
    expect(voice).toHaveBeenCalledWith({ id: "editor.bold", polarity: "on" });
    await session.stop();
  });

  it("keeps the all-caps lock across lines until the session ends (#271)", async () => {
    const control: { listener: ((event: DictationEvent) => void) | null } = { listener: null };
    const host = {
      ...createUnsupportedHost("platform"),
      load: vi.fn(async () => {}),
      start: vi.fn(async (listener: (event: DictationEvent) => void) => {
        control.listener = listener;
      }),
      stop: vi.fn(async () => {}),
    };
    createRecognizerHost.mockResolvedValue(host);
    const { session } = await getDictation();
    const enFast = MODEL_CATALOG.find((m) => m.languages[0] === "en" && m.tier === "fast");
    if (!enFast) throw new Error("no English model in the catalog");
    useDictationStore.setState({ installed: [enFast.id] });
    const applied: string[] = [];
    session.register({
      id: "chapter",
      language: () => "en",
      showPartial() {},
      before: () => "",
      apply: (edits) =>
        void applied.push(edits.map((edit) => (edit.kind === "text" ? edit.text : "\n")).join("")),
    });
    session.focus("chapter");
    await session.start();

    control.listener?.({ type: "final", text: "all caps on hello", latencyMs: 5 });
    expect(applied).toEqual(["HELLO"]);

    await session.stop();
    await session.start();
    control.listener?.({ type: "final", text: "world", latencyMs: 5 });
    expect(applied).toEqual(["HELLO", "World"]);
    await session.stop();
  });

  it("hears the author's custom Voice Commands as soon as they change", async () => {
    const control: { listener: ((event: DictationEvent) => void) | null } = { listener: null };
    const host = {
      ...createUnsupportedHost("platform"),
      load: vi.fn(async () => {}),
      start: vi.fn(async (listener: (event: DictationEvent) => void) => {
        control.listener = listener;
      }),
      stop: vi.fn(async () => {}),
    };
    createRecognizerHost.mockResolvedValue(host);
    const { session } = await getDictation();
    const esFast = MODEL_CATALOG.find((m) => m.languages[0] === "es" && m.tier === "fast");
    if (!esFast) throw new Error("no Spanish model in the catalog");
    useDictationStore.setState({ installed: [esFast.id] });
    const voice = vi.fn(() => "ran" as const);
    const apply = vi.fn();
    session.register({
      id: "chapter",
      language: () => "es",
      showPartial() {},
      before: () => "",
      apply,
      voice,
    });
    session.focus("chapter");
    await session.start();

    useShortcutSettingsStore
      .getState()
      .setCommandVoicePhrases("editor.bold", "es", ["pon esto fuerte"]);
    control.listener?.({ type: "final", text: "Pon esto fuerte." });
    expect(voice).toHaveBeenCalledWith({ id: "editor.bold", polarity: "on" });

    voice.mockClear();
    control.listener?.({ type: "final", text: "poner negrita" });
    expect(voice).not.toHaveBeenCalled();
    expect(apply).toHaveBeenCalled();

    useShortcutSettingsStore.getState().resetCommandVoicePhrases("editor.bold", "es");
    control.listener?.({ type: "final", text: "poner negrita" });
    expect(voice).toHaveBeenCalledWith({ id: "editor.bold", polarity: "on" });
    await session.stop();
  });

  it("builds the runtime once and shares it", async () => {
    createRecognizerHost.mockResolvedValue(createUnsupportedHost("platform"));
    const [a, b] = await Promise.all([getDictation(), getDictation()]);
    expect(a).toBe(b);
    expect(createRecognizerHost).toHaveBeenCalledTimes(1);
  });

  it("a failed build is not cached, so the next call retries", async () => {
    createRecognizerHost
      .mockRejectedValueOnce(new Error("worker failed to load"))
      .mockResolvedValue(createUnsupportedHost("platform"));
    await expect(getDictation()).rejects.toThrow("worker failed to load");
    await expect(getDictation()).resolves.toBeDefined();
    expect(createRecognizerHost).toHaveBeenCalledTimes(2);
  });

  it("asking for a missing language leaves the selected model's interpreter in place", async () => {
    const control: { listener: ((event: DictationEvent) => void) | null } = { listener: null };
    const host = {
      ...createUnsupportedHost("platform"),
      load: vi.fn(async () => {}),
      start: vi.fn(async (listener: (event: DictationEvent) => void) => {
        control.listener = listener;
      }),
      stop: vi.fn(async () => {}),
    };
    createRecognizerHost.mockResolvedValue(host);
    const { session } = await getDictation();
    const enFast = MODEL_CATALOG.find((m) => m.languages[0] === "en" && m.tier === "fast");
    if (!enFast) throw new Error("no English model in the catalog");
    useDictationStore.setState({ installed: [enFast.id] });
    const applied: string[] = [];
    session.register({
      id: "chapter",
      language: () => "en",
      showPartial() {},
      before: () => "",
      apply: (edits) =>
        void applied.push(edits.map((edit) => (edit.kind === "text" ? edit.text : "\n")).join("")),
    });
    session.focus("chapter");
    await session.start();

    control.listener?.({ type: "final", text: "all caps on hello", latencyMs: 5 });
    expect(applied).toEqual(["HELLO"]);

    await expect(session.recordPhrase("es")).resolves.toEqual({
      kind: "error",
      code: "model_missing",
      language: "es",
    });

    control.listener?.({ type: "final", text: "world", latencyMs: 5 });
    expect(applied).toEqual(["HELLO", "WORLD"]);
    await session.stop();
  });

  it("notifies and rethrows when a model install fails", async () => {
    createRecognizerHost.mockResolvedValue(createUnsupportedHost("platform"));
    getModelFiles.mockResolvedValue({
      install: async () => {
        throw new DictationError("download_failed");
      },
      isComplete: async () => false,
      listInstalled: async () => [],
      remove: async () => {},
    } satisfies ModelFiles);
    const runtime = await getDictation();
    const notify = vi.fn();
    runtime.setNotifier(notify);
    const spec = {
      id: "spec",
      name: "Test Model",
      engine: "moonshine",
      languages: ["en"],
      tier: "fast",
      platforms: ["web"],
      files: [],
      engineOptions: {},
      capabilities: { casing: true, punctuation: true, streaming: true },
      source: "https://example.test/model",
    } satisfies ModelSpec;

    await expect(runtime.install(spec)).rejects.toThrow("download_failed");
    expect(notify).toHaveBeenCalledWith({
      kind: "error",
      code: "download_failed",
    });
  });
});

describe("install()", () => {
  it("makes the first model downloaded for a language that language's preference", async () => {
    createRecognizerHost.mockResolvedValue(listeningHost());
    getModelFiles.mockResolvedValue(fakeModelFiles().files);
    const runtime = await getDictation();
    const accurate = catalogModel("en", "accurate");

    await runtime.install(accurate);

    const state = useDictationStore.getState();
    expect(state.installed).toEqual([accurate.id]);
    expect(state.selectedModel).toEqual({ en: accurate.id });
    expect(state.downloads).toEqual({});

    runtime.session.register({
      id: "chapter",
      language: () => "en",
      showPartial() {},
      before: () => "",
      apply() {},
    });
    runtime.session.focus("chapter");
    await runtime.session.start();
    expect(runtime.session.getSnapshot().modelId).toBe(accurate.id);
    await runtime.session.stop();
  });

  it("selects a model that serves both languages for each of them", async () => {
    createRecognizerHost.mockResolvedValue(createUnsupportedHost("platform"));
    getModelFiles.mockResolvedValue(fakeModelFiles().files);
    const runtime = await getDictation();
    const bilingual = MODEL_CATALOG.find((spec) => spec.languages.length === 2)!;

    await runtime.install(bilingual);

    expect(useDictationStore.getState().selectedModel).toEqual({
      en: bilingual.id,
      es: bilingual.id,
    });
  });

  it("lists installed models the catalog no longer offers as orphans, and removing one clears it", async () => {
    createRecognizerHost.mockResolvedValue(listeningHost());
    const retiredPlatformOnly = MODEL_CATALOG.find((m) => !m.platforms.includes("web"));
    if (!retiredPlatformOnly) throw new Error("no desktop-only model in the catalog");
    const files = fakeModelFiles([
      catalogModel("en", "fast").id,
      "retired-model",
      retiredPlatformOnly.id,
    ]);
    getModelFiles.mockResolvedValue(files.files);
    const runtime = await getDictation();

    await runtime.refreshInstalled();
    expect(useDictationStore.getState().orphans).toEqual(["retired-model"]);

    await runtime.remove("retired-model");
    expect(useDictationStore.getState().orphans).toEqual([]);
    expect(useDictationStore.getState().installed).toEqual([catalogModel("en", "fast").id]);
  });

  it("falls back to another installed model when the selected one is removed", async () => {
    createRecognizerHost.mockResolvedValue(listeningHost());
    getModelFiles.mockResolvedValue(fakeModelFiles().files);
    const runtime = await getDictation();
    const accurate = catalogModel("en", "accurate");
    const fast = catalogModel("en", "fast");
    await runtime.install(accurate);
    await runtime.install(fast);

    await runtime.remove(accurate.id);

    expect(useDictationStore.getState().selectedModel.en).toBe(accurate.id);
    runtime.session.register({
      id: "chapter",
      language: () => "en",
      showPartial() {},
      before: () => "",
      apply() {},
    });
    runtime.session.focus("chapter");
    await runtime.session.start();
    expect(runtime.session.getSnapshot().modelId).toBe(fast.id);
    await runtime.session.stop();
  });

  it("selects each Dictation Language on its own first download", async () => {
    createRecognizerHost.mockResolvedValue(createUnsupportedHost("platform"));
    getModelFiles.mockResolvedValue(fakeModelFiles().files);
    const runtime = await getDictation();

    await runtime.install(catalogModel("es", "accurate"));

    expect(useDictationStore.getState().selectedModel).toEqual({
      es: catalogModel("es", "accurate").id,
    });
  });

  it("keeps the first selection when a second model of that language lands", async () => {
    createRecognizerHost.mockResolvedValue(listeningHost());
    getModelFiles.mockResolvedValue(fakeModelFiles().files);
    const runtime = await getDictation();
    const accurate = catalogModel("en", "accurate");
    const fast = catalogModel("en", "fast");

    await runtime.install(accurate);
    await runtime.install(fast);

    const state = useDictationStore.getState();
    expect(state.selectedModel.en).toBe(accurate.id);
    expect(state.installed).toHaveLength(2);
    expect(state.installed).toContain(accurate.id);
    expect(state.installed).toContain(fast.id);

    runtime.session.register({
      id: "chapter",
      language: () => "en",
      showPartial() {},
      before: () => "",
      apply() {},
    });
    runtime.session.focus("chapter");
    await runtime.session.start();
    expect(runtime.session.getSnapshot().modelId).toBe(accurate.id);
    await runtime.session.stop();
  });

  it("keeps the author's tier while a second model of that language downloads", async () => {
    createRecognizerHost.mockResolvedValue(createUnsupportedHost("platform"));
    const { files, hold } = fakeModelFiles();
    getModelFiles.mockResolvedValue(files);
    const runtime = await getDictation();
    const fast = catalogModel("en", "fast");
    const accurate = catalogModel("en", "accurate");

    await runtime.install(fast);
    const gate = hold(accurate.id);
    const installing = runtime.install(accurate);
    useDictationStore.getState().setSelectedModel("en", fast.id);
    gate.resolve();
    await installing;

    const state = useDictationStore.getState();
    expect(state.selectedModel).toEqual({ en: fast.id });
    expect(state.installed).toContain(accurate.id);
  });

  it("gives overlapping downloads of one language to the first that completes", async () => {
    createRecognizerHost.mockResolvedValue(createUnsupportedHost("platform"));
    const { files, hold } = fakeModelFiles();
    getModelFiles.mockResolvedValue(files);
    const runtime = await getDictation();
    const accurate = catalogModel("en", "accurate");
    const fast = catalogModel("en", "fast");
    const readGate = deferred();
    const isComplete = files.isComplete;
    files.isComplete = async (spec) => {
      await readGate.promise;
      return isComplete(spec);
    };
    const accurateGate = hold(accurate.id);
    const fastGate = hold(fast.id);

    const accurateInstall = runtime.install(accurate);
    const fastInstall = runtime.install(fast);
    accurateGate.resolve();
    await vi.waitFor(() => expect(useDictationStore.getState().selectedModel.en).toBe(accurate.id));

    fastGate.resolve();
    await vi.waitFor(() => expect(useDictationStore.getState().downloads).toEqual({}));

    const state = useDictationStore.getState();
    expect(state.selectedModel.en).toBe(accurate.id);
    expect(state.installed).toContain(accurate.id);
    expect(state.installed).toContain(fast.id);
    readGate.resolve();
    await Promise.all([accurateInstall, fastInstall]);
  });

  describe("after downloading the recommended model", () => {
    const tinyAsr = MODEL_CATALOG.find((spec) => spec.engine === "tinyasr")!;

    async function modelTheSessionLoads(
      runtime: Awaited<ReturnType<typeof getDictation>>,
      language: DictationLanguage
    ) {
      runtime.session.register({
        id: "chapter",
        language: () => language,
        showPartial() {},
        before: () => "",
        apply() {},
      });
      runtime.session.focus("chapter");
      await runtime.session.start();
      const { modelId } = runtime.session.getSnapshot();
      await runtime.session.stop();
      return modelId;
    }

    it("keeps an installed model that has no stored selection", async () => {
      const existing = catalogModel("es", "fast");
      createRecognizerHost.mockResolvedValue({
        ...listeningHost(),
        isSupported: async () => ({ supported: true }),
      });
      getModelFiles.mockResolvedValue(fakeModelFiles([existing.id]).files);
      const runtime = await getDictation();
      expect(useDictationStore.getState().selectedModel).toEqual({});

      await runtime.install(tinyAsr);

      expect(useDictationStore.getState().selectedModel).toEqual({
        en: tinyAsr.id,
        es: existing.id,
      });
      expect(await modelTheSessionLoads(runtime, "es")).toBe(existing.id);
    });

    it("keeps an installed model that has a stored selection", async () => {
      const existing = catalogModel("en", "accurate");
      createRecognizerHost.mockResolvedValue({
        ...listeningHost(),
        isSupported: async () => ({ supported: true }),
      });
      getModelFiles.mockResolvedValue(
        fakeModelFiles([catalogModel("en", "fast").id, existing.id]).files
      );
      useDictationStore.getState().setSelectedModel("en", existing.id);
      const runtime = await getDictation();

      await runtime.install(tinyAsr);

      expect(useDictationStore.getState().selectedModel).toEqual({
        en: existing.id,
        es: tinyAsr.id,
      });
      expect(await modelTheSessionLoads(runtime, "en")).toBe(existing.id);
    });

    it("keeps the fallback in use when the stored selection was removed earlier", async () => {
      const inUse = catalogModel("en", "fast");
      createRecognizerHost.mockResolvedValue({
        ...listeningHost(),
        isSupported: async () => ({ supported: true }),
      });
      getModelFiles.mockResolvedValue(fakeModelFiles([inUse.id]).files);
      useDictationStore.getState().setSelectedModel("en", catalogModel("en", "accurate").id);
      const runtime = await getDictation();

      await runtime.install(tinyAsr);

      expect(useDictationStore.getState().selectedModel.en).toBe(inUse.id);
      expect(await modelTheSessionLoads(runtime, "en")).toBe(inUse.id);
    });
  });

  it("persists the automatic selection with the device's Dictation record", async () => {
    createRecognizerHost.mockResolvedValue(createUnsupportedHost("platform"));
    getModelFiles.mockResolvedValue(fakeModelFiles().files);
    const runtime = await getDictation();

    const accurate = catalogModel("en", "accurate");
    await runtime.install(accurate);

    const saved = JSON.parse(localStorage.getItem("maibuk-dictation") ?? "{}") as {
      state?: { selectedModel?: unknown };
    };
    expect(saved.state?.selectedModel).toEqual({ en: accurate.id });
  });

  it("leaves every preference alone when a download fails", async () => {
    createRecognizerHost.mockResolvedValue(createUnsupportedHost("platform"));
    getModelFiles.mockResolvedValue({
      install: async () => {
        throw new DictationError("download_failed");
      },
      isComplete: async () => false,
      listInstalled: async () => [],
      remove: async () => {},
    } satisfies ModelFiles);
    const runtime = await getDictation();

    await expect(runtime.install(catalogModel("en", "accurate"))).rejects.toThrow(
      "download_failed"
    );

    const state = useDictationStore.getState();
    expect(state.installed).toEqual([]);
    expect(state.selectedModel).toEqual({});
    expect(state.downloads).toEqual({});
  });

  it("leaves every preference alone when a download is cancelled", async () => {
    createRecognizerHost.mockResolvedValue(createUnsupportedHost("platform"));
    const { files, hold } = fakeModelFiles();
    getModelFiles.mockResolvedValue(files);
    const runtime = await getDictation();
    const accurate = catalogModel("en", "accurate");
    hold(accurate.id);

    const installing = runtime.install(accurate);
    runtime.cancelInstall(accurate.id);

    await expect(installing).rejects.toMatchObject({ code: "cancelled" });
    const state = useDictationStore.getState();
    expect(state.installed).toEqual([]);
    expect(state.selectedModel).toEqual({});
    expect(state.downloads).toEqual({});
  });

  it("refuses a download while the Tutorial runs and changes no preference", async () => {
    createRecognizerHost.mockResolvedValue(createUnsupportedHost("platform"));
    const { files } = fakeModelFiles();
    getModelFiles.mockResolvedValue(files);
    const runtime = await getDictation();
    librarySwitch.activateTutorialDatabase({} as never);

    await expect(runtime.install(catalogModel("en", "accurate"))).rejects.toMatchObject({
      code: "tutorial_active",
    });

    const state = useDictationStore.getState();
    expect(state.installed).toEqual([]);
    expect(state.selectedModel).toEqual({});
  });
});

describe("withIdleUnload", () => {
  const spec = { id: "m" } as Parameters<RecognizerHost["load"]>[0];

  function fakeHost() {
    const calls: string[] = [];
    const host: RecognizerHost = {
      isSupported: async () => ({ supported: true }),
      load: async () => void calls.push("load"),
      start: async () => void calls.push("start"),
      stop: async () => void calls.push("stop"),
      setContext: async () => {},
      inputDevice: async () => null,
      dispose: async () => void calls.push("dispose"),
    };
    return { host, calls };
  }

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("unloads the model once Dictation has been stopped for the idle time", async () => {
    const { host, calls } = fakeHost();
    const wrapped = withIdleUnload(host, 1000);
    await wrapped.load(spec, "en");
    await wrapped.start(() => {});
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).not.toContain("dispose");

    await wrapped.stop();
    await vi.advanceTimersByTimeAsync(999);
    expect(calls).not.toContain("dispose");
    await vi.advanceTimersByTimeAsync(1);
    expect(calls.at(-1)).toBe("dispose");
  });

  it("a new start before the idle time keeps the model loaded", async () => {
    const { host, calls } = fakeHost();
    const wrapped = withIdleUnload(host, 1000);
    await wrapped.load(spec, "en");
    await wrapped.start(() => {});
    await wrapped.stop();
    await vi.advanceTimersByTimeAsync(500);
    await wrapped.load(spec, "en");
    await wrapped.start(() => {});
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls).not.toContain("dispose");
  });

  it("a load that no start follows still unloads", async () => {
    const { host, calls } = fakeHost();
    const wrapped = withIdleUnload(host, 1000);
    await wrapped.load(spec, "en");
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls).toEqual(["load", "dispose"]);
  });
});
