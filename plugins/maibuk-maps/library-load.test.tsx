import { act, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ASSETS_KEY, CUSTOM_FILLS_KEY } from "./assets";
import en from "./locales/runtime/en.json";
import es from "./locales/runtime/es.json";
import { MAP_PAGE_ID } from "./runtime";
import { editorHostFor, frameStandIn, mapStorage } from "./test-support";

function stubGet(storage: Map<string, unknown>, key: string, respond: () => unknown): void {
  const original = storage.get.bind(storage);
  storage.get = ((candidate: string) =>
    candidate === key ? respond() : original(candidate)) as typeof storage.get;
}

async function openMapPage(storage: Map<string, unknown>, language = "en") {
  const { host, runtime } = editorHostFor(storage, language);
  expect(await runtime.openMap("m1")).toBe(true);
  frameStandIn(runtime.editor);
  const page = await host.renderPage(MAP_PAGE_ID);
  const placeLabel = (language === "es" ? es : en)["place.label"];
  await screen.findByRole("button", { name: placeLabel });
  return { host, page };
}

describe("Map page Library load", () => {
  it.each([
    ["assets", ASSETS_KEY],
    ["Custom Fills", CUSTOM_FILLS_KEY],
  ])("warns once and still draws the editor when %s cannot be loaded", async (_label, key) => {
    const storage = mapStorage([]);
    stubGet(storage, key, () => {
      throw new Error("library-boom");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { host, page } = await openMapPage(storage);
    try {
      await waitFor(() =>
        expect(host.notifications).toEqual([
          { variant: "error", message: en["library.loadFailed"] },
        ])
      );
      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]?.[1]).toMatchObject({
        code: "internal-error",
        method: "storage.get",
      });
      expect(screen.getByRole("button", { name: en["place.label"] })).toBeInTheDocument();

      await page.unmount();
    } finally {
      warn.mockRestore();
      await host.stop();
    }
  });

  it("shows nothing when the Library loads", async () => {
    const storage = mapStorage([]);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { host, page } = await openMapPage(storage);
    try {
      await host.broker.request("health.check", null);
      await host.broker.request("health.check", null);

      expect(host.notifications).toEqual([]);
      expect(warn).not.toHaveBeenCalled();

      await page.unmount();
    } finally {
      warn.mockRestore();
      await host.stop();
    }
  });

  it("shows the notice in the author's language when it resolves after the editor opened", async () => {
    const storage = mapStorage([]);
    let rejectLoad: (error: Error) => void = () => {};
    const pending = new Promise<unknown>((_resolve, reject) => {
      rejectLoad = reject;
    });
    stubGet(storage, ASSETS_KEY, () => pending);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { host, page } = await openMapPage(storage, "es");
    try {
      await act(async () => {
        rejectLoad(new Error("library-boom"));
      });

      await waitFor(() =>
        expect(host.notifications).toEqual([
          { variant: "error", message: es["library.loadFailed"] },
        ])
      );
      expect(warn).toHaveBeenCalledTimes(1);

      await page.unmount();
    } finally {
      warn.mockRestore();
      await host.stop();
    }
  });

  it("shows the notice in Spanish when the load fails before the language state settles", async () => {
    const storage = mapStorage([]);
    stubGet(storage, ASSETS_KEY, () => {
      throw new Error("library-boom");
    });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { host, page } = await openMapPage(storage, "es");
    try {
      await waitFor(() =>
        expect(host.notifications).toEqual([
          { variant: "error", message: es["library.loadFailed"] },
        ])
      );
      expect(warn).toHaveBeenCalledTimes(1);

      await page.unmount();
    } finally {
      warn.mockRestore();
      await host.stop();
    }
  });

  it("logs a load that fails after unmount without showing a notice", async () => {
    const storage = mapStorage([]);
    let rejectLoad: (error: Error) => void = () => {};
    const pending = new Promise<unknown>((_resolve, reject) => {
      rejectLoad = reject;
    });
    stubGet(storage, ASSETS_KEY, () => pending);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { host, page } = await openMapPage(storage);
    try {
      await page.unmount();
      await act(async () => {
        rejectLoad(new Error("library-boom"));
      });

      await waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
      expect(host.notifications).toEqual([]);
    } finally {
      warn.mockRestore();
      await host.stop();
    }
  });
});
