import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { tooltipStub } from "./test-support";
import { Tooltip } from "@/components/ui/Tooltip";

describe("the Maps Tooltip stub", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    act(() => vi.runOnlyPendingTimers());
    vi.useRealTimers();
    tooltipStub.useRealTooltip = false;
  });

  it("renders only the child by default, with no Tooltip on focus", () => {
    render(
      <Tooltip content="Save">
        <button type="button">Save book</button>
      </Tooltip>
    );

    fireEvent.focus(screen.getByRole("button"));
    expect(screen.getByRole("button", { name: "Save book" })).toBeVisible();
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    expect(screen.queryByText("Save")).not.toBeInTheDocument();
  });

  it("loads the real Tooltip when useRealTooltip is set before rendering", () => {
    tooltipStub.useRealTooltip = true;
    render(
      <Tooltip content="Save">
        <button type="button">Save book</button>
      </Tooltip>
    );

    fireEvent.focus(screen.getByRole("button"));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Save");
  });
});
