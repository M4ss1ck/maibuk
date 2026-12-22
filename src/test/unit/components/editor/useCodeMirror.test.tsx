// biome-ignore-all lint/correctness/noComponentHookFactories: each test declares the component it renders, once.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { EditorView } from "@codemirror/view";
import { render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { useCodeMirror, type CodeMirrorHandle } from "@/components/editor/useCodeMirror";

const createHtmlLinter = vi.hoisted(() => vi.fn(() => []));
vi.mock("@/components/editor/html-schema-validator", () => ({ createHtmlLinter }));

const abbreviationTracker = vi.hoisted(() =>
  vi.fn((): import("@codemirror/state").Extension[] => [])
);
vi.mock("@emmetio/codemirror6-plugin", () => ({ abbreviationTracker }));

function Host({ lint, onReady }: { lint?: boolean; onReady: () => void }) {
  const { containerRef, handle } = useCodeMirror({
    initialContent: "<script>1</script>",
    onChange: () => {},
    onFocus: () => {},
    onBlur: () => {},
    lint,
  });
  if (handle) onReady();
  return <div ref={containerRef} />;
}

describe("useCodeMirror lint option", () => {
  it("runs the Chapter schema linter by default", async () => {
    createHtmlLinter.mockClear();
    const onReady = vi.fn();
    render(<Host onReady={onReady} />);
    await waitFor(() => expect(onReady).toHaveBeenCalled());
    expect(createHtmlLinter).toHaveBeenCalledOnce();
  });

  it("skips the linter when lint is false", async () => {
    createHtmlLinter.mockClear();
    const onReady = vi.fn();
    render(<Host lint={false} onReady={onReady} />);
    await waitFor(() => expect(onReady).toHaveBeenCalled());
    expect(createHtmlLinter).not.toHaveBeenCalled();
  });
});

describe("useCodeMirror keys option", () => {
  it("runs an owned key from the focused editor, before its default keymap", async () => {
    const run = vi.fn();
    function KeyHost() {
      const { containerRef } = useCodeMirror({
        initialContent: "<p>x</p>",
        onChange: () => {},
        onFocus: () => {},
        onBlur: () => {},
        lint: false,
        keys: [{ key: "Mod-Enter", run }],
      });
      return <div ref={containerRef} />;
    }
    const { container } = render(<KeyHost />);
    const content = await waitFor(() => {
      const element = container.querySelector<HTMLElement>(".cm-content");
      if (!element) throw new Error("no editor yet");
      return element;
    });
    content.focus();
    await userEvent.keyboard("{Control>}{Enter}{/Control}");
    expect(run).toHaveBeenCalledOnce();
    expect(content.textContent).toBe("<p>x</p>");
  });
});

type LockedRange = { from: number; to: number; label: string };

type EditorHostProps = {
  initialContent?: string;
  language?: "html" | "css" | "javascript";
  lockedRanges?: (doc: string) => readonly LockedRange[];
};

function EditorHost({
  initialContent = "<script>1</script>",
  language,
  lockedRanges,
  onHandle,
}: EditorHostProps & { onHandle: (handle: CodeMirrorHandle) => void }) {
  const { containerRef, handle } = useCodeMirror({
    initialContent,
    onChange: () => {},
    onFocus: () => {},
    onBlur: () => {},
    lint: false,
    language,
    lockedRanges,
  });
  useEffect(() => {
    if (handle) onHandle(handle);
  }, [handle, onHandle]);
  return <div ref={containerRef} />;
}

async function mountEditor(props: EditorHostProps) {
  const holder: { handle?: CodeMirrorHandle } = {};
  const result = render(
    <EditorHost
      {...props}
      onHandle={(handle) => {
        holder.handle = handle;
      }}
    />
  );
  await waitFor(() => expect(holder.handle).toBeDefined());
  return { ...result, handle: holder.handle! };
}

describe("useCodeMirror Emmet option", () => {
  beforeEach(() => {
    abbreviationTracker.mockClear();
  });

  it("loads Emmet in html mode and registers its extension", async () => {
    const onUpdate = vi.fn();
    abbreviationTracker.mockImplementationOnce(() => [EditorView.updateListener.of(onUpdate)]);
    const { handle } = await mountEditor({ initialContent: "<p>x</p>" });
    expect(abbreviationTracker).toHaveBeenCalledOnce();
    handle.setContent("<p>y</p>");
    expect(onUpdate).toHaveBeenCalled();
  });

  it("loads Emmet in css mode", async () => {
    await mountEditor({ initialContent: "a{color:red}", language: "css" });
    expect(abbreviationTracker).toHaveBeenCalledOnce();
  });

  it("does not load Emmet in javascript mode", async () => {
    await mountEditor({ initialContent: "const a=1", language: "javascript" });
    expect(abbreviationTracker).not.toHaveBeenCalled();
  });
});

describe("useCodeMirror language option", () => {
  it("prettifies CSS with the css parser", async () => {
    const { handle } = await mountEditor({ initialContent: "a{color:red}", language: "css" });
    await handle.prettify();
    expect(handle.getContent()).toBe("a {\n  color: red;\n}\n");
  });

  it("prettifies JavaScript with the babel parser", async () => {
    const { handle } = await mountEditor({ initialContent: "const a=1", language: "javascript" });
    await handle.prettify();
    expect(handle.getContent()).toBe("const a = 1;\n");
  });

  it("prettifies a <style> body with the default html parser", async () => {
    const { handle } = await mountEditor({ initialContent: "<style>a{color:red}</style>" });
    await handle.prettify();
    expect(handle.getContent()).toContain("color: red;");
  });
});

describe("useCodeMirror lockedRanges option", () => {
  const doc = "<style>X</style>";
  const cssLock = (text: string): readonly LockedRange[] => {
    const from = text.indexOf("X");
    return from < 0 ? [] : [{ from, to: from + 1, label: "CSS" }];
  };

  it("renders the locked range label", async () => {
    const { container } = await mountEditor({ initialContent: doc, lockedRanges: cssLock });
    await waitFor(() =>
      expect(container.querySelector(".cm-locked-part")).toHaveTextContent("CSS")
    );
  });

  it("renders a widget for an empty locked range", async () => {
    const { container } = await mountEditor({
      initialContent: doc,
      lockedRanges: () => [{ from: 7, to: 7, label: "EMPTY" }],
    });
    await waitFor(() =>
      expect(container.querySelector(".cm-locked-part")).toHaveTextContent("EMPTY")
    );
  });

  it("ignores typing inside and at either boundary of a locked range", async () => {
    const { handle } = await mountEditor({ initialContent: doc, lockedRanges: cssLock });
    for (const pos of [7, 8]) {
      handle.highlightRange(pos, pos);
      await userEvent.keyboard("z");
      expect(handle.getContent()).toBe(doc);
    }
  });

  it("allows typing outside a locked range", async () => {
    const { handle } = await mountEditor({ initialContent: doc, lockedRanges: cssLock });
    handle.highlightRange(doc.length, doc.length);
    await userEvent.keyboard("z");
    expect(handle.getContent()).toBe(`${doc}z`);
  });

  it("setContent still replaces the whole document", async () => {
    const { handle } = await mountEditor({ initialContent: doc, lockedRanges: cssLock });
    handle.setContent("<p>new</p>");
    expect(handle.getContent()).toBe("<p>new</p>");
  });
});
