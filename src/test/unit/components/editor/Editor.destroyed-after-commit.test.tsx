import { useLayoutEffect } from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { QuickNoteEditor } from "@/components/book/QuickNoteEditor";
import { Editor } from "@/components/editor/Editor";
import { useSettingsStore } from "@/features/settings/store";

const race = vi.hoisted(() => ({ timerFired: false }));

vi.mock("@tiptap/react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tiptap/react")>();
  return {
    ...actual,
    useEditor: (...args: Parameters<typeof actual.useEditor>) => {
      const editor = actual.useEditor(...args);
      useLayoutEffect(() => {
        if (!editor || race.timerFired) return;
        race.timerFired = true;
        editor.destroy();
      }, [editor]);
      return editor;
    },
  };
});

beforeEach(() => {
  race.timerFired = false;
  useSettingsStore.setState({ spellCheckEnabled: false });
});

it("mounts a working Editor when the first one is destroyed between commit and effects", async () => {
  const onWordCountChange = vi.fn();
  const onStatsChange = vi.fn();
  const onEditorReady = vi.fn((editor: { isDestroyed: boolean } | null) => {
    expect(editor?.isDestroyed ?? false).toBe(false);
  });
  render(
    <MemoryRouter>
      <Editor
        content="<p>Still here</p>"
        onUpdate={vi.fn()}
        onWordCountChange={onWordCountChange}
        onStatsChange={onStatsChange}
        onEditorReady={onEditorReady}
        pluginEntity={{ kind: "note", id: "n1" }}
        ariaLabel="Text"
      />
    </MemoryRouter>
  );

  expect(await screen.findByRole("textbox", { name: "Text" })).toHaveTextContent("Still here");
  expect(race.timerFired).toBe(true);
  expect(onWordCountChange).toHaveBeenLastCalledWith(2);
  await waitFor(() =>
    expect(onStatsChange).toHaveBeenLastCalledWith(expect.objectContaining({ words: 2 }))
  );
});

it("mounts a working Quick Note editor when the first one is destroyed between commit and effects", async () => {
  render(
    <MemoryRouter>
      <QuickNoteEditor onChange={vi.fn()} />
    </MemoryRouter>
  );

  expect(await screen.findByRole("textbox")).toBeVisible();
  expect(race.timerFired).toBe(true);
});
