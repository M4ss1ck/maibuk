// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEditSession } from "@/features/edit-session/useEditSession";

describe("useEditSession hasUnsavedChanges", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("is false initially, true while typing is unsaved, and false once the save lands", async () => {
    const save = vi.fn(async (content: string) => content);
    const { result } = renderHook(() =>
      useEditSession<string>({
        sessionKey: "chapter-1",
        content: "<p>Stored</p>",
        save: async (next) => save(next),
      })
    );

    expect(result.current.hasUnsavedChanges).toBe(false);

    act(() => {
      result.current.sessionRef.current?.update("<p>Typed</p>");
    });
    expect(result.current.hasUnsavedChanges).toBe(true);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000);
    });
    expect(save).toHaveBeenCalledWith("<p>Typed</p>");
    expect(result.current.hasUnsavedChanges).toBe(false);
  });
});
