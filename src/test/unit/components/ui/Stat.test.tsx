import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { Stat } from "@/components/ui/Stat";

describe("Stat", () => {
  describe("rendering", () => {
    it("renders label and value", () => {
      render(<Stat label="Current streak" value={12} />);
      expect(screen.getByText("Current streak")).toBeInTheDocument();
      expect(screen.getByText("12")).toBeInTheDocument();
    });
  });

  describe("delta", () => {
    it("renders delta with tone class", () => {
      render(<Stat label="Current streak" value={12} delta="+2" tone="success" />);
      const delta = screen.getByText("+2");
      expect(delta).toBeInTheDocument();
      expect(delta.className).toContain("text-feedback-success-text");
    });

    it("omits delta when absent", () => {
      render(<Stat label="Current streak" value={12} />);
      expect(screen.queryByText("+2")).not.toBeInTheDocument();
    });
  });
});
