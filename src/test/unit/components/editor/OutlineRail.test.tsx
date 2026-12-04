import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Editor, Extension, type Extensions } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import { useCallback, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OutlineRail, OutlineRailView } from "@/components/editor/OutlineRail";
import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";
import type { OutlineItem } from "@/components/editor/outline";

vi.mock("react-i18next", () => {
  const strings: Record<string, string> = {
    "editor.outlineRail": "Outline rail",
    "toc.untitledHeading": "Untitled heading",
  };
  return {
    useTranslation: () => ({ t: (key: string) => strings[key] ?? key }),
    initReactI18next: { type: "3rdParty", init: () => {} },
  };
});

const items: OutlineItem[] = [
  { pos: 0, type: "heading", level: 1, text: "One" },
  { pos: 10, type: "heading", level: 2, text: "Two" },
  { pos: 20, type: "heading", level: 3, text: "Three" },
];

function renderRail(itemList: OutlineItem[] = items) {
  const onJump = vi.fn();
  const onEscape = vi.fn();
  const props = {
    items: itemList,
    currentIndex: 1,
    left: 0,
    maxHeight: 200,
    onJump,
    onEscape,
  };
  const view = render(<OutlineRailView {...props} />);
  return { ...view, onJump, onEscape, props };
}

describe("OutlineRailView", () => {
  it("Tab focuses the first heading and reveals the labels", async () => {
    const user = userEvent.setup();
    renderRail();
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(3);
    expect(screen.getByRole("toolbar", { name: "Outline rail" })).toBeInTheDocument();
    expect(screen.queryByText("One")).not.toBeInTheDocument();

    await user.tab();

    expect(buttons[0]).toHaveFocus();
    expect(screen.getByText("One")).toBeVisible();
  });

  it("Arrow keys move focus between headings", async () => {
    const user = userEvent.setup();
    renderRail();
    const buttons = screen.getAllByRole("button");

    await user.tab();
    expect(buttons[0]).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(buttons[1]).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(buttons[2]).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(buttons[1]).toHaveFocus();
  });

  it("Enter jumps to the focused heading and closes the panel", async () => {
    const user = userEvent.setup();
    const { onJump } = renderRail();

    await user.tab();
    await user.keyboard("{ArrowDown}");
    expect(screen.getByText("Two")).toBeVisible();

    await user.keyboard("{Enter}");

    expect(onJump).toHaveBeenCalledTimes(1);
    expect(onJump).toHaveBeenCalledWith(items[1]);
    expect(screen.queryByText("One")).not.toBeInTheDocument();
  });

  it("Escape calls onEscape once and hides the labels", async () => {
    const user = userEvent.setup();
    const { onEscape } = renderRail();

    await user.tab();
    expect(screen.getByText("One")).toBeVisible();

    await user.keyboard("{Escape}");

    expect(onEscape).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("One")).not.toBeInTheDocument();
  });

  it("hover shows the labels and leaving hides them", async () => {
    const user = userEvent.setup();
    renderRail();
    const root = screen.getByTestId("outline-rail");
    expect(screen.queryByText("One")).not.toBeInTheDocument();

    await user.hover(root);
    expect(screen.getByText("One")).toBeVisible();

    await user.unhover(root);
    expect(screen.queryByText("One")).not.toBeInTheDocument();
  });

  it("shows Untitled heading for an empty heading", async () => {
    const user = userEvent.setup();
    renderRail([items[0], { ...items[1], text: "" }, items[2]]);

    await user.tab();

    expect(screen.getByText("Untitled heading")).toBeVisible();
    expect(screen.getByRole("button", { name: "Untitled heading" })).toBeInTheDocument();
  });

  it("marks the current heading with aria-current", () => {
    renderRail();
    const buttons = screen.getAllByRole("button");

    expect(buttons[1]).toHaveAttribute("aria-current", "location");
    expect(buttons[0]).not.toHaveAttribute("aria-current");
    expect(buttons[2]).not.toHaveAttribute("aria-current");
  });
});

describe("OutlineRail", () => {
  const CONTENT = "<h1>One</h1><h2>Two</h2><h3>Three</h3>";
  const editors: Editor[] = [];
  let headingTops: Record<string, number>;
  let surfaceLeft: number;
  let textLeft: number;
  let editorDom: HTMLElement;

  function rect(values: Partial<DOMRect> = {}): DOMRect {
    return {
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      ...values,
      toJSON: () => ({}),
    };
  }

  beforeEach(() => {
    headingTops = { One: 32, Two: 400, Three: 800 };
    surfaceLeft = 100;
    textLeft = 132;
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
      callback(0);
      return 1;
    });
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
      this: HTMLElement
    ) {
      if (this.dataset.testid === "outline-scroll") return rect({ left: 0, top: 0 });
      if (this.classList.contains("editor-content-surface")) {
        return rect({ left: surfaceLeft, top: 0 });
      }
      if (this === editorDom) return rect({ left: textLeft, top: 32 });
      if (this.tagName === "H1" || this.tagName === "H2" || this.tagName === "H3") {
        return rect({
          left: textLeft,
          top: headingTops[this.textContent ?? ""] ?? 0,
          height: 30,
        });
      }
      return rect();
    });
  });

  afterEach(() => {
    for (const editor of editors.splice(0)) editor.destroy();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function makeEditor(content: string, extra: Extensions = []): Editor {
    const editor = new Editor({ extensions: [...createRichTextExtensions(), ...extra], content });
    editorDom = editor.view.dom;
    editors.push(editor);
    return editor;
  }

  function headingPos(editor: Editor, text: string): number {
    let found = -1;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === "heading" && node.textContent === text) found = pos;
    });
    return found;
  }

  function Harness({ editor }: { editor: Editor }) {
    const [container, setContainer] = useState<HTMLDivElement | null>(null);
    const setRef = useCallback((element: HTMLDivElement | null) => {
      if (element) {
        Object.defineProperty(element, "clientHeight", { configurable: true, value: 600 });
      }
      setContainer(element);
    }, []);
    return (
      <div ref={setRef} data-testid="outline-scroll">
        {container && <OutlineRail editor={editor} scrollContainer={container} />}
        <div className="editor-content-surface">
          <EditorContent editor={editor} />
        </div>
      </div>
    );
  }

  it("renders with the viewport's current heading marked", async () => {
    render(<Harness editor={makeEditor(CONTENT)} />);

    await screen.findByRole("toolbar", { name: "Outline rail" });
    expect(screen.getAllByRole("button")).toHaveLength(3);
    expect(screen.getByRole("button", { name: "One" })).toHaveAttribute("aria-current", "location");
  });

  it("renders nothing with one heading", () => {
    render(<Harness editor={makeEditor("<h1>One</h1>")} />);

    expect(screen.queryByTestId("outline-rail")).not.toBeInTheDocument();
    expect(screen.queryByRole("toolbar", { name: "Outline rail" })).not.toBeInTheDocument();
  });

  it("renders nothing when neither margin fits", () => {
    surfaceLeft = 10;
    textLeft = 20;
    render(<Harness editor={makeEditor(CONTENT)} />);

    expect(screen.queryByRole("toolbar", { name: "Outline rail" })).not.toBeInTheDocument();
  });

  it("Tab, ArrowDown and Enter put the caret in the second heading", async () => {
    const user = userEvent.setup();
    const editor = makeEditor(CONTENT);
    render(<Harness editor={editor} />);
    await screen.findByRole("toolbar", { name: "Outline rail" });

    await user.tab();
    expect(screen.getAllByRole("button")[0]).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(screen.getAllByRole("button")[1]).toHaveFocus();
    await user.keyboard("{Enter}");

    await waitFor(() => {
      expect(editor.state.selection.from).toBe(headingPos(editor, "Two") + 1);
    });
  });

  it("focuses the text before it scrolls to the heading", async () => {
    // WebKit cancels a running smooth scroll when the text takes focus, and
    // Tiptap's focus command waits a frame: a click moved the caret and left
    // the page where it was. The scroll must start with focus already there.
    const user = userEvent.setup();
    const editor = makeEditor(CONTENT);
    render(<Harness editor={editor} />);
    await screen.findByRole("toolbar", { name: "Outline rail" });
    const focusedAtScroll: boolean[] = [];
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) {
      if (this.tagName === "H3") focusedAtScroll.push(document.activeElement === editor.view.dom);
    };
    try {
      await user.click(screen.getByRole("button", { name: "Three" }));
    } finally {
      Element.prototype.scrollIntoView = original;
    }

    expect(focusedAtScroll).toEqual([true]);
    expect(editor.state.selection.from).toBe(headingPos(editor, "Three") + 1);
  });

  it("reveals a collapsed parent before moving the caret", async () => {
    const user = userEvent.setup();
    let editor!: Editor;
    let selectionAtReveal = -1;
    const revealPosition = vi.fn((_pos: number) => () => {
      selectionAtReveal = editor.state.selection.from;
      return true;
    });
    const stub = Extension.create({
      name: "revealPositionStub",
      addCommands: () => ({ revealPosition }),
    });
    editor = makeEditor(CONTENT, [stub]);
    render(<Harness editor={editor} />);
    await screen.findByRole("toolbar", { name: "Outline rail" });

    await user.tab();
    await user.keyboard("{ArrowDown}{Enter}");

    const pos = headingPos(editor, "Two");
    expect(revealPosition).toHaveBeenCalledWith(pos);
    expect(selectionAtReveal).not.toBe(pos + 1);
    await waitFor(() => expect(editor.state.selection.from).toBe(pos + 1));
  });

  it("updates the current heading on scroll", async () => {
    render(<Harness editor={makeEditor(CONTENT)} />);
    await screen.findByRole("toolbar", { name: "Outline rail" });
    expect(screen.getByRole("button", { name: "One" })).toHaveAttribute("aria-current", "location");

    headingTops.Two = 0;
    fireEvent.scroll(screen.getByTestId("outline-scroll"));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Two" })).toHaveAttribute(
        "aria-current",
        "location"
      );
    });
  });

  it("measures once after a burst of document-changing transactions, not per keystroke", async () => {
    const editor = makeEditor(CONTENT);
    render(<Harness editor={editor} />);
    await screen.findByRole("toolbar", { name: "Outline rail" });
    const nodeDom = vi.spyOn(editor.view, "nodeDOM");
    nodeDom.mockClear();

    vi.useFakeTimers();
    try {
      act(() => {
        editor.view.dispatch(editor.state.tr.insertText("a", 1));
        editor.view.dispatch(editor.state.tr.insertText("b", 2));
      });

      expect(nodeDom).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(199);
      });
      expect(nodeDom).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(nodeDom).toHaveBeenCalledTimes(items.length);
    } finally {
      vi.useRealTimers();
    }
  });
});
