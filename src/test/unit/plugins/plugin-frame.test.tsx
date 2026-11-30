// The custom-UI `Frame` surface (#454 unit 3, ADR 0021): refusals without
// `customUi` or on a platform where Frames are off, the reused custom-UI
// notice, the sandboxed iframe and its one `frame-load`, the `frame-ready`
// handshake accepted only from the Frame's own window, and teardown. Frames
// get no accessibility test beyond the tab-order test (#402).

import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import "@/i18n";
import { PluginFrame, type PluginFrameHost } from "@/components/plugins/PluginFrame";
import {
  FRAME_HOST_FOCUS_MESSAGE,
  FRAME_KEY_MESSAGE,
  FRAME_LOAD_MESSAGE,
  FRAME_READY_MESSAGE,
  FRAME_THEME_MESSAGE,
} from "@/features/plugins/frame";
import { isPluginFrameAvailable } from "@/features/plugins/host-platform";
import { useShortcutSettingsStore } from "@/features/settings/shortcut-store";
import { DEFAULT_SHORTCUT_SETTINGS } from "@/lib/shortcut-resolve";
import { registerPluginCommands, type CommandId } from "@/lib/shortcut-registry";
import { useShortcuts } from "@/lib/shortcuts";
import type { PluginManifest } from "@/features/plugins/types";
import { setWindowFullscreen } from "@/lib/platform";

vi.mock("@/lib/platform", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform")>();
  return { ...actual, setWindowFullscreen: vi.fn(async () => undefined) };
});

vi.mock("@/features/plugins/host-platform", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/plugins/host-platform")>();
  return { ...actual, isPluginFrameAvailable: vi.fn(() => true) };
});

const encoder = new TextEncoder();

function frameHost(overrides: Partial<PluginManifest> = {}): PluginFrameHost {
  return {
    manifest: { customUi: true, ...overrides } as PluginManifest,
    files: [
      { path: "manifest.json", bytes: encoder.encode("{}") },
      { path: "ui/index.html", bytes: encoder.encode("<html><body>hi</body></html>") },
    ],
    sendFrame: vi.fn(),
  };
}

function renderFrame(host: PluginFrameHost, extra: Partial<{ variant: "page" | "embedded" }> = {}) {
  return render(
    <PluginFrame
      runtime={host}
      src="ui/index.html"
      title="Custom report"
      variant={extra.variant ?? "embedded"}
    />
  );
}

afterEach(() => {
  vi.mocked(isPluginFrameAvailable).mockReturnValue(true);
  document.documentElement.removeAttribute("style");
  document.documentElement.classList.remove("dark");
});

describe("PluginFrame", () => {
  it("refuses without customUi: a placeholder, never an iframe", () => {
    const { container, queryByText } = renderFrame(frameHost({ customUi: false }));
    expect(queryByText("This Plugin cannot use custom UI.")).toBeInTheDocument();
    expect(container.querySelector("iframe")).toBeNull();
  });

  it("refuses when the platform has Frames off: a placeholder, never an iframe", () => {
    vi.mocked(isPluginFrameAvailable).mockReturnValue(false);
    const { container, queryByText } = renderFrame(frameHost());
    expect(queryByText("Custom UI is not available on this platform.")).toBeInTheDocument();
    expect(container.querySelector("iframe")).toBeNull();
  });

  it("draws no custom-UI notice on the page; Settings carries it", () => {
    const { queryByText, container } = renderFrame(frameHost());
    expect(container.querySelector("iframe")).not.toBeNull();
    expect(queryByText(/Custom UI/)).toBeNull();
  });

  it("fills the window when its own Frame asks, answers it, and leaves on Escape", () => {
    const { container } = renderFrame(frameHost(), { variant: "page" });
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    const wrapper = container.querySelector('[data-plugin-frame="page"]') as HTMLElement;
    const answers = vi.spyOn(iframe.contentWindow as Window, "postMessage");
    const ask = (on: boolean, source: Window | null) =>
      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", { data: { kind: "frame-fullscreen", on }, source })
        );
      });

    ask(true, window);
    expect(wrapper.dataset.fullscreen).toBeUndefined();

    ask(true, iframe.contentWindow);
    expect(wrapper.dataset.fullscreen).toBe("true");
    expect(wrapper.className).toContain("fixed inset-0");
    expect(answers).toHaveBeenLastCalledWith({ kind: "frame-fullscreen-state", on: true }, "*");

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(wrapper.dataset.fullscreen).toBeUndefined();
    expect(answers).toHaveBeenLastCalledWith({ kind: "frame-fullscreen-state", on: false }, "*");
  });

  it("puts the native window in full screen with its Frame and takes it out again (#917 story 47)", () => {
    // On desktop this fills the screen; on Android the same call hides the
    // system bars (system-bars.test.ts), so the Frame owns the whole display.
    vi.mocked(setWindowFullscreen).mockClear();
    const { container, unmount } = renderFrame(frameHost(), { variant: "page" });
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    const ask = (on: boolean) =>
      act(() => {
        window.dispatchEvent(
          new MessageEvent("message", {
            data: { kind: "frame-fullscreen", on },
            source: iframe.contentWindow,
          })
        );
      });
    expect(setWindowFullscreen).not.toHaveBeenCalled();

    ask(true);
    expect(vi.mocked(setWindowFullscreen).mock.calls).toEqual([[true]]);

    // The Frame's own exit restores the window.
    ask(false);
    expect(vi.mocked(setWindowFullscreen).mock.calls).toEqual([[true], [false]]);

    // Leaving the page while full screen restores it too.
    ask(true);
    unmount();
    expect(vi.mocked(setWindowFullscreen).mock.calls).toEqual([[true], [false], [true], [false]]);
  });

  it("keeps an embedded Frame in its fixed 16rem box without fill", () => {
    const { container } = renderFrame(frameHost());
    const box = container.querySelector("[aria-busy]") as HTMLElement;
    expect(box.classList.contains("h-64")).toBe(true);
    expect(box.classList.contains("min-h-64")).toBe(false);
    expect(box.classList.contains("flex-1")).toBe(false);
  });

  it("lets an embedded Frame fill the remaining page height with fill", () => {
    const { container } = render(
      <PluginFrame
        runtime={frameHost()}
        src="ui/index.html"
        title="Custom report"
        variant="embedded"
        fill
      />
    );
    const wrapper = container.querySelector('[data-plugin-frame="embedded"]') as HTMLElement;
    const box = wrapper.querySelector("[aria-busy]") as HTMLElement;
    expect(box.classList.contains("h-64")).toBe(false);
    expect(box.classList.contains("min-h-64")).toBe(true);
    expect(box.classList.contains("flex-1")).toBe(true);
    expect(wrapper.classList.contains("flex-1")).toBe(true);
    expect(wrapper.classList.contains("min-h-0")).toBe(true);
  });

  it("renders a named iframe that can only run scripts", () => {
    const { container } = renderFrame(frameHost());
    const iframe = container.querySelector("iframe");
    expect(iframe).not.toBeNull();
    expect(iframe?.getAttribute("sandbox")).toBe("allow-scripts");
    expect(iframe?.getAttribute("sandbox")).not.toContain("allow-same-origin");
    expect(iframe?.title).toBe("Custom report");
  });

  it("on load posts the frame-load message with one transferred port and sends port B to the Worker", () => {
    const host = frameHost();
    const { container } = renderFrame(host);
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    const win = iframe.contentWindow as Window;
    const postMessage = vi.spyOn(win, "postMessage").mockImplementation(() => {});

    iframe.dispatchEvent(new Event("load"));

    expect(postMessage).toHaveBeenCalledTimes(1);
    const [message, origin, transfer] = postMessage.mock.calls[0] as unknown as [
      { kind: string; html: string },
      string,
      Transferable[],
    ];
    expect(origin).toBe("*");
    expect(message.kind).toBe(FRAME_LOAD_MESSAGE.kind);
    expect(message.html).toBe("ui/index.html");
    expect(transfer).toHaveLength(1);

    expect(host.sendFrame).toHaveBeenCalledTimes(1);
    const [frameId, src, port] = (host.sendFrame as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(String(frameId)).toMatch(/^frame:/);
    expect(src).toBe("ui/index.html");
    // Port B is the other end of the channel, never the port posted to the Frame.
    expect(port).not.toBe(transfer[0]);
  });

  it("loads a frame whose src carries a `./` prefix, posting the normalized path", () => {
    const host = frameHost();
    const { container } = render(
      <PluginFrame runtime={host} src="./ui/index.html" title="Custom report" variant="page" />
    );
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    const win = iframe.contentWindow as Window;
    const postMessage = vi.spyOn(win, "postMessage").mockImplementation(() => {});

    iframe.dispatchEvent(new Event("load"));

    const [message] = postMessage.mock.calls[0] as unknown as [{ kind: string; html: string }];
    expect(message.html).toBe("ui/index.html");
    expect(host.sendFrame).toHaveBeenCalledTimes(1);
  });

  it("closes the previous channel before a second load opens a new one", () => {
    const close = vi.spyOn(MessagePort.prototype, "close");
    const host = frameHost();
    const { container } = renderFrame(host);
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    const win = iframe.contentWindow as Window;
    vi.spyOn(win, "postMessage").mockImplementation(() => {});

    iframe.dispatchEvent(new Event("load"));
    iframe.dispatchEvent(new Event("load"));

    // The first frame-load's MessageChannel is done once the Frame reloads: its
    // two ports are closed before the second channel is created.
    expect(close).toHaveBeenCalledTimes(2);
    expect(host.sendFrame).toHaveBeenCalledTimes(2);
    close.mockRestore();
  });

  it("ignores a frame-ready from a foreign window and accepts its own", () => {
    const { container } = renderFrame(frameHost());
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    const busy = container.querySelector("[aria-busy]");
    expect(busy?.getAttribute("aria-busy")).toBe("true");

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", { data: { kind: FRAME_READY_MESSAGE.kind }, source: window })
      );
    });
    expect(busy?.getAttribute("aria-busy")).toBe("true");

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { kind: FRAME_READY_MESSAGE.kind },
          source: iframe.contentWindow,
        })
      );
    });
    expect(busy?.getAttribute("aria-busy")).toBe("false");
  });

  it("closes both ports and removes the iframe on unmount", () => {
    const close = vi.spyOn(MessagePort.prototype, "close");
    const { container, unmount } = renderFrame(frameHost());
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    const win = iframe.contentWindow as Window;
    vi.spyOn(win, "postMessage").mockImplementation(() => {});
    iframe.dispatchEvent(new Event("load"));

    unmount();

    expect(container.querySelector("iframe")).toBeNull();
    expect(close.mock.calls.length).toBeGreaterThanOrEqual(2);
    close.mockRestore();
  });

  it("is reachable by Tab from the preceding control", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <div>
        <button type="button">Before</button>
        <PluginFrame
          runtime={frameHost()}
          src="ui/index.html"
          title="Custom report"
          variant="embedded"
        />
      </div>
    );
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;

    await user.tab();
    expect(document.activeElement).toBe(container.querySelector("button"));
    await user.tab();
    expect(document.activeElement).toBe(iframe);
  });

  // The shim drops its focused element on this message, so Firefox cannot
  // restore it on the next Tab in and trap Shift+Tab inside the Frame.
  it("tells the Frame when Shift+Tab moves focus out to a host control", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <div>
        <button type="button">Before</button>
        <PluginFrame
          runtime={frameHost()}
          src="ui/index.html"
          title="Custom report"
          variant="embedded"
        />
      </div>
    );
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    const posted = vi.spyOn(iframe.contentWindow as Window, "postMessage");
    await user.tab();
    await user.tab();
    expect(document.activeElement).toBe(iframe);
    posted.mockClear();

    await user.tab({ shift: true });

    expect(document.activeElement).toBe(container.querySelector("button"));
    expect(posted).toHaveBeenCalledWith({ kind: FRAME_HOST_FOCUS_MESSAGE.kind }, "*");
  });

  it("tells the Frame nothing when focus enters it", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <div>
        <button type="button">Before</button>
        <PluginFrame
          runtime={frameHost()}
          src="ui/index.html"
          title="Custom report"
          variant="embedded"
        />
      </div>
    );
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    await user.tab();
    const posted = vi.spyOn(iframe.contentWindow as Window, "postMessage");

    await user.tab();

    expect(document.activeElement).toBe(iframe);
    expect(posted).not.toHaveBeenCalledWith({ kind: FRAME_HOST_FOCUS_MESSAGE.kind }, "*");
  });
});

// The live theme-token bridge (#454 unit U4, D3). jsdom does not apply the
// stylesheet, so a real theme flip (which swaps values through `.dark`) is
// simulated the way the app's own writers do it: the inline custom property on
// the root changes, which is the attribute the hook observes.
describe("PluginFrame theme tokens", () => {
  function loadedFrame() {
    document.documentElement.style.setProperty("--color-primary", "#101010");
    const host = frameHost();
    const rendered = renderFrame(host);
    const iframe = rendered.container.querySelector("iframe") as HTMLIFrameElement;
    const win = iframe.contentWindow as Window;
    const postMessage = vi.spyOn(win, "postMessage").mockImplementation(() => {});
    return { ...rendered, iframe, win, postMessage };
  }

  it("carries the current tokens on frame-load", async () => {
    const { iframe, postMessage } = loadedFrame();

    await act(async () => {
      iframe.dispatchEvent(new Event("load"));
    });

    const [message] = postMessage.mock.calls[0] as unknown as [
      { kind: string; tokens: Record<string, string> },
    ];
    expect(message.kind).toBe(FRAME_LOAD_MESSAGE.kind);
    expect(message.tokens["--maibuk-color-primary"]).toBe("#101010");
    expect(message.tokens["--maibuk-color-scheme"]).toBe("light");
  });

  it("posts nothing before load, then exactly one frame-theme per change", async () => {
    const { iframe, postMessage } = loadedFrame();

    // A change before the Frame is loaded is not posted.
    await act(async () => {
      document.documentElement.style.setProperty("--color-primary", "#202020");
    });
    expect(postMessage).not.toHaveBeenCalled();

    // Load carries the changed value.
    await act(async () => {
      iframe.dispatchEvent(new Event("load"));
    });
    const afterLoad = postMessage.mock.calls.length;
    expect(afterLoad).toBe(1);
    const loadMessage = postMessage.mock.calls[0][0] as unknown as {
      tokens: Record<string, string>;
    };
    expect(loadMessage.tokens["--maibuk-color-primary"]).toBe("#202020");

    // A change after load posts exactly one frame-theme with the new value.
    await act(async () => {
      document.documentElement.style.setProperty("--color-primary", "#303030");
    });
    expect(postMessage.mock.calls.length).toBe(afterLoad + 1);
    const themeMessage = postMessage.mock.calls[afterLoad][0] as unknown as {
      kind: string;
      tokens: Record<string, string>;
    };
    expect(themeMessage.kind).toBe(FRAME_THEME_MESSAGE.kind);
    expect(themeMessage.tokens["--maibuk-color-primary"]).toBe("#303030");
  });

  it("does not post the same values twice", async () => {
    const { iframe, postMessage } = loadedFrame();
    await act(async () => {
      iframe.dispatchEvent(new Event("load"));
    });
    const afterLoad = postMessage.mock.calls.length;

    // Re-writing the same value is not a change.
    await act(async () => {
      document.documentElement.style.setProperty("--color-primary", "#101010");
    });

    expect(postMessage.mock.calls.length).toBe(afterLoad);
  });

  it("posts nothing after unmount", async () => {
    const { iframe, postMessage, unmount } = loadedFrame();
    await act(async () => {
      iframe.dispatchEvent(new Event("load"));
    });
    const afterLoad = postMessage.mock.calls.length;

    unmount();
    await act(async () => {
      document.documentElement.style.setProperty("--color-primary", "#404040");
    });

    expect(postMessage.mock.calls.length).toBe(afterLoad);
  });
});

// The Frame-to-host key bridge (#760): the shim forwards every key its document
// did not handle, and the host replays it on the iframe so the ordinary
// `useShortcuts` dispatcher runs it like a host key. A Frame is simulated by
// dispatching a window message from its own contentWindow, as above.
describe("PluginFrame forwarded keys", () => {
  const PLUGIN_ID = "maps-test";
  const undoId = `plugin.${PLUGIN_ID}.undo` as CommandId;
  const pencilId = `plugin.${PLUGIN_ID}.pencilTool` as CommandId;
  const globalId = `plugin.${PLUGIN_ID}.globalReport` as CommandId;

  let unregister: (() => void) | null = null;

  beforeEach(() => {
    useShortcutSettingsStore.setState({ shortcuts: structuredClone(DEFAULT_SHORTCUT_SETTINGS) });
    unregister = registerPluginCommands(PLUGIN_ID, {
      defaultLanguage: "en",
      pages: ["map"],
      commands: [
        { id: "undo", label: "Undo", contexts: ["map"], defaults: [["Mod+z"]] },
        { id: "pencilTool", label: "Pencil tool", contexts: ["map"], defaults: [["p"]] },
        { id: "globalReport", label: "Report", contexts: ["global"], defaults: [["Mod+Alt+g"]] },
      ],
    });
  });

  afterEach(() => {
    unregister?.();
    unregister = null;
  });

  function ShortcutFrame({ id, onTrigger }: { id: CommandId; onTrigger: () => void }) {
    useShortcuts([{ id, onTrigger }]);
    return (
      <PluginFrame runtime={frameHost()} src="ui/index.html" title="Custom report" variant="page" />
    );
  }

  function forwardKey(
    iframe: HTMLIFrameElement,
    data: Record<string, unknown>,
    source: Window | null = iframe.contentWindow
  ) {
    act(() => {
      // A key reaches the Frame only while the Frame holds focus.
      if (document.activeElement !== iframe && source === iframe.contentWindow) iframe.focus();
      window.dispatchEvent(
        new MessageEvent("message", { data: { kind: FRAME_KEY_MESSAGE, ...data }, source })
      );
    });
  }

  it("runs a bound map Command once for a forwarded Mod+Z", () => {
    const onTrigger = vi.fn();
    const { container } = render(<ShortcutFrame id={undoId} onTrigger={onTrigger} />);
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;

    forwardKey(iframe, { key: "z", code: "KeyZ", ctrlKey: true });

    expect(onTrigger).toHaveBeenCalledTimes(1);
  });

  it("runs a forwarded global Command", () => {
    const onTrigger = vi.fn();
    const { container } = render(<ShortcutFrame id={globalId} onTrigger={onTrigger} />);
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;

    forwardKey(iframe, { key: "g", code: "KeyG", ctrlKey: true, altKey: true });

    expect(onTrigger).toHaveBeenCalledTimes(1);
  });

  it("runs no bare page Command for a forwarded key marked typing", () => {
    const onTrigger = vi.fn();
    const { container } = render(<ShortcutFrame id={pencilId} onTrigger={onTrigger} />);
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;

    forwardKey(iframe, { key: "p", code: "KeyP", typing: false });
    expect(onTrigger).toHaveBeenCalledTimes(1);

    forwardKey(iframe, { key: "p", code: "KeyP", typing: true });
    expect(onTrigger).toHaveBeenCalledTimes(1);
  });

  it("still leaves Frame fullscreen on a forwarded Escape", () => {
    const { container } = render(<ShortcutFrame id={undoId} onTrigger={vi.fn()} />);
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    const wrapper = container.querySelector('[data-plugin-frame="page"]') as HTMLElement;

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { kind: "frame-fullscreen", on: true },
          source: iframe.contentWindow,
        })
      );
    });
    expect(wrapper.dataset.fullscreen).toBe("true");

    forwardKey(iframe, { key: "Escape", code: "Escape" });

    expect(wrapper.dataset.fullscreen).toBeUndefined();
  });

  it("replays no forwarded key once focus has left the Frame", () => {
    // A busy Frame posts the key late: by then Shift+Tab has moved focus to a
    // host control, and replaying the key would act on that control instead.
    const onTrigger = vi.fn();
    const { container } = render(
      <>
        <button type="button">Host control</button>
        <ShortcutFrame id={undoId} onTrigger={onTrigger} />
      </>
    );
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;
    const hostControl = screen.getByRole("button", { name: "Host control" });
    act(() => hostControl.focus());

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { kind: FRAME_KEY_MESSAGE, key: "z", code: "KeyZ", ctrlKey: true },
          source: iframe.contentWindow,
        })
      );
    });

    expect(onTrigger).not.toHaveBeenCalled();
    expect(hostControl).toHaveFocus();
  });

  it("ignores a frame-key message from another window", () => {
    const onTrigger = vi.fn();
    const { container } = render(<ShortcutFrame id={undoId} onTrigger={onTrigger} />);
    const iframe = container.querySelector("iframe") as HTMLIFrameElement;

    forwardKey(iframe, { key: "z", code: "KeyZ", ctrlKey: true }, window);

    expect(onTrigger).not.toHaveBeenCalled();
  });
});
