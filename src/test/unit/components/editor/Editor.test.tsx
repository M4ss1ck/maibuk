import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useBoundShortcutStore } from "@/lib/bound-shortcuts";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Extension, type Editor as TiptapEditor } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Editor, type EditorHandle } from "@/components/editor/Editor";
import { toast } from "@/components/ui/Toast";
import { CollapsibleHeading } from "@/components/editor/extensions";
import { countWords } from "@/features/metrics/word-count";
import { useBookStore } from "@/features/books/store";
import { useNoteStore } from "@/features/notes/store";
import { attachSession, resetDictationHubForTests } from "@/features/dictation/hub";
import {
  getPluginEditorContent,
  resetPluginEditorHostForTests,
  setPluginEditorHighlights,
} from "@/features/plugins/editor-host";

const { mockSetContentSilently } = vi.hoisted(() => ({
  mockSetContentSilently: vi.fn(),
}));

// ProseMirror measures the selection while handling real keyboard events, but
// jsdom does not implement these geometry methods on every possible node.
const emptyRect: DOMRect = {
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
  toJSON: () => ({}),
};
const emptyRects = (): DOMRectList =>
  ({ 0: emptyRect, length: 1, item: () => emptyRect }) as unknown as DOMRectList;

for (const prototype of [Range.prototype, Text.prototype, Comment.prototype]) {
  const geometry = prototype as unknown as {
    getClientRects?: () => DOMRectList;
    getBoundingClientRect?: () => DOMRect;
  };
  geometry.getClientRects ??= emptyRects;
  geometry.getBoundingClientRect ??= () => emptyRect;
}

// jsdom polyfill — DataTransfer and ClipboardEvent are not defined in jsdom
if (typeof globalThis.DataTransfer === "undefined") {
  (globalThis as any).DataTransfer = class DataTransfer {
    private data: Record<string, string> = {};
    getData(format: string) {
      return this.data[format] ?? "";
    }
    setData(format: string, value: string) {
      this.data[format] = value;
    }
    clearData() {
      this.data = {};
    }
    get types() {
      return Object.keys(this.data);
    }
    get files() {
      return [];
    }
    get items() {
      return [];
    }
  };
}
if (typeof globalThis.ClipboardEvent === "undefined") {
  (globalThis as any).ClipboardEvent = class ClipboardEvent extends Event {
    clipboardData: any;
    constructor(type: string, init?: any) {
      super(type, init);
      this.clipboardData = init?.clipboardData ?? null;
    }
  };
}

vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  getClipboard: async () => ({
    readText: () => navigator.clipboard.readText(),
    writeText: (text: string) => navigator.clipboard.writeText(text),
    readCopiedImageFile: async () => null,
  }),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
  initReactI18next: { type: "3rdParty", init: () => {} },
}));

vi.mock("../../../../features/settings/store", () => ({
  useSettingsStore: Object.assign(
    (selector: (state: Record<string, unknown>) => unknown) =>
      selector({
        spellCheckEnabled: false,
        language: "en",
        editorShowBorder: false,
        editorAutoClose: true,
        metrics: { enabled: { writing: false } },
        promptMarkdownOnPaste: true,
      }),
    {
      getState: () => ({
        spellCheckEnabled: false,
        language: "en",
        editorShowBorder: false,
        editorAutoClose: true,
        metrics: { enabled: { writing: false } },
        promptMarkdownOnPaste: true,
      }),
    }
  ),
}));

vi.mock("../../../../features/metrics/programmatic", () => ({
  setContentSilently: mockSetContentSilently,
}));

const capturedToolbarProps: Record<string, unknown>[] = [];

vi.mock("../../../../components/editor/EditorToolbar", () => ({
  EditorToolbar: (props: Record<string, unknown>) => {
    capturedToolbarProps.push(props);
    return null;
  },
}));

vi.mock("../../../../components/editor/SelectionToolbar", () => ({
  SelectionToolbar: ({ onLinkClick }: { onLinkClick?: () => void }) =>
    onLinkClick ? (
      <button type="button" data-testid="open-link-dialog" onClick={onLinkClick}>
        link
      </button>
    ) : null,
}));

vi.mock("../../../../components/editor/LinkClickHandler", () => ({
  LinkClickHandler: () => null,
}));

const capturedLinkDialogProps: Record<string, unknown>[] = [];

vi.mock("../../../../components/editor/LinkDialog", () => ({
  LinkDialog: (props: { isOpen: boolean; onClose: () => void }) => {
    capturedLinkDialogProps.push(props);
    return props.isOpen ? (
      <div
        data-testid="link-dialog"
        role="dialog"
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === "Escape") props.onClose();
        }}
      />
    ) : null;
  },
}));

vi.mock("../../../../components/editor/ImageContextMenu", () => ({
  ImageContextMenu: () => null,
}));

const capturedFootnoteListProps: Record<string, unknown>[] = [];

// Stands in for the Footnotes list after the text: operated in place, with its
// Item Menu and Edit dialog portaled out of the editor's DOM.
vi.mock("../../../../components/editor/FootnoteList", async () => {
  const { createPortal } = await vi.importActual<typeof import("react-dom")>("react-dom");
  return {
    FootnoteList: (props: Record<string, unknown>) => {
      capturedFootnoteListProps.push(props);
      return (
        <div data-footnote-list="">
          <button type="button">Footnote entry</button>
          {createPortal(<button type="button">Footnote dialog field</button>, document.body)}
        </div>
      );
    },
  };
});

vi.mock("../../../../components/editor/MarkdownPasteDialog", async () => ({
  MarkdownPasteDialog: ({ markdown }: { markdown: string | null }) =>
    markdown ? (
      <div data-testid="markdown-paste-dialog" role="dialog">
        {markdown}
      </div>
    ) : null,
}));

vi.mock("../../../../components/editor/extensions/SpellCheck", async () => {
  const { Extension } = await vi.importActual<typeof import("@tiptap/core")>("@tiptap/core");
  return {
    SpellCheck: Extension.create({ name: "mockSpellCheck" }),
  };
});

describe("Editor", () => {
  beforeEach(() => {
    mockSetContentSilently.mockClear();
    capturedToolbarProps.length = 0;
    capturedLinkDialogProps.length = 0;
  });

  it("offers Books and Notes as internal Link targets in a Book", async () => {
    useBookStore.setState({
      books: [{ id: "book-b", title: "Other Book" }] as never,
    });
    useNoteStore.setState({
      notes: [{ id: "note-n", title: "Field Note" }] as never,
    });
    try {
      render(<Editor content="<p>Hello</p>" onUpdate={vi.fn()} bookId="b1" />);
      await waitFor(() => expect(capturedLinkDialogProps.length).toBeGreaterThan(0));
      const targets = capturedLinkDialogProps.at(-1)?.internalTargets as {
        type: string;
        title: string;
      }[];
      expect(targets).toEqual(
        expect.arrayContaining([
          { type: "book", bookId: "book-b", title: "Other Book" },
          { type: "note", noteId: "note-n", title: "Field Note" },
        ])
      );
    } finally {
      useBookStore.setState({ books: [] });
      useNoteStore.setState({ notes: [] });
    }
  });

  it("is where F6 lands in its Pane, ahead of the toolbar's controls", async () => {
    // A Pane holding an editor lands in its text: that is where the author
    // types, and the toolbar's first control is a font select (ADR 0025 rule 8).
    render(
      <section data-focus-pane="editor" tabIndex={-1} aria-label="Editor">
        <button type="button">Font Size</button>
        <Editor content="<p>Hello</p>" onUpdate={vi.fn()} />
      </section>
    );
    const text = await screen.findByRole("textbox");
    const { landInPane } = await import("@/lib/arrow-navigation");

    act(() => landInPane(screen.getByRole("region", { name: "Editor" })));

    expect(text).toHaveFocus();
  });

  it("does not rerender the toolbar when typing updates parent statistics", async () => {
    let editor: TiptapEditor | null = null;
    const onEditorReady = (instance: TiptapEditor | null) => {
      editor = instance;
    };
    const onUpdate = vi.fn();
    function StatsHarness() {
      const [stats, setStats] = useState<{ characters: number } | null>(null);
      return (
        <>
          <output data-testid="characters">{stats?.characters}</output>
          <Editor
            content="<p>Hello</p>"
            onUpdate={onUpdate}
            onStatsChange={setStats}
            onEditorReady={onEditorReady}
          />
        </>
      );
    }
    render(<StatsHarness />);
    await waitFor(() => expect(editor).not.toBeNull());
    const renders = capturedToolbarProps.length;
    act(() => {
      editor!.commands.insertContent("!");
    });
    // Serialization and word counting are coalesced across a typing burst, so
    // the parent's statistics land shortly after the keystroke, not during it.
    await waitFor(() => expect(screen.getByTestId("characters")).toHaveTextContent("6"));
    expect(onUpdate).toHaveBeenCalled();
    expect(capturedToolbarProps).toHaveLength(renders);
  });

  it("lists the formatting keys its own extensions bind", async () => {
    let editorInstance: TiptapEditor | null = null;
    const { unmount } = render(
      <Editor
        content="<p>Hello</p>"
        onUpdate={vi.fn()}
        onEditorReady={(instance) => {
          editorInstance = instance;
        }}
      />
    );
    await waitFor(() => expect(editorInstance).not.toBeNull());

    const bound = Object.keys(useBoundShortcutStore.getState().counts);
    expect(bound).toEqual(
      expect.arrayContaining(["editor.bold", "common.redo", "editor.heading2"])
    );
    // Task lists are a Notes extension, not part of this editor.
    expect(bound).not.toContain("editor.taskList");

    unmount();
    expect(Object.keys(useBoundShortcutStore.getState().counts)).not.toContain("editor.bold");
  });

  it("installs autoclose when the editor setting is enabled", async () => {
    let editorInstance: TiptapEditor | null = null;
    render(
      <Editor
        content=""
        onUpdate={vi.fn()}
        placeholder=""
        onEditorReady={(instance) => {
          editorInstance = instance;
        }}
      />
    );

    await waitFor(() => expect(editorInstance).not.toBeNull());
    expect(
      editorInstance!.extensionManager.extensions.map((extension) => extension.name)
    ).toContain("autoClose");
  });

  it("does not re-apply initial content after the editor is created", async () => {
    render(
      <Editor content={"<p>Loaded chapter</p>\n"} onUpdate={vi.fn()} onWordCountChange={vi.fn()} />
    );

    await waitFor(() => {
      expect(mockSetContentSilently).not.toHaveBeenCalled();
    });
  });

  it("still applies a genuinely external content change (e.g. version restore)", async () => {
    const { rerender } = render(
      <Editor content={"<p>Original</p>"} onUpdate={vi.fn()} onWordCountChange={vi.fn()} />
    );

    await waitFor(() => {
      expect(screen.getByText("Original")).toBeInTheDocument();
    });

    mockSetContentSilently.mockClear();

    // An external change (not an echo of the editor's own document) must reset
    // the document so restores/deep-links keep working.
    rerender(
      <Editor
        content={"<p>Restored from a version</p>"}
        onUpdate={vi.fn()}
        onWordCountChange={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(mockSetContentSilently).toHaveBeenCalledWith(
        expect.anything(),
        "<p>Restored from a version</p>"
      );
    });
  });

  it("reports a genuinely external change through onExternalContent", async () => {
    const onExternalContent = vi.fn();
    const { rerender } = render(
      <Editor
        content={"<p>Original</p>"}
        onUpdate={vi.fn()}
        onExternalContent={onExternalContent}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Original")).toBeInTheDocument();
    });
    expect(onExternalContent).not.toHaveBeenCalled();

    rerender(
      <Editor
        content={"<p>Pulled from another device</p>"}
        onUpdate={vi.fn()}
        onExternalContent={onExternalContent}
      />
    );

    await waitFor(() => {
      expect(onExternalContent).toHaveBeenCalledWith(
        "<p>Pulled from another device</p>",
        expect.any(Number)
      );
    });
  });

  it("does not report the editor's own echo as external content", async () => {
    let editor: TiptapEditor | null = null;
    let lastContentProp = "";
    const onExternalContent = vi.fn();

    function EchoHarness() {
      const [content, setContent] = useState("<p>Body</p>");
      lastContentProp = content;
      return (
        <Editor
          content={content}
          onUpdate={setContent}
          onExternalContent={onExternalContent}
          onEditorReady={(instance) => {
            editor = instance;
          }}
        />
      );
    }

    render(<EchoHarness />);
    await waitFor(() => expect(editor).not.toBeNull());

    editor!.chain().focus("end").insertContent("!").run();
    await waitFor(() => expect(lastContentProp).toContain("!"));

    expect(onExternalContent).not.toHaveBeenCalled();
  });

  it("replaces the document with new content, dropping keystrokes not yet handed over", async () => {
    let editor: TiptapEditor | null = null;
    const onUpdate = vi.fn();
    const handle = createRef<EditorHandle>();
    const onEditorReady = (instance: TiptapEditor | null) => {
      editor = instance;
    };
    const { rerender } = render(
      <Editor
        ref={handle}
        content="<p>Original</p>"
        onUpdate={onUpdate}
        onEditorReady={onEditorReady}
      />
    );
    await waitFor(() => expect(editor).not.toBeNull());
    mockSetContentSilently.mockClear();
    onUpdate.mockClear();

    act(() => {
      editor!.chain().focus("end").insertContent("X").run();
    });
    rerender(
      <Editor
        ref={handle}
        content="<p>Pulled</p>"
        onUpdate={onUpdate}
        onEditorReady={onEditorReady}
      />
    );

    await waitFor(() =>
      expect(mockSetContentSilently).toHaveBeenCalledWith(expect.anything(), "<p>Pulled</p>")
    );
    // The replaced keystroke is no longer pending, so flushing the burst now
    // hands nothing to a save. A burst still queued would emit here, at once.
    act(() => {
      handle.current!.flush();
    });
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("treats content equal to its queued burst as its own text", async () => {
    let editor: TiptapEditor | null = null;
    const onUpdate = vi.fn();
    const onEditorReady = (instance: TiptapEditor | null) => {
      editor = instance;
    };
    const { rerender } = render(
      <Editor content="<p>Hello</p>" onUpdate={onUpdate} onEditorReady={onEditorReady} />
    );
    await waitFor(() => expect(editor).not.toBeNull());
    mockSetContentSilently.mockClear();
    onUpdate.mockClear();

    act(() => {
      editor!.chain().focus("end").insertContent("!").run();
    });
    const current = editor!.getHTML();
    rerender(<Editor content={current} onUpdate={onUpdate} onEditorReady={onEditorReady} />);

    expect(onUpdate).toHaveBeenCalledWith(current);
    expect(mockSetContentSilently).not.toHaveBeenCalled();
  });

  it("passes bookId and internalTargets to EditorToolbar", async () => {
    render(<Editor content={"<p>Chapter</p>\n"} onUpdate={vi.fn()} bookId="b1" chapterId="c1" />);

    await waitFor(() => {
      expect(capturedToolbarProps.length).toBeGreaterThan(0);
    });

    const lastProps = capturedToolbarProps[capturedToolbarProps.length - 1];
    expect(lastProps.bookId).toBe("b1");
    expect(lastProps.internalTargets).toBeDefined();
  });

  it("passes the document spellcheck language to EditorToolbar", async () => {
    const onSpellCheckLanguageChange = vi.fn();

    render(
      <Editor
        content={"<p>Chapter</p>\n"}
        onUpdate={vi.fn()}
        spellCheckLanguage="es"
        onSpellCheckLanguageChange={onSpellCheckLanguageChange}
      />
    );

    await waitFor(() => {
      expect(capturedToolbarProps.length).toBeGreaterThan(0);
    });

    const lastProps = capturedToolbarProps[capturedToolbarProps.length - 1];
    expect(lastProps.spellCheckLanguage).toBe("es");
    act(() => (lastProps.onSpellCheckLanguageChange as (language: string) => void)("en"));
    expect(onSpellCheckLanguageChange).toHaveBeenCalledWith("en");

    // The host owns its language: a pick shows only once the host passes it back.
    const afterPick = capturedToolbarProps[capturedToolbarProps.length - 1];
    expect(afterPick.spellCheckLanguage).toBe("es");
  });

  it("marks the editable surface with the document's language and follows a change", async () => {
    const { container, rerender } = render(
      <Editor content={"<p>Chapter</p>"} onUpdate={vi.fn()} spellCheckLanguage="fr" />
    );

    const prose = (await waitFor(() => {
      const element = container.querySelector(".ProseMirror");
      expect(element).not.toBeNull();
      return element as HTMLElement;
    })) as HTMLElement;
    expect(prose.getAttribute("lang")).toBe("fr");

    rerender(<Editor content={"<p>Chapter</p>"} onUpdate={vi.fn()} spellCheckLanguage="de" />);

    await waitFor(() => expect(prose.getAttribute("lang")).toBe("de"));
  });

  it.each([
    ["fr", "\u00AB\u00A0\u00A0\u00BB"],
    ["en", "\u201C\u201D"],
  ])("types the %s pair when the author types a quote", async (language, expected) => {
    const { container } = render(
      <Editor content={"<p></p>"} onUpdate={vi.fn()} spellCheckLanguage={language} />
    );
    const prose = (await waitFor(() => {
      const element = container.querySelector(".ProseMirror");
      expect(element).not.toBeNull();
      return element as HTMLElement;
    })) as HTMLElement & { editor?: TiptapEditor };
    const editor = prose.editor;
    if (!editor) throw new Error("no editor mounted");

    // jsdom keyboard events skip ProseMirror's text input path, so type through it.
    const { view } = editor;
    const { from, to } = view.state.selection;
    const handled = view.someProp("handleTextInput", (handler) =>
      handler(view, from, to, '"', () => view.state.tr.insertText('"', from, to))
    );
    if (!handled) view.dispatch(view.state.tr.insertText('"', from, to));

    expect(editor.getText()).toBe(expected);
  });

  describe("the Plugin editor registration", () => {
    afterEach(() => resetPluginEditorHostForTests());

    it("reports the entity's language, else its Spell Check language", async () => {
      const { rerender } = render(
        <Editor
          content={"<p>hola</p>"}
          onUpdate={vi.fn()}
          pluginEntity={{ kind: "note", id: "n1" }}
          pluginLanguage="fr"
          spellCheckLanguage="en"
        />
      );
      await waitFor(() =>
        expect(getPluginEditorContent()).toMatchObject({
          status: "ok",
          entity: { kind: "note", id: "n1" },
          language: "fr",
        })
      );

      rerender(
        <Editor
          content={"<p>hola</p>"}
          onUpdate={vi.fn()}
          pluginEntity={{ kind: "note", id: "n1" }}
          pluginLanguage={null}
          spellCheckLanguage="es"
        />
      );
      expect(getPluginEditorContent()).toMatchObject({ language: "es" });
    });

    it("registers the Ephemeral with its Spell Check language", async () => {
      render(
        <Editor
          content={"<p>scratch</p>"}
          onUpdate={vi.fn()}
          pluginEntity={{ kind: "ephemeral", id: "ephemeral" }}
        />
      );
      // The settings mock's language is "en", the Ephemeral's Spell Check language.
      await waitFor(() =>
        expect(getPluginEditorContent()).toMatchObject({
          status: "ok",
          entity: { kind: "ephemeral", id: "ephemeral" },
          language: "en",
        })
      );
    });

    it("keeps its registration, and so its highlights, when only the language changes", async () => {
      const { rerender } = render(
        <Editor
          content={"<p>hola hola</p>"}
          onUpdate={vi.fn()}
          pluginEntity={{ kind: "chapter", id: "c1" }}
          pluginLanguage="en"
        />
      );
      await waitFor(() => expect(getPluginEditorContent()).toMatchObject({ status: "ok" }));
      setPluginEditorHighlights("a", { kind: "info", ranges: [{ from: 0, to: 4 }] });
      expect(document.querySelectorAll(".plugin-highlight--info").length).toBeGreaterThan(0);

      rerender(
        <Editor
          content={"<p>hola hola</p>"}
          onUpdate={vi.fn()}
          pluginEntity={{ kind: "chapter", id: "c1" }}
          pluginLanguage="es"
        />
      );

      // Re-registering would drop the highlights; a language change keeps them.
      expect(getPluginEditorContent()).toMatchObject({ language: "es" });
      expect(document.querySelectorAll(".plugin-highlight--info").length).toBeGreaterThan(0);
    });
  });

  // BookEditor passes onEscape (leave the text for the Chapter list); editor
  // props run before plugin keymaps, so it swallowed dictation.stop's Escape.
  describe("Escape while dictating", () => {
    function attach(status: "idle" | "listening") {
      const stop = vi.fn(async () => {});
      attachSession({
        register: () => () => {},
        focus: () => {},
        stop,
        getSnapshot: () => ({ status }) as never,
      });
      return stop;
    }

    async function renderWithEscape() {
      const onEscape = vi.fn();
      let editor: TiptapEditor | null = null;
      render(
        <Editor
          content={"<p>Chapter</p>\n"}
          onUpdate={vi.fn()}
          onEscape={onEscape}
          onEditorReady={(instance) => {
            editor = instance;
          }}
        />
      );
      await waitFor(() => expect(editor).not.toBeNull());
      return { onEscape, dom: (editor as unknown as TiptapEditor).view.dom };
    }

    beforeEach(() => resetDictationHubForTests());
    afterEach(() => resetDictationHubForTests());

    it("stops the Dictation Session instead of leaving the text", async () => {
      const stop = attach("listening");
      // A click would reach ProseMirror's mousedown, which needs elementFromPoint.
      const { onEscape, dom } = await renderWithEscape();
      fireEvent.keyDown(dom, { key: "Escape" });
      expect(stop).toHaveBeenCalledTimes(1);
      expect(onEscape).not.toHaveBeenCalled();
    });

    it("leaves the text as before when no session is listening", async () => {
      const stop = attach("idle");
      // A click would reach ProseMirror's mousedown, which needs elementFromPoint.
      const { onEscape, dom } = await renderWithEscape();
      fireEvent.keyDown(dom, { key: "Escape" });
      expect(onEscape).toHaveBeenCalledTimes(1);
      expect(stop).not.toHaveBeenCalled();
    });
  });

  it("focuses the editor when the blank editor surround is clicked", async () => {
    let editor: TiptapEditor | null = null;

    const { container } = render(
      <Editor
        content={"<p>Chapter</p>\n"}
        onUpdate={vi.fn()}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );

    await waitFor(() => {
      expect(editor).not.toBeNull();
    });

    const focusCalls = trackFocusCalls(editor!);

    const surround = container.querySelector(".editor-content-surface") as HTMLElement | null;
    expect(surround).not.toBeNull();
    await userEvent.click(surround!);

    expect(focusCalls.some((args) => args.length === 0)).toBe(true);
  });

  it("leaves focus in the Footnotes list and its portaled dialogs when keys are pressed there", async () => {
    let editor: TiptapEditor | null = null;
    const user = userEvent.setup();
    render(
      <Editor
        content={"<p>Chapter</p>\n"}
        onUpdate={vi.fn()}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );
    await waitFor(() => expect(editor).not.toBeNull());
    const focusCalls = trackFocusCalls(editor!);

    const entry = screen.getByRole("button", { name: "Footnote entry" });
    act(() => entry.focus());
    await user.keyboard("{ArrowDown}");
    await user.click(entry);
    expect(entry).toHaveFocus();

    const field = screen.getByRole("button", { name: "Footnote dialog field" });
    act(() => field.focus());
    await user.keyboard("a");
    expect(field).toHaveFocus();

    expect(focusCalls).toEqual([]);
  });

  it("makes the Footnotes list read-only when the editor is", async () => {
    capturedFootnoteListProps.length = 0;
    render(<Editor content="<p>Hello</p>" onUpdate={vi.fn()} editable={false} />);

    await waitFor(() => expect(capturedFootnoteListProps.at(-1)?.readOnly).toBe(true));
  });

  it("does not refocus the previous selection when a task checkbox is clicked", async () => {
    let editor: TiptapEditor | null = null;

    const { container } = render(
      <Editor
        content={
          '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>item 1</p></li></ul>'
        }
        onUpdate={vi.fn()}
        extraExtensions={[TaskList, TaskItem.configure({ nested: true })]}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );

    await waitFor(() => {
      expect(container.querySelector("input[type='checkbox']")).not.toBeNull();
      expect(editor).not.toBeNull();
    });

    const focusCalls = trackFocusCalls(editor!);

    await userEvent.click(container.querySelector("input[type='checkbox']")!);

    expect(focusCalls.some((args) => args.length === 0)).toBe(false);
  });

  it("does not refocus the previous selection when the code block copy button is clicked", async () => {
    let editor: TiptapEditor | null = null;
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    render(
      <Editor
        content={"<pre><code>copy me</code></pre>"}
        onUpdate={vi.fn()}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );

    const copyButton = await screen.findByRole("button", { name: "editor.copyCode" });
    await waitFor(() => {
      expect(editor).not.toBeNull();
    });

    const focusCalls = trackFocusCalls(editor!);

    await userEvent.click(copyButton);

    expect(writeText).toHaveBeenCalledWith("copy me");
    expect(focusCalls.some((args) => args.length === 0)).toBe(false);
  });

  it("cancels the code block's copied-reset timer when the editor unmounts", async () => {
    // A timer left pending fires setState after the test environment is torn
    // down, and Vitest fails the run with "window is not defined".
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    const { unmount } = render(
      <Editor content={"<pre><code>copy me</code></pre>"} onUpdate={vi.fn()} />
    );
    const copyButton = await screen.findByRole("button", { name: "editor.copyCode" });

    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await userEvent.click(copyButton);
      await screen.findByRole("button", { name: "editor.copied" });
      unmount();
      // TipTap defers its own editor destroy by 1ms; let that one run.
      vi.advanceTimersByTime(1);

      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports a failed code block copy instead of swallowing it", async () => {
    const error = vi.spyOn(toast, "error").mockImplementation(() => {});
    try {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: vi.fn().mockRejectedValue(new Error("Clipboard unavailable")),
        },
      });
      render(<Editor content={"<pre><code>copy me</code></pre>"} onUpdate={vi.fn()} />);
      const copyButton = await screen.findByRole("button", { name: "editor.copyCode" });
      copyButton.focus();
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(error).toHaveBeenCalledWith("editor.copyCodeFailed"));
      expect(screen.queryByRole("button", { name: "editor.copied" })).toBeNull();
    } finally {
      error.mockRestore();
    }
  });

  it("updates a code block language from the hover control", async () => {
    const onUpdate = vi.fn();

    render(
      <Editor
        content={'<pre><code class="language-javascript">const value = 1</code></pre>'}
        onUpdate={onUpdate}
      />
    );

    const languageButton = await screen.findByRole("button", {
      name: "editor.editCodeBlockLanguage",
    });
    expect(languageButton).toHaveTextContent("javascript");

    await userEvent.click(languageButton);
    const languageInput = screen.getByLabelText("editor.codeBlockLanguage");
    await userEvent.clear(languageInput);
    await userEvent.type(languageInput, "python{Enter}");

    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith(expect.stringContaining('class="language-python"'));
    });
  });

  it("ignores an IME Enter when changing a code block language", async () => {
    const onUpdate = vi.fn();

    render(
      <Editor
        content={'<pre><code class="language-javascript">const value = 1</code></pre>'}
        onUpdate={onUpdate}
      />
    );

    await userEvent.click(
      await screen.findByRole("button", { name: "editor.editCodeBlockLanguage" })
    );
    const languageInput = screen.getByLabelText("editor.codeBlockLanguage");
    await userEvent.clear(languageInput);
    await userEvent.type(languageInput, "python");

    // The IME's own Enter and Safari's commit Enter may not save the language.
    fireEvent.keyDown(languageInput, { key: "Enter", isComposing: true });
    fireEvent.keyDown(languageInput, { key: "Enter", keyCode: 229 });
    expect(onUpdate).not.toHaveBeenCalled();
    expect(screen.getByLabelText("editor.codeBlockLanguage")).toBeInTheDocument();

    fireEvent.keyDown(languageInput, { key: "Enter" });
    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith(expect.stringContaining('class="language-python"'));
    });
  });

  it("does not refocus the previous selection when a heading toggle is clicked", async () => {
    let editor: TiptapEditor | null = null;

    const { container } = render(
      <Editor
        content={'<h2 data-heading-id="h1">Title</h2><p>Body</p>'}
        onUpdate={vi.fn()}
        extraExtensions={[
          CollapsibleHeading.configure({
            collapseLabel: "Collapse heading",
            expandLabel: "Expand heading",
            collapsedHeadings: [],
          }),
        ]}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );

    await waitFor(() => {
      expect(container.querySelector(".heading-collapse-toggle")).not.toBeNull();
      expect(editor).not.toBeNull();
    });

    const focusCalls = trackFocusCalls(editor!);

    const toggle = container.querySelector(".heading-collapse-toggle") as HTMLElement;
    fireEvent.mouseDown(toggle, { bubbles: true, cancelable: true });
    fireEvent.click(toggle, { bubbles: true, cancelable: true });

    expect(focusCalls.some((args) => args.length === 0)).toBe(false);
  });

  it("exposes its text as a named multi-line textbox", async () => {
    const { rerender } = render(
      <Editor content={"<p>hello</p>"} onUpdate={vi.fn()} ariaLabel="Text of Arrival" />
    );

    const textbox = await screen.findByRole("textbox", { name: "Text of Arrival" });
    expect(textbox).toHaveAttribute("aria-multiline", "true");

    rerender(<Editor content={"<p>hello</p>"} onUpdate={vi.fn()} ariaLabel="Text of Departure" />);
    expect(await screen.findByRole("textbox", { name: "Text of Departure" })).toBe(textbox);
  });

  it("falls back to a generic text label", async () => {
    render(<Editor content={"<p>hello</p>"} onUpdate={vi.fn()} />);
    await screen.findByRole("textbox", { name: "editor.textLabel" });
  });

  it("puts the caret in the text on mount when autoFocus is set", async () => {
    render(<Editor content={"<p>hello</p>"} onUpdate={vi.fn()} autoFocus ariaLabel="Text" />);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Text" })).toHaveFocus());
  });

  it('takes focus on mount with autoFocus="if-unfocused" when focus was lost to <body>', async () => {
    (document.activeElement as HTMLElement | null)?.blur();
    render(
      <Editor
        content={"<p>hello</p>"}
        onUpdate={vi.fn()}
        autoFocus="if-unfocused"
        ariaLabel="Text"
      />
    );
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Text" })).toHaveFocus());
  });

  it('does not steal focus with autoFocus="if-unfocused" when something else has it', async () => {
    const { rerender } = render(<button type="button">Tutorial card</button>);
    const other = screen.getByRole("button", { name: "Tutorial card" });
    other.focus();
    let ready: TiptapEditor | null = null;
    rerender(
      <>
        <button type="button">Tutorial card</button>
        <Editor
          content={"<p>hello</p>"}
          onUpdate={vi.fn()}
          autoFocus="if-unfocused"
          ariaLabel="Text"
          onEditorReady={(instance) => {
            ready = instance;
          }}
        />
      </>
    );
    await screen.findByRole("textbox", { name: "Text" });
    // The focus decision runs in the same effect flush as onEditorReady, which
    // is declared before it. Once onEditorReady has fired, that flush is over.
    await waitFor(() => expect(ready).not.toBeNull());
    expect(other).toHaveFocus();
  });

  it("calls onEscape when Escape is pressed in the editor", async () => {
    const user = userEvent.setup();
    const onEscape = vi.fn();
    let editor: TiptapEditor | null = null;

    const { container } = render(
      <Editor
        content={"<p>hello</p>"}
        onUpdate={vi.fn()}
        onEscape={onEscape}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );

    await waitFor(() => {
      expect(editor).not.toBeNull();
    });

    const editorEl = container.querySelector('[contenteditable="true"]') as HTMLElement;
    editorEl.focus();
    await user.keyboard("{Escape}");

    expect(onEscape).toHaveBeenCalled();
  });

  it("defers Escape to an open suggestion popup and does not call onEscape", async () => {
    const user = userEvent.setup();
    const onEscape = vi.fn();
    const suggestionPluginKey = new PluginKey("testActiveSuggestion");
    // Mirrors @tiptap/suggestion's state while its popup is open.
    const ActiveSuggestion = Extension.create({
      name: "testActiveSuggestion",
      addProseMirrorPlugins() {
        return [
          new Plugin({
            key: suggestionPluginKey,
            state: {
              init: () => ({ active: true, range: { from: 1, to: 2 } }),
              apply: (_tr, prev) => prev,
            },
          }),
        ];
      },
    });

    const { container } = render(
      <Editor
        content={"<p>hello</p>"}
        onUpdate={vi.fn()}
        onEscape={onEscape}
        extraExtensions={[ActiveSuggestion]}
      />
    );

    await waitFor(() => {
      expect(container.querySelector('[contenteditable="true"]')).not.toBeNull();
    });

    const editorEl = container.querySelector('[contenteditable="true"]') as HTMLElement;
    editorEl.focus();
    await user.keyboard("{Escape}");

    expect(onEscape).not.toHaveBeenCalled();
  });

  it("does not call onEscape when non-Escape key is pressed", async () => {
    const user = userEvent.setup();
    const onEscape = vi.fn();
    let editor: TiptapEditor | null = null;

    const { container } = render(
      <Editor
        content={"<p>hello</p>"}
        onUpdate={vi.fn()}
        onEscape={onEscape}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );

    await waitFor(() => {
      expect(editor).not.toBeNull();
    });

    const editorEl = container.querySelector('[contenteditable="true"]') as HTMLElement;
    editorEl.focus();
    await user.keyboard("{ArrowLeft}");

    expect(onEscape).not.toHaveBeenCalled();
  });

  it("Escape defers to open LinkDialog and does not call onEscape", async () => {
    const user = userEvent.setup();
    const onEscape = vi.fn();
    let editor: TiptapEditor | null = null;

    const { container } = render(
      <Editor
        content={"<p>hello world</p>"}
        onUpdate={vi.fn()}
        onEscape={onEscape}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );

    await waitFor(() => {
      expect(editor).not.toBeNull();
    });

    // Select some text to make the SelectionToolbar appear
    editor!.chain().setTextSelection({ from: 1, to: 5 }).run();

    // Click the "open link dialog" button rendered by SelectionToolbar mock
    await waitFor(() => {
      expect(container.querySelector('[data-testid="open-link-dialog"]')).not.toBeNull();
    });
    const linkBtn = container.querySelector('[data-testid="open-link-dialog"]') as HTMLElement;
    fireEvent.click(linkBtn);

    // LinkDialog should now be open
    await waitFor(() => {
      expect(container.querySelector('[data-testid="link-dialog"]')).not.toBeNull();
    });

    // Press Escape on the editor
    const editorEl = container.querySelector('[contenteditable="true"]') as HTMLElement;
    fireEvent.keyDown(editorEl, { key: "Escape", code: "Escape" });

    // The editor defers structural Escape while its popup is open.
    expect(onEscape).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    screen.getByRole("dialog").focus();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(onEscape).not.toHaveBeenCalled();
  });

  // Serializing the document and counting its words cost time proportional to
  // chapter length — measured at ~10ms per keystroke on a 150k-character chapter
  // on Android, which is most of the typing lag there. Both are display- or
  // save-bound work that nothing needs per keystroke, so a burst must pay for
  // them once. See docs/plans/android-editor-latency.md for the measurements.
  it("serializes and counts once per typing burst, not once per keystroke", async () => {
    let editor: TiptapEditor | null = null;
    const onUpdate = vi.fn();
    const onWordCountChange = vi.fn();
    const onStatsChange = vi.fn();

    render(
      <Editor
        content="<p>Hello</p>"
        onUpdate={onUpdate}
        onWordCountChange={onWordCountChange}
        onStatsChange={onStatsChange}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );
    await waitFor(() => expect(editor).not.toBeNull());

    onUpdate.mockClear();
    onWordCountChange.mockClear();
    onStatsChange.mockClear();

    act(() => {
      for (const character of "abcdefghij")
        editor!.chain().focus("end").insertContent(character).run();
    });

    // Nothing has been serialized yet: the keystrokes only marked the document
    // dirty, which is the whole point.
    expect(onUpdate).not.toHaveBeenCalled();

    await waitFor(() => expect(onUpdate).toHaveBeenCalled());
    expect(onUpdate.mock.calls).toHaveLength(1);
    expect(onUpdate.mock.calls[0][0]).toContain("Helloabcdefghij");
    expect(onWordCountChange.mock.calls).toHaveLength(1);
    expect(onStatsChange.mock.calls).toHaveLength(1);
  });

  it("counts a chapter written without spaces the way the Chapter is saved", async () => {
    const text = "我喜欢写小说和读书";
    expect(countWords(text)).toBe(9);
    let editor: TiptapEditor | null = null;
    const onWordCountChange = vi.fn();
    const onStatsChange = vi.fn();

    render(
      <Editor
        content={`<p>${text}</p>`}
        onUpdate={vi.fn()}
        onWordCountChange={onWordCountChange}
        onStatsChange={onStatsChange}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );
    await waitFor(() => expect(editor).not.toBeNull());

    await waitFor(() =>
      expect(onStatsChange).toHaveBeenLastCalledWith({
        words: countWords(text),
        characters: text.length,
        hasSelection: false,
      })
    );

    act(() => {
      editor!.commands.selectAll();
    });
    await waitFor(() =>
      expect(onStatsChange).toHaveBeenLastCalledWith({
        words: countWords(text),
        characters: text.length,
        hasSelection: true,
      })
    );

    act(() => {
      editor!.chain().focus("end").insertContent("新").run();
    });
    await waitFor(() =>
      expect(onWordCountChange).toHaveBeenLastCalledWith(countWords(`${text}新`))
    );
  });

  it("separates words at a hard break in the document and selection counts alike", async () => {
    let editor: TiptapEditor | null = null;
    const onStatsChange = vi.fn();

    render(
      <Editor
        content="<p>one<br>two</p>"
        onUpdate={vi.fn()}
        onStatsChange={onStatsChange}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );
    await waitFor(() => expect(editor).not.toBeNull());
    await waitFor(() =>
      expect(onStatsChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ words: 2, hasSelection: false })
      )
    );

    act(() => {
      editor!.commands.selectAll();
    });
    await waitFor(() =>
      expect(onStatsChange).toHaveBeenLastCalledWith(
        expect.objectContaining({ words: 2, hasSelection: true })
      )
    );
  });

  it("restarts the coalescing wait on every keystroke", async () => {
    let editor: TiptapEditor | null = null;
    const onUpdate = vi.fn();
    render(
      <Editor
        content="<p>Hello</p>"
        onUpdate={onUpdate}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );
    await waitFor(() => expect(editor).not.toBeNull());
    onUpdate.mockClear();

    vi.useFakeTimers();
    try {
      act(() => {
        editor!.commands.insertContent("a");
      });
      act(() => {
        vi.advanceTimersByTime(200);
      });
      act(() => {
        editor!.commands.insertContent("b");
      });
      act(() => {
        vi.advanceTimersByTime(200);
      });

      // 400 ms after the first key, but only 200 after the latest: still typing.
      expect(onUpdate).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(100);
      });
      expect(onUpdate).toHaveBeenCalledTimes(1);
      expect(onUpdate.mock.calls[0][0]).toContain("ab");
    } finally {
      vi.useRealTimers();
    }
  });

  it("flushes the pending burst on blur so a save never reads a stale document", async () => {
    let editor: TiptapEditor | null = null;
    const onUpdate = vi.fn();
    const onBlur = vi.fn();

    const { container } = render(
      <Editor
        content="<p>Hello</p>"
        onUpdate={onUpdate}
        onBlur={onBlur}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );
    await waitFor(() => expect(editor).not.toBeNull());
    onUpdate.mockClear();

    act(() => {
      editor!.chain().focus("end").insertContent("X").run();
    });
    expect(onUpdate).not.toHaveBeenCalled();

    const scrollContainer = container.querySelector(".flex-1.overflow-auto");
    expect(scrollContainer).not.toBeNull();
    act(() => {
      fireEvent.blur(scrollContainer as Element);
    });

    // Synchronously, before the coalescing window would have elapsed.
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0]).toContain("HelloX");
    expect(onBlur).toHaveBeenCalled();
  });

  it("flushes the pending burst when the app is backgrounded", async () => {
    let editor: TiptapEditor | null = null;
    const onUpdate = vi.fn();

    render(
      <Editor
        content="<p>Hello</p>"
        onUpdate={onUpdate}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );
    await waitFor(() => expect(editor).not.toBeNull());
    onUpdate.mockClear();

    act(() => {
      editor!.chain().focus("end").insertContent("Z").run();
    });
    expect(onUpdate).not.toHaveBeenCalled();

    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    visibility.mockRestore();

    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0]).toContain("HelloZ");
  });

  it("hands the pending burst to the parent when asked to flush", async () => {
    let editor: TiptapEditor | null = null;
    const onUpdate = vi.fn();
    const handle = createRef<EditorHandle>();

    render(
      <Editor
        ref={handle}
        content="<p>Hello</p>"
        onUpdate={onUpdate}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );
    await waitFor(() => expect(editor).not.toBeNull());
    onUpdate.mockClear();

    act(() => {
      editor!.chain().focus("end").insertContent("W").run();
    });
    expect(onUpdate).not.toHaveBeenCalled();

    act(() => {
      handle.current!.flush();
    });

    // Synchronously: a sync flush saves right after this returns.
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0]).toContain("HelloW");

    // Nothing is pending, so this flush must not save. The witness is a later
    // change and flush on the same path: its save arrives after the no-op
    // flush, so the exact call list proves the no-op flush saved nothing.
    act(() => {
      handle.current!.flush();
    });
    act(() => {
      editor!.chain().focus("end").insertContent("X").run();
    });
    act(() => {
      handle.current!.flush();
    });
    expect(onUpdate).toHaveBeenCalledTimes(2);
    expect(onUpdate.mock.calls.map(([html]) => html)).toEqual([
      expect.stringContaining("HelloW"),
      expect.stringContaining("HelloWX"),
    ]);
  });

  it("flushes the pending burst when the editor unmounts", async () => {
    let editor: TiptapEditor | null = null;
    const onUpdate = vi.fn();

    const { unmount } = render(
      <Editor
        content="<p>Hello</p>"
        onUpdate={onUpdate}
        onEditorReady={(instance) => {
          editor = instance;
        }}
      />
    );
    await waitFor(() => expect(editor).not.toBeNull());
    onUpdate.mockClear();

    act(() => {
      editor!.chain().focus("end").insertContent("Y").run();
    });
    expect(onUpdate).not.toHaveBeenCalled();

    act(() => {
      unmount();
    });
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0]).toContain("HelloY");
  });
});

function trackFocusCalls(editor: TiptapEditor): unknown[][] {
  const focusCalls: unknown[][] = [];
  const originalChain = editor.chain.bind(editor);

  editor.chain = (() => {
    const chain = originalChain();
    const originalFocus = chain.focus.bind(chain);
    chain.focus = ((...args: unknown[]) => {
      focusCalls.push(args);
      return originalFocus(...(args as Parameters<typeof originalFocus>));
    }) as typeof chain.focus;
    return chain;
  }) as TiptapEditor["chain"];

  return focusCalls;
}
