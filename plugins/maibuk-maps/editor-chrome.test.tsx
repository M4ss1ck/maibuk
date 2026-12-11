import { type ReactElement } from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import en from "./locales/runtime/en.json";
import { format } from "./i18n";
import { MAP_PAGE_ID } from "./runtime";
import {
  mapStorage,
  openEditor,
  selectRow,
  chooseRowMenu,
  tabTo,
  pickTool,
  openLayers,
  closeLayers,
} from "./test-support";

vi.mock("@/components/ui/Tooltip", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui/Tooltip")>()),
  Tooltip: ({ children }: { children: ReactElement }) => children,
}));

describe("the floating editor's chrome (#778)", () => {
  it("picks a belt tool and opens the Layers card by keyboard", async () => {
    const storage = mapStorage([]);
    const { host, runtime } = await openEditor(storage);
    const page = await host.renderPage(MAP_PAGE_ID);
    try {
      const user = userEvent.setup({ delay: null });
      await pickTool(user, en["tools.pencil"]);
      expect(runtime.editor?.getSnapshot().tool).toBe("pencil");

      expect(screen.queryByRole("list")).toBeNull();
      await openLayers(user);
      await screen.findByRole("list");

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("places a Stamp from Insert, deletes it from a Layers row, and shuts Layers by keyboard", async () => {
    const storage = mapStorage([]);
    const { host, runtime } = await openEditor(storage);
    const page = await host.renderPage(MAP_PAGE_ID);
    try {
      const user = userEvent.setup({ delay: null });
      await pickTool(user, en["tools.insert"]);
      const place = await screen.findByRole("button", {
        name: format(en["properties.placeStamp"], { stamp: en["stamp.capital"] }),
      });
      await tabTo(user, place, 120);
      await user.keyboard("{Enter}");
      await waitFor(() => expect(runtime.editor?.getSnapshot().elements).toHaveLength(1));
      expect(runtime.editor?.getSnapshot().elements[0]).toMatchObject({
        kind: "stamp",
        name: en["stamp.capital"],
        transform: { x: 76.2, y: 114.3 },
      });

      await selectRow(user, en["stamp.capital"]);
      await chooseRowMenu(user, en["elements.delete"]);
      await waitFor(() => expect(runtime.editor?.getSnapshot().elements).toEqual([]));

      await closeLayers(user);
      await waitFor(() => expect(screen.queryByRole("list")).toBeNull());

      await page.unmount();
    } finally {
      await host.stop();
    }
  });

  it("minimises Properties to one icon and restores it by keyboard", async () => {
    const storage = mapStorage([]);
    const { host } = await openEditor(storage);
    const page = await host.renderPage(MAP_PAGE_ID);
    try {
      const user = userEvent.setup({ delay: null });
      await pickTool(user, en["tools.pen"]);
      const minimise = await screen.findByRole("button", {
        name: en["chrome.minimiseProperties"],
      });
      await tabTo(user, minimise, 120);
      await user.keyboard("{Enter}");
      const restore = await screen.findByRole("button", { name: en["chrome.restoreProperties"] });
      expect(screen.queryByLabelText(en["properties.lineStyle"])).toBeNull();
      await tabTo(user, restore, 120);
      await user.keyboard("{Enter}");
      await screen.findByRole("button", { name: en["chrome.minimiseProperties"] });
      await screen.findByLabelText(en["properties.lineStyle"]);

      await page.unmount();
    } finally {
      await host.stop();
    }
  });
});
