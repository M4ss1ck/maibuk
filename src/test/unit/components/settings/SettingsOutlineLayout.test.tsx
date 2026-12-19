import { act, render, waitFor } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  initReactI18next: { type: "3rdParty", init: vi.fn() },
}));

const { outlineRenders, resizeCallbacks } = vi.hoisted(() => ({
  outlineRenders: { count: 0 },
  resizeCallbacks: [] as ResizeObserverCallback[],
}));
vi.mock("@/components/settings/SettingsOutline", () => ({
  SettingsOutline: () => {
    outlineRenders.count += 1;
    return <div data-testid="settings-outline" />;
  },
}));

const { SettingsOutlineLayout } = await import("@/components/settings/SettingsOutlineLayout");

function Page() {
  const scrollerRef = useRef<HTMLDivElement>(null);
  return (
    <div ref={scrollerRef} data-testid="scroller">
      <SettingsOutlineLayout scrollerRef={scrollerRef}>
        <section>
          <h2 data-settings-section="appearance">Appearance</h2>
        </section>
      </SettingsOutlineLayout>
    </div>
  );
}

beforeEach(() => {
  resizeCallbacks.length = 0;
  outlineRenders.count = 0;
  vi.stubGlobal(
    "ResizeObserver",
    class ResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        resizeCallbacks.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function resizeScrollerTo(scroller: HTMLElement, width: number) {
  Object.defineProperty(scroller, "clientWidth", { value: width, configurable: true });
  act(() => {
    for (const callback of resizeCallbacks) callback([], {} as ResizeObserver);
  });
}

describe("SettingsOutlineLayout", () => {
  it("centers the settings column and the outline as one group", () => {
    const { getByText } = render(<Page />);
    const row = getByText("Appearance").closest("section")?.parentElement;
    expect(row).toHaveClass("justify-center");
  });

  it("shows the outline at 58rem and the section menu below it, from the one width", () => {
    const { container, getByTestId, queryByTestId } = render(<Page />);
    const scroller = getByTestId("scroller");
    const progressLine = () =>
      container.querySelector("[data-settings-navigation] > div[aria-hidden]");

    resizeScrollerTo(scroller, 927);
    expect(queryByTestId("settings-outline")).toBeNull();
    expect(progressLine()).not.toBeNull();

    resizeScrollerTo(scroller, 928);
    expect(queryByTestId("settings-outline")).not.toBeNull();
    expect(progressLine()).toBeNull();
  });

  it("a scroll that moves only the progress line leaves the outline alone", async () => {
    const { getByTestId, container } = render(<Page />);
    const scroller = getByTestId("scroller");
    Object.defineProperty(scroller, "scrollHeight", { value: 2000 });
    Object.defineProperty(scroller, "clientHeight", { value: 1000 });
    const progressLine = () =>
      container.querySelector<HTMLElement>("[data-settings-navigation] > div[aria-hidden]")!;
    await waitFor(() => expect(outlineRenders.count).toBeGreaterThan(0));
    const before = outlineRenders.count;

    let measuredFrames = 0;
    const originalRaf = window.requestAnimationFrame;
    window.requestAnimationFrame = (callback) =>
      originalRaf((time) => {
        measuredFrames += 1;
        act(() => callback(time));
      });
    try {
      act(() => {
        scroller.scrollTop = 500;
        scroller.dispatchEvent(new Event("scroll"));
      });
      await waitFor(() => expect(measuredFrames).toBeGreaterThan(0));
      expect(outlineRenders.count).toBe(before);
    } finally {
      window.requestAnimationFrame = originalRaf;
    }

    resizeScrollerTo(scroller, 400);
    await waitFor(() => expect(progressLine().style.transform).toBe("scaleX(0.5)"));
  });
});
