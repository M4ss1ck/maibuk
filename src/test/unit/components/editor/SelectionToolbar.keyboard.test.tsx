import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Editor } from "@tiptap/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SelectionToolbar } from "@/components/editor/SelectionToolbar";
import { Editor as WritingEditor } from "@/components/editor/Editor";
import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";
import { selectionKeptPluginKey } from "@/components/editor/extensions/SelectionKept";
import { useModalStore } from "@/components/ui/modal-store";
import { useBoundShortcutStore } from "@/lib/bound-shortcuts";
import { DEFAULT_SHORTCUT_SETTINGS } from "@/lib/shortcut-resolve";
import { useSettingsStore } from "@/features/settings/store";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";
import {
  DEFAULT_TOOLBAR_CONFIG,
  setGroupToolbarVisible,
  type ToolbarConfig,
} from "@/features/settings/toolbar-config";
import { useTutorialStore } from "@/features/tutorial/store";
import { deferAnimationFrames } from "@/test/support/animation-frame";

vi.mock("@/components/editor/extensions/SpellCheck", async () => {
  const { Extension } = await vi.importActual<typeof import("@tiptap/core")>("@tiptap/core");
  return { SpellCheck: Extension.create({ name: "mockSpellCheck" }) };
});

// The real Editor for the Link round trip below. Only the parts around the
// Selection toolbar are stubbed; the Link dialog and the bubble stay real.
vi.mock("@/features/metrics/programmatic", () => ({ setContentSilently: vi.fn() }));
vi.mock("@/components/editor/EditorToolbar", () => ({ EditorToolbar: () => null }));
vi.mock("@/components/editor/LinkClickHandler", () => ({ LinkClickHandler: () => null }));
vi.mock("@/components/editor/ImageContextMenu", () => ({ ImageContextMenu: () => null }));
vi.mock("@/components/editor/MarkdownPasteDialog", () => ({
  MarkdownPasteDialog: () => null,
}));
vi.mock("@/components/editor/FootnoteList", () => ({ FootnoteList: () => null }));

// The real strings: the toolbar's accessible name is part of what is asserted.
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

const TOOLBAR_NAME = "Selection formatting";

const editors: Editor[] = [];
const hosts: HTMLElement[] = [];

/** jsdom has no layout, so the bubble needs a visible editor area to sit in. */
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

function mountSelectionToolbar(config: ToolbarConfig = DEFAULT_TOOLBAR_CONFIG) {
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

  // A field outside the editor: the Command is bound only while the text has
  // focus, so the tests need somewhere else for focus to go.
  render(
    <>
      <input aria-label="Outside field" />
      <SelectionToolbar editor={editor as never} onLinkClick={vi.fn()} />
    </>
  );
  return { editor, host };
}

/** A click on the text lands focus on the editor's own DOM node. */
function focusText(editor: Editor) {
  editor.view.focus();
}

/**
 * Focuses the editor and selects "Hello". The selection itself comes from the
 * editor's own command: user-event moves the caret but does not extend a
 * selection with Shift (its `moveSelection` has shift as a TODO), so the
 * keyboard gesture that made this selection cannot be simulated here.
 */
function selectHello(editor: Editor) {
  act(() => {
    focusText(editor);
    editor.commands.setTextSelection({ from: 1, to: 6 });
  });
}

function scroll(host: HTMLElement) {
  act(() => {
    host.dispatchEvent(new Event("scroll"));
  });
}

function toolbar() {
  return screen.getByRole("toolbar", { name: TOOLBAR_NAME });
}

function isBound() {
  return Object.keys(useBoundShortcutStore.getState().counts).includes(
    "editor.focusSelectionToolbar"
  );
}

beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
  useSettingsStore.setState({ toolbarConfig: DEFAULT_TOOLBAR_CONFIG });
  useModalStore.setState({ modalIds: [], openCount: 0, closers: {} });
  useTutorialStore.setState({ status: "idle" });
  useShortcutSettingsStore.setState({ shortcuts: structuredClone(DEFAULT_SHORTCUT_SETTINGS) });
  useBoundShortcutStore.setState({ counts: {} });
});

afterEach(() => {
  // Unmount before destroying: a control's cleanup reads the editor's view.
  cleanup();
  for (const editor of editors.splice(0)) editor.destroy();
  for (const host of hosts.splice(0)) host.remove();
  vi.unstubAllGlobals();
});

describe("SelectionToolbar keyboard operation", () => {
  it("moves focus into the floating toolbar with its Command, keeping the selection", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar();

    selectHello(editor);
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(6);
    expect(document.activeElement).toBe(editor.view.dom);

    await user.keyboard("{Alt>}{F10}{/Alt}");

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Bold" }));
    expect(toolbar().contains(document.activeElement)).toBe(true);
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(6);
  });

  // #725: the Command runs in the window capture phase, before ProseMirror has
  // read a DOM selection a Shift+Arrow just extended, so the kept range came out
  // short ("T" instead of "The s."). The Command must read the DOM selection
  // first: the state is behind it here, with no selectionchange dispatched.
  it("keeps the whole selection when Alt+F10 follows a Shift+Arrow ProseMirror has not read yet", () => {
    const { editor } = mountSelectionToolbar();

    act(() => {
      focusText(editor);
      editor.commands.setTextSelection({ from: 1, to: 3 });
    });
    expect(toolbar()).toBeInTheDocument();

    // The DOM selection the browser shows: "Hello", one Shift+Arrow step past
    // what the editor state has read.
    const text = editor.view.dom.querySelector("p")!.firstChild!;
    document.getSelection()!.setBaseAndExtent(text, 0, text, 5);
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(3);

    // The keydown comes before the selectionchange, as a browser sends them, so
    // the Command sees the state still behind the DOM. user-event waits between
    // events and would let jsdom deliver the selectionchange first.
    fireEvent.keyDown(editor.view.dom, { key: "F10", altKey: true });

    expect(toolbar().contains(document.activeElement)).toBe(true);
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(6);
  });

  it("moves focus between controls with the arrow, Home and End keys", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar();

    selectHello(editor);
    await user.keyboard("{Alt>}{F10}{/Alt}");
    const first = document.activeElement;

    await user.keyboard("{ArrowRight}");
    const second = document.activeElement;
    expect(second).not.toBe(first);
    expect(toolbar().contains(second)).toBe(true);

    await user.keyboard("{End}");
    const last = document.activeElement;
    expect(last).not.toBe(second);
    expect(toolbar().contains(last)).toBe(true);

    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(first);

    await user.keyboard("{End}");
    expect(document.activeElement).toBe(last);
  });

  it("bolds the selection from the keyboard and keeps focus on the Bold button", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar();

    selectHello(editor);
    await user.keyboard("{Alt>}{F10}{/Alt}");
    const bold = screen.getByRole("button", { name: "Bold" });

    await user.keyboard("{Enter}");

    expect(editor.isActive("bold")).toBe(true);
    expect(editor.getHTML()).toContain("<strong>Hello</strong>");
    expect(document.activeElement).toBe(bold);
    expect(bold).toHaveAttribute("aria-pressed", "true");
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(6);
  });

  it("bolds from a mouse click and keeps the caret in the text", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar();

    selectHello(editor);
    expect(document.activeElement).toBe(editor.view.dom);

    await user.click(screen.getByRole("button", { name: "Bold" }));

    expect(editor.isActive("bold")).toBe(true);
    expect(editor.getHTML()).toContain("<strong>Hello</strong>");
    expect(editor.view.dom.contains(document.activeElement)).toBe(true);
  });

  it("returns focus to the editor with the same selection on Escape", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar();

    selectHello(editor);
    await user.keyboard("{Alt>}{F10}{/Alt}");
    expect(toolbar().contains(document.activeElement)).toBe(true);

    await user.keyboard("{Escape}");

    expect(editor.view.dom.contains(document.activeElement)).toBe(true);
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(6);
  });

  it("reaches a group hidden from the main toolbar entirely from the bubble", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(
      setGroupToolbarVisible(DEFAULT_TOOLBAR_CONFIG, "basic-marks", false)
    );

    selectHello(editor);
    await user.keyboard("{Alt>}{F10}{/Alt}");
    const bold = within(toolbar()).getByRole("button", { name: "Bold" });
    expect(document.activeElement).toBe(bold);

    await user.keyboard("{Enter}");

    expect(editor.getHTML()).toContain("<strong>Hello</strong>");
    expect(document.activeElement).toBe(bold);
  });

  it("does nothing with an empty selection: no toolbar, focus stays in the editor", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar();
    act(() => {
      focusText(editor);
    });

    expect(screen.queryByRole("toolbar")).toBeNull();

    await user.keyboard("{Alt>}{F10}{/Alt}");

    expect(screen.queryByRole("toolbar")).toBeNull();
    expect(document.activeElement).toBe(editor.view.dom);
  });

  it("fires from a Custom Shortcut instead of the Default one", async () => {
    const user = userEvent.setup();
    act(() => {
      // A Custom Shortcut is a list of chords, each a list of steps.
      useShortcutSettingsStore
        .getState()
        .setCommandShortcuts("editor.focusSelectionToolbar", [["Alt+F9"]]);
    });
    const { editor } = mountSelectionToolbar();

    selectHello(editor);

    await user.keyboard("{Alt>}{F10}{/Alt}");
    expect(document.activeElement).toBe(editor.view.dom);

    await user.keyboard("{Alt>}{F9}{/Alt}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Bold" }));
  });

  it("declares its Command as a Bound Shortcut only while it is shown", async () => {
    const { editor } = mountSelectionToolbar();

    act(() => {
      focusText(editor);
    });
    expect(isBound()).toBe(false);

    selectHello(editor);
    expect(isBound()).toBe(true);

    act(() => {
      editor.commands.setTextSelection(1);
    });
    expect(isBound()).toBe(false);
  });

  it("moves the bubble with the selection in the same transaction, at the new coordinates", () => {
    const { editor } = mountSelectionToolbar();
    editor.view.coordsAtPos = (position: number) =>
      ({
        top: position === 1 ? 100 : 200,
        bottom: 220,
        left: 50,
        right: 60,
      }) as unknown as DOMRect;

    selectHello(editor);
    const bubble = toolbar().parentElement as HTMLElement;
    expect(bubble.style.top).toBe("52px");

    act(() => {
      editor.commands.setTextSelection({ from: 6, to: 11 });
    });
    expect(bubble.style.top).toBe("152px");
  });

  it("binds its Command only while the editor has focus", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar();

    selectHello(editor);
    expect(isBound()).toBe(true);

    const outside = screen.getByRole("textbox", { name: "Outside field" });
    await user.click(outside);
    expect(document.activeElement).toBe(outside);

    await user.keyboard("{Alt>}{F10}{/Alt}");

    // The bubble is still shown, but the text is not what has focus, so the
    // Command is not a Bound Shortcut and its keys do nothing.
    expect(toolbar()).toBeInTheDocument();
    expect(document.activeElement).toBe(outside);
    expect(isBound()).toBe(false);
  });

  it("stays visible while focus is inside it, and hides again once focus is back in the text", async () => {
    const user = userEvent.setup();
    const { editor, host } = mountSelectionToolbar();

    selectHello(editor);
    await user.keyboard("{Alt>}{F10}{/Alt}");
    expect(toolbar()).toBeInTheDocument();

    // The selection scrolls out of view: the bubble keeps its place while it
    // owns focus, so its controls stay reachable.
    act(() => {
      editor.view.coordsAtPos = () =>
        ({ top: -400, bottom: -380, left: 50, right: 60 }) as unknown as DOMRect;
    });
    scroll(host);
    expect(toolbar()).toBeInTheDocument();

    act(() => {
      focusText(editor);
    });
    scroll(host);
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("lands back in the text, on the same selection, after the Link dialog closes", async () => {
    const user = userEvent.setup();
    let editor: Editor | null = null;
    render(
      <WritingEditor
        content="<p>Hello world</p>"
        onUpdate={vi.fn()}
        onEditorReady={(instance) => {
          editor = instance as unknown as Editor;
        }}
      />
    );
    await waitFor(() => expect(editor).not.toBeNull());

    // jsdom has no layout: the bubble needs a visible editor area to sit in.
    const scroller = editor!.view.dom.closest(".overflow-auto") as HTMLElement;
    scroller.getBoundingClientRect = scrollContainerRect;
    editor!.view.coordsAtPos = () =>
      ({ top: 100, bottom: 120, left: 50, right: 60 }) as unknown as DOMRect;

    act(() => {
      editor!.view.focus();
      editor!.commands.setTextSelection({ from: 1, to: 6 });
    });
    await waitFor(() => expect(toolbar()).toBeInTheDocument());

    await user.keyboard("{Alt>}{F10}{/Alt}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Bold" }));

    // The arrow walks the toolbar to the Link command.
    const link = within(toolbar()).getByRole("button", { name: "Insert Link" });
    for (let i = 0; i < 12 && document.activeElement !== link; i++) {
      await user.keyboard("{ArrowRight}");
    }
    expect(document.activeElement).toBe(link);

    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());

    await user.keyboard("{Escape}");

    await waitFor(() => expect(editor!.view.dom.contains(document.activeElement)).toBe(true));
    expect(editor!.state.selection.from).toBe(1);
    expect(editor!.state.selection.to).toBe(6);
  });
});

describe("SelectionToolbar with the Font and Line Height fields", () => {
  const fieldsConfig = (): ToolbarConfig => ({
    ...DEFAULT_TOOLBAR_CONFIG,
    selectionToolbar: ["basic-marks", "font", "line-height"],
  });

  function sizeField(): HTMLInputElement {
    return within(toolbar()).getByRole("combobox", { name: "Size" }) as HTMLInputElement;
  }

  function familyField(): HTMLInputElement {
    return within(toolbar()).getByRole("combobox", { name: "Font" }) as HTMLInputElement;
  }

  function lineHeightField(): HTMLInputElement {
    return within(toolbar()).getByRole("combobox", { name: "Line height" }) as HTMLInputElement;
  }

  function chevronOf(field: HTMLInputElement): HTMLElement {
    return within(field.parentElement as HTMLElement).getByRole("button");
  }

  function toolbarTop(): number {
    return Number.parseFloat((toolbar().parentElement as HTMLElement).style.top);
  }

  async function walkRightTo(
    user: ReturnType<typeof userEvent.setup>,
    target: HTMLElement,
    max = 16
  ) {
    for (let index = 0; index < max && document.activeElement !== target; index++) {
      await user.keyboard("{ArrowRight}");
    }
    expect(document.activeElement).toBe(target);
  }

  async function enterWithFields(user: ReturnType<typeof userEvent.setup>) {
    await user.keyboard("{Alt>}{F10}{/Alt}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Bold" }));
  }

  function makeVisualViewport(height: number) {
    const listeners = new Set<EventListener>();
    const viewport = {
      offsetTop: 0,
      height,
      addEventListener: (_type: string, listener: EventListener) => listeners.add(listener),
      removeEventListener: (_type: string, listener: EventListener) => listeners.delete(listener),
      fire: () => {
        for (const listener of listeners) listener(new Event("resize"));
      },
    };
    vi.stubGlobal("visualViewport", viewport);
    return viewport;
  }

  it("moves the caret inside a field with Left and Right, and keeps it for a selection or Shift", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);

    await enterWithFields(user);
    await walkRightTo(user, sizeField());
    const field = sizeField();
    expect(field.value).toBe("18");

    field.setSelectionRange(1, 1);
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(field);

    field.setSelectionRange(1, 1);
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(field);

    // A range of text inside the field owns both arrows.
    field.setSelectionRange(0, 2);
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(field);

    // Shift extends the selection, so the arrows stay in the field.
    field.setSelectionRange(2, 2);
    await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
    expect(document.activeElement).toBe(field);
  });

  it("moves to the neighbouring field at the field's edge and skips its chevron", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);
    const before = editor.getHTML();

    await enterWithFields(user);
    await walkRightTo(user, sizeField());

    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(familyField());
    expect(document.activeElement).not.toBe(chevronOf(sizeField()));

    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(lineHeightField());
    expect(document.activeElement).not.toBe(chevronOf(familyField()));

    // The last field has nowhere further right to go.
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(lineHeightField());

    // Walking across the fields leaves each one's held value alone.
    expect(editor.getHTML()).toBe(before);
  });

  it("leaves the caret on the far edge of a field the arrows walk into", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);
    const before = editor.getHTML();

    await enterWithFields(user);
    await walkRightTo(user, sizeField());
    // Walking right into the field put the caret past its last character.
    expect(sizeField().selectionStart).toBe(sizeField().value.length);

    await walkRightTo(user, lineHeightField());
    expect(lineHeightField().selectionStart).toBe(lineHeightField().value.length);

    // Walking left into the family field puts the caret before its first character.
    lineHeightField().setSelectionRange(0, 0);
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(familyField());
    expect(familyField().selectionStart).toBe(0);

    // The walk never writes a field's held value into the text.
    expect(editor.getHTML()).toBe(before);
  });

  it("leaves Home and End to a field, so its own caret keeps them", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);

    await enterWithFields(user);
    await walkRightTo(user, sizeField());

    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(sizeField());
    expect(toolbar().contains(document.activeElement)).toBe(true);

    await user.keyboard("{End}");
    expect(document.activeElement).toBe(sizeField());
  });

  it("walks to the first and last control with Home and End from a button, skipping the chevrons", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);

    await enterWithFields(user);

    // Home from a button walks to the first control.
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Italic" }));
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Bold" }));

    // End from a button walks to the last field, past its chevron.
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(lineHeightField());
  });

  it("opens a field's list with Down and walks it with Up and Down", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);

    await enterWithFields(user);
    await walkRightTo(user, sizeField());

    await user.keyboard("{ArrowDown}");
    await screen.findByRole("listbox");

    // Down opens on the current 18, the next Downs step to 24, Up goes back to 20.
    await user.keyboard("{ArrowDown}{ArrowDown}{ArrowUp}{Enter}");

    expect(editor.getHTML()).toContain("font-size: 20px");
    expect(document.activeElement).toBe(sizeField());
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(6);
  });

  it("discards typing on the first Escape and returns to the text on a later one", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);

    await enterWithFields(user);
    await walkRightTo(user, sizeField());

    await user.keyboard("{Control>}a{/Control}24");
    expect(sizeField().value).toBe("24");

    await user.keyboard("{Escape}");
    // The list's press discards the typing and the field keeps the caret.
    expect(document.activeElement).toBe(sizeField());
    expect(sizeField().value).toBe("18");
    expect(editor.getHTML()).not.toContain("24px");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();

    // The next press is the toolbar's: back to the text.
    await user.keyboard("{Escape}");
    expect(editor.view.dom.contains(document.activeElement)).toBe(true);
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(6);
  });

  it("commits a typed value on Enter and keeps focus in the field", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);

    await enterWithFields(user);
    await walkRightTo(user, sizeField());

    await user.keyboard("{Control>}a{/Control}24{Enter}");

    expect(editor.getHTML()).toContain("font-size: 24px");
    expect(document.activeElement).toBe(sizeField());
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(6);
  });

  it("discards a half-typed value when it leaves by Tab", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);
    const before = editor.getHTML();

    await enterWithFields(user);
    await walkRightTo(user, sizeField());

    await user.keyboard("{Control>}a{/Control}9");
    expect(sizeField().value).toBe("9");

    await user.tab();

    // Neither the typed value nor the held one reaches the book: the text is
    // exactly what it was before the toolbar took focus.
    expect(toolbar().contains(document.activeElement)).toBe(true);
    expect(editor.getHTML()).toBe(before);
  });

  it("discards a half-typed value when the arrows walk out of the field", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);
    const before = editor.getHTML();

    await enterWithFields(user);
    await walkRightTo(user, sizeField());

    await user.keyboard("{Control>}a{/Control}9");
    expect(sizeField().value).toBe("9");

    // The caret sits past the typed character, so the arrow leaves the field.
    await user.keyboard("{ArrowRight}");

    expect(document.activeElement).toBe(familyField());
    expect(editor.getHTML()).toBe(before);
  });

  it("leaves the text alone when Tab leaves a field holding a value", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);
    const before = editor.getHTML();

    await enterWithFields(user);
    await walkRightTo(user, sizeField());
    // A field that shows a value and commits nothing: the author only tabbed
    // through it, so the blur must not rewrite the selection.
    expect(sizeField().value).toBe("18");

    await user.tab();

    expect(toolbar().contains(document.activeElement)).toBe(true);
    expect(editor.getHTML()).toBe(before);
  });

  it("puts the caret in a field the pointer clicked and keeps the selection painted", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);

    await user.click(sizeField());

    expect(document.activeElement).toBe(sizeField());
    expect(sizeField().selectionStart).toBe(sizeField().value.length);
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(6);
    expect(editor.view.dom.querySelector(".selection-kept")).toHaveTextContent("Hello");
  });

  it("leaves the field for the text when a pointer click commits a value", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);

    await user.click(sizeField());
    await user.keyboard("{Control>}a{/Control}24{Enter}");

    expect(editor.getHTML()).toContain("font-size:");
    expect(editor.view.dom.contains(document.activeElement)).toBe(true);
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(6);
  });

  it("opens a field's list from its chevron and applies the pick to the selection", async () => {
    const user = userEvent.setup();
    // React Aria's press schedules its own frame; the synchronous stub above
    // breaks its cleanup, so this pointer test runs on the real one.
    vi.unstubAllGlobals();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);
    await screen.findByRole("toolbar", { name: "Selection formatting" });

    await user.click(chevronOf(sizeField()));
    const listbox = await screen.findByRole("listbox");
    await user.click(within(listbox).getByRole("option", { name: "14" }));

    expect(editor.getHTML()).toContain("font-size: 14px");
    await waitFor(() => expect(editor.view.dom.contains(document.activeElement)).toBe(true));
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(6);
  });

  it("discards a half-typed value when the pointer leaves the field", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);
    const before = editor.getHTML();

    await user.click(sizeField());
    await user.keyboard("{Control>}a{/Control}9");
    expect(sizeField().value).toBe("9");

    // An open list hides the rest of the page from the accessibility tree, so
    // the outside field is found by its label.
    const outside = screen.getByLabelText("Outside field");
    await user.click(outside);

    expect(document.activeElement).toBe(outside);
    // Neither the typed value nor the held one reaches the book.
    expect(editor.getHTML()).toBe(before);
    expect(editor.state.selection.from).toBe(1);
    expect(editor.state.selection.to).toBe(6);
  });

  it("leaves the text alone when the pointer leaves a field holding a value", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);
    const before = editor.getHTML();

    await user.click(sizeField());
    expect(document.activeElement).toBe(sizeField());

    const outside = screen.getByLabelText("Outside field");
    await user.click(outside);

    expect(document.activeElement).toBe(outside);
    expect(editor.getHTML()).toBe(before);
  });

  it("keeps focus in the Line Height field clicked after the keyboard left the Font field", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);

    await enterWithFields(user);
    await walkRightTo(user, sizeField());
    await user.keyboard("{Escape}");
    expect(editor.view.dom.contains(document.activeElement)).toBe(true);

    await user.click(lineHeightField());

    expect(document.activeElement).toBe(lineHeightField());
  });

  it("keeps focus in the text for a Bold press with the pointer", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);

    await user.click(screen.getByRole("button", { name: "Bold" }));

    expect(editor.isActive("bold")).toBe(true);
    expect(editor.getHTML()).toContain("<strong>Hello</strong>");
    expect(editor.view.dom.contains(document.activeElement)).toBe(true);
  });

  it("keeps the highlight picker's hex field working from the Selection Toolbar", async () => {
    deferAnimationFrames();
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar({
      ...DEFAULT_TOOLBAR_CONFIG,
      selectionToolbar: ["basic-marks", "highlight"],
    });
    selectHello(editor);

    await enterWithFields(user);
    const optionsTrigger = within(toolbar()).getByRole("button", { name: "{{label}} options" });
    await walkRightTo(user, optionsTrigger, 20);
    await user.keyboard("{Enter}");

    const dialog = await screen.findByRole("dialog", { name: "{{label}} options" });
    const hex = within(dialog).getByRole("textbox", { name: "Hex color" }) as HTMLInputElement;
    await user.click(hex);
    await user.keyboard("{Control>}a{/Control}#00FF00{Enter}");

    expect(editor.getHTML()).toContain("#00FF00");
    expect(document.activeElement).toBe(hex);
  });

  it("holds the toolbar above the on-screen keyboard while a field has focus", async () => {
    const user = userEvent.setup();
    const viewport = makeVisualViewport(300);
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);

    await user.click(sizeField());
    expect(document.activeElement).toBe(sizeField());
    expect(toolbarTop()).toBe(52);

    viewport.height = 40;
    act(() => viewport.fire());

    // The keyboard covers the bottom: the bubble rises to stay above it.
    expect(toolbarTop()).toBe(32);
    expect(toolbarTop() + 8).toBeLessThanOrEqual(viewport.height);
  });

  it("keeps its place while a button has focus, even with the on-screen keyboard up", async () => {
    const user = userEvent.setup();
    const viewport = makeVisualViewport(300);
    const { editor } = mountSelectionToolbar(fieldsConfig());
    selectHello(editor);

    await enterWithFields(user);
    viewport.height = 40;
    act(() => viewport.fire());

    expect(toolbarTop()).toBe(52);
  });
});

describe("SelectionToolbar keeps the selection visible", () => {
  async function arrowUntilFocused(
    user: { keyboard: (text: string) => Promise<void> },
    target: HTMLElement,
    max = 24
  ) {
    for (let i = 0; i < max && document.activeElement !== target; i++) {
      await user.keyboard("{ArrowRight}");
    }
    expect(document.activeElement).toBe(target);
  }

  it("paints the selection only while focus is in the toolbar", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar();

    selectHello(editor);
    expect(editor.view.dom.querySelector(".selection-kept")).toBeNull();

    await user.keyboard("{Alt>}{F10}{/Alt}");

    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Bold" }));
    expect(editor.view.dom.querySelector(".selection-kept")).toHaveTextContent("Hello");
  });

  it("clears the paint on Escape and returns focus to the text", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar();

    selectHello(editor);
    await user.keyboard("{Alt>}{F10}{/Alt}");
    expect(editor.view.dom.querySelector(".selection-kept")).toHaveTextContent("Hello");

    await user.keyboard("{Escape}");

    await waitFor(() => expect(editor.view.dom.querySelector(".selection-kept")).toBeNull());
    expect(editor.view.dom.contains(document.activeElement)).toBe(true);
  });

  it("keeps the paint across a Bold command run from the toolbar", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar();

    selectHello(editor);
    await user.keyboard("{Alt>}{F10}{/Alt}");

    await user.keyboard("{Enter}");

    expect(editor.isActive("bold")).toBe(true);
    const painted = Array.from(editor.view.dom.querySelectorAll(".selection-kept"))
      .map((element) => element.textContent ?? "")
      .join("");
    expect(painted).toBe("Hello");
    expect(toolbar().contains(document.activeElement)).toBe(true);
  });

  it("clears the paint when focus leaves the toolbar", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar();

    selectHello(editor);
    await user.keyboard("{Alt>}{F10}{/Alt}");
    expect(editor.view.dom.querySelector(".selection-kept")).toHaveTextContent("Hello");

    act(() => {
      screen.getByLabelText("Outside field").focus();
    });

    await waitFor(() => expect(editor.view.dom.querySelector(".selection-kept")).toBeNull());
  });

  it("keeps the paint while the highlight color picker is open, and Escape applies nothing", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar();

    selectHello(editor);
    await user.keyboard("{Alt>}{F10}{/Alt}");

    const optionsTrigger = within(toolbar()).getByRole("button", {
      name: "{{label}} options",
    });
    await arrowUntilFocused(user, optionsTrigger);

    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "{{label}} options" });
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Focus moved from the bubble into a popover the bubble opened: the
    // blur-clear must have been cancelled, so the range stays painted.
    expect(editor.view.dom.querySelector(".selection-kept")).toHaveTextContent("Hello");

    await user.keyboard("{Escape}");

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(editor.view.dom.dataset.colorPreview).toBeUndefined();
    expect(editor.isActive("highlight")).toBe(false);
    // Leaving the picker does not touch the text, so the paint stays until
    // focus returns to the editor or leaves the toolbar another way.
    expect(editor.view.dom.querySelector(".selection-kept")).toHaveTextContent("Hello");
  });

  it("keeps the paint while the Link dialog opened from the bubble is open, and clears it when the text regains focus", async () => {
    const user = userEvent.setup();
    let editor: Editor | null = null;
    render(
      <WritingEditor
        content="<p>Hello world</p>"
        onUpdate={vi.fn()}
        onEditorReady={(instance) => {
          editor = instance as unknown as Editor;
        }}
      />
    );
    await waitFor(() => expect(editor).not.toBeNull());

    // jsdom has no layout: the bubble needs a visible editor area to sit in.
    const scroller = editor!.view.dom.closest(".overflow-auto") as HTMLElement;
    scroller.getBoundingClientRect = scrollContainerRect;
    editor!.view.coordsAtPos = () =>
      ({ top: 100, bottom: 120, left: 50, right: 60 }) as unknown as DOMRect;

    act(() => {
      editor!.view.focus();
      editor!.commands.setTextSelection({ from: 1, to: 6 });
    });
    await waitFor(() => expect(toolbar()).toBeInTheDocument());

    await user.keyboard("{Alt>}{F10}{/Alt}");
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Bold" }));

    // The arrow walks the toolbar to the Link command.
    const link = within(toolbar()).getByRole("button", { name: "Insert Link" });
    for (let i = 0; i < 12 && document.activeElement !== link; i++) {
      await user.keyboard("{ArrowRight}");
    }
    expect(document.activeElement).toBe(link);

    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.getByRole("dialog")).toBeInTheDocument());

    expect(editor!.view.dom.querySelector(".selection-kept")).toHaveTextContent("Hello");

    await user.keyboard("{Escape}");

    await waitFor(() => expect(editor!.view.dom.contains(document.activeElement)).toBe(true));
    await waitFor(() => expect(editor!.view.dom.querySelector(".selection-kept")).toBeNull());
  });

  it("clears the paint when Tab leaves the toolbar, and shows none when the text is focused again", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar();

    selectHello(editor);
    await user.keyboard("{Alt>}{F10}{/Alt}");
    expect(editor.view.dom.querySelector(".selection-kept")).toHaveTextContent("Hello");

    await user.tab({ shift: true });

    expect(toolbar().contains(document.activeElement)).toBe(false);
    await waitFor(() => expect(editor.view.dom.querySelector(".selection-kept")).toBeNull());

    act(() => {
      editor.view.focus();
    });
    expect(editor.view.dom.querySelector(".selection-kept")).toBeNull();
    expect(selectionKeptPluginKey.getState(editor.state)).toBe(false);
  });

  it("a mouse press on a bubble button paints nothing: focus stays in the text", async () => {
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar();

    selectHello(editor);

    await user.click(screen.getByRole("button", { name: "Bold" }));

    expect(editor.isActive("bold")).toBe(true);
    expect(document.activeElement).toBe(editor.view.dom);
    expect(editor.view.dom.querySelector(".selection-kept")).toBeNull();
  });
});

describe("SelectionToolbar Text Color", () => {
  it("colors the selected text from a swatch picked by keyboard", async () => {
    deferAnimationFrames();
    const user = userEvent.setup();
    const { editor } = mountSelectionToolbar({
      ...DEFAULT_TOOLBAR_CONFIG,
      selectionToolbar: ["basic-marks", "text-color"],
    });
    selectHello(editor);

    await user.keyboard("{Alt>}{F10}{/Alt}");
    const optionsTrigger = within(toolbar()).getByRole("button", { name: "{{label}} options" });
    for (let index = 0; index < 24 && document.activeElement !== optionsTrigger; index++) {
      await user.keyboard("{ArrowRight}");
    }
    expect(document.activeElement).toBe(optionsTrigger);

    await user.keyboard("{Enter}");
    const dialog = await screen.findByRole("dialog", { name: "{{label}} options" });
    // The fifth preset is red (#EF4444); the labels all interpolate the same
    // unresolved mock string, so the swatch is chosen by its place in the list.
    const swatch = within(dialog).getAllByRole("option")[5];
    swatch.focus();
    await user.keyboard("{Enter}");

    expect(editor.getHTML()).toContain("rgb(239, 68, 68)");
  });
});
