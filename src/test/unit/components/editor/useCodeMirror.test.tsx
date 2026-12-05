import { describe, expect, it, vi } from "vitest";
import { render, waitFor } from "@testing-library/react";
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
