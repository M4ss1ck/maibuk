import { describe, expect, it, vi } from "vitest";
import { createRichTextExtensions } from "@/components/editor/extensions/createRichTextExtensions";

describe("createRichTextExtensions", () => {
  it("returns the canonical rich-text schema with unique extension names", () => {
    const extensions = createRichTextExtensions({
      onMarkdownPaste: vi.fn(),
      footnoteStartIndex: 1,
      spellCheck: { enabled: true, language: "en" },
    });
    const names = extensions.map((extension) => extension.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "starterKit",
        "italic",
        "highlight",
        "typography",
        "table",
        "image",
        "link",
        "pasteHandler",
        "copyHandler",
        "symbolAutocomplete",
        "footnote",
        "spellCheck",
        "dictation",
      ])
    );
    expect(new Set(names).size).toBe(names.length);
  });

  it("omits the spell-check extension when no spell-check options are given", () => {
    const names = createRichTextExtensions().map((extension) => extension.name);
    expect(names).not.toContain("spellCheck");
  });

  it("leaves the StarterKit drop cursor enabled by default", () => {
    const starterKit = createRichTextExtensions().find(
      (extension) => extension.name === "starterKit"
    );
    expect(starterKit?.options.dropcursor).toEqual({});
  });

  it("disables the StarterKit drop cursor when requested", () => {
    const starterKit = createRichTextExtensions({ dropcursor: false }).find(
      (extension) => extension.name === "starterKit"
    );
    expect(starterKit?.options.dropcursor).toBe(false);
  });

  it("configures the paste handler with the provided markdown callback", () => {
    const onMarkdownPaste = vi.fn();
    const extensions = createRichTextExtensions({ onMarkdownPaste });
    const pasteHandler = extensions.find((extension) => extension.name === "pasteHandler");
    expect(pasteHandler?.options.onMarkdownPaste).toBe(onMarkdownPaste);
  });

  it("omits autoclose by default", () => {
    const names = createRichTextExtensions().map((extension) => extension.name);
    expect(names).not.toContain("autoClose");
    expect(names).toContain("writingQuotes");
  });

  it("includes autoclose only when enabled", () => {
    const names = createRichTextExtensions({ autoClose: true }).map((extension) => extension.name);
    expect(names).toContain("autoClose");
    expect(names).not.toContain("writingQuotes");
  });

  it("gives the quote extension the writing language getter", () => {
    const writingLanguage = () => "fr";
    const configured = createRichTextExtensions({ writingLanguage }).find(
      (extension) => extension.name === "writingQuotes"
    );
    const autoClose = createRichTextExtensions({ autoClose: true, writingLanguage }).find(
      (extension) => extension.name === "autoClose"
    );

    expect(configured?.options.getLanguage).toBe(writingLanguage);
    expect(autoClose?.options.getLanguage).toBe(writingLanguage);
  });

  it.each([false, true])(
    "leaves double quotes to the quote extension when autoclose is %s",
    (autoClose) => {
      const typography = createRichTextExtensions({ autoClose }).find(
        (extension) => extension.name === "typography"
      );

      expect(typography?.options.openDoubleQuote).toBe(false);
      expect(typography?.options.closeDoubleQuote).toBe(false);
    }
  );

  it("includes Opening Marks only when given a language getter", () => {
    const without = createRichTextExtensions().map((extension) => extension.name);
    const getLanguage = () => "es";
    const configured = createRichTextExtensions({ openingMarksLanguage: getLanguage }).find(
      (extension) => extension.name === "openingMarks"
    );

    expect(without).not.toContain("openingMarks");
    expect(configured?.options.getLanguage).toBe(getLanguage);
  });
});
