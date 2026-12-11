import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  Object.defineProperty(HTMLElement.prototype, "inert", {
    configurable: true,
    get(this: HTMLElement) {
      return this.hasAttribute("inert");
    },
    set(this: HTMLElement, value: boolean) {
      if (value) this.setAttribute("inert", "");
      else this.removeAttribute("inert");
    },
  });
});

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { resolvedLanguage: "en" } }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

const { TutorialBoundary } = await import("@/components/tutorial/TutorialRunner");
const { Modal } = await import("@/components/ui/Modal");
const { useTutorialStore } = await import("@/features/tutorial/store");

function Shell({ offerOpen }: { offerOpen: boolean }) {
  return (
    <>
      <TutorialBoundary>
        <button type="button">App behind the Tutorial</button>
      </TutorialBoundary>
      <div role="status" data-live-announcer="true" />
      <Modal isOpen={offerOpen} onClose={() => {}} title="Take the Tutorial?">
        <button type="button">Start</button>
      </Modal>
    </>
  );
}

const boundary = () => document.querySelector("[data-tutorial-boundary]")!;

afterEach(() => {
  act(() => useTutorialStore.setState({ status: "idle" }));
});

describe("TutorialBoundary", () => {
  it("stays inert through the run when the Tutorial offer closes as it starts", async () => {
    const { rerender } = render(<Shell offerOpen />);
    expect(screen.getByRole("dialog", { name: "Take the Tutorial?" })).toBeInTheDocument();

    act(() => useTutorialStore.setState({ status: "entering" }));
    rerender(<Shell offerOpen={false} />);
    expect(screen.queryByRole("dialog")).toBeNull();

    await act(async () => {});
    expect(boundary()).toHaveAttribute("inert");
    act(() => useTutorialStore.setState({ status: "running" }));
    expect(boundary()).toHaveAttribute("inert");
  });

  it("puts inert back if anything else clears it during the run", async () => {
    render(<Shell offerOpen={false} />);
    act(() => useTutorialStore.setState({ status: "running" }));

    boundary().removeAttribute("inert");
    await act(async () => {});
    expect(boundary()).toHaveAttribute("inert");
  });

  it("lets the app go once the run ends, and is never inert while idle", () => {
    render(<Shell offerOpen={false} />);
    expect(boundary()).not.toHaveAttribute("inert");

    act(() => useTutorialStore.setState({ status: "running" }));
    expect(boundary()).toHaveAttribute("inert");
    act(() => useTutorialStore.setState({ status: "idle" }));
    expect(boundary()).not.toHaveAttribute("inert");
  });
});
