import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { describe, expect, it, vi } from "vitest";
import { CoverTemplatePicker } from "@/components/cover-designer/CoverTemplatePicker";
import type { DesignLabel, DesignScene } from "@/features/design/scene/model";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

type PickerProps = ComponentProps<typeof CoverTemplatePicker>;

function mount(overrides: Partial<PickerProps> = {}) {
  const onApply = vi.fn();
  const onClose = vi.fn();
  render(
    <CoverTemplatePicker
      isOpen
      onClose={onClose}
      presetId="6x9"
      title="A Title"
      author="An Author"
      hasLayers={false}
      onApply={onApply}
      {...overrides}
    />
  );
  return { onApply, onClose };
}

function labelsOf(scene: DesignScene): DesignLabel[] {
  return scene.layers.filter((layer): layer is DesignLabel => layer.kind === "label");
}

describe("CoverTemplatePicker", () => {
  it("selects the second Template and a new preset by keyboard, then applies both", async () => {
    const user = userEvent.setup();
    const { onApply, onClose } = mount();

    const templates = screen.getAllByRole("radio");
    templates[0].focus();
    await user.keyboard("{ArrowDown}");
    expect(templates[1]).toHaveFocus();

    const preset = screen.getByRole("button", { name: /cover.sizePreset/ });
    preset.focus();
    await user.keyboard("{Enter}");
    await user.keyboard("{ArrowDown}{Enter}");

    const apply = screen.getByRole("button", { name: "cover.svg.applyTemplate" });
    apply.focus();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    const scene = onApply.mock.calls[0][0] as DesignScene;
    expect(scene.doc.presetId).toBe("5x8");
    expect(labelsOf(scene).map((label) => label.text)).toEqual(
      expect.arrayContaining(["A Title", "An Author"])
    );
    expect(scene.background.type).toBe("linear-gradient");
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("confirms a replacement by keyboard and cancels without applying", async () => {
    const user = userEvent.setup();
    const { onApply, onClose } = mount({ hasLayers: true });

    const apply = () => screen.getByRole("button", { name: "cover.svg.applyTemplate" });
    apply().focus();
    await user.keyboard("{Enter}");

    const alert = await screen.findByRole("alertdialog");
    const cancel = within(alert).getByRole("button", { name: "common.cancel" });
    cancel.focus();
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(onApply).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    apply().focus();
    await user.keyboard("{Enter}");
    const again = await screen.findByRole("alertdialog");
    const replace = within(again).getByRole("button", { name: "cover.svg.replaceLayers" });
    replace.focus();
    await user.keyboard("{Enter}");

    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
  });
});
