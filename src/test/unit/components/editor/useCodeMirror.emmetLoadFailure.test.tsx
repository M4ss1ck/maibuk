import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { useCodeMirror, type CodeMirrorHandle } from "@/components/editor/useCodeMirror";

vi.mock("@emmetio/codemirror6-plugin", () => {
  throw new Error("chunk failed to load");
});
vi.mock("@/components/editor/html-schema-validator", () => ({
  createHtmlLinter: vi.fn(() => []),
}));

function EditorHost({ onHandle }: { onHandle: (handle: CodeMirrorHandle) => void }) {
  const { containerRef, handle } = useCodeMirror({
    initialContent: "<p>hello</p>",
    onChange: () => {},
    onFocus: () => {},
    onBlur: () => {},
    lint: false,
  });
  useEffect(() => {
    if (handle) onHandle(handle);
  }, [handle, onHandle]);
  return <div ref={containerRef} />;
}

describe("useCodeMirror Emmet load failure", () => {
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    errorSpy.mockRestore();
  });

  it("reports the failure via console.error and still yields a usable editor", async () => {
    const holder: { handle?: CodeMirrorHandle } = {};
    render(
      <EditorHost
        onHandle={(handle) => {
          holder.handle = handle;
        }}
      />
    );
    await waitFor(() => expect(holder.handle).toBeDefined());
    const handle = holder.handle!;

    await waitFor(() => expect(errorSpy).toHaveBeenCalledOnce());
    expect(String(errorSpy.mock.calls[0][0])).toContain("Emmet");
    expect(errorSpy.mock.calls[0][1]).toBeInstanceOf(Error);

    expect(handle.getContent()).toBe("<p>hello</p>");
    handle.setContent("<p>edited</p>");
    expect(handle.getContent()).toBe("<p>edited</p>");
  });
});
