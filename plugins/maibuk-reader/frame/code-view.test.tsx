/** @jsxImportSource preact */

import { within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentChild } from "preact";
import { render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ChromeLabels } from "./app";
import { CodeView, codeText } from "./code-view";
import type { CodeViewSource } from "./types";

const labels = {
  codeView: "Code view",
  codeViewClose: "Close Code view",
  codeViewReadOnly: "Read-only",
  codeViewVersion: "Version",
  codeViewFile: "As in file",
  codeViewShown: "As displayed",
  codeViewCopy: "Copy",
  codeViewSource: "Source",
  codeViewMarkup: "Markup",
  codeViewStyles: "Styles",
  codeViewFileCaption: "Exactly as the file has it. Nothing here can be changed.",
  codeViewShownCaption:
    "What Reader draws after cleaning the section: scripts removed, styles scoped to the page.",
  codeViewFileLabel: "{{source}}, as in file",
  codeViewShownLabel: "{{source}}, as displayed",
  codeViewUnavailable: "This section's source could not be read.",
} as unknown as ChromeLabels;

const SOURCE: CodeViewSource = {
  markupPath: "chapter1.xhtml",
  stylesPath: "style.css",
  markupFile: "<p>Markup file</p>",
  markupShown: "<p>Markup shown</p>",
  stylesFile: "p { color: red; }",
  stylesShown: "p { color: blue; }",
};

const containers: HTMLElement[] = [];

async function mount(node: ComponentChild): Promise<void> {
  const container = document.createElement("div");
  document.body.append(container);
  containers.push(container);
  await act(() => {
    render(node, container);
  });
}

afterEach(async () => {
  await act(() => {
    for (const container of containers.splice(0)) render(null, container);
  });
  document.body.innerHTML = "";
});

describe("CodeView", () => {
  it("shows the unavailable state instead of any source or copy action, and Escape still closes it", async () => {
    const onClose = vi.fn();
    const onCopy = vi.fn();
    await mount(
      <CodeView
        open
        state={{ kind: "unavailable" }}
        labels={labels}
        onCopy={onCopy}
        onClose={onClose}
      />
    );

    const dialog = within(document.body).getByRole("dialog", { name: "Code view" });
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "This section's source could not be read."
    );
    expect(within(dialog).queryByRole("button", { name: "Copy" })).toBeNull();
    expect(within(dialog).queryByRole("textbox")).toBeNull();
    expect(dialog.textContent).not.toContain("Markup file");
    expect(dialog.textContent).not.toContain("chapter1.xhtml");

    const user = userEvent.setup({ delay: null });
    await act(async () => {
      await user.keyboard("{Escape}");
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    await act(async () => {
      await user.click(within(dialog).getByRole("button", { name: "Close Code view" }));
    });
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onCopy).not.toHaveBeenCalled();
  });

  it("shows the source when the state carries one", async () => {
    await mount(
      <CodeView
        open
        state={{ kind: "source", source: SOURCE }}
        labels={labels}
        onCopy={() => {}}
        onClose={() => {}}
      />
    );

    const dialog = within(document.body).getByRole("dialog", { name: "Code view" });
    expect(within(dialog).queryByRole("alert")).toBeNull();
    expect(within(dialog).getByText("chapter1.xhtml")).toBeTruthy();
    expect(within(dialog).getByRole("textbox").textContent).toContain("Markup file");
    expect(within(dialog).getByRole("button", { name: "Copy" })).toBeTruthy();
  });

  it("codeText serves nothing for unavailable or unloaded states", () => {
    expect(codeText({ kind: "unavailable" }, "file", "markup")).toBe("");
    expect(codeText(null, "file", "markup")).toBe("");
    expect(codeText({ kind: "source", source: SOURCE }, "shown", "styles")).toBe(
      "p { color: blue; }"
    );
  });
});
