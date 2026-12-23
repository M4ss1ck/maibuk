import { createRef } from "react";
import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import userEvent from "@testing-library/user-event";
import { Wikilink } from "@/components/editor/extensions/Wikilink";
import {
  createWikilinkRenderer,
  WikilinkList,
  type WikilinkListHandle,
} from "@/components/editor/WikilinkSuggestion";
import type { WikilinkCandidate } from "@/features/links/wikilink-targets";

vi.mock("@/i18n", () => ({
  default: {
    t: (key: string, options?: { title?: string }) =>
      options?.title ? `${key}:${options.title}` : key,
  },
}));

const scrollIntoView = vi.fn();
Element.prototype.scrollIntoView = scrollIntoView;

const ITEMS: WikilinkCandidate[] = [
  { kind: "note", id: "n1", label: "Keeper's Log" },
  { kind: "book", id: "b1", label: "The Lighthouse Keeper" },
];

describe("WikilinkList", () => {
  it("is a named listbox whose active option is aria-selected", async () => {
    const ref = createRef<WikilinkListHandle>();
    render(<WikilinkList ref={ref} items={ITEMS} command={vi.fn()} />);

    const listbox = screen.getByRole("listbox", { name: "editor.linkSuggestions" });
    expect(listbox).toBeInTheDocument();
    const options = screen.getAllByRole("option");
    expect(options[0]).toHaveTextContent("Keeper's Log");
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    expect(options[1]).toHaveAttribute("aria-selected", "false");
  });

  it("moves the active option with the arrow keys forwarded from the editor", () => {
    const ref = createRef<WikilinkListHandle>();
    render(<WikilinkList ref={ref} items={ITEMS} command={vi.fn()} />);

    act(() => {
      ref.current?.onKeyDown({ event: new KeyboardEvent("keydown", { key: "ArrowDown" }) });
    });
    expect(screen.getAllByRole("option")[1]).toHaveAttribute("aria-selected", "true");

    act(() => {
      ref.current?.onKeyDown({ event: new KeyboardEvent("keydown", { key: "ArrowUp" }) });
    });
    expect(screen.getAllByRole("option")[0]).toHaveAttribute("aria-selected", "true");
  });

  it("scrolls the active option into view as the arrows move it", () => {
    const ref = createRef<WikilinkListHandle>();
    const many: WikilinkCandidate[] = Array.from({ length: 9 }, (_, n) => ({
      kind: "note",
      id: `n${n}`,
      label: `Buoy ${n}`,
    }));
    render(<WikilinkList ref={ref} items={many} command={vi.fn()} />);
    scrollIntoView.mockClear();

    act(() => {
      ref.current?.onKeyDown({ event: new KeyboardEvent("keydown", { key: "ArrowUp" }) });
    });

    const last = screen.getByRole("option", { name: /Buoy 8/ });
    expect(last).toHaveAttribute("aria-selected", "true");
    expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest" });
    expect(scrollIntoView.mock.contexts.at(-1)).toBe(last);
  });

  it("offers creating a note from the typed label", () => {
    render(<WikilinkList items={[{ kind: "createNote", label: "New Idea" }]} command={vi.fn()} />);

    expect(
      screen.getByRole("option", { name: /editor.createNoteFromWikilink:New Idea/ })
    ).toBeInTheDocument();
  });
});

describe("createWikilinkRenderer()", () => {
  it("never says there are no matches while the matches load", async () => {
    const user = userEvent.setup();
    const editor = new Editor({
      extensions: [
        StarterKit,
        Wikilink.configure({
          suggestion: {
            items: () => ITEMS,
            onCreateNote: vi.fn(),
            render: createWikilinkRenderer(),
          },
        }),
      ],
    });
    render(<EditorContent editor={editor} />);
    const seen: string[] = [];
    const observer = new MutationObserver(() => seen.push(document.body.textContent ?? ""));
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });

    await user.click(screen.getByRole("textbox"));
    await user.keyboard("[[[[ke");
    expect(await screen.findAllByRole("option")).toHaveLength(2);
    observer.disconnect();
    editor.destroy();

    expect(seen.some((text) => text.includes("Keeper's Log"))).toBe(true);
    expect(seen.filter((text) => text.includes("editor.noMatches"))).toEqual([]);
  });
});
