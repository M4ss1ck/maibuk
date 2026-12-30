import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MODEL_CATALOG } from "@/features/dictation/catalog";
import type { LineStatsSummary } from "@/features/dictation/stats";
import type { DictationPlatform } from "@/features/dictation/types";
import i18n from "@/i18n";
import "@/i18n";

const install = vi.fn(async () => {});
const remove = vi.fn(async () => {});
const cancelInstall = vi.fn();
const openExternal = vi.fn(async (_url: string) => {});
let platformName: DictationPlatform = "web";
const defaultSummary: LineStatsSummary = {
  lines: 3,
  medianLatencyMs: 120,
  medianInterpreterMs: 8,
  maxInterpreterMs: 15,
  spokenPunctuationCount: 4,
  scratchCount: 2,
  voiceCommandCount: 1,
  voiceCommandUnavailableCount: 0,
  voiceCommandRefusedCount: 0,
};
const summaryMock = vi.fn<() => LineStatsSummary>(() => defaultSummary);
vi.mock("@/features/dictation/runtime", () => ({
  getDictation: async () => ({
    install,
    remove,
    cancelInstall,
    stats: { summary: summaryMock },
    host: { inputDevice: async () => "USB Mic" },
  }),
}));
vi.mock("@/lib/platform", async (orig) => ({
  ...(await orig<object>()),
  dictationPlatform: () => platformName,
  openExternal: (url: string) => openExternal(url),
}));
const { useDictationStore } = await import("@/features/dictation/store");
const { DictationSection } = await import("@/components/settings/DictationSection");

const esFast = MODEL_CATALOG.find((m) => m.languages[0] === "es" && m.tier === "fast")!;
const esAccurate = MODEL_CATALOG.find((m) => m.languages[0] === "es" && m.tier === "accurate")!;
const LEGACY_TIER_KEY = "preferredTier";
const enFast = MODEL_CATALOG.find((m) => m.languages[0] === "en" && m.tier === "fast")!;

type User = ReturnType<typeof userEvent.setup>;

async function tabToFocused(user: User, target: () => HTMLElement | null) {
  for (let i = 0; i < 30; i++) {
    if (target() === document.activeElement) return;
    await user.tab();
  }
  expect(target()).toHaveFocus();
}

function onSpanish() {
  useDictationStore.setState({ languageOverride: "es" });
}

beforeEach(() => {
  install.mockClear();
  remove.mockClear();
  summaryMock.mockClear();
  summaryMock.mockReturnValue(defaultSummary);
  localStorage.clear();
  useDictationStore.setState({
    enabled: true,
    support: { supported: true },
    installed: [],
    orphans: [],
    downloads: {},
    selectedModel: {},
    languageOverride: null,
    barSize: "full",
  });
});

afterEach(async () => {
  platformName = "web";
  await act(() => i18n.changeLanguage("en"));
});

describe("DictationSection", () => {
  it("explains when dictation is unsupported", () => {
    useDictationStore.setState({
      support: { supported: false, reason: "not_isolated" },
    });
    render(<DictationSection />);
    expect(screen.getByText(/works in Maibuk for Linux/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /download/i })).toBeNull();
  });

  it("explains how to restore the missing Linux library", () => {
    useDictationStore.setState({
      support: { supported: false, reason: "library_missing" },
    });
    render(<DictationSection />);
    expect(
      screen.getByText(/native library is missing.*Reinstall Maibuk for Linux/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /download/i })).toBeNull();
  });

  it("claims nothing while the runtime is still reporting support", () => {
    useDictationStore.setState({ support: null });
    const { container } = render(<DictationSection />);
    expect(container).toBeEmptyDOMElement();
  });

  it("downloads a model by keyboard", async () => {
    const user = userEvent.setup();
    onSpanish();
    render(<DictationSection />);
    const row = screen.getByRole("group", { name: /Spanish.*Fast/i });
    within(row)
      .getByRole("button", { name: /download/i })
      .focus();
    await user.keyboard("{Enter}");
    expect(install).toHaveBeenCalledWith(esFast);
  });

  it("shows progress and cancels", async () => {
    useDictationStore.setState({
      downloads: { [esFast.id]: { done: 10_000_000, total: 32_316_573 } },
    });
    const user = userEvent.setup();
    onSpanish();
    render(<DictationSection />);
    const row = screen.getByRole("group", { name: /Spanish.*Fast/i });
    expect(within(row).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "31");
    within(row)
      .getByRole("button", { name: /cancel/i })
      .focus();
    await user.keyboard("{Enter}");
    expect(cancelInstall).toHaveBeenCalledWith(esFast.id);
  });

  it("keeps focus on the row's action through download, install, and remove", async () => {
    const { act } = await import("@testing-library/react");
    const user = userEvent.setup();
    onSpanish();
    render(<DictationSection />);
    const row = screen.getByRole("group", { name: /Spanish.*Fast/i });
    within(row)
      .getByRole("button", { name: /download/i })
      .focus();
    await user.keyboard("{Enter}");
    act(() => useDictationStore.setState({ downloads: { [esFast.id]: { done: 1, total: 2 } } }));
    expect(within(row).getByRole("button", { name: /cancel/i })).toHaveFocus();
    act(() => useDictationStore.setState({ downloads: {}, installed: [esFast.id] }));
    expect(within(row).getByRole("button", { name: /remove/i })).toHaveFocus();
    act(() => useDictationStore.setState({ installed: [] }));
    expect(within(row).getByRole("button", { name: /download/i })).toHaveFocus();
  });

  it("moves focus to Remove when a model becomes the one in use", async () => {
    useDictationStore.setState({
      installed: [esFast.id, esAccurate.id],
      selectedModel: { es: esAccurate.id },
    });
    const user = userEvent.setup();
    onSpanish();
    render(<DictationSection />);
    const row = screen.getByRole("group", { name: /Spanish.*Fast/i });
    within(row)
      .getByRole("button", { name: /use for/i })
      .focus();
    await user.keyboard("{Enter}");
    expect(within(row).getByText(/used for spanish/i)).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: /remove/i })).toHaveFocus();
  });

  it("removes an installed model by keyboard", async () => {
    useDictationStore.setState({ installed: [esFast.id] });
    const user = userEvent.setup();
    onSpanish();
    render(<DictationSection />);
    const row = screen.getByRole("group", { name: /Spanish.*Fast/i });
    within(row)
      .getByRole("button", { name: /remove/i })
      .focus();
    await user.keyboard("{Enter}");
    expect(remove).toHaveBeenCalledWith(esFast.id);
  });

  it("lists an installed model the catalog no longer offers, and removes it by keyboard", async () => {
    useDictationStore.setState({ orphans: ["retired-model"] });
    const user = userEvent.setup();
    render(<DictationSection />);
    const row = screen.getByRole("group", { name: "retired-model" });
    expect(within(row).getByText("No longer offered")).toBeInTheDocument();
    await tabToFocused(user, () =>
      within(row).getByRole("button", { name: /remove retired-model/i })
    );
    await user.keyboard("{Enter}");
    expect(remove).toHaveBeenCalledWith("retired-model");
  });

  it("names the microphone when the backend can", async () => {
    render(<DictationSection />);
    await screen.findByText("Microphone: USB Mic");
  });

  it("says Spanish models add no punctuation", () => {
    onSpanish();
    render(<DictationSection />);
    const row = screen.getByRole("group", { name: /Spanish.*Fast/i });
    expect(within(row).getByText(/no punctuation/i)).toBeInTheDocument();
  });

  it("shows the Dictation vocabulary editor and language tabs", () => {
    render(<DictationSection />);
    expect(screen.getByRole("tablist", { name: "Dictation language" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Dictation vocabulary" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "What Dictation hears" })).toBeInTheDocument();
  });

  it("anchors each Dictation settings area once for the Tutorial", () => {
    render(<DictationSection />);
    for (const id of [
      "dictation.models",
      "dictation.language",
      "dictation.punctuation",
      "dictation.vocabulary",
    ]) {
      expect(document.querySelectorAll(`[data-tutorial~="${id}"]`), id).toHaveLength(1);
    }
  });

  it("points every Dictation step at the explanation where Dictation is unavailable", () => {
    useDictationStore.setState({ support: { supported: false, reason: "not_isolated" } });
    render(<DictationSection />);
    const explanation = screen.getByText(/works in Maibuk for Linux/i);
    expect(explanation.getAttribute("data-tutorial")).toBe(
      "dictation.models dictation.language dictation.punctuation dictation.vocabulary"
    );
    for (const id of [
      "dictation.models",
      "dictation.language",
      "dictation.punctuation",
      "dictation.vocabulary",
    ]) {
      expect(document.querySelectorAll(`[data-tutorial~="${id}"]`), id).toHaveLength(1);
    }
  });

  it("offers no Dictation switch where Dictation is unsupported", () => {
    useDictationStore.setState({ support: { supported: false, reason: "not_isolated" } });
    render(<DictationSection />);
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("turns Dictation off with Space and keeps the model rows usable", async () => {
    const user = userEvent.setup();
    onSpanish();
    render(<DictationSection />);
    const toggle = screen.getByRole("switch", { name: "Dictation" });
    expect(toggle).toBeChecked();

    await user.tab();
    expect(toggle).toHaveFocus();
    await user.keyboard(" ");

    expect(toggle).not.toBeChecked();

    const row = screen.getByRole("group", { name: /Spanish.*Fast/i });
    within(row)
      .getByRole("button", { name: /download/i })
      .focus();
    await user.keyboard("{Enter}");
    expect(install).toHaveBeenCalledWith(esFast);
  });

  it("keeps an installed model removable while Dictation is off", async () => {
    useDictationStore.setState({ enabled: false, installed: [esFast.id] });
    const user = userEvent.setup();
    onSpanish();
    render(<DictationSection />);

    expect(screen.getByRole("switch", { name: "Dictation" })).not.toBeChecked();

    const row = screen.getByRole("group", { name: /Spanish.*Fast/i });
    within(row)
      .getByRole("button", { name: /remove/i })
      .focus();
    await user.keyboard("{Enter}");
    expect(remove).toHaveBeenCalledWith(esFast.id);
  });

  it("restores an off switch from persisted storage after a reload", async () => {
    const user = userEvent.setup();
    const { unmount } = render(<DictationSection />);
    const toggle = screen.getByRole("switch", { name: "Dictation" });
    await user.tab();
    expect(toggle).toHaveFocus();
    await user.keyboard(" ");
    expect(toggle).not.toBeChecked();

    const saved = localStorage.getItem("maibuk-dictation");
    expect(saved).not.toBeNull();
    unmount();

    useDictationStore.setState({ enabled: true, selectedModel: {} });
    localStorage.setItem("maibuk-dictation", saved!);
    await act(async () => {
      await useDictationStore.persist.rehydrate();
    });

    render(<DictationSection />);
    expect(screen.getByRole("switch", { name: "Dictation" })).not.toBeChecked();
  });

  it("defaults a legacy tier-only record to Dictation on", async () => {
    useDictationStore.setState({ enabled: true, selectedModel: {} });
    localStorage.setItem(
      "maibuk-dictation",
      JSON.stringify({ state: { [LEGACY_TIER_KEY]: { en: "accurate", es: "fast" } }, version: 0 })
    );
    await act(async () => {
      await useDictationStore.persist.rehydrate();
    });

    render(<DictationSection />);
    expect(screen.getByRole("switch", { name: "Dictation" })).toBeChecked();
  });

  it("opens on the author's Dictation Language tab", () => {
    render(<DictationSection />);

    const tablist = screen.getByRole("tablist", { name: "Dictation language" });
    expect(
      within(tablist)
        .getAllByRole("tab")
        .map((tab) => tab.textContent)
    ).toEqual(["English", "Spanish"]);
    expect(screen.getByRole("tab", { name: "English" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Spanish" })).toHaveAttribute("aria-selected", "false");

    expect(screen.getByRole("heading", { name: "Models" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: /English.*Fast/i })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /Spanish.*Fast/i })).toBeNull();
  });

  it("moves to the Spanish tab with ArrowRight and scopes the panel to Spanish", async () => {
    useDictationStore.setState({
      vocabulary: { en: [], es: [{ heard: "nuevo párrafo", written: "Nuevo Palafox" }] },
    });
    const user = userEvent.setup();
    render(<DictationSection />);

    const english = screen.getByRole("tab", { name: "English" });
    await tabToFocused(user, () => english);
    await user.keyboard("{ArrowRight}");

    const spanish = screen.getByRole("tab", { name: "Spanish" });
    expect(spanish).toHaveFocus();
    expect(spanish).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("group", { name: /Spanish.*Fast/i })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /English.*Fast/i })).toBeNull();
    expect(
      screen.getByRole("switch", { name: "Spoken punctuation for Spanish" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Dictation vocabulary for Spanish" })
    ).toBeInTheDocument();
  });

  it("names the tab list in the app language: Inglés and Español in Spanish UI", async () => {
    await act(() => i18n.changeLanguage("es"));
    onSpanish();
    useDictationStore.setState({
      installed: [esFast.id, esAccurate.id],
      selectedModel: { es: esAccurate.id },
    });
    render(<DictationSection />);

    const tablist = screen.getByRole("tablist", { name: "Idioma del dictado" });
    expect(
      within(tablist)
        .getAllByRole("tab")
        .map((tab) => tab.textContent)
    ).toEqual(["Inglés", "Español"]);
    expect(screen.getByRole("tab", { name: "Español" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("button", { name: "Usar para español" })).toBeInTheDocument();
  });

  it("names the tab list in English for English", () => {
    useDictationStore.setState({ installed: [enFast.id] });
    render(<DictationSection />);
    expect(screen.getByRole("tab", { name: "English" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Spanish" })).toBeInTheDocument();
  });

  it("shows the interpreter median and worst delay and spoken punctuation once on mount", async () => {
    summaryMock.mockReturnValue({
      ...defaultSummary,
      medianInterpreterMs: 1.0150000001303852,
      maxInterpreterMs: 2.0150000001303852,
    });
    render(<DictationSection />);
    await screen.findByText(
      "Interpreter: typical delay 1.015 ms, worst delay 2.015 ms, spoken punctuation 4, voice commands 1, scratch that 2"
    );
  });

  it("says nothing about the interpreter until a line has been interpreted", async () => {
    summaryMock.mockReturnValue({
      lines: 1,
      medianLatencyMs: 120,
      medianInterpreterMs: null,
      maxInterpreterMs: null,
      spokenPunctuationCount: 0,
      scratchCount: 0,
      voiceCommandCount: 0,
      voiceCommandUnavailableCount: 0,
      voiceCommandRefusedCount: 0,
    });
    render(<DictationSection />);
    await screen.findByText(/Recent lines: 1/);
    expect(screen.queryByText(/Interpreter:/)).toBeNull();
  });

  it("names the interpreter stats in Spanish", async () => {
    await act(() => i18n.changeLanguage("es"));
    render(<DictationSection />);
    await screen.findByText(
      "Intérprete: demora típica 8 ms, peor demora 15 ms, puntuación dictada 4, comandos de voz 1, borra eso 2"
    );
  });

  it("shows unavailable and refused voice command counts beside the interpreter stats", async () => {
    summaryMock.mockReturnValue({
      ...defaultSummary,
      voiceCommandUnavailableCount: 2,
      voiceCommandRefusedCount: 1,
    });
    render(<DictationSection />);
    await screen.findByText("Unavailable voice commands: 2 Refused voice commands: 1");
  });

  it("names the unavailable and refused voice command counts in Spanish", async () => {
    await act(() => i18n.changeLanguage("es"));
    summaryMock.mockReturnValue({
      ...defaultSummary,
      voiceCommandUnavailableCount: 2,
      voiceCommandRefusedCount: 1,
    });
    render(<DictationSection />);
    await screen.findByText("Comandos de voz no disponibles: 2 Comandos de voz rechazados: 1");
  });
});

describe("Dictation bar size", () => {
  const group = () => screen.getByRole("radiogroup", { name: "Dictation bar size" });

  it("offers Hidden, Compact, and Full with Full picked by default", () => {
    render(<DictationSection />);
    const options = within(group()).getAllByRole("radio");
    expect(options.map((o) => o.getAttribute("value"))).toEqual(["hidden", "compact", "full"]);
    expect(within(group()).getByRole("radio", { name: "Full" })).toBeChecked();
    expect(group().querySelectorAll("[data-dictation-bar-preview]")).toHaveLength(2);
    expect(group()).toHaveTextContent("Hidden");
  });

  it("picks a size with the arrow keys", async () => {
    const user = userEvent.setup();
    render(<DictationSection />);
    await user.tab();
    await user.tab();
    const full = within(group()).getByRole("radio", { name: "Full" });
    expect(full).toHaveFocus();

    await user.keyboard("{ArrowLeft}");
    expect(within(group()).getByRole("radio", { name: "Compact" })).toHaveFocus();
    expect(useDictationStore.getState().barSize).toBe("compact");

    await user.keyboard("{ArrowLeft}");
    expect(within(group()).getByRole("radio", { name: "Hidden" })).toBeChecked();
    expect(useDictationStore.getState().barSize).toBe("hidden");
  });

  it("is not offered while Dictation is off", async () => {
    const user = userEvent.setup();
    render(<DictationSection />);
    expect(group()).toBeInTheDocument();
    await user.tab();
    await user.keyboard(" ");
    expect(screen.queryByRole("radiogroup", { name: "Dictation bar size" })).toBeNull();
  });
});

describe("DictationSection model rows", () => {
  const MB_BYTES = 1_000_000;
  const canary = MODEL_CATALOG.find((m) => m.name === "Canary 180M Flash")!;
  const megabytes = (bytes: number) => Math.round(bytes / MB_BYTES);
  const totalBytes = (spec: { files: { bytes: number }[] }) =>
    spec.files.reduce((sum, f) => sum + f.bytes, 0);

  afterEach(() => {
    delete (enFast as { installedBytes?: number }).installedBytes;
  });

  it("names each row by its model and tier, and heads the row with the model name", () => {
    render(<DictationSection />);
    const row = screen.getByRole("group", { name: `${enFast.name}, Fast` });
    expect(within(row).getByRole("heading", { name: enFast.name })).toBeInTheDocument();
  });

  it("lists the languages the model serves, joined in the app language", async () => {
    platformName = "tauri-linux";
    render(<DictationSection />);
    const row = screen.getByRole("group", { name: `${canary.name}, Accurate` });
    expect(within(row).getByText("Languages: English and Spanish")).toBeInTheDocument();

    await act(() => i18n.changeLanguage("es"));
    expect(within(row).getByText("Idiomas: Inglés y Español")).toBeInTheDocument();
  });

  it("shows the download size as the sum of the model's files", () => {
    render(<DictationSection />);
    const row = screen.getByRole("group", { name: `${enFast.name}, Fast` });
    expect(
      within(row).getByText(`${megabytes(totalBytes(enFast))} MB`, { exact: false })
    ).toBeInTheDocument();
  });

  it("shows the installed size only for a model that sets one", () => {
    (enFast as { installedBytes?: number }).installedBytes = 150 * MB_BYTES;
    render(<DictationSection />);
    const row = screen.getByRole("group", { name: `${enFast.name}, Fast` });
    expect(within(row).getByText("Installed: 150 MB")).toBeInTheDocument();
  });

  it("omits the installed size when the model sets none", () => {
    render(<DictationSection />);
    const row = screen.getByRole("group", { name: `${enFast.name}, Fast` });
    expect(within(row).queryByText(/Installed:/)).toBeNull();
  });

  it("says there is no live preview only for a model without streaming", () => {
    platformName = "tauri-linux";
    render(<DictationSection />);
    const batch = screen.getByRole("group", { name: `${canary.name}, Accurate` });
    expect(
      within(batch).getByText("No live preview: types each line after you pause.")
    ).toBeInTheDocument();
    const streaming = screen.getByRole("group", { name: `${enFast.name}, Fast` });
    expect(within(streaming).queryByText(/No live preview/)).toBeNull();
  });

  it("opens the model's source from its Source button by keyboard", async () => {
    platformName = "tauri-linux";
    const user = userEvent.setup();
    render(<DictationSection />);
    const source = screen.getByRole("button", { name: `Source: ${canary.name}` });
    await tabToFocused(user, () => source);
    await user.keyboard("{Enter}");
    expect(openExternal).toHaveBeenCalledWith(canary.source);
  });
});

describe("DictationSection recommended model", () => {
  const recommended = MODEL_CATALOG.find((m) => m.name === "TinyASR")!;

  it.each([
    ["en", "web", "TinyASR, Accurate, Recommended"],
    ["es", "web", "TinyASR, Accurate, Recommended"],
    ["en", "tauri-linux", "TinyASR, Accurate, Recommended"],
    ["es", "tauri-linux", "TinyASR, Accurate, Recommended"],
  ] as const)("lists TinyASR first and tags only it, in %s on %s", (language, platform, name) => {
    platformName = platform;
    useDictationStore.setState({ languageOverride: language });
    render(<DictationSection />);
    const rows = screen
      .getAllByRole("group")
      .filter((row) => within(row).queryByRole("heading", { level: 4 }));
    expect(rows.length).toBeGreaterThan(1);
    expect(rows[0]).toHaveAccessibleName(name);
    expect(within(rows[0]).getByText("Recommended")).toBeVisible();
    expect(screen.getAllByText("Recommended")).toHaveLength(1);
  });

  it("offers only TinyASR on Windows, in both languages", async () => {
    platformName = "tauri-windows";
    const user = userEvent.setup();
    render(<DictationSection />);
    const models = () =>
      screen.getAllByRole("heading", { level: 4 }).map((heading) => heading.textContent);
    expect(models()).toEqual(["TinyASR"]);
    await tabToFocused(user, () => screen.getByRole("tab", { name: "English" }));
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "Spanish" })).toHaveAttribute("aria-selected", "true");
    expect(models()).toEqual(["TinyASR"]);
  });

  it("tags the row in Spanish", async () => {
    onSpanish();
    await act(() => i18n.changeLanguage("es"));
    render(<DictationSection />);
    expect(screen.getByRole("group", { name: "TinyASR, Preciso, Recomendado" })).toBeVisible();
  });

  it("reaches the recommended model's Download first by Tab, and Enter downloads it", async () => {
    const user = userEvent.setup();
    render(<DictationSection />);
    const row = screen.getByRole("group", { name: /TinyASR/ });
    const downloads = screen.getAllByRole("button", { name: "Download" });
    expect(within(row).getByRole("button", { name: "Download" })).toBe(downloads[0]);
    await tabToFocused(user, () => downloads[0]);
    await user.keyboard("{Enter}");
    expect(install).toHaveBeenCalledWith(recommended);
  });

  it("keeps the model in use when TinyASR is installed beside it, and Use this switches by keyboard", async () => {
    const user = userEvent.setup();
    useDictationStore.setState({
      installed: [enFast.id, recommended.id],
      selectedModel: { en: enFast.id },
    });
    render(<DictationSection />);
    const moonshine = screen.getByRole("group", { name: `${enFast.name}, Fast` });
    const tiny = screen.getByRole("group", { name: /TinyASR/ });
    expect(within(moonshine).getByText(/^Used for English$/)).toBeVisible();
    await tabToFocused(user, () => within(tiny).getByRole("button", { name: "Use for English" }));
    await user.keyboard("{Enter}");
    expect(useDictationStore.getState().selectedModel).toEqual({ en: recommended.id });
    expect(within(tiny).getByText(/^Used for English$/)).toBeVisible();
    expect(within(tiny).getByRole("button", { name: /remove/i })).toHaveFocus();
  });
});
