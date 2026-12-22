// biome-ignore-all lint/correctness/noComponentHookFactories: each test declares the component it renders, once.
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RemoteRootRenderer } from "@remote-dom/react/host";
import { createElement, useState, type ComponentType, type ReactNode, type Ref } from "react";
import { createRoot, type Root } from "react-dom/client";
import { RouterProvider } from "react-aria-components";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import "@/i18n";
import { registerPluginContributions } from "@/features/plugins/contributions";
import {
  resetPluginContributionsForTests,
  type PluginTarget,
} from "@/features/plugins/contributions-registry";
import { readFocusedPluginItem, setFocusedPluginItem } from "@/features/plugins/plugin-items";
import { createPluginRemoteUi } from "@/features/plugins/remote-ui/receiver";
import type { PluginUiViolation } from "@/features/plugins/remote-ui/validate";
import { readPluginManifest } from "@/features/plugins/runtime";
import { useDataTableViewStore } from "@/features/data-table";
import { ui, type PluginUiElementProps } from "@/plugin-sdk/ui";
import { PluginUiMutationObserver } from "@/plugin-sdk/ui-observer";
import { PLUGIN_UI_LIMITS } from "@/plugin-sdk/ui-table";
import type { PluginUiDataTableRow } from "@/plugin-sdk/ui.generated";
import { renderRemoteUi, type RemoteUiHarness } from "@/test/support/plugin-remote-ui";
import { pluginFolder } from "@/test/support/plugin-fixtures";
import { mockVirtualizer } from "@/test/support/virtualizer-layout";

const { mockOpenExternal, mockSaveCsvFile } = vi.hoisted(() => ({
  mockOpenExternal: vi.fn(),
  mockSaveCsvFile: vi.fn(),
}));
vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  openExternal: mockOpenExternal,
}));
vi.mock("@/features/data-table/save-csv-file", () => ({ saveCsvFile: mockSaveCsvFile }));

let harness: RemoteUiHarness | null = null;
const pluginCleanups: Array<() => void> = [];

afterEach(() => {
  harness?.cleanup();
  harness = null;
  while (pluginCleanups.length > 0) pluginCleanups.pop()?.();
  resetPluginContributionsForTests();
  setFocusedPluginItem(null);
});

function renderRemoteUiWithPluginId(pluginId: string): RemoteUiHarness {
  const violations: PluginUiViolation[] = [];
  const ui = createPluginRemoteUi({
    onViolation: (violation) => violations.push(violation),
    pluginId,
  });
  const container = document.createElement("div");
  const observer = new PluginUiMutationObserver(ui.connection);
  observer.observe(container);
  let root: Root | null = createRoot(container);
  const host = <RemoteRootRenderer receiver={ui.receiver} components={ui.components} />;
  render(host);

  return {
    ui,
    violations,
    async mount(node: ReactNode) {
      await act(async () => {
        root?.render(node);
      });
    },
    stopWorker() {
      act(() => {
        root?.unmount();
      });
      root = null;
      observer.disconnect();
    },
    cleanup() {
      act(() => {
        root?.unmount();
      });
      root = null;
      observer.disconnect();
      ui.dispose();
    },
  };
}

describe("the Remote UI renderer", () => {
  describe("structure", () => {
    it("renders a layout view with its children @ui:maibuk-view", async () => {
      harness = renderRemoteUi();
      await harness.mount(
        <ui.View direction="row" gap="sm">
          <ui.Text>One</ui.Text>
          <ui.Text>Two</ui.Text>
        </ui.View>
      );
      expect(screen.getByText("One")).toBeInTheDocument();
      expect(screen.getByText("Two")).toBeInTheDocument();
    });

    it("keeps a view at its content size without grow, and grows it with grow", async () => {
      harness = renderRemoteUi();
      await harness.mount(
        <ui.View>
          <ui.Text>Plain</ui.Text>
        </ui.View>
      );
      const plain = screen.getByText("Plain").parentElement as HTMLElement;
      expect(plain.classList.contains("flex-1")).toBe(false);

      await harness.mount(
        <ui.View grow>
          <ui.Text>Growing</ui.Text>
        </ui.View>
      );
      const growing = screen.getByText("Growing").parentElement as HTMLElement;
      expect(growing.classList.contains("flex-1")).toBe(true);
      expect(growing.classList.contains("min-h-0")).toBe(true);
      expect(growing.classList.contains("min-w-0")).toBe(true);
    });

    it("renders a heading at its level @ui:maibuk-heading", async () => {
      harness = renderRemoteUi();
      await harness.mount(<ui.Heading level={3}>Report</ui.Heading>);
      expect(screen.getByRole("heading", { name: "Report", level: 3 })).toBeInTheDocument();
    });

    it("renders text @ui:maibuk-text", async () => {
      harness = renderRemoteUi();
      await harness.mount(<ui.Text tone="muted">Body</ui.Text>);
      expect(screen.getByText("Body")).toBeInTheDocument();
    });

    it("renders a separator @ui:maibuk-separator", async () => {
      harness = renderRemoteUi();
      await harness.mount(<ui.Separator orientation="horizontal" />);
      expect(screen.getByRole("separator")).toBeInTheDocument();
    });

    it("renders a named icon @ui:maibuk-icon", async () => {
      harness = renderRemoteUi();
      await harness.mount(<ui.Icon name="book" label="A book" />);
      expect(screen.getByRole("img", { name: "A book" })).toBeInTheDocument();
    });

    it("renders an image from a data URL @ui:maibuk-image", async () => {
      harness = renderRemoteUi();
      await harness.mount(<ui.Image src="data:image/gif;base64,R0lGOD" alt="Cover" />);
      expect(screen.getByRole("img", { name: "Cover" })).toBeInTheDocument();
    });

    it("renders a list and its items @ui:maibuk-list @ui:maibuk-list-item", async () => {
      harness = renderRemoteUi();
      await harness.mount(
        <ui.List marker="bullet">
          <ui.ListItem>Alpha</ui.ListItem>
          <ui.ListItem>Beta</ui.ListItem>
        </ui.List>
      );
      const list = screen.getByRole("list");
      expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    });

    it("renders inline code and a code block @ui:maibuk-code", async () => {
      harness = renderRemoteUi();
      await harness.mount(
        <>
          <ui.Code>inline</ui.Code>
          <ui.Code block>const x = 1;</ui.Code>
        </>
      );
      expect(screen.getByText("inline").tagName).toBe("CODE");
      expect(screen.getByText("const x = 1;").tagName).toBe("CODE");
    });

    it("renders strong emphasis, inline code and a link inside text @ui:maibuk-strong @ui:maibuk-emphasis", async () => {
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Text>
          Read <ui.Strong>this now</ui.Strong> and <ui.Emphasis>that note</ui.Emphasis> with{" "}
          <ui.Code>npm test</ui.Code> in <ui.Link href="https://example.com">the docs</ui.Link>.
        </ui.Text>
      );
      const strong = screen.getByText("this now");
      const emphasis = screen.getByText("that note");
      const code = screen.getByText("npm test");
      const link = screen.getByRole("link", { name: "the docs" });
      const paragraph = strong.closest("p");

      expect(strong.tagName).toBe("STRONG");
      expect(emphasis.tagName).toBe("EM");
      expect(code.tagName).toBe("CODE");
      expect(code.closest("pre")).toBeNull();
      expect(paragraph).not.toBeNull();
      expect(paragraph?.textContent).toBe("Read this now and that note with npm test in the docs.");
      expect(emphasis.closest("p")).toBe(paragraph);
      expect(code.closest("p")).toBe(paragraph);
      expect(link.closest("p")).toBe(paragraph);
    });
  });

  describe("forms", () => {
    it("keeps the field host-owned while typing and echoes without rollback @ui-kbd:maibuk-text-field", async () => {
      const seen: string[] = [];
      harness = renderRemoteUi();
      function Plugin() {
        const [value, setValue] = useState("");
        return (
          <ui.TextField
            label="Title"
            value={value}
            onInput={(event) => {
              seen.push(event.detail);
              setValue(event.detail);
            }}
          />
        );
      }
      await harness.mount(<Plugin />);
      const field = screen.getByRole("textbox", { name: "Title" });
      await userEvent.type(field, "abc");
      expect(field).toHaveValue("abc");
      expect(seen).toEqual(["a", "ab", "abc"]);
    });

    it("fires onChange only when the value is committed @ui:maibuk-text-field", async () => {
      const committed: string[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.TextField
          label="Title"
          value="start"
          onChange={(event) => committed.push(event.detail)}
        />
      );
      const field = screen.getByRole("textbox", { name: "Title" });
      await userEvent.type(field, "!");
      expect(committed).toEqual([]);
      await userEvent.keyboard("{Enter}");
      expect(committed).toEqual(["start!"]);
    });

    it("does not commit on the Enter that ends an IME composition, including Safari keyCode 229 @ui-kbd:maibuk-text-field", async () => {
      const committed: string[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.TextField
          label="Title"
          value="start"
          onChange={(event) => committed.push(event.detail)}
        />
      );
      const field = screen.getByRole("textbox", { name: "Title" });
      await userEvent.type(field, "!");

      fireEvent.keyDown(field, { key: "Enter", isComposing: true });
      fireEvent.keyDown(field, { key: "Enter", keyCode: 229 });
      expect(committed).toEqual([]);
      expect(field).toHaveValue("start!");

      await userEvent.keyboard("{Enter}");
      expect(committed).toEqual(["start!"]);
    });

    it("applies a programmatic reset and ignores a stale echo @ui:maibuk-text-field", async () => {
      harness = renderRemoteUi();
      const view = { set: (_: string) => {} };
      function Plugin() {
        const [value, setValue] = useState("old");
        view.set = setValue;
        return <ui.TextField label="Title" value={value} />;
      }
      await harness.mount(<Plugin />);
      const field = screen.getByRole("textbox", { name: "Title" });
      expect(field).toHaveValue("old");
      await act(async () => {
        view.set("new");
      });
      expect(field).toHaveValue("new");
    });

    it("types a multiline value @ui-kbd:maibuk-text-area", async () => {
      const seen: string[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.TextArea label="Notes" onInput={(event) => seen.push(event.detail)} />
      );
      await userEvent.type(screen.getByRole("textbox", { name: "Notes" }), "hi");
      expect(seen.at(-1)).toBe("hi");
    });

    it("keeps multibyte composition input @ui:maibuk-text-field", async () => {
      const seen: string[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.TextField label="Kana" onInput={(event) => seen.push(event.detail)} />
      );
      const field = screen.getByRole("textbox", { name: "Kana" });
      await userEvent.type(field, "にほん");
      expect(field).toHaveValue("にほん");
      expect(seen.at(-1)).toBe("にほん");
    });

    it("reports a number while stepping @ui-kbd:maibuk-number-field", async () => {
      const seen: number[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.NumberField label="Count" value={1} onInput={(event) => seen.push(event.detail)} />
      );
      const field = screen.getByRole("textbox", { name: "Count" });
      await userEvent.type(field, "2");
      await act(async () => {});
      expect(seen.at(-1)).toBe(12);
    });

    it("never reports 0 or NaN for an empty or partial number @ui:maibuk-number-field", async () => {
      const seen: number[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.NumberField
          label="Count"
          value={5}
          onInput={(event) => seen.push(event.detail)}
          onChange={(event) => seen.push(event.detail)}
        />
      );
      const field = screen.getByRole("textbox", { name: "Count" });
      await userEvent.clear(field);
      await userEvent.type(field, "-");
      await userEvent.keyboard("{Enter}");
      expect(seen).toEqual([]);
      expect(seen.every((value) => Number.isFinite(value))).toBe(true);
    });

    it("reports the committed, clamped number on blur @ui-kbd:maibuk-number-field", async () => {
      const inputs: number[] = [];
      const commits: number[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.NumberField
          label="Count"
          value={50}
          minValue={10}
          maxValue={200}
          onInput={(event) => inputs.push(event.detail)}
          onChange={(event) => commits.push(event.detail)}
        />
      );
      const field = screen.getByRole("textbox", { name: "Count" });
      await userEvent.tab();
      expect(field).toHaveFocus();
      await userEvent.keyboard("{Control>}a{/Control}500");
      await userEvent.tab();

      expect(inputs.length).toBeGreaterThan(0);
      expect(commits.at(-1)).toBe(200);
    });

    it("keeps the typed text while typing and clamps only on commit @ui-kbd:maibuk-number-field", async () => {
      const commits: number[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.NumberField
          label="Count"
          value={50}
          minValue={10}
          maxValue={200}
          onInput={() => {}}
          onChange={(event) => commits.push(event.detail)}
        />
      );
      const field = screen.getByRole("textbox", { name: "Count" });
      await userEvent.tab();
      expect(field).toHaveFocus();
      await userEvent.keyboard("{Control>}a{/Control}120");
      expect(field).toHaveValue("120");
      await userEvent.tab();
      expect(commits.at(-1)).toBe(120);
      expect(field).toHaveValue("120");

      await userEvent.tab({ shift: true });
      expect(field).toHaveFocus();
      await userEvent.keyboard("{Control>}a{/Control}5");
      expect(field).toHaveValue("5");
      await userEvent.tab();
      expect(commits.at(-1)).toBe(10);
      expect(field).toHaveValue("10");
    });

    it("fires onChange with the parsed number on Enter @ui-kbd:maibuk-number-field", async () => {
      const commits: number[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.NumberField
          label="Count"
          value={50}
          onInput={() => {}}
          onChange={(event) => commits.push(event.detail)}
        />
      );
      const field = screen.getByRole("textbox", { name: "Count" });
      await userEvent.tab();
      expect(field).toHaveFocus();
      await userEvent.keyboard("{Control>}a{/Control}120{Enter}");

      expect(commits.at(-1)).toBe(120);
    });

    it("moves a slider value with the keyboard @ui-kbd:maibuk-slider", async () => {
      const seen: number[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Slider
          label="Strength"
          value={1.5}
          minValue={0.5}
          maxValue={5}
          step={0.1}
          onChange={(event) => seen.push(event.detail)}
        />
      );
      const slider = screen.getByRole("slider", { name: "Strength" });
      await userEvent.tab();
      expect(slider).toHaveFocus();
      await userEvent.keyboard("{ArrowRight}");
      expect(seen.at(-1)).toBeCloseTo(1.6);
    });

    it("links a text field's description and error @ui:maibuk-text-field", async () => {
      harness = renderRemoteUi();
      await harness.mount(
        <ui.TextField label="Title" description="Shown in the library" errorMessage="Required" />
      );
      const field = screen.getByRole("textbox", { name: "Title" });
      expect((field as HTMLInputElement).labels?.length ?? 0).toBeGreaterThan(0);
      expect(field).toHaveAccessibleDescription(/Shown in the library/);
      expect(field).toHaveAccessibleDescription(/Required/);
      expect(field).toHaveAttribute("aria-invalid", "true");
    });

    it("links a text area's description and error @ui:maibuk-text-area", async () => {
      harness = renderRemoteUi();
      await harness.mount(
        <ui.TextArea label="Notes" description="Markdown allowed" errorMessage="Too long" />
      );
      const field = screen.getByRole("textbox", { name: "Notes" });
      expect((field as HTMLInputElement).labels?.length ?? 0).toBeGreaterThan(0);
      expect(field).toHaveAccessibleDescription(/Markdown allowed/);
      expect(field).toHaveAccessibleDescription(/Too long/);
      expect(field).toHaveAttribute("aria-invalid", "true");
    });

    it("links a number field's description and error @ui:maibuk-number-field", async () => {
      harness = renderRemoteUi();
      await harness.mount(
        <ui.NumberField label="Count" description="At most ten" errorMessage="Too big" />
      );
      const field = screen.getByRole("textbox", { name: "Count" });
      expect((field as HTMLInputElement).labels?.length ?? 0).toBeGreaterThan(0);
      expect(field).toHaveAccessibleDescription(/At most ten/);
      expect(field).toHaveAccessibleDescription(/Too big/);
      expect(field).toHaveAttribute("aria-invalid", "true");
    });

    it("links a radio group's description and error @ui:maibuk-radio-group", async () => {
      harness = renderRemoteUi();
      await harness.mount(
        <ui.RadioGroup
          label="Scope"
          description="What to include"
          errorMessage="Choose one"
          options={[
            { value: "book", label: "Book" },
            { value: "library", label: "Library" },
          ]}
        />
      );
      const group = screen.getByRole("radiogroup", { name: "Scope" });
      expect(group).toHaveAccessibleDescription(/What to include/);
      expect(group).toHaveAccessibleDescription(/Choose one/);
      expect(group).toHaveAttribute("aria-invalid", "true");
    });

    it("links a select's description and error @ui:maibuk-select", async () => {
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Select
          label="Status"
          description="Where the book is"
          errorMessage="Pick one"
          options={[
            { value: "draft", label: "Draft" },
            { value: "done", label: "Done" },
          ]}
        />
      );
      const trigger = screen.getByRole("button", { name: "Status" });
      expect(trigger).toHaveAccessibleDescription(/Where the book is/);
      expect(trigger).toHaveAccessibleDescription(/Pick one/);
      expect(trigger).toHaveAttribute("aria-invalid", "true");
    });

    it("draws option swatches as decorative chips and names the option by its label @ui:maibuk-select", async () => {
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Select
          label="Palette"
          selectedKey="okabe-ito"
          options={[
            {
              value: "okabe-ito",
              label: "Okabe-Ito, 8 colors",
              swatches: ["#aa4b18", "#a929ff"],
            },
            { value: "vivid", label: "Vivid, 8 colors", swatches: ["#4e79a7"] },
          ]}
        />
      );
      const trigger = screen.getByRole("button", { name: /Palette/ });
      expect(trigger).toHaveTextContent("Okabe-Ito, 8 colors");
      const chips = trigger.querySelectorAll("[data-swatch]");
      expect(chips).toHaveLength(2);
      expect(chips[0].closest('[aria-hidden="true"]')).not.toBeNull();
      expect(chips[0]).toHaveStyle({ backgroundColor: "rgb(170, 75, 24)" });

      await userEvent.click(trigger);
      const option = await screen.findByRole("option", { name: "Vivid, 8 colors" });
      expect(option.querySelectorAll("[data-swatch]")).toHaveLength(1);
      expect(option.querySelector("[data-swatch]")?.closest('[aria-hidden="true"]')).not.toBeNull();
    });

    it("links a combobox's description and error @ui:maibuk-combobox", async () => {
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Combobox
          label="Genre"
          errorMessage="Pick one"
          options={[
            { value: "scifi", label: "Science fiction" },
            { value: "fantasy", label: "Fantasy" },
          ]}
        />
      );
      const field = screen.getByRole("combobox", { name: "Genre" });
      expect(field).toHaveAccessibleDescription(/Pick one/);
      expect(field).toHaveAttribute("aria-invalid", "true");
    });

    it("links a multi-select combobox's description and error @ui:maibuk-multi-select-combobox", async () => {
      harness = renderRemoteUi();
      await harness.mount(
        <ui.MultiSelectCombobox
          label="Tags"
          errorMessage="Pick one"
          options={[
            { value: "a", label: "Alpha" },
            { value: "b", label: "Beta" },
          ]}
        />
      );
      const field = screen.getByRole("combobox", { name: "Tags" });
      expect(field).toHaveAccessibleDescription(/Pick one/);
      expect(field).toHaveAttribute("aria-invalid", "true");
    });

    it("toggles the checkbox from its visible label @ui:maibuk-checkbox", async () => {
      const seen: boolean[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Checkbox
          label="Enabled"
          isSelected={false}
          onChange={(event) => seen.push(event.detail)}
        />
      );
      await userEvent.click(screen.getByText("Enabled"));
      expect(seen).toEqual([true]);
    });

    it("toggles the switch from its visible label @ui:maibuk-switch", async () => {
      const seen: boolean[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Switch label="Wrap" isSelected={false} onChange={(event) => seen.push(event.detail)} />
      );
      await userEvent.click(screen.getByText("Wrap"));
      expect(seen).toEqual([true]);
    });

    it("toggles a checkbox with the keyboard @ui-kbd:maibuk-checkbox", async () => {
      const seen: boolean[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Checkbox
          label="Enabled"
          isSelected={false}
          onChange={(event) => seen.push(event.detail)}
        />
      );
      await userEvent.tab();
      await userEvent.keyboard(" ");
      expect(seen).toEqual([true]);
    });

    it("toggles a switch with the keyboard @ui-kbd:maibuk-switch", async () => {
      const seen: boolean[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Switch label="Wrap" isSelected={false} onChange={(event) => seen.push(event.detail)} />
      );
      await userEvent.tab();
      await userEvent.keyboard(" ");
      expect(seen).toEqual([true]);
    });

    it("selects an option with the keyboard @ui-kbd:maibuk-select", async () => {
      const seen: string[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Select
          label="Status"
          selectedKey="draft"
          options={[
            { value: "draft", label: "Draft" },
            { value: "done", label: "Done" },
          ]}
          onChange={(event) => seen.push(event.detail)}
        />
      );
      await userEvent.tab();
      await userEvent.keyboard("{Enter}");
      await userEvent.keyboard("{ArrowDown}{Enter}");
      expect(seen).toEqual(["done"]);
    });

    it("keeps a disabled select inert to the keyboard @ui:maibuk-select", async () => {
      const seen: string[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Select
          label="Status"
          isDisabled
          selectedKey="draft"
          options={[
            { value: "draft", label: "Draft" },
            { value: "done", label: "Done" },
          ]}
          onChange={(event) => seen.push(event.detail)}
        />
      );
      await userEvent.tab();
      await userEvent.keyboard("{Enter}");
      await userEvent.keyboard("{ArrowDown}{Enter}");
      expect(seen).toEqual([]);
    });

    it("commits a combobox value with the keyboard @ui-kbd:maibuk-combobox", async () => {
      const seen: string[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Combobox
          label="Genre"
          options={[
            { value: "scifi", label: "Science fiction" },
            { value: "fantasy", label: "Fantasy" },
          ]}
          onChange={(event) => seen.push(event.detail)}
        />
      );
      const field = screen.getByRole("combobox", { name: "Genre" });
      await userEvent.click(field);
      await userEvent.keyboard("{ArrowDown}{Enter}");
      expect(seen).toEqual(["scifi"]);
    });

    it("selects several values with the keyboard @ui-kbd:maibuk-multi-select-combobox", async () => {
      const seen: string[][] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.MultiSelectCombobox
          label="Tags"
          allowsCustomValue
          options={[
            { value: "a", label: "Alpha" },
            { value: "b", label: "Beta" },
          ]}
          onChange={(event) => seen.push([...event.detail])}
        />
      );
      const field = screen.getByRole("combobox", { name: "Tags" });
      await userEvent.click(field);
      await userEvent.keyboard("Alpha{Enter}");
      expect(seen.at(-1)).toEqual(["a"]);
    });

    it("keeps a disabled combobox inert to the keyboard @ui:maibuk-combobox", async () => {
      const seen: string[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Combobox
          label="Genre"
          isDisabled
          options={[
            { value: "scifi", label: "Science fiction" },
            { value: "fantasy", label: "Fantasy" },
          ]}
          onChange={(event) => seen.push(event.detail)}
        />
      );
      await userEvent.tab();
      await userEvent.keyboard("{ArrowDown}{Enter}");
      expect(seen).toEqual([]);
    });

    it("keeps a disabled multi-select combobox inert to the keyboard @ui:maibuk-multi-select-combobox", async () => {
      const seen: string[][] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.MultiSelectCombobox
          label="Tags"
          isDisabled
          allowsCustomValue
          options={[
            { value: "a", label: "Alpha" },
            { value: "b", label: "Beta" },
          ]}
          onChange={(event) => seen.push([...event.detail])}
        />
      );
      await userEvent.tab();
      await userEvent.keyboard("Alpha{Enter}");
      expect(seen).toEqual([]);
    });

    it("moves a radio selection with the arrows @ui-kbd:maibuk-radio-group", async () => {
      const seen: string[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.RadioGroup
          label="Scope"
          selectedKey="book"
          options={[
            { value: "book", label: "Book" },
            { value: "library", label: "Library" },
          ]}
          onChange={(event) => seen.push(event.detail)}
        />
      );
      await userEvent.tab();
      await userEvent.keyboard("{ArrowDown}");
      expect(seen).toEqual(["library"]);
    });

    it("commits a hex color typed with the keyboard @ui-kbd:maibuk-color-picker", async () => {
      const seen: string[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.ColorPicker
          label="Accent"
          value="#3B82F6"
          onChange={(event) => seen.push(event.detail)}
        />
      );
      await userEvent.tab();
      await userEvent.keyboard("{Enter}");
      const field = await screen.findByRole("textbox", { name: "Hex color" });
      await userEvent.clear(field);
      await userEvent.type(field, "#12ab34");
      await userEvent.keyboard("{Enter}");
      expect(seen).toEqual(["#12AB34"]);
    });

    it("draws the Plugin's swatches as presets and commits the chosen one @ui:maibuk-color-picker", async () => {
      const seen: string[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.ColorPicker
          label="Accent"
          value="#EF4444"
          swatches={["#EF4444", "#22C55E"]}
          onChange={(event) => seen.push(event.detail)}
        />
      );
      await userEvent.click(screen.getByRole("button", { name: "Accent" }));
      const presets = await screen.findAllByRole("option");
      expect(presets).toHaveLength(2);
      screen.getByRole("option", { name: "Preset color #EF4444" });
      screen.getByRole("option", { name: "Preset color #22C55E" });
      presets[0].focus();
      await userEvent.keyboard("{ArrowRight}");
      await userEvent.keyboard("{Enter}");
      expect(seen).toEqual(["#22C55E"]);
    });

    it("draws one preset for two spellings of the same swatch @ui:maibuk-color-picker", async () => {
      const error = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        harness = renderRemoteUi();
        await harness.mount(
          <ui.ColorPicker label="Accent" value="#FFFFFF" swatches={["#fff", "#FFFFFF"]} />
        );
        await userEvent.click(screen.getByRole("button", { name: "Accent" }));
        const presets = await screen.findAllByRole("option");
        expect(presets).toHaveLength(1);
        screen.getByRole("option", { name: "Preset color #FFFFFF" });
        expect(error.mock.calls.filter((call) => String(call[0]).includes("the same key"))).toEqual(
          []
        );
      } finally {
        error.mockRestore();
      }
    });

    it("keeps a disabled color picker closed @ui:maibuk-color-picker", async () => {
      const seen: string[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.ColorPicker
          label="Accent"
          value="#3B82F6"
          isDisabled
          onChange={(event) => seen.push(event.detail)}
        />
      );
      await userEvent.tab();
      await userEvent.keyboard("{Enter}");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(seen).toEqual([]);
    });
  });

  describe("actions", () => {
    it("presses a button with the keyboard @ui-kbd:maibuk-button", async () => {
      let pressed = 0;
      harness = renderRemoteUi();
      await harness.mount(<ui.Button onPress={() => (pressed += 1)}>Save</ui.Button>);
      await userEvent.tab();
      await userEvent.keyboard("{Enter}");
      expect(pressed).toBe(1);
    });

    it("presses an icon button with the keyboard @ui-kbd:maibuk-icon-button", async () => {
      let pressed = 0;
      harness = renderRemoteUi();
      await harness.mount(
        <ui.IconButton label="Add chapter" icon="plus" onPress={() => (pressed += 1)} />
      );
      await userEvent.tab();
      await userEvent.keyboard("{Enter}");
      expect(pressed).toBe(1);
    });

    it("marks a selected icon button pressed and presses it with Space @ui-kbd:maibuk-icon-button", async () => {
      let pressed = 0;
      harness = renderRemoteUi();
      await harness.mount(
        <ui.IconButton label="Pencil" icon="pencil" isSelected onPress={() => (pressed += 1)} />
      );
      const button = screen.getByRole("button", { name: "Pencil" });
      expect(button).toHaveAttribute("aria-pressed", "true");
      expect(button.className).toContain("bg-primary/10!");

      await userEvent.tab();
      await userEvent.keyboard(" ");
      expect(pressed).toBe(1);
      expect(button).toHaveAttribute("aria-pressed", "true");
    });

    it("shows an icon button's label as a tooltip on keyboard focus @ui-kbd:maibuk-icon-button", async () => {
      harness = renderRemoteUi();
      await harness.mount(<ui.IconButton label="Add chapter" icon="plus" />);
      const button = screen.getByRole("button", { name: "Add chapter" });

      await userEvent.tab();
      expect(button).toHaveFocus();
      expect(await screen.findByRole("tooltip")).toHaveTextContent("Add chapter");
    });

    it("leaves an icon button without isSelected unmarked and unstyled @ui:maibuk-icon-button", async () => {
      harness = renderRemoteUi();
      await harness.mount(<ui.IconButton label="Pencil" icon="pencil" />);
      const plain = screen.getByRole("button", { name: "Pencil" });
      expect(plain).not.toHaveAttribute("aria-pressed");
      expect(plain.className).not.toContain("bg-primary/10!");

      await harness.mount(<ui.IconButton label="Pencil" icon="pencil" isSelected={false} />);
      const unselected = screen.getByRole("button", { name: "Pencil" });
      expect(unselected).toHaveAttribute("aria-pressed", "false");
      expect(unselected.className).not.toContain("bg-primary/10!");
    });

    it("follows a link with the keyboard @ui-kbd:maibuk-link", async () => {
      let pressed = 0;
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Link href="https://example.com" onPress={() => (pressed += 1)}>
          Docs
        </ui.Link>
      );
      await userEvent.tab();
      await userEvent.keyboard("{Enter}");
      expect(pressed).toBe(1);
    });

    it("opens a link externally instead of navigating the app @ui:maibuk-link", async () => {
      mockOpenExternal.mockClear();
      const navigate = vi.fn();
      harness = renderRemoteUi({
        wrapper: ({ children }) => <RouterProvider navigate={navigate}>{children}</RouterProvider>,
      });
      await harness.mount(<ui.Link href="https://example.com">Docs</ui.Link>);
      await userEvent.tab();
      await userEvent.keyboard("{Enter}");
      expect(mockOpenExternal).toHaveBeenCalledWith("https://example.com");
      expect(navigate).not.toHaveBeenCalled();
    });

    it("opens a link inside text with the keyboard @ui:maibuk-link", async () => {
      mockOpenExternal.mockClear();
      harness = renderRemoteUi();
      await harness.mount(
        <ui.Text>
          See <ui.Link href="https://example.com/docs">the docs</ui.Link>.
        </ui.Text>
      );
      const link = screen.getByRole("link", { name: "the docs" });

      await userEvent.tab();
      expect(link).toHaveFocus();
      await userEvent.keyboard("{Enter}");
      expect(mockOpenExternal).toHaveBeenCalledWith("https://example.com/docs");
    });
  });

  describe("data table", () => {
    const COLUMNS = [
      { id: "name", header: "Name", kind: "text" as const },
      { id: "words", header: "Words", kind: "number" as const },
      { id: "created", header: "Created", kind: "date" as const },
      { id: "done", header: "Done", kind: "boolean" as const },
    ];
    const ROWS = [
      { id: "b", name: "Beta", words: 200, created: "2024-03-16T12:00:00Z", done: false },
      { id: "a", name: "Alpha", words: 12345, created: "2024-03-15T12:00:00Z", done: true },
    ];

    type DataTableElement = HTMLElement & {
      upsertRows(rows: readonly PluginUiDataTableRow[]): void;
      removeRows(ids: readonly string[]): void;
    };
    const Table = ui.DataTable as unknown as ComponentType<
      PluginUiElementProps["maibuk-data-table"] & { ref?: Ref<DataTableElement> }
    >;

    function resetViews() {
      useDataTableViewStore.setState({ views: {} });
    }

    let restoreVirtualizer = () => {};
    beforeAll(() => {
      restoreVirtualizer = mockVirtualizer({ rowHeight: 44, height: 440, width: 800 });
    });
    afterAll(() => restoreVirtualizer());

    async function tabToGridBody() {
      for (let attempt = 0; attempt < 8; attempt++) {
        await userEvent.tab();
        const active = document.activeElement;
        if (active instanceof Element && active.closest('[role="grid"]') !== null) return active;
      }
      throw new Error("Tab never reached the data table grid");
    }

    function bodyRowTexts(grid: HTMLElement): string[] {
      return within(grid)
        .getAllByRole("row")
        .filter((row) => row.getAttribute("aria-rowindex") !== "1")
        .sort(
          (left, right) =>
            Number(left.getAttribute("aria-rowindex")) - Number(right.getAttribute("aria-rowindex"))
        )
        .map((row) => row.textContent ?? "");
    }

    it("renders rows with host-formatted number, date, and boolean cells @ui:maibuk-data-table", async () => {
      resetViews();
      harness = renderRemoteUi();
      await harness.mount(<ui.DataTable label="Words by chapter" columns={COLUMNS} rows={ROWS} />);
      const grid = await screen.findByRole("grid", { name: "Words by chapter" });
      expect(bodyRowTexts(grid)).toHaveLength(2);
      expect(within(grid).getByText("Alpha")).toBeInTheDocument();
      expect(within(grid).getByText("12,345")).toBeInTheDocument();
      expect(
        within(grid).getByText(
          new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(
            new Date("2024-03-15T12:00:00Z")
          )
        )
      ).toBeInTheDocument();
      expect(within(grid).getByText("Yes")).toBeInTheDocument();
      expect(harness.violations).toEqual([]);
    });

    it("groups rows from groupBy with a sum aggregation and collapses the group from the keyboard", async () => {
      resetViews();
      harness = renderRemoteUi();
      await harness.mount(
        <ui.DataTable
          label="Words by status"
          columns={[
            { id: "name", header: "Name", kind: "text" },
            { id: "words", header: "Words", kind: "number" },
          ]}
          rows={[
            { id: "draft-1", name: "Draft", words: 1000 },
            { id: "draft-2", name: "Draft", words: 2000 },
            { id: "done-1", name: "Published", words: 500 },
          ]}
          groupBy="name"
          aggregations={[{ column: "words", fn: "sum" }]}
        />
      );
      const grid = await screen.findByRole("grid", { name: "Words by status" });
      const groupRowFor = (value: string) =>
        within(grid)
          .getAllByRole("row")
          .find(
            (row) =>
              row.getAttribute("aria-level") === "1" && (row.textContent ?? "").includes(value)
          );
      await waitFor(() => expect(groupRowFor("Draft")).toBeDefined());
      const draft = groupRowFor("Draft") as HTMLElement;
      expect(draft).toHaveAttribute("aria-level", "1");
      expect(draft).toHaveAttribute("aria-expanded", "true");
      expect(within(draft).getByText(new Intl.NumberFormat("en").format(3000))).toBeInTheDocument();

      await tabToGridBody();
      await userEvent.keyboard("{ArrowLeft}");
      await waitFor(() => expect(groupRowFor("Draft")).toHaveAttribute("aria-expanded", "false"));
      expect(
        within(grid)
          .getAllByRole("row")
          .filter(
            (row) =>
              row.getAttribute("aria-rowindex") !== "1" &&
              row.getAttribute("aria-level") !== "1" &&
              (row.textContent ?? "").includes("Draft")
          )
      ).toHaveLength(0);
      expect(harness.violations).toEqual([]);
    });

    it("commits an inline cell edit from the keyboard and fires celledit with the detail", async () => {
      resetViews();
      const edits: unknown[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.DataTable
          label="Editable words"
          columns={[
            { id: "name", header: "Name", kind: "text", editor: { kind: "text" } },
            { id: "words", header: "Words", kind: "number" },
          ]}
          rows={[
            { id: "b", name: "Beta", words: 200 },
            { id: "a", name: "Alpha", words: 100 },
          ]}
          onCellEdit={(event) => edits.push(event.detail)}
        />
      );
      await screen.findByRole("grid", { name: "Editable words" });
      const cell = await tabToGridBody();
      expect(cell.textContent).toContain("Beta");

      await userEvent.keyboard("{Enter}");
      const input = await screen.findByLabelText("Edit Name");
      await userEvent.clear(input);
      await userEvent.type(input, "Renamed");
      await userEvent.keyboard("{Enter}");

      await waitFor(() =>
        expect(edits).toEqual([{ rowId: "b", columnId: "name", value: "Renamed" }])
      );
      expect(harness.violations).toEqual([]);
    });

    it("sorts from the header keyboard and fires the sort event @ui-kbd:maibuk-data-table", async () => {
      resetViews();
      const sorts: unknown[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.DataTable
          label="Words by chapter"
          columns={COLUMNS}
          rows={ROWS}
          onSortChange={(event) => sorts.push(event.detail)}
        />
      );
      await screen.findByRole("grid", { name: "Words by chapter" });
      const bodyCell = await tabToGridBody();
      expect(bodyCell.textContent).toContain("Beta");

      await userEvent.keyboard("{ArrowUp}");
      await userEvent.keyboard("{Enter}");

      expect(sorts).toEqual([{ sort: [{ columnId: "name", direction: "asc" }] }]);
      const grid = screen.getByRole("grid", { name: "Words by chapter" });
      expect(bodyRowTexts(grid)[0]).toContain("Alpha");
      expect(bodyRowTexts(grid)[1]).toContain("Beta");
      expect(harness.violations).toEqual([]);
    });

    it("exports CSV from the toolbar keyboard with formula-like cells prefixed and no Plugin Permission @ui-kbd:maibuk-data-table", async () => {
      resetViews();
      mockSaveCsvFile.mockClear();
      harness = renderRemoteUi();
      await harness.mount(
        <ui.DataTable
          label="Words by chapter"
          columns={COLUMNS}
          rows={[
            ...ROWS,
            {
              id: "c",
              name: "=SUM(1,2)",
              words: 5,
              created: "2024-03-17T12:00:00Z",
              done: false,
            },
          ]}
        />
      );
      await screen.findByRole("grid", { name: "Words by chapter" });
      const exportButton = screen.getByRole("button", { name: "Export CSV" });
      for (let attempt = 0; attempt < 8 && document.activeElement !== exportButton; attempt++) {
        await userEvent.tab();
      }
      expect(exportButton).toHaveFocus();
      await userEvent.keyboard("{Enter}");

      await waitFor(() => expect(mockSaveCsvFile).toHaveBeenCalledTimes(1));
      const [filename, csv] = mockSaveCsvFile.mock.calls[0] ?? [];
      expect(filename).toBe("Words by chapter.csv");
      expect(csv).toContain("'=SUM(1,2)");
      expect(csv?.split("\r\n")[0]).toBe("Name,Words,Created,Done");
      expect(harness.violations).toEqual([]);
    });

    it("draws a DataTableCell's content in its row and column @ui:maibuk-data-table-cell", async () => {
      resetViews();
      harness = renderRemoteUi();
      await harness.mount(
        <ui.DataTable
          label="Cell table"
          columns={[{ id: "cover", header: "Cover", kind: "custom" }]}
          rows={[{ id: "a" }]}
        >
          <ui.DataTableCell row="a" column="cover">
            <ui.Text>Only cell</ui.Text>
          </ui.DataTableCell>
        </ui.DataTable>
      );
      const grid = await screen.findByRole("grid", { name: "Cell table" });
      expect(within(grid).getByText("Only cell")).toBeInTheDocument();
      expect(harness.violations).toEqual([]);
    });

    it("draws custom cells by row and column and fires rangechange with the drawn ids @ui:maibuk-data-table-cell", async () => {
      resetViews();
      const ranges: Array<{ start: number; end: number; ids: readonly string[] }> = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.DataTable
          label="Library"
          columns={[
            { id: "cover", header: "Cover", kind: "custom" },
            { id: "name", header: "Name", kind: "text" },
          ]}
          rows={ROWS}
          onRangeChange={(event) =>
            ranges.push(event.detail as { start: number; end: number; ids: readonly string[] })
          }
        >
          <ui.DataTableCell row="b" column="cover">
            <ui.Text>Cover Beta</ui.Text>
          </ui.DataTableCell>
          <ui.DataTableCell row="a" column="cover">
            <ui.Text>Cover Alpha</ui.Text>
          </ui.DataTableCell>
        </ui.DataTable>
      );
      const grid = await screen.findByRole("grid", { name: "Library" });
      expect(within(grid).getByText("Cover Beta")).toBeInTheDocument();
      expect(within(grid).getByText("Cover Alpha")).toBeInTheDocument();
      await waitFor(() => expect(ranges.length).toBeGreaterThan(0));
      expect(ranges.at(-1)?.ids).toEqual(expect.arrayContaining(["b", "a"]));
      expect(harness.violations).toEqual([]);
    });

    it("has no sort control on a custom column without a value, and sorts one that has a value @ui-kbd:maibuk-data-table", async () => {
      resetViews();
      const sorts: unknown[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.DataTable
          label="Library"
          columns={[
            { id: "cover", header: "Cover", kind: "custom" },
            { id: "title", header: "Title", kind: "custom", value: "title" },
          ]}
          rows={[
            { id: "b", title: "Beta" },
            { id: "a", title: "Alpha" },
          ]}
          onSortChange={(event) => sorts.push(event.detail)}
        />
      );
      await screen.findByRole("grid", { name: "Library" });
      await tabToGridBody();

      await userEvent.keyboard("{ArrowUp}");
      await userEvent.keyboard("{Enter}");
      expect(sorts).toEqual([]);

      await userEvent.keyboard("{ArrowRight}");
      await userEvent.keyboard("{Enter}");
      expect(sorts).toEqual([{ sort: [{ columnId: "title", direction: "asc" }] }]);
      const grid = screen.getByRole("grid", { name: "Library" });
      expect(bodyRowTexts(grid)[0]).toContain("Alpha");
      expect(harness.violations).toEqual([]);
    });

    it("selects a row with Space and fires the selection event with its id @ui-kbd:maibuk-data-table", async () => {
      resetViews();
      const selections: string[][] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.DataTable
          label="Words by chapter"
          columns={COLUMNS}
          rows={ROWS}
          selectable
          onSelectionChange={(event) => selections.push([...event.detail])}
        />
      );
      await screen.findByRole("grid", { name: "Words by chapter" });
      await tabToGridBody();

      await userEvent.keyboard(" ");

      expect(selections.at(-1)).toEqual(["b"]);
      const grid = screen.getByRole("grid", { name: "Words by chapter" });
      const firstBodyRow = within(grid)
        .getAllByRole("row")
        .find((row) => row.getAttribute("aria-rowindex") === "2");
      expect(firstBodyRow).toHaveAttribute("aria-selected", "true");

      await userEvent.keyboard(" ");
      expect(selections.at(-1)).toEqual([]);
    });

    it("filters from the search field keyboard and fires the filter event @ui-kbd:maibuk-data-table", async () => {
      resetViews();
      const filters: unknown[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.DataTable
          label="Words by chapter"
          columns={COLUMNS}
          rows={ROWS}
          onFilterChange={(event) => filters.push(event.detail)}
        />
      );
      await screen.findByRole("grid", { name: "Words by chapter" });

      await userEvent.type(screen.getByRole("searchbox", { name: "Search" }), "alp");

      expect((filters.at(-1) as { search?: string } | undefined)?.search).toBe("alp");
      const grid = screen.getByRole("grid", { name: "Words by chapter" });
      expect(bodyRowTexts(grid)).toHaveLength(1);
      expect(bodyRowTexts(grid)[0]).toContain("Alpha");
    });

    it("draws custom cells for the reported window and fires rangechange with their row ids", async () => {
      resetViews();
      const ranges: { start: number; end: number; ids: readonly string[] }[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.DataTable
          label="Library"
          columns={[
            { id: "cover", header: "Cover", kind: "custom" },
            { id: "title", header: "Title", kind: "custom", value: "title" },
          ]}
          rows={[
            { id: "a", title: "Alpha" },
            { id: "b", title: "Beta" },
          ]}
          onRangeChange={(event) =>
            ranges.push(event.detail as { start: number; end: number; ids: readonly string[] })
          }
        >
          <ui.DataTableCell row="a" column="cover">
            <ui.Text>Cover A</ui.Text>
          </ui.DataTableCell>
          <ui.DataTableCell row="b" column="cover">
            <ui.Text>Cover B</ui.Text>
          </ui.DataTableCell>
        </ui.DataTable>
      );
      const grid = await screen.findByRole("grid", { name: "Library" });

      expect(within(grid).getByText("Cover A")).toBeInTheDocument();
      expect(within(grid).getByText("Cover B")).toBeInTheDocument();
      expect(ranges.at(-1)).toMatchObject({ start: 0, ids: ["a", "b"] });
      expect(harness.violations).toEqual([]);
    });

    it("shows no sort control on a custom column without a value and sorts a custom column with one @ui-kbd:maibuk-data-table", async () => {
      resetViews();
      const sorts: unknown[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <ui.DataTable
          label="Library"
          columns={[
            { id: "cover", header: "Cover", kind: "custom" },
            { id: "title", header: "Title", kind: "custom", value: "title" },
          ]}
          rows={[
            { id: "a", title: "Beta" },
            { id: "b", title: "Alpha" },
          ]}
          onSortChange={(event) => sorts.push(event.detail)}
        />
      );
      await screen.findByRole("grid", { name: "Library" });
      await tabToGridBody();

      await userEvent.keyboard("{ArrowUp}");
      await userEvent.keyboard("{Enter}");
      expect(sorts).toEqual([]);

      await userEvent.keyboard("{ArrowRight}");
      await userEvent.keyboard("{Enter}");
      expect(sorts).toEqual([{ sort: [{ columnId: "title", direction: "asc" }] }]);
      const grid = screen.getByRole("grid", { name: "Library" });
      expect(bodyRowTexts(grid)[0]).toContain("Alpha");
      expect(harness.violations).toEqual([]);
    });

    it("keeps a custom column's value for filtering when it is not sortable", async () => {
      resetViews();
      harness = renderRemoteUi();
      await harness.mount(
        <ui.DataTable
          label="Library"
          columns={[
            { id: "title", header: "Title", kind: "custom", value: "title", sortable: false },
          ]}
          rows={[
            { id: "a", title: "Alpha" },
            { id: "b", title: "Beta" },
          ]}
        />
      );
      await screen.findByRole("grid", { name: "Library" });
      await userEvent.type(screen.getByRole("searchbox", { name: "Search" }), "alp");

      const grid = screen.getByRole("grid", { name: "Library" });
      expect(bodyRowTexts(grid)).toHaveLength(1);
      expect(bodyRowTexts(grid)[0]).toContain("Alpha");
      expect(harness.violations).toEqual([]);
    });

    it("keeps a 10,000-row table with three custom columns windowed", async () => {
      resetViews();
      const rows = Array.from({ length: 10_000 }, (_, index) => ({
        id: `r${index}`,
        title: `Row ${index}`,
        progress: (index % 100) / 100,
      }));
      function LargeLibrary() {
        const [ids, setIds] = useState<readonly string[]>([]);
        return (
          <ui.DataTable
            label="Large library"
            columns={[
              { id: "cover", header: "Cover", kind: "custom" },
              { id: "title", header: "Title", kind: "custom", value: "title" },
              { id: "progress", header: "Progress", kind: "custom", value: "progress" },
            ]}
            rows={rows}
            onRangeChange={(event) =>
              setIds((event.detail as { ids?: readonly string[] }).ids ?? [])
            }
          >
            {ids.flatMap((id) => [
              <ui.DataTableCell key={`${id}:cover`} row={id} column="cover">
                <ui.Text>{`Cover ${id}`}</ui.Text>
              </ui.DataTableCell>,
              <ui.DataTableCell key={`${id}:title`} row={id} column="title">
                <ui.Text>{`Title ${id}`}</ui.Text>
              </ui.DataTableCell>,
              <ui.DataTableCell key={`${id}:progress`} row={id} column="progress">
                <ui.Text>{`Progress ${id}`}</ui.Text>
              </ui.DataTableCell>,
            ])}
          </ui.DataTable>
        );
      }

      harness = renderRemoteUi();
      await harness.mount(<LargeLibrary />);
      const grid = await screen.findByRole("grid", { name: "Large library" });
      await waitFor(() =>
        expect(within(grid).getAllByText(/^(Cover|Title|Progress) r\d+$/).length).toBeGreaterThan(0)
      );
      const filled = within(grid).getAllByText(/^(Cover|Title|Progress) r\d+$/);
      expect(filled.length).toBeLessThan(100);
      expect(within(grid).queryByText("Cover r9000")).not.toBeInTheDocument();
      expect(harness.violations).toEqual([]);
    });

    it("replaces a keyed row and appends new rows on upsertRows", async () => {
      resetViews();
      const tableRef: { current: DataTableElement | null } = { current: null };
      harness = renderRemoteUi();
      await harness.mount(
        <Table
          ref={(node) => {
            tableRef.current = node;
          }}
          label="Words by chapter"
          columns={COLUMNS}
          rows={ROWS}
        />
      );
      await screen.findByRole("grid", { name: "Words by chapter" });
      expect(typeof tableRef.current?.upsertRows).toBe("function");
      expect(typeof tableRef.current?.removeRows).toBe("function");

      await act(async () => {
        tableRef.current?.upsertRows([
          {
            id: "a",
            name: "Alpha revised",
            words: 12345,
            created: "2024-03-15T12:00:00Z",
            done: true,
          },
          { id: "c", name: "Gamma", words: 5, created: "2024-03-17T12:00:00Z", done: false },
        ]);
      });

      const grid = screen.getByRole("grid", { name: "Words by chapter" });
      expect(bodyRowTexts(grid)).toHaveLength(3);
      expect(within(grid).getByText("Alpha revised")).toBeInTheDocument();
      expect(within(grid).queryByText("Alpha")).not.toBeInTheDocument();
      expect(within(grid).getByText("Gamma")).toBeInTheDocument();
      expect(harness.violations).toEqual([]);
    });

    it("removes a row and drops it from the selection on removeRows", async () => {
      resetViews();
      const selections: string[][] = [];
      const tableRef: { current: DataTableElement | null } = { current: null };
      harness = renderRemoteUi();
      await harness.mount(
        <Table
          ref={(node) => {
            tableRef.current = node;
          }}
          label="Words by chapter"
          columns={COLUMNS}
          rows={ROWS}
          selectable
          onSelectionChange={(event) => selections.push([...event.detail])}
        />
      );
      await screen.findByRole("grid", { name: "Words by chapter" });
      await tabToGridBody();
      await userEvent.keyboard(" ");
      expect(selections.at(-1)).toEqual(["b"]);

      await act(async () => {
        tableRef.current?.removeRows(["b"]);
      });

      const grid = screen.getByRole("grid", { name: "Words by chapter" });
      expect(bodyRowTexts(grid)).toHaveLength(1);
      expect(within(grid).queryByText("Beta")).not.toBeInTheDocument();
      expect(selections.at(-1)).toEqual([]);
      expect(harness.violations).toEqual([]);
    });

    it("sends a 5,000-row upsert as one call, not a batch of records", async () => {
      resetViews();
      const tableRef: { current: DataTableElement | null } = { current: null };
      harness = renderRemoteUi();
      await harness.mount(
        <Table
          ref={(node) => {
            tableRef.current = node;
          }}
          label="Words by chapter"
          columns={COLUMNS}
          rows={ROWS}
        />
      );
      await screen.findByRole("grid", { name: "Words by chapter" });
      const rows = Array.from({ length: 5000 }, (_, index) => ({
        id: `extra-${index}`,
        name: `Row ${index}`,
        words: index,
        created: "2024-03-15T12:00:00Z",
        done: false,
      }));
      const callSpy = vi.spyOn(harness.ui.connection, "call");
      const mutateSpy = vi.spyOn(harness.ui.connection, "mutate");

      await act(async () => {
        tableRef.current?.upsertRows(rows);
      });

      expect(callSpy).toHaveBeenCalledTimes(1);
      expect(callSpy.mock.calls[0]?.[1]).toBe("upsertRows");
      expect(callSpy.mock.calls[0]?.[2]).toHaveLength(5000);
      const recordsSent = mutateSpy.mock.calls.reduce(
        (count, [records]) => count + records.length,
        0
      );
      expect(recordsSent).toBeLessThan(PLUGIN_UI_LIMITS.maxRecordsPerBatch);
      expect(harness.violations).toEqual([]);
      callSpy.mockRestore();
      mutateSpy.mockRestore();
    });

    interface ManualQueryDetail {
      seq: number;
      sort: { columnId: string; direction: "asc" | "desc" }[];
      filter: { search: string; columns: Record<string, unknown> };
      range: { start: number; end: number };
      search: string;
    }

    it("emits a query on mount in manual mode", async () => {
      resetViews();
      const queries: ManualQueryDetail[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <Table
          mode="manual"
          label="Words by chapter"
          columns={COLUMNS}
          rows={[]}
          total={0}
          querySeq={0}
          onQuery={(event) => queries.push(event.detail as unknown as ManualQueryDetail)}
        />
      );
      await screen.findByRole("grid", { name: "Words by chapter" });
      await waitFor(() => expect(queries).toHaveLength(1));
      expect(queries[0]).toEqual({
        seq: 1,
        sort: [],
        filter: { search: "", columns: {} },
        range: { start: 0, end: 10 },
        search: "",
      });
      expect(harness.violations).toEqual([]);
    });

    it("sorts from a header by keyboard in manual mode, emits query with the sort and next seq, and keeps the row order as given", async () => {
      resetViews();
      const queries: ManualQueryDetail[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <Table
          mode="manual"
          label="Words by chapter"
          columns={COLUMNS}
          rows={ROWS}
          total={5}
          querySeq={1}
          onQuery={(event) => queries.push(event.detail as unknown as ManualQueryDetail)}
        />
      );
      const grid = await screen.findByRole("grid", { name: "Words by chapter" });
      await waitFor(() => expect(queries).toHaveLength(1));
      const bodyCell = await tabToGridBody();
      expect(bodyCell.textContent).toContain("Beta");

      await userEvent.keyboard("{ArrowUp}");
      await userEvent.keyboard("{Enter}");

      await waitFor(() => expect(queries).toHaveLength(2));
      expect(queries[1]).toMatchObject({
        seq: 2,
        sort: [{ columnId: "name", direction: "asc" }],
        filter: { search: "", columns: {} },
        search: "",
      });
      expect(bodyRowTexts(grid)[0]).toContain("Beta");
      expect(bodyRowTexts(grid)[1]).toContain("Alpha");
      expect(harness.violations).toEqual([]);
    });

    it("drops a stale manual answer and renders a fresh one", async () => {
      resetViews();
      const queries: ManualQueryDetail[] = [];
      const plugin = {
        answer: (_answer: { rows: PluginUiDataTableRow[]; total: number; querySeq: number }) => {},
      };
      function ManualPlugin() {
        const [answer, setAnswer] = useState<{
          rows: PluginUiDataTableRow[];
          total: number;
          querySeq: number;
        }>({ rows: ROWS, total: 5, querySeq: 0 });
        plugin.answer = setAnswer;
        return (
          <Table
            mode="manual"
            label="Words by chapter"
            columns={COLUMNS}
            rows={answer.rows}
            total={answer.total}
            querySeq={answer.querySeq}
            onQuery={(event) => queries.push(event.detail as unknown as ManualQueryDetail)}
          />
        );
      }
      harness = renderRemoteUi();
      await harness.mount(<ManualPlugin />);
      const grid = await screen.findByRole("grid", { name: "Words by chapter" });
      await waitFor(() => expect(queries).toHaveLength(1));
      await tabToGridBody();
      await userEvent.keyboard("{ArrowUp}");
      await userEvent.keyboard("{Enter}");
      await waitFor(() => expect(queries).toHaveLength(2));

      await act(async () => {
        plugin.answer({
          rows: [
            {
              id: "stale",
              name: "Stale",
              words: 1,
              created: "2024-03-15T12:00:00Z",
              done: false,
            },
          ],
          total: 99,
          querySeq: 1,
        });
      });
      expect(within(grid).queryByText("Stale")).not.toBeInTheDocument();
      expect(within(grid).getByText("Beta")).toBeInTheDocument();
      expect(screen.getByText("2 of 5 rows")).toBeInTheDocument();

      await act(async () => {
        plugin.answer({
          rows: [
            {
              id: "fresh",
              name: "Fresh",
              words: 7,
              created: "2024-03-15T12:00:00Z",
              done: true,
            },
          ],
          total: 42,
          querySeq: 2,
        });
      });
      expect(within(grid).getByText("Fresh")).toBeInTheDocument();
      expect(screen.getByText("1 of 42 rows")).toBeInTheDocument();
      expect(queries).toHaveLength(2);
      expect(harness.violations).toEqual([]);
    });

    it("renders parentId rows as a tree, fires expand on ArrowRight, and shows upserted children", async () => {
      resetViews();
      const expanded: string[] = [];
      const tableRef: { current: DataTableElement | null } = { current: null };
      harness = renderRemoteUi();
      await harness.mount(
        <Table
          ref={(node) => {
            tableRef.current = node;
          }}
          label="Outline"
          columns={COLUMNS}
          rows={[
            {
              id: "root",
              name: "Root",
              words: 1,
              created: "2024-03-15T12:00:00Z",
              done: false,
              parentId: null,
              hasChildren: true,
            },
            {
              id: "other",
              name: "Other",
              words: 2,
              created: "2024-03-15T12:00:00Z",
              done: false,
              parentId: null,
            },
          ]}
          onExpand={(event) => {
            expanded.push(event.detail);
            tableRef.current?.upsertRows([
              {
                id: "child",
                name: "Child",
                words: 3,
                created: "2024-03-15T12:00:00Z",
                done: false,
                parentId: event.detail,
              },
            ]);
          }}
        />
      );
      const grid = await screen.findByRole("grid", { name: "Outline" });
      const rootRow = within(grid).getByText("Root").closest('[role="row"]');
      expect(rootRow).toHaveAttribute("aria-level", "1");
      expect(within(grid).queryByText("Child")).not.toBeInTheDocument();

      await tabToGridBody();
      await userEvent.keyboard("{ArrowRight}");

      expect(expanded).toEqual(["root"]);
      const child = await within(grid).findByText("Child");
      expect(child.closest('[role="row"]')).toHaveAttribute("aria-level", "2");
      expect(harness.violations).toEqual([]);
    });

    it("fires rowaction with the row id when a row is activated from the keyboard", async () => {
      resetViews();
      const actions: string[] = [];
      harness = renderRemoteUi();
      await harness.mount(
        <Table
          label="Words by chapter"
          columns={COLUMNS}
          rows={ROWS}
          onRowAction={(event) => actions.push(event.detail)}
        />
      );
      await screen.findByRole("grid", { name: "Words by chapter" });
      await tabToGridBody();

      await userEvent.keyboard("{Enter}");

      expect(actions).toEqual(["b"]);
      expect(harness.violations).toEqual([]);
    });

    it("shows the show-more row with moreLabel and fires more on Enter", async () => {
      resetViews();
      const more = vi.fn();
      harness = renderRemoteUi();
      await harness.mount(
        <Table
          label="Words by chapter"
          columns={COLUMNS}
          rows={ROWS}
          moreLabel="Show more rows"
          onMore={more}
        />
      );
      const grid = await screen.findByRole("grid", { name: "Words by chapter" });
      expect(within(grid).getByRole("button", { name: "Show more rows" })).toBeVisible();

      await tabToGridBody();
      await userEvent.keyboard("{ArrowDown}");
      await userEvent.keyboard("{ArrowDown}");
      await userEvent.keyboard("{Enter}");

      expect(more).toHaveBeenCalledTimes(1);
      expect(harness.violations).toEqual([]);
    });

    it("lists this Plugin's Commands for an itemKind in each row's Item Menu", async () => {
      resetViews();
      const folder = pluginFolder(
        {},
        {
          id: "sample",
          name: "Sample",
          platforms: ["desktop"],
          lifecycle: "persistent",
          contributes: {
            itemKinds: [{ id: "entry" }],
            commands: [
              {
                id: "stamp",
                label: "Stamp entry",
                contexts: ["plugin.sample.entry" as PluginTarget],
                targets: ["plugin.sample.entry" as PluginTarget],
              },
            ],
            itemMenuEntries: [{ command: "stamp" }],
          },
        }
      );
      const parsed = readPluginManifest(folder);
      if (!parsed.ok) throw new Error("fixture manifest is invalid");
      pluginCleanups.push(registerPluginContributions({ manifest: parsed.manifest, folder }));
      harness = renderRemoteUiWithPluginId("sample");
      await harness.mount(
        <Table
          label="Words by chapter"
          columns={COLUMNS}
          rows={ROWS}
          itemKind="plugin.sample.entry"
        />
      );
      await screen.findByRole("grid", { name: "Words by chapter" });
      await tabToGridBody();

      await userEvent.keyboard("{Shift>}{F10}{/Shift}");
      const menu = await screen.findByRole("menu", { name: "Row actions" });

      expect(within(menu).getByRole("menuitem", { name: /^Stamp entry/ })).toBeInTheDocument();
      expect(harness.violations).toEqual([]);
    });

    it("offers itemKind Commands on root rows of a tree, not on child rows", async () => {
      resetViews();
      const folder = pluginFolder(
        {},
        {
          id: "sample",
          name: "Sample",
          platforms: ["desktop"],
          lifecycle: "persistent",
          contributes: {
            itemKinds: [{ id: "entry" }],
            commands: [
              {
                id: "stamp",
                label: "Stamp entry",
                contexts: ["plugin.sample.entry" as PluginTarget],
                targets: ["plugin.sample.entry" as PluginTarget],
              },
            ],
            itemMenuEntries: [{ command: "stamp" }],
          },
        }
      );
      const parsed = readPluginManifest(folder);
      if (!parsed.ok) throw new Error("fixture manifest is invalid");
      pluginCleanups.push(registerPluginContributions({ manifest: parsed.manifest, folder }));
      harness = renderRemoteUiWithPluginId("sample");
      await harness.mount(
        <Table
          label="Words by chapter"
          columns={[{ id: "word", header: "Word" }]}
          rows={[
            { id: "root", parentId: null, word: "harbor" },
            { id: "child", parentId: "root", word: "the harbor lights" },
          ]}
          itemKind="plugin.sample.entry"
        />
      );
      await screen.findByRole("grid", { name: "Words by chapter" });
      await tabToGridBody();
      await userEvent.keyboard("{ArrowRight}{ArrowDown}");
      expect(document.activeElement?.textContent).toContain("the harbor lights");

      await userEvent.keyboard("{Shift>}{F10}{/Shift}");
      expect(screen.queryByRole("menu", { name: "Row actions" })).not.toBeInTheDocument();
      expect(screen.getAllByRole("button", { name: "Row actions" })).toHaveLength(1);

      await userEvent.keyboard("{ArrowUp}{Shift>}{F10}{/Shift}");
      const menu = await screen.findByRole("menu", { name: "Row actions" });
      expect(within(menu).getByRole("menuitem", { name: /^Stamp entry/ })).toBeInTheDocument();
    });

    it("sets the focused Plugin item while focus is on a root row and clears it on a child row", async () => {
      resetViews();
      const folder = pluginFolder(
        {},
        {
          id: "sample",
          name: "Sample",
          platforms: ["desktop"],
          lifecycle: "persistent",
          contributes: {
            itemKinds: [{ id: "entry" }],
            commands: [
              {
                id: "stamp",
                label: "Stamp entry",
                contexts: ["plugin.sample.entry" as PluginTarget],
                targets: ["plugin.sample.entry" as PluginTarget],
              },
            ],
            itemMenuEntries: [{ command: "stamp" }],
          },
        }
      );
      const parsed = readPluginManifest(folder);
      if (!parsed.ok) throw new Error("fixture manifest is invalid");
      pluginCleanups.push(registerPluginContributions({ manifest: parsed.manifest, folder }));
      harness = renderRemoteUiWithPluginId("sample");
      await harness.mount(
        <Table
          label="Words by chapter"
          columns={[{ id: "word", header: "Word" }]}
          rows={[
            { id: "root", parentId: null, word: "harbor" },
            { id: "child", parentId: "root", word: "the harbor lights" },
          ]}
          itemKind="plugin.sample.entry"
        />
      );
      await screen.findByRole("grid", { name: "Words by chapter" });
      await tabToGridBody();

      expect(readFocusedPluginItem()).toEqual({ kind: "plugin.sample.entry", id: "root" });

      await userEvent.keyboard("{ArrowRight}{ArrowDown}");
      expect(document.activeElement?.textContent).toContain("the harbor lights");
      expect(readFocusedPluginItem()).toBeNull();

      await userEvent.keyboard("{ArrowUp}");
      expect(document.activeElement?.textContent).toContain("harbor");
      expect(readFocusedPluginItem()).toEqual({ kind: "plugin.sample.entry", id: "root" });
      expect(harness.violations).toEqual([]);
    });
  });

  describe("keyed updates", () => {
    it("reorders keyed rows and updates a moved row @ui:maibuk-button", async () => {
      harness = renderRemoteUi();
      const plugin = { setOrder: (_: string[]) => {}, setDisabled: (_: boolean) => {} };
      function Plugin() {
        const [order, setOrder] = useState(["b", "a"]);
        const [disabled, setDisabled] = useState(false);
        plugin.setOrder = setOrder;
        plugin.setDisabled = setDisabled;
        return (
          <ui.View>
            {order.map((key) => (
              <ui.Button key={key} isDisabled={key === "a" && disabled}>
                {key}
              </ui.Button>
            ))}
          </ui.View>
        );
      }
      await harness.mount(<Plugin />);
      expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["b", "a"]);

      await act(async () => {
        plugin.setOrder(["a", "b"]);
      });
      await act(async () => {
        plugin.setDisabled(true);
      });

      expect(harness.violations).toEqual([]);
      expect(screen.getAllByRole("button").map((button) => button.textContent)).toEqual(["a", "b"]);
      expect(screen.getByRole("button", { name: "a" })).toBeDisabled();
    });
  });

  describe("the protocol boundary", () => {
    it("refuses an unknown element and renders nothing", async () => {
      harness = renderRemoteUi();
      await harness.mount(createElement("maibuk-evil"));
      expect(harness.violations[0]?.code).toBe("unknown-element");
      expect(harness.ui.receiver.root.children).toHaveLength(0);
    });

    it("refuses an unsupported prop", async () => {
      harness = renderRemoteUi();
      await harness.mount(createElement("maibuk-button", { variant: "huge" }, "Go"));
      expect(harness.violations[0]?.code).toBe("invalid-prop");
      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });
  });
});
