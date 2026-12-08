import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Select } from "@/components/ui/Select";

const options = [
  { value: "apple", label: "Apple" },
  { value: "banana", label: "Banana" },
  { value: "cherry", label: "Cherry" },
];

describe("Select", () => {
  describe("rendering", () => {
    it("renders a select button", () => {
      render(<Select value="apple" onChange={() => {}} options={options} ariaLabel="Fruit" />);
      expect(screen.getByRole("button")).toBeInTheDocument();
    });

    it("displays the selected option label in the button", () => {
      render(<Select value="banana" onChange={() => {}} options={options} ariaLabel="Fruit" />);
      const button = screen.getByRole("button");
      expect(button).toHaveTextContent("Banana");
    });

    it("renders an end adornment inside the trigger", () => {
      render(
        <Select
          value="banana"
          onChange={() => {}}
          options={options}
          endAdornment="/3"
          ariaLabel="Fruit"
        />
      );

      expect(screen.getByRole("button")).toHaveTextContent("Banana/3");
    });

    it("can opt out of the default minimum trigger width", () => {
      render(
        <Select
          value="banana"
          onChange={() => {}}
          options={options}
          minWidth="none"
          ariaLabel="Fruit"
        />
      );

      expect(screen.getByRole("button")).not.toHaveClass("min-w-35");
    });
  });

  describe("interaction", () => {
    it("opens dropdown on click", async () => {
      const user = userEvent.setup();
      render(<Select value="apple" onChange={() => {}} options={options} ariaLabel="Fruit" />);

      await user.click(screen.getByRole("button"));

      const optionElements = screen.getAllByRole("option");
      expect(optionElements).toHaveLength(3);
      expect(optionElements[0]).toHaveTextContent("Apple");
      expect(optionElements[1]).toHaveTextContent("Banana");
      expect(optionElements[2]).toHaveTextContent("Cherry");
    });

    it("calls onChange when an option is selected", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();

      render(<Select value="apple" onChange={onChange} options={options} ariaLabel="Fruit" />);

      await user.click(screen.getByRole("button"));
      const cherryOption = screen
        .getAllByRole("option")
        .find((opt) => opt.textContent === "Cherry")!;
      await user.click(cherryOption);

      expect(onChange).toHaveBeenCalledWith("cherry");
    });

    it("supports keyboard selection and restores focus to the trigger", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();

      render(<Select value="apple" onChange={onChange} options={options} ariaLabel="Fruit" />);

      const trigger = screen.getByRole("button", { name: /Fruit/ });
      trigger.focus();
      await user.keyboard(" ");
      expect(screen.getByRole("listbox")).toBeInTheDocument();

      await user.keyboard("{ArrowDown}{Enter}");
      expect(onChange).toHaveBeenCalledWith("banana");
      await waitFor(() => expect(trigger).toHaveFocus());
    });

    it("closes with Escape and returns focus without changing the value", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();

      render(<Select value="apple" onChange={onChange} options={options} ariaLabel="Fruit" />);

      const trigger = screen.getByRole("button", { name: /Fruit/ });
      trigger.focus();
      await user.keyboard("{Enter}{End}{Escape}");

      expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
      expect(onChange).not.toHaveBeenCalled();
      await waitFor(() => expect(trigger).toHaveFocus());
    });
  });

  describe("accessible option names", () => {
    const namedOptions = [
      { value: "auto", label: "auto", accessibleName: "Auto (Spell Check language)" },
      { value: "en", label: "en", accessibleName: "English" },
    ];

    it("names each option in full while showing its code", async () => {
      const user = userEvent.setup();
      render(
        <Select value="auto" onChange={() => {}} options={namedOptions} ariaLabel="Language" />
      );

      await user.tab();
      await user.keyboard("{Enter}");

      const english = screen.getByRole("option", { name: "English" });
      expect(english).toHaveTextContent("en");
    });

    it("names the selected value in full while showing its code", () => {
      render(<Select value="en" onChange={() => {}} options={namedOptions} ariaLabel="Language" />);

      const trigger = screen.getByRole("button");
      expect(trigger).toHaveTextContent("en");
      expect(trigger).toHaveAccessibleName(/English/);
    });

    it("keeps the label as the name when no accessible name is given", () => {
      render(<Select value="apple" onChange={() => {}} options={options} ariaLabel="Fruit" />);
      expect(screen.getByRole("button")).toHaveAccessibleName(/apple/i);
    });

    it("names the selected value in full when it also has swatches", () => {
      const swatchedOptions = [
        {
          value: "okabe",
          label: "Okabe-Ito",
          accessibleName: "Okabe-Ito colorblind-safe palette",
          swatches: ["#e69f00", "#56b4e9"],
        },
      ];
      render(
        <Select value="okabe" onChange={() => {}} options={swatchedOptions} ariaLabel="Palette" />
      );

      const trigger = screen.getByRole("button");
      expect(trigger).toHaveAccessibleName(/Okabe-Ito colorblind-safe palette/);
      expect(within(trigger).getByText("Okabe-Ito colorblind-safe palette")).toHaveClass("sr-only");
      expect(
        within(trigger).getByText("Okabe-Ito", { selector: '[aria-hidden="true"]' })
      ).toBeInTheDocument();
    });
  });

  describe("numeric values", () => {
    it("works with number options", () => {
      const numOptions = [
        { value: 12, label: "12px" },
        { value: 16, label: "16px" },
        { value: 20, label: "20px" },
      ];

      render(<Select value={16} onChange={() => {}} options={numOptions} ariaLabel="Size" />);
      expect(screen.getByRole("button")).toHaveTextContent("16px");
    });
  });

  describe("className", () => {
    it("applies custom className to wrapper", () => {
      const { container } = render(
        <Select
          value="apple"
          onChange={() => {}}
          options={options}
          className="w-40"
          ariaLabel="Fruit"
        />
      );
      const wrapper = container.querySelector(".w-40");
      expect(wrapper).toBeInTheDocument();
    });
  });

  describe("chip variant", () => {
    it("picks by keyboard and gives its list a readable width", async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(
        <Select
          variant="chip"
          value="apple"
          onChange={onChange}
          options={[
            { value: "apple", label: "ap", accessibleName: "Apple" },
            { value: "banana", label: "ba", accessibleName: "Banana" },
          ]}
          ariaLabel="Fruit"
        />
      );
      const trigger = screen.getByRole("button", { name: /Fruit/ });
      expect(trigger).toHaveTextContent("ap");
      expect(trigger).not.toHaveClass("min-w-35");

      await user.tab();
      expect(trigger).toHaveFocus();
      await user.keyboard("{Enter}");
      const listbox = screen.getByRole("listbox");
      // The list does not shrink to the narrow trigger.
      expect(listbox.closest("[data-trigger]")).toHaveClass("min-w-32");
      await user.keyboard("{ArrowDown}{Enter}");
      expect(onChange).toHaveBeenCalledWith("banana");
      await waitFor(() => expect(trigger).toHaveFocus());
    });

    it("keeps an inline chip's value and chevron on one row", () => {
      render(
        <Select
          variant="chip-inline"
          value="6x9"
          onChange={() => {}}
          options={[{ value: "6x9", label: "6x9" }]}
          ariaLabel="Cover Size Preset"
        />
      );
      const trigger = screen.getByRole("button", { name: /Cover Size Preset/ });
      expect(trigger).toHaveClass("flex", "items-center");
      expect(trigger).not.toHaveClass("flex-col");
    });
  });
});
