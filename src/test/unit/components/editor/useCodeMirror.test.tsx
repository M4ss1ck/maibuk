import { describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useCodeMirror } from "@/components/editor/useCodeMirror";

const createHtmlLinter = vi.hoisted(() => vi.fn(() => []));
vi.mock("@/components/editor/html-schema-validator", () => ({ createHtmlLinter }));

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
