import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Editor } from "@tiptap/core";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SelectionToolbar } from "@/components/editor/SelectionToolbar";
import { PluginSelectionMenu } from "@/components/plugins/PluginSelectionMenu";
import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";
import { useModalStore } from "@/components/ui/modal-store";
import { clearPluginApprovals, savePluginApproval } from "@/features/plugins/approvals";
import {
  commitPluginEditorTarget,
  registerPluginEditor,
  resetPluginEditorHostForTests,
} from "@/features/plugins/editor-host";
import { registerPluginContributions } from "@/features/plugins/contributions";
import {
  resetPluginContributionsForTests,
  type PluginTarget,
} from "@/features/plugins/contributions-registry";
import { readPluginManifest } from "@/features/plugins/runtime";
import type { PluginLifecycle, PluginRuntime } from "@/features/plugins/types";
import type { Chapter } from "@/features/chapters/types";
import { useChapterStore } from "@/features/chapters/store";
import { useSettingsStore } from "@/features/settings/store";
import { DEFAULT_TOOLBAR_CONFIG, type ToolbarConfig } from "@/features/settings/toolbar-config";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";
import { useTutorialStore } from "@/features/tutorial/store";
import { useBoundShortcutStore } from "@/lib/bound-shortcuts";
import { DEFAULT_SHORTCUT_SETTINGS } from "@/lib/shortcut-resolve";
import { pluginFolder } from "@/test/support/plugin-fixtures";
import { withFakeSpellCheckWorker } from "@/test/support/fake-spellcheck-worker";

withFakeSpellCheckWorker();

const cleanups: Array<() => void> = [];
const editors: Editor[] = [];
const hosts: HTMLElement[] = [];

let brokerRequest = vi.fn(async () => null);

vi.mock("@/hooks/usePluginSurface", async (importOriginal) => {
  const mod = await importOriginal<typeof import("@/hooks/usePluginSurface")>();
  return {
    ...mod,
    useInstalledPluginLifecycle: () => stubLifecycle,
    usePluginLifecycleRevision: () => 0,
    usePluginSurface: () => undefined,
  };
});

vi.mock("react-i18next", async (importOriginal) => {
  const { default: en } = await import("@/locales/en.json");
  const lookup = (key: string): unknown =>
    key
      .split(".")
      .reduce<unknown>(
        (node, part) =>
          node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined,
        en
      );
  return {
    ...(await importOriginal<typeof import("react-i18next")>()),
    useTranslation: () => ({ t: (key: string) => lookup(key) ?? key }),
  };
});

const stubLifecycle = {
  installed: () => [{ pluginId: "sample", manifest: { id: "sample" }, granted: [] }],
  state: (pluginId: string) =>
    pluginId === "sample" ? { status: "ready", startReason: "launch" } : null,
  runtime: (pluginId: string) =>
    pluginId === "sample"
      ? ({ broker: { request: brokerRequest }, stop: vi.fn() } as unknown as PluginRuntime)
      : null,
} as unknown as PluginLifecycle;

function registerSample(
  commands: Array<{ id: string; label: string; contexts: string[]; targets?: PluginTarget[] }>
): void {
  const folder = pluginFolder(
    {},
    {
      id: "sample",
      name: "Sample",
      platforms: ["desktop"],
      permissions: { required: ["editor:read"], optional: [] },
      contributes: { commands },
    }
  );
  const parsed = readPluginManifest(folder);
  if (!parsed.ok) throw new Error("fixture manifest is invalid");
  cleanups.push(registerPluginContributions({ manifest: parsed.manifest, folder }));
}

function registerSelectionPlugin(): void {
  registerSample([
    { id: "quote", label: "Quote selection", contexts: ["editor"], targets: ["selection"] },
    { id: "count", label: "Count words", contexts: ["editor"], targets: ["selection"] },
  ]);
}

function grantEditorRead(): void {
  savePluginApproval({
    pluginId: "sample",
    pinnedHash: "h1:x",
    granted: ["editor:read"],
    enabled: true,
    approvedVersion: "1.0.0",
    approvedPermissions: { required: ["editor:read"], optional: [] },
    approvedFiles: {},
  });
}

function scrollContainerRect(): DOMRect {
  return {
    x: 0,
    y: 0,
    top: 0,
    bottom: 500,
    left: 0,
    right: 800,
    width: 800,
    height: 500,
    toJSON: () => ({}),
  } as DOMRect;
}

function mountToolbar(config: ToolbarConfig = DEFAULT_TOOLBAR_CONFIG) {
  useSettingsStore.setState({ toolbarConfig: config });

  const host = document.createElement("div");
  host.className = "overflow-auto";
  host.getBoundingClientRect = scrollContainerRect;
  const element = document.createElement("div");
  host.appendChild(element);
  document.body.appendChild(host);
  hosts.push(host);

  const editor = new Editor({
    extensions: createRichTextExtensions({
      onMarkdownPaste: () => {},
      footnoteStartIndex: 1,
      autoClose: false,
      dropcursor: false,
    }),
    content: "<p>Hello world</p>",
    element,
  });
  editors.push(editor);
  editor.view.coordsAtPos = () =>
    ({ top: 100, bottom: 120, left: 50, right: 60 }) as unknown as DOMRect;

  render(
    <>
      <input aria-label="Outside field" />
      <MemoryRouter initialEntries={["/book/b1"]}>
        <SelectionToolbar editor={editor as never} onLinkClick={vi.fn()} />
      </MemoryRouter>
    </>
  );
  return { editor, host };
}

function registerEditor(editor: Editor): void {
  act(() => {
    registerPluginEditor({
      id: "e1",
      editor,
      entity: { kind: "chapter", id: "ch-1" },
      language: "en",
    });
    commitPluginEditorTarget();
  });
}

function selectHello(editor: Editor): void {
  act(() => {
    editor.view.focus();
    editor.commands.setTextSelection({ from: 1, to: 6 });
  });
}

function toolbar(): HTMLElement {
  return screen.getByRole("toolbar", { name: "Selection formatting" });
}

async function selectTextAndReachPluginMenu(
  user: ReturnType<typeof userEvent.setup>
): Promise<HTMLElement> {
  registerSelectionPlugin();
  grantEditorRead();
  const { editor } = mountToolbar();
  registerEditor(editor);
  selectHello(editor);

  await user.keyboard("{Alt>}{F10}{/Alt}");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Bold" }));

  const trigger = within(toolbar()).getByRole("button", { name: "Plugin actions" });
  for (let index = 0; index < 30 && document.activeElement !== trigger; index++) {
    await user.keyboard("{ArrowRight}");
  }
  expect(document.activeElement).toBe(trigger);
  return trigger;
}

beforeEach(() => {
  useSettingsStore.setState({ toolbarConfig: DEFAULT_TOOLBAR_CONFIG });
  useModalStore.setState({ modalIds: [], openCount: 0, closers: {} });
  useTutorialStore.setState({ status: "idle" });
  useShortcutSettingsStore.setState({ shortcuts: structuredClone(DEFAULT_SHORTCUT_SETTINGS) });
  useBoundShortcutStore.setState({ counts: {} });
  useChapterStore.setState({ currentChapter: { id: "ch-1" } as unknown as Chapter });
  brokerRequest = vi.fn(async () => null);
});

afterEach(() => {
  cleanup();
  resetPluginEditorHostForTests();
  for (const editor of editors.splice(0)) editor.destroy();
  for (const host of hosts.splice(0)) host.remove();
  while (cleanups.length > 0) cleanups.pop()?.();
  resetPluginContributionsForTests();
  clearPluginApprovals();
  useChapterStore.setState({ currentChapter: null });
});

describe("PluginSelectionMenu", () => {
  it("runs a selection Command from the Selection Toolbar with the selected text target", async () => {
    const user = userEvent.setup();
    await selectTextAndReachPluginMenu(user);
    const toolbarElement = toolbar();

    await user.keyboard("{Enter}");
    const menu = await screen.findByRole("menu", { name: "Plugin actions" });
    await waitFor(() =>
      expect(within(menu).getByRole("menuitem", { name: "Quote selection" })).toHaveFocus()
    );
    expect(toolbarElement).toBeInTheDocument();

    await user.keyboard("{ArrowDown}");
    expect(within(menu).getByRole("menuitem", { name: "Count words" })).toHaveFocus();
    await user.keyboard("{Enter}");

    await vi.waitFor(() =>
      expect(brokerRequest).toHaveBeenCalledWith("command.run", {
        id: "count",
        target: {
          kind: "selection",
          entity: { kind: "chapter", id: "ch-1" },
          range: { from: 0, to: 5 },
          text: "Hello",
        },
      })
    );
    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
  });

  it("closes with Escape and returns focus to its button, keeping the toolbar open", async () => {
    const user = userEvent.setup();
    const trigger = await selectTextAndReachPluginMenu(user);

    await user.keyboard("{Enter}");
    const menu = await screen.findByRole("menu", { name: "Plugin actions" });
    await waitFor(() =>
      expect(within(menu).getByRole("menuitem", { name: "Quote selection" })).toHaveFocus()
    );

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(toolbar()).toBeInTheDocument();
  });

  it("renders no button while no text is selected", () => {
    registerSelectionPlugin();
    render(
      <MemoryRouter initialEntries={["/book/b1"]}>
        <PluginSelectionMenu />
      </MemoryRouter>
    );

    expect(screen.queryByRole("button", { name: "Plugin actions" })).toBeNull();
  });

  it("renders no button when no selection Command is installed", () => {
    registerSample([{ id: "plain", label: "Plain", contexts: ["editor"] }]);
    const { editor } = mountToolbar();
    registerEditor(editor);
    selectHello(editor);

    expect(within(toolbar()).getByRole("button", { name: "Bold" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Plugin actions" })).toBeNull();
  });
});
