import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TutorialBoundary } from "@/components/tutorial/TutorialRunner";
import { useTutorialStore } from "@/features/tutorial/store";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: "en" } }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

function Shell() {
  return (
    <TutorialBoundary>
      <button type="button">App behind the Tutorial</button>
    </TutorialBoundary>
  );
}

const boundary = () => document.querySelector("[data-tutorial-boundary]")!;

afterEach(() => {
  act(() => useTutorialStore.setState({ status: "idle" }));
});

describe("TutorialBoundary", () => {
  it("puts inert back if anything else clears it during the run", async () => {
    render(<Shell />);
    act(() => useTutorialStore.setState({ status: "running" }));

    boundary().removeAttribute("inert");
    await act(async () => {});
    expect(boundary()).toHaveAttribute("inert");
  });

  it("lets the app go once the run ends, and is never inert while idle", () => {
    render(<Shell />);
    expect(boundary()).not.toHaveAttribute("inert");

    act(() => useTutorialStore.setState({ status: "entering" }));
    expect(boundary()).toHaveAttribute("inert");
    act(() => useTutorialStore.setState({ status: "running" }));
    expect(boundary()).toHaveAttribute("inert");
    act(() => useTutorialStore.setState({ status: "idle" }));
    expect(boundary()).not.toHaveAttribute("inert");
  });
});
