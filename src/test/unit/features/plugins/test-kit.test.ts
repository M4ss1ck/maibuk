// @vitest-environment jsdom
// biome-ignore-all lint/correctness/noComponentHookFactories: each test declares the component it renders, once.

import { readFileSync } from "node:fs";
import { Blob as NodeBlob } from "node:buffer";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect, useState, createElement, Fragment } from "react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { hashPluginDirectory } from "@/features/plugins/directory-hash";
import { parsePluginManifest } from "@/features/plugins/manifest-validate";
import { createTestHost } from "@/features/plugins/test-kit";
import type { PluginManifest, TestFrame } from "@/features/plugins/types";
import { PLUGIN_READY_MESSAGE } from "@/plugin-sdk/protocol";
import { createPluginClient, type PluginEndpointRequest, type PluginFrame } from "@/plugin-sdk";
import { ui } from "@/plugin-sdk/ui";
import { servePluginUi } from "@/plugin-sdk/ui-serve";
import "@/i18n";
import { readFolderFiles } from "@/test/support/plugin-fixtures";

const FIXTURE_DIR = resolve(process.cwd(), "e2e/fixtures/plugins/tracer");
const LEAK_URL = "https://tracer.invalid/leak";

interface TracerFixture {
  setup(port: MessagePort, options?: { fetch?: (url: string) => Promise<unknown> }): void;
}

async function loadFixture(): Promise<TracerFixture> {
  return (await import(
    /* @vite-ignore */ pathToFileURL(join(FIXTURE_DIR, "index.js")).href
  )) as TracerFixture;
}

function fixtureManifest() {
  const result = parsePluginManifest(readFileSync(join(FIXTURE_DIR, "manifest.json"), "utf8"));
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.manifest;
}

const BOOK = {
  id: "b1",
  title: "Dune",
  subtitle: null,
  authorName: "Frank",
  genre: null,
  language: "en",
  wordCount: 10,
  targetWordCount: null,
  status: "draft" as const,
  updatedAt: 0,
};

describe("createTestHost()", () => {
  it("drives the tracer fixture over the real broker and records its call", async () => {
    const fixture = await loadFixture();
    const host = createTestHost({ manifest: fixtureManifest(), library: {} });
    try {
      const fetchImpl = vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      });
      fixture.setup(host.port, { fetch: fetchImpl });

      await expect(host.broker.request("health.check", {})).resolves.toBe("pong");
      await vi.waitFor(() => {
        expect(host.notifications).toEqual([
          {
            variant: "info",
            message: "tracer ready; direct fetch: refused (TypeError: Failed to fetch)",
          },
        ]);
      });
      expect(fetchImpl).toHaveBeenCalledWith(LEAK_URL);
    } finally {
      await host.stop();
    }
  });

  it("serves the in-memory Library to a client with the real method table", async () => {
    const host = createTestHost({
      manifest: {
        ...fixtureManifest(),
        permissions: { required: ["library:read"], optional: [] },
      },
      permissions: ["library:read"],
      library: { books: [BOOK] },
    });
    try {
      const client = createPluginClient(host.port);
      await expect(client.library.books.list()).resolves.toEqual([BOOK]);
      await expect(client.library.books.get({ bookId: "b1" })).resolves.toEqual(BOOK);
      await expect(client.library.books.get({ bookId: "absent" })).resolves.toBeNull();
    } finally {
      await host.stop();
    }
  });

  it("refuses a Library call while its Plugin Permission is not granted", async () => {
    const host = createTestHost({
      manifest: {
        ...fixtureManifest(),
        permissions: { required: ["library:read"], optional: [] },
      },
      permissions: [],
      library: { books: [BOOK] },
    });
    try {
      const client = createPluginClient(host.port);
      await expect(client.library.books.list()).rejects.toMatchObject({
        code: "permission-denied",
      });
    } finally {
      await host.stop();
    }
  });

  it("carries the locale overrides the host renderer will apply", async () => {
    const host = createTestHost({
      manifest: fixtureManifest(),
      locale: { "commands.hello.label": "Hola" },
    });
    try {
      expect(host.locale).toEqual({ "commands.hello.label": "Hola" });
    } finally {
      await host.stop();
    }
  });

  it("serves Chapters, Notes, and Canvases, with content on the get", async () => {
    const host = createTestHost({
      manifest: {
        ...fixtureManifest(),
        permissions: { required: ["library:read"], optional: [] },
      },
      permissions: ["library:read"],
      library: {
        books: [BOOK],
        chapters: [
          {
            id: "c1",
            bookId: "b1",
            title: "One",
            order: 0,
            parentId: null,
            wordCount: 2,
            chapterType: "chapter",
            status: "draft",
            updatedAt: 1_000,
            content: { text: "Hello", html: "<p>Hello</p>" },
          },
        ],
        notes: [
          {
            id: "n1",
            bookId: "b1",
            title: "Note",
            language: "en",
            tags: ["a"],
            wordCount: 1,
            updatedAt: 2_000,
          },
        ],
        canvases: [{ id: "cv1", bookId: null, title: "Board", updatedAt: 3_000 }],
      },
    });
    try {
      const client = createPluginClient(host.port);
      await expect(client.library.chapters.list({ bookId: "b1" })).resolves.toEqual([
        {
          id: "c1",
          bookId: "b1",
          title: "One",
          order: 0,
          parentId: null,
          wordCount: 2,
          chapterType: "chapter",
          status: "draft",
          updatedAt: 1_000,
        },
      ]);
      await expect(client.library.chapters.get({ chapterId: "c1" })).resolves.toMatchObject({
        id: "c1",
        content: { text: "Hello", html: "<p>Hello</p>" },
      });
      await expect(client.library.notes.list({})).resolves.toEqual([
        {
          id: "n1",
          bookId: "b1",
          title: "Note",
          language: "en",
          tags: ["a"],
          wordCount: 1,
          updatedAt: 2_000,
        },
      ]);
      await expect(client.library.notes.get({ noteId: "n1" })).resolves.toMatchObject({ id: "n1" });
      await expect(client.library.canvases.list({})).resolves.toEqual([
        { id: "cv1", bookId: null, title: "Board", updatedAt: 3_000 },
      ]);
      await expect(client.library.canvases.get({ canvasId: "cv1" })).resolves.toMatchObject({
        id: "cv1",
      });
      await expect(client.library.canvases.get({ canvasId: "absent" })).resolves.toBeNull();
    } finally {
      await host.stop();
    }
  });

  it("reads and writes this Plugin's storage namespace", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);
      await expect(client.storage.get({ key: "missing" })).resolves.toBeNull();
      await expect(client.storage.set({ key: "b", value: [1, 2] })).resolves.toBeNull();
      await expect(client.storage.set({ key: "a", value: { ok: true } })).resolves.toBeNull();
      await expect(client.storage.get({ key: "b" })).resolves.toEqual([1, 2]);
      await expect(client.storage.keys({})).resolves.toEqual(["a", "b"]);
      await client.storage.delete({ key: "b" });
      await expect(client.storage.keys({})).resolves.toEqual(["a"]);
    } finally {
      await host.stop();
    }
  });

  it("serves this Plugin's secrets write-only and the shared clipboard", async () => {
    const secrets = new Map<string, string>();
    const host = createTestHost({
      manifest: {
        ...fixtureManifest(),
        permissions: { required: ["secrets", "clipboard"], optional: [] },
      },
      permissions: ["secrets", "clipboard"],
      secrets,
      clipboard: "seeded",
    });
    try {
      const client = createPluginClient(host.port);

      await expect(client.clipboard.readText()).resolves.toBe("seeded");
      await expect(client.clipboard.writeText({ text: "written" })).resolves.toBeNull();
      expect(host.clipboard).toBe("written");
      host.setClipboard("seeded again");
      await expect(client.clipboard.readText()).resolves.toBe("seeded again");

      await expect(client.secrets.listNames()).resolves.toEqual([]);
      await expect(client.secrets.set({ name: "token", value: "s3cret" })).resolves.toBeNull();
      await expect(client.secrets.listNames()).resolves.toEqual(["token"]);
      expect(secrets.get("token")).toBe("s3cret");
      await expect(client.secrets.delete({ name: "token" })).resolves.toBeNull();
      await expect(client.secrets.listNames()).resolves.toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("records navigation.openEntity with its reveal range", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);
      await client.navigation.openEntity({ entity: { kind: "chapter", id: "c1" } });
      await client.navigation.openEntity({
        entity: { kind: "book", id: "b1" },
        reveal: { from: 3, to: 9 },
      });
      expect(host.navigations).toEqual([
        { entity: { kind: "chapter", id: "c1" } },
        { entity: { kind: "book", id: "b1" }, reveal: { from: 3, to: 9 } },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("opens a Plugin page with no Plugin Permissions, its own or another installed Plugin's", async () => {
    const host = createTestHost({
      manifest: {
        ...fixtureManifest(),
        permissions: { required: ["library:read"], optional: [] },
      },
      permissions: [],
    });
    try {
      const client = createPluginClient(host.port);
      await expect(client.navigation.openPage({ pageId: "report" })).resolves.toEqual({
        status: "opened",
      });
      await expect(
        client.navigation.openPage({ pageId: "panel", pluginId: "other" })
      ).resolves.toEqual({ status: "opened" });
      expect(host.pageNavigations).toEqual([
        { pluginId: "tracer", pageId: "report" },
        { pluginId: "other", pageId: "panel" },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("answers navigation.return only while a return target is set, recording each call", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);
      await expect(client.navigation.return()).resolves.toEqual({ status: "none" });
      host.setReturnTarget("Plot");
      await expect(client.navigation.return()).resolves.toEqual({ status: "returned" });
      host.setReturnTarget(null);
      await expect(client.navigation.return()).resolves.toEqual({ status: "none" });
      expect(host.returns).toEqual([
        { pluginId: "tracer", status: "none" },
        { pluginId: "tracer", status: "returned" },
        { pluginId: "tracer", status: "none" },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("refuses navigation.openEntity with library-unavailable while the Tutorial runs", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);
      host.setLibraryAvailable(false);
      await expect(
        client.navigation.openEntity({ entity: { kind: "book", id: "b1" } })
      ).rejects.toMatchObject({ code: "library-unavailable" });
      expect(host.navigations).toEqual([]);
      host.setLibraryAvailable(true);
      await client.navigation.openEntity({ entity: { kind: "book", id: "b1" } });
      expect(host.navigations).toEqual([{ entity: { kind: "book", id: "b1" } }]);
    } finally {
      await host.stop();
    }
  });

  it("refuses a Library call with library-unavailable while the Tutorial runs", async () => {
    const host = createTestHost({
      manifest: {
        ...fixtureManifest(),
        permissions: { required: ["library:read"], optional: [] },
      },
      permissions: ["library:read"],
      library: { books: [BOOK] },
    });
    try {
      const client = createPluginClient(host.port);
      host.setLibraryAvailable(false);
      await expect(client.library.books.list()).rejects.toMatchObject({
        code: "library-unavailable",
      });
      await expect(client.storage.keys({})).rejects.toMatchObject({ code: "library-unavailable" });
      host.setLibraryAvailable(true);
      await expect(client.library.books.list()).resolves.toEqual([BOOK]);
    } finally {
      await host.stop();
    }
  });

  it("refuses a call whose params break the row's schema", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);
      await expect(
        (client.library.books.get as (params: unknown) => Promise<unknown>)({})
      ).rejects.toMatchObject({ code: "invalid-params" });
      await expect(
        (client.navigation.openEntity as (params: unknown) => Promise<unknown>)({
          entity: { kind: "planet", id: "x" },
        })
      ).rejects.toMatchObject({ code: "invalid-params" });
    } finally {
      await host.stop();
    }
  });

  it("rate-limits notifications to one per 5 s", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);
      await client.notifications.show({ variant: "info", message: "one" });
      await expect(
        client.notifications.show({ variant: "info", message: "two" })
      ).rejects.toMatchObject({ code: "rate-limited" });
      expect(host.notifications).toEqual([{ variant: "info", message: "one" }]);
    } finally {
      await host.stop();
    }
  });
});

describe("createTestHost() events and language", () => {
  it("delivers the current language on subscription, and every later change", async () => {
    const host = createTestHost({ manifest: fixtureManifest(), language: "en" });
    try {
      const client = createPluginClient(host.port);
      const seen: string[] = [];
      const off = await client.on("language.changed", (payload) => seen.push(payload.language));

      await vi.waitFor(() => expect(seen).toEqual(["en"]));
      host.setLanguage("es");
      host.setLanguage("en");
      host.setLanguage("es");
      await vi.waitFor(() => expect(seen).toEqual(["en", "es", "en", "es"]));
      await off();
    } finally {
      await host.stop();
    }
  });

  it("hands a Plugin activated after a change the new value, not a startup snapshot", async () => {
    const host = createTestHost({ manifest: fixtureManifest(), language: "en" });
    try {
      host.setLanguage("es");
      const client = createPluginClient(host.port);
      const seen: string[] = [];
      await client.on("language.changed", (payload) => seen.push(payload.language));

      await vi.waitFor(() => expect(seen).toEqual(["es"]));
      await expect(client.language.get({})).resolves.toEqual({ language: "es" });
    } finally {
      await host.stop();
    }
  });

  it("replays the return target on subscription, and every later change", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);
      const seen: (string | null)[] = [];
      const off = await client.on("navigation.returnTargetChanged", (payload) =>
        seen.push(payload.label)
      );

      await vi.waitFor(() => expect(seen).toEqual([null]));
      host.setReturnTarget("Plot");
      host.setReturnTarget("Plot");
      host.setReturnTarget(null);
      await vi.waitFor(() => expect(seen).toEqual([null, "Plot", null]));
      await off();
    } finally {
      await host.stop();
    }
  });

  it("does not reject a Plugin that never subscribes to language", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);
      host.setLanguage("es");
      await expect(client.language.get({})).resolves.toEqual({ language: "es" });
      expect(host.broker.stopped).toBe(false);
    } finally {
      await host.stop();
    }
  });

  it("reads the appearance, replays it on subscription, and delivers every change", async () => {
    const host = createTestHost({
      manifest: fixtureManifest(),
      appearance: { colorScheme: "light", eink: false },
    });
    try {
      const client = createPluginClient(host.port);
      const seen: { colorScheme: "light" | "dark"; eink: boolean }[] = [];
      const off = await client.on("appearance.changed", (payload) => seen.push(payload));

      await vi.waitFor(() => expect(seen).toEqual([{ colorScheme: "light", eink: false }]));
      host.setAppearance({ colorScheme: "dark", eink: false });
      host.setAppearance({ colorScheme: "dark", eink: true });
      await vi.waitFor(() =>
        expect(seen).toEqual([
          { colorScheme: "light", eink: false },
          { colorScheme: "dark", eink: false },
          { colorScheme: "dark", eink: true },
        ])
      );
      await expect(client.appearance.get({})).resolves.toEqual({
        colorScheme: "dark",
        eink: true,
      });
      await off();
    } finally {
      await host.stop();
    }
  });

  it("delivers library.changed per entity and in bulk, and availability ungated", async () => {
    const host = createTestHost({
      manifest: {
        ...fixtureManifest(),
        permissions: { required: ["library:read"], optional: [] },
      },
      permissions: ["library:read"],
    });
    try {
      const client = createPluginClient(host.port);
      const changes: unknown[] = [];
      const availability: boolean[] = [];
      await client.on("library.changed", (payload) => changes.push(payload));
      await client.on("library.availabilityChanged", (payload) =>
        availability.push(payload.available)
      );

      expect(
        host.broker.emit("library.changed", {
          entity: "book",
          id: "b1",
          origin: "local",
          kind: "content",
        })
      ).toBe(true);
      expect(host.broker.emit("library.changed", { scope: "all", reason: "restore" })).toBe(true);
      expect(host.broker.emit("library.availabilityChanged", { available: false })).toBe(true);

      await vi.waitFor(() => {
        expect(changes).toEqual([
          { entity: "book", id: "b1", origin: "local", kind: "content" },
          { scope: "all", reason: "restore" },
        ]);
        expect(availability).toEqual([false]);
      });

      host.stopWorker();
      expect(host.broker.emit("library.availabilityChanged", { available: true })).toBe(false);
    } finally {
      await host.stop();
    }
  });
});

describe("createTestHost() permissions", () => {
  function permissionsManifest(): PluginManifest {
    return {
      ...fixtureManifest(),
      permissions: { required: ["library:read"], optional: ["editor:read"] },
    };
  }

  it("lists the Plugin's granted permissions, and the new list after setGranted (#591)", async () => {
    const host = createTestHost({ manifest: permissionsManifest(), permissions: ["library:read"] });
    try {
      const client = createPluginClient(host.port);
      await expect(client.permissions.granted()).resolves.toEqual({
        permissions: ["library:read"],
      });
      host.setGranted(["library:read", "editor:read"]);
      await expect(client.permissions.granted()).resolves.toEqual({
        permissions: ["library:read", "editor:read"],
      });
    } finally {
      await host.stop();
    }
  });

  it("delivers the current list on subscription, then the new list, and nothing when the set is unchanged (#591)", async () => {
    const host = createTestHost({ manifest: permissionsManifest(), permissions: ["library:read"] });
    try {
      const client = createPluginClient(host.port);
      const seen: string[][] = [];
      const off = await client.on("permissions.changed", (payload) =>
        seen.push(payload.permissions)
      );

      await vi.waitFor(() => expect(seen).toEqual([["library:read"]]));
      host.setGranted(["library:read", "editor:read"]);
      await vi.waitFor(() =>
        expect(seen).toEqual([["library:read"], ["library:read", "editor:read"]])
      );
      host.setGranted(["editor:read", "library:read"]);
      await expect(client.permissions.granted()).resolves.toEqual({
        permissions: ["editor:read", "library:read"],
      });
      expect(seen).toEqual([["library:read"], ["library:read", "editor:read"]]);
      await off();
    } finally {
      await host.stop();
    }
  });
});

describe("renderPage", () => {
  it("renders a Plugin page through the real host renderer, by keyboard alone", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);

      function SearchPage() {
        const [value, setValue] = useState("");
        return createElement(
          Fragment,
          null,
          createElement(ui.Heading, null, "Find"),
          createElement(ui.TextField, {
            label: "Search",
            value,
            onInput: (event: { detail: string }) => setValue(event.detail),
          }),
          createElement(ui.Text, null, `You typed: ${value}`),
          createElement(
            ui.Button,
            {
              onPress: () => {
                void client.notifications.show({ variant: "info", message: value });
              },
            },
            "Go"
          )
        );
      }

      servePluginUi(client, { pages: { main: SearchPage } });

      const page = await host.renderPage("main");
      const user = userEvent.setup();

      await screen.findByRole("heading", { name: "Find" });

      const field = screen.getByRole("textbox", { name: "Search" });
      for (let i = 0; i < 10 && document.activeElement !== field; i++) await user.tab();
      expect(field).toHaveFocus();
      await user.keyboard("dune");
      await screen.findByText("You typed: dune");

      const go = screen.getByRole("button", { name: "Go" });
      for (let i = 0; i < 10 && document.activeElement !== go; i++) await user.tab();
      expect(go).toHaveFocus();
      await user.keyboard("{Enter}");

      await waitFor(() => {
        expect(host.notifications).toContainEqual({ variant: "info", message: "dune" });
      });
      expect(page.violations).toEqual([]);

      await page.unmount();
      await waitFor(() => {
        expect(screen.queryByRole("heading", { name: "Find" })).not.toBeInTheDocument();
      });
    } finally {
      await host.stop();
    }
  });

  it("unmount resolves after the Plugin's page has unmounted", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);
      const cleanups: string[] = [];

      function Page() {
        useEffect(
          () => () => {
            cleanups.push("unmounted");
          },
          []
        );
        return createElement(ui.Text, null, "hi");
      }

      servePluginUi(client, { pages: { main: Page } });

      const page = await host.renderPage("main");
      await page.unmount();
      expect(cleanups).toEqual(["unmounted"]);
    } finally {
      await host.stop();
    }
  });

  it("dismisses an open Modal on Escape after the Worker stops", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);

      function ModalPage() {
        const [open, setOpen] = useState(false);
        return createElement(
          Fragment,
          null,
          createElement(ui.Button, { onPress: () => setOpen(true) }, "Open dialog"),
          createElement(
            ui.Modal,
            { title: "Details", isOpen: open, onOpenChange: () => {} },
            createElement(ui.Text, null, "Modal body")
          )
        );
      }

      servePluginUi(client, { pages: { main: ModalPage } });
      await host.renderPage("main");
      const user = userEvent.setup();

      const trigger = await screen.findByRole("button", { name: "Open dialog" });
      for (let i = 0; i < 10 && document.activeElement !== trigger; i++) await user.tab();
      expect(trigger).toHaveFocus();
      await user.keyboard("{Enter}");
      await screen.findByRole("dialog", { name: "Details" });

      host.stopWorker();

      await user.keyboard("{Escape}");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(document.activeElement).toBe(trigger);
    } finally {
      await host.stop();
    }
  });

  it.each([
    ["TextField", "textbox"],
    ["TextArea", "textbox"],
  ] as const)(
    "gives a Modal's autoFocus %s the focus when the dialog opens (#744)",
    async (component, role) => {
      const host = createTestHost({ manifest: fixtureManifest() });
      try {
        const client = createPluginClient(host.port);

        function FormPage() {
          const [open, setOpen] = useState(false);
          return createElement(
            Fragment,
            null,
            createElement(ui.Button, { onPress: () => setOpen(true) }, "New"),
            createElement(
              ui.Modal,
              {
                title: "New thing",
                isOpen: open,
                onOpenChange: (event: { detail: boolean }) => setOpen(event.detail),
              },
              createElement(ui.Button, { onPress: () => {} }, "Before"),
              createElement(ui[component], { label: "Name", autoFocus: true })
            )
          );
        }

        servePluginUi(client, { pages: { main: FormPage } });
        await host.renderPage("main");
        const user = userEvent.setup();

        const trigger = await screen.findByRole("button", { name: "New" });
        for (let i = 0; i < 10 && document.activeElement !== trigger; i++) await user.tab();
        await user.keyboard("{Enter}");
        const dialog = await screen.findByRole("dialog", { name: "New thing" });
        await waitFor(() => expect(within(dialog).getByRole(role, { name: "Name" })).toHaveFocus());
      } finally {
        await host.stop();
      }
    }
  );

  it("rejects rendering a page the Plugin never declared", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);
      servePluginUi(client, { pages: {} });

      await expect(host.renderPage("missing")).rejects.toThrow("Unknown page missing");
    } finally {
      await host.stop();
    }
  });

  it("renders a Settings row body through the real host renderer, by keyboard alone", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);

      function RowBody() {
        const [on, setOn] = useState(false);
        return createElement(ui.Switch, {
          label: "Threshold",
          isSelected: on,
          onChange: (event: { detail: boolean }) => setOn(event.detail),
        });
      }

      servePluginUi(client, { pages: {}, settingsRows: { threshold: RowBody } });
      const row = await host.renderSettingsRow("threshold");
      const user = userEvent.setup();

      const control = await screen.findByRole("switch", { name: "Threshold" });
      for (let i = 0; i < 10 && document.activeElement !== control; i++) await user.tab();
      expect(control).toHaveFocus();
      await user.keyboard(" ");
      expect(control).toBeChecked();

      await row.unmount();
    } finally {
      await host.stop();
    }
  });

  it("rejects a Settings row the Plugin never declared", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);
      servePluginUi(client, { pages: {}, settingsRows: {} });

      await expect(host.renderSettingsRow("missing")).rejects.toThrow(
        "Unknown Settings row missing"
      );
    } finally {
      await host.stop();
    }
  });

  it("applies the locale override to the manifest it carries", async () => {
    const host = createTestHost({
      manifest: fixtureManifest(),
      locale: { "commands.openReport.label": "Abrir informe" },
    });
    try {
      expect(host.manifest.contributes?.commands?.[0]?.label).toBe("Abrir informe");
    } finally {
      await host.stop();
    }
  });

  describe("a batch the host refuses (#788)", () => {
    function UndeclaredPage() {
      return createElement("div", null, "not a kit element");
    }

    let consoleError: ReturnType<typeof vi.spyOn>;
    beforeEach(() => {
      consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    });
    afterEach(() => {
      consoleError.mockRestore();
    });

    it("logs the refusal at once and fails the page's unmount with its code and message", async () => {
      const host = createTestHost({ manifest: fixtureManifest() });
      try {
        servePluginUi(createPluginClient(host.port), { pages: { main: UndeclaredPage } });
        const page = await host.renderPage("main");
        await waitFor(() => {
          expect(consoleError).toHaveBeenCalledWith(expect.stringContaining("unknown-element"));
        });

        await expect(page.unmount()).rejects.toThrow(
          "The host refused a Remote UI batch from main (unknown-element: The element div is not part of the Maibuk UI kit)"
        );
      } finally {
        await host.stop();
      }
    });

    it("fails stop() with the refusal when the page is still open", async () => {
      const host = createTestHost({ manifest: fixtureManifest() });
      servePluginUi(createPluginClient(host.port), { pages: { main: UndeclaredPage } });
      const page = await host.renderPage("main");
      await waitFor(() => {
        expect(page.violations).toHaveLength(1);
      });

      await expect(host.stop()).rejects.toThrow(/unknown-element/);
    });

    it("only records the refusal when the page allows violations", async () => {
      const host = createTestHost({ manifest: fixtureManifest() });
      try {
        servePluginUi(createPluginClient(host.port), { pages: { main: UndeclaredPage } });
        const page = await host.renderPage("main", { allowViolations: true });
        await waitFor(() => {
          expect(page.violations).toMatchObject([{ code: "unknown-element" }]);
        });

        await page.unmount();
        expect(consoleError).not.toHaveBeenCalled();
      } finally {
        await host.stop();
      }
    });
  });
});

describe("createTestHost() activation", () => {
  it("hands a Plugin the activation startReason the host started it with", async () => {
    const host = createTestHost({ manifest: fixtureManifest(), startReason: "restore" });
    try {
      const client = createPluginClient(host.port);
      await vi.waitFor(() => {
        expect(client.activation).toEqual({ startReason: "restore" });
      });
    } finally {
      await host.stop();
    }
  });

  it("defaults a Plugin's activation startReason to enable", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);
      await vi.waitFor(() => {
        expect(client.activation).toEqual({ startReason: "enable" });
      });
    } finally {
      await host.stop();
    }
  });
});

describe("the tracer fixture and the protocol", () => {
  it("signals readiness with the protocol's ready kind", () => {
    const source = readFileSync(join(FIXTURE_DIR, "index.js"), "utf8");
    expect(source).toContain(PLUGIN_READY_MESSAGE.kind);
  });

  it("matches the committed pin the E2E seed writes into the approval record", async () => {
    const expected = JSON.parse(
      readFileSync(resolve(FIXTURE_DIR, "../tracer.expected.json"), "utf8")
    ) as { hash: string };
    await expect(hashPluginDirectory(readFolderFiles(FIXTURE_DIR))).resolves.toBe(expected.hash);
  });
});

describe("createTestHost() toolbar.setPressed", () => {
  const toggleManifest = () => {
    const manifest = fixtureManifest();
    return {
      ...manifest,
      contributes: {
        toolbarButtons: [
          { id: "toggleHighlights", command: "run", icon: "highlighter", toggle: true },
          { id: "plain", command: "run", icon: "book-open" },
        ],
      },
    };
  };

  it("records a declared Toggle Button's pressed state, as the app's handler does", async () => {
    const host = createTestHost({ manifest: toggleManifest() });
    try {
      const client = createPluginClient(host.port);
      expect(host.toolbarPressed("toggleHighlights")).toBe(false);

      await expect(
        client.toolbar.setPressed({ button: "toggleHighlights", pressed: true })
      ).resolves.toBeNull();
      expect(host.toolbarPressed("toggleHighlights")).toBe(true);

      await client.toolbar.setPressed({ button: "toggleHighlights", pressed: false });
      expect(host.toolbarPressed("toggleHighlights")).toBe(false);
    } finally {
      await host.stop();
    }
  });

  it("refuses an undeclared button and a plain button with invalid-params, recording nothing", async () => {
    const host = createTestHost({ manifest: toggleManifest() });
    try {
      const client = createPluginClient(host.port);
      await expect(
        client.toolbar.setPressed({ button: "missing", pressed: true })
      ).rejects.toMatchObject({ code: "invalid-params", message: "No toolbar button missing" });
      await expect(
        client.toolbar.setPressed({ button: "plain", pressed: true })
      ).rejects.toMatchObject({
        code: "invalid-params",
        message: "Toolbar button plain is not a Toggle Button",
      });
      expect(host.toolbarPressed("missing")).toBe(false);
      expect(host.toolbarPressed("plain")).toBe(false);
    } finally {
      await host.stop();
    }
  });
});

describe("createTestHost() endpoint", () => {
  function serveManifest(): PluginManifest {
    return { ...fixtureManifest(), permissions: { required: ["serve"], optional: [] } };
  }

  it("hands the Plugin a request on its Plugin Endpoint and returns its answer", async () => {
    const host = createTestHost({ manifest: serveManifest() });
    try {
      const client = createPluginClient(host.port);
      client.onEndpointRequest(() => ({
        status: 200,
        headers: { "content-type": "text/plain" },
        body: "pong",
      }));

      const answer = await host.endpoint({ path: "/mcp" });

      expect(answer.status).toBe(200);
      expect(answer.headers).toEqual([["content-type", "text/plain"]]);
      expect(answer.streamed).toBe(false);
      expect(answer.chunks).toEqual([]);
      expect(Array.from(answer.body)).toEqual([112, 111, 110, 103]);
      expect(answer.text()).toBe("pong");
    } finally {
      await host.stop();
    }
  });

  it("collects a streamed answer's chunks in order and joins them in text()", async () => {
    const host = createTestHost({ manifest: serveManifest() });
    try {
      const client = createPluginClient(host.port);
      client.onEndpointRequest(() => ({
        status: 200,
        body: (async function* () {
          yield "one ";
          yield new TextEncoder().encode("two");
          yield " three";
        })(),
      }));

      const answer = await host.endpoint({ path: "/stream" });

      expect(answer.status).toBe(200);
      expect(answer.streamed).toBe(true);
      expect(answer.chunks.map((chunk) => new TextDecoder().decode(chunk))).toEqual([
        "one ",
        "two",
        " three",
      ]);
      expect(new TextDecoder().decode(answer.body)).toBe("one two three");
      expect(answer.text()).toBe("one two three");
    } finally {
      await host.stop();
    }
  });

  it("joins a multi-byte character split across streamed chunks", async () => {
    const host = createTestHost({ manifest: serveManifest() });
    try {
      const client = createPluginClient(host.port);
      const bytes = new TextEncoder().encode("é");
      client.onEndpointRequest(() => ({
        status: 200,
        body: (async function* () {
          yield bytes.slice(0, 1);
          yield bytes.slice(1);
        })(),
      }));

      const answer = await host.endpoint({ path: "/split" });

      expect(answer.chunks.map((chunk) => Array.from(chunk))).toEqual([[195], [169]]);
      expect(Array.from(answer.body)).toEqual(Array.from(bytes));
      expect(answer.text()).toBe("é");
    } finally {
      await host.stop();
    }
  });

  it("reaches the Plugin as sent: method, prefixed path, headers, and body", async () => {
    const host = createTestHost({ manifest: serveManifest() });
    try {
      const client = createPluginClient(host.port);
      const handler = vi.fn((_request: PluginEndpointRequest) => ({ status: 204 }));
      client.onEndpointRequest(handler);

      await host.endpoint({
        method: "POST",
        path: "mcp?x=1",
        headers: [
          ["x-tag", "a"],
          ["x-tag", "b"],
        ],
        body: new TextEncoder().encode("hello"),
      });
      await host.endpoint({ path: "/mcp" });

      const [first, second] = handler.mock.calls.map(([request]) => request);
      expect(first.method).toBe("POST");
      expect(first.path).toBe(`/plugin/${host.manifest.id}/mcp?x=1`);
      expect(first.headers).toEqual([
        ["x-tag", "a"],
        ["x-tag", "b"],
      ]);
      expect(first.text()).toBe("hello");
      expect(Array.from(first.body)).toEqual([104, 101, 108, 108, 111]);
      expect(second.method).toBe("GET");
      expect(second.path).toBe(`/plugin/${host.manifest.id}/mcp`);
      expect(second.headers).toEqual([]);
      expect(second.body.length).toBe(0);
    } finally {
      await host.stop();
    }
  });

  it("answers 404 without asking the Plugin when serve is not granted", async () => {
    const host = createTestHost({ manifest: serveManifest() });
    try {
      const client = createPluginClient(host.port);
      const handler = vi.fn((_request: PluginEndpointRequest) => ({ status: 200 }));
      client.onEndpointRequest(handler);
      host.setGranted([]);

      const denied = await host.endpoint({ path: "/mcp" });

      expect(denied.status).toBe(404);
      expect(denied.text()).toBe("");
      host.setGranted(["serve"]);
      await expect(host.endpoint({ path: "/mcp" })).resolves.toMatchObject({ status: 200 });
      expect(handler).toHaveBeenCalledTimes(1);
    } finally {
      await host.stop();
    }
  });

  it("answers 404 when the Plugin registered no Endpoint handler", async () => {
    const host = createTestHost({ manifest: serveManifest() });
    try {
      createPluginClient(host.port);
      const answer = await host.endpoint({ path: "/mcp" });

      expect(answer.status).toBe(404);
      expect(answer.streamed).toBe(false);
      expect(answer.text()).toBe("");
    } finally {
      await host.stop();
    }
  });

  it("answers 500 when the Endpoint handler throws", async () => {
    const host = createTestHost({ manifest: serveManifest() });
    try {
      const client = createPluginClient(host.port);
      client.onEndpointRequest(() => {
        throw new Error("boom");
      });

      const answer = await host.endpoint({ path: "/mcp" });

      expect(answer.status).toBe(500);
      expect(answer.text()).toBe("");
    } finally {
      await host.stop();
    }
  });

  it("reads a streamed answer chunk by chunk without waiting for its end", async () => {
    const host = createTestHost({ manifest: serveManifest() });
    try {
      const client = createPluginClient(host.port);
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      client.onEndpointRequest(() => ({
        status: 200,
        headers: { "content-type": "text/event-stream" },
        body: (async function* () {
          yield "one ";
          await gate;
          yield "two";
        })(),
      }));

      const stream = host.endpointStream({ path: "/stream" });

      const head = await stream.head;
      expect(head.status).toBe(200);
      expect(head.headers).toEqual([["content-type", "text/event-stream"]]);
      await expect(stream.waitForText("one ")).resolves.toBe("one ");
      release();
      await expect(stream.waitForText("one two")).resolves.toBe("one two");
      expect(stream.chunks().map((chunk) => new TextDecoder().decode(chunk))).toEqual([
        "one ",
        "two",
      ]);
      stream.close();
    } finally {
      await host.stop();
    }
  });
});

describe("createTestHost() endpoint address", () => {
  function serveManifest(): PluginManifest {
    return { ...fixtureManifest(), permissions: { required: ["serve"], optional: [] } };
  }

  function addressOf(host: ReturnType<typeof createTestHost>, port: number): string {
    return `http://127.0.0.1:${port}/plugin/${host.manifest.id}/`;
  }

  it("reads the address the Plugin Endpoint is listening on", async () => {
    const host = createTestHost({ manifest: serveManifest() });
    try {
      const client = createPluginClient(host.port);
      await expect(client.endpoint.address()).resolves.toEqual({ url: null });

      host.setEndpointAddress(41000);
      await expect(client.endpoint.address()).resolves.toEqual({ url: addressOf(host, 41000) });

      host.setEndpointAddress(null);
      await expect(client.endpoint.address()).resolves.toEqual({ url: null });
    } finally {
      await host.stop();
    }
  });

  it("refuses the address read to a Plugin without serve", async () => {
    const host = createTestHost({ manifest: serveManifest() });
    try {
      const client = createPluginClient(host.port);
      host.setGranted([]);

      await expect(client.endpoint.address()).rejects.toMatchObject({
        code: "permission-denied",
        permission: "serve",
      });
    } finally {
      await host.stop();
    }
  });

  it("delivers the address to a subscribed serve Plugin, once per real change", async () => {
    const host = createTestHost({ manifest: serveManifest() });
    try {
      const client = createPluginClient(host.port);
      const seen: (string | null)[] = [];
      const off = await client.on("endpoint.addressChanged", (payload) => seen.push(payload.url));

      await vi.waitFor(() => expect(seen).toEqual([null]));
      host.setEndpointAddress(41000);
      host.setEndpointAddress(41000);
      await vi.waitFor(() => expect(seen).toEqual([null, addressOf(host, 41000)]));
      await off();
    } finally {
      await host.stop();
    }
  });

  it("hands a Plugin that subscribes after the move the current address", async () => {
    const host = createTestHost({ manifest: serveManifest() });
    try {
      host.setEndpointAddress(42000);

      const client = createPluginClient(host.port);
      const seen: (string | null)[] = [];
      await client.on("endpoint.addressChanged", (payload) => seen.push(payload.url));

      await vi.waitFor(() => expect(seen).toEqual([addressOf(host, 42000)]));
    } finally {
      await host.stop();
    }
  });
});

describe("createTestHost() Library writes", () => {
  function writeManifest(): PluginManifest {
    return {
      ...fixtureManifest(),
      permissions: { required: ["library:read", "library:write"], optional: [] },
    };
  }

  function chapterFixture() {
    return {
      id: "c1",
      bookId: "b1",
      title: "One",
      order: 0,
      parentId: null,
      wordCount: 2,
      chapterType: "chapter" as const,
      status: "draft" as const,
      updatedAt: 1_000,
      content: { text: "Hello", html: "<p>Hello</p>" },
    };
  }

  function writeHost(chapter: ReturnType<typeof chapterFixture>) {
    return createTestHost({
      manifest: writeManifest(),
      permissions: ["library:read", "library:write"],
      library: { books: [BOOK], chapters: [chapter] },
    });
  }

  it("stores a Chapter content write as the host reads it back, with a later Last Edited", async () => {
    const chapter = chapterFixture();
    const host = writeHost(chapter);
    try {
      const client = createPluginClient(host.port);

      await expect(
        client.library.chapters.updateContent({
          chapterId: "c1",
          content: { html: "<p>Hello <em>world</em></p>" },
        })
      ).resolves.toBeNull();

      const written = { html: "<p>Hello <em>world</em></p>", text: "Hello world" };
      expect(chapter.content).toEqual(written);
      expect(chapter.updatedAt).toBeGreaterThan(1_000);
      await expect(client.library.chapters.get({ chapterId: "c1" })).resolves.toMatchObject({
        content: written,
        updatedAt: chapter.updatedAt,
      });
    } finally {
      await host.stop();
    }
  });

  it("sanitizes HTML the way the host does", async () => {
    const chapter = chapterFixture();
    const host = writeHost(chapter);
    try {
      const client = createPluginClient(host.port);

      await client.library.chapters.updateContent({
        chapterId: "c1",
        content: { html: '<p onclick="steal()">Hi<script>alert(1)</script></p>' },
      });

      expect(chapter.content?.html).toBe("<p>Hi</p>");
    } finally {
      await host.stop();
    }
  });

  it("turns a text fragment into the host's paragraphs", async () => {
    const chapter = chapterFixture();
    const host = writeHost(chapter);
    try {
      const client = createPluginClient(host.port);

      await client.library.chapters.updateContent({
        chapterId: "c1",
        content: { text: "One & two\nthree\n\nFour <five>" },
      });

      expect(chapter.content?.html).toBe("<p>One &amp; two<br>three</p><p>Four &lt;five&gt;</p>");
    } finally {
      await host.stop();
    }
  });

  it("refuses an unknown Chapter with the host's not-found refusal, writing nothing", async () => {
    const chapter = chapterFixture();
    const host = writeHost(chapter);
    try {
      const client = createPluginClient(host.port);
      const before = chapter.content;

      await expect(
        client.library.chapters.updateContent({
          chapterId: "absent",
          content: { html: "<p>x</p>" },
        })
      ).rejects.toMatchObject({
        code: "invalid-params",
        message: "Chapter absent does not exist",
      });
      expect(chapter.content).toEqual(before);
    } finally {
      await host.stop();
    }
  });

  it("refuses a Chapter write without library:write and leaves the Library alone", async () => {
    const chapter = chapterFixture();
    const host = createTestHost({
      manifest: writeManifest(),
      permissions: ["library:read"],
      library: { books: [BOOK], chapters: [chapter] },
    });
    try {
      const client = createPluginClient(host.port);
      const before = chapter.content;

      await expect(
        client.library.chapters.updateContent({ chapterId: "c1", content: { html: "<p>Mine</p>" } })
      ).rejects.toMatchObject({ code: "permission-denied", permission: "library:write" });
      expect(chapter.content).toEqual(before);
    } finally {
      await host.stop();
    }
  });

  it("takes a Checkpoint only while the Book changed since the last one", async () => {
    const chapter = chapterFixture();
    const host = writeHost(chapter);
    try {
      const client = createPluginClient(host.port);

      const first = await client.library.books.checkpoint({ bookId: "b1", label: "Before edits" });
      expect(first.versionId).toEqual(expect.any(String));

      const second = await client.library.books.checkpoint({ bookId: "b1", label: "Again" });
      expect(second.versionId).toBeNull();
      expect(host.checkpoints).toEqual([
        { bookId: "b1", label: "Before edits", versionId: first.versionId },
      ]);

      await client.library.chapters.updateContent({
        chapterId: "c1",
        content: { html: "<p>Changed</p>" },
      });
      const third = await client.library.books.checkpoint({ bookId: "b1", label: "After edits" });
      expect(third.versionId).toEqual(expect.any(String));
      expect(third.versionId).not.toBe(first.versionId);

      expect(host.checkpoints).toEqual([
        { bookId: "b1", label: "Before edits", versionId: first.versionId },
        { bookId: "b1", label: "After edits", versionId: third.versionId },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("rejects a Checkpoint with checkpointError, recording nothing", async () => {
    const chapter = chapterFixture();
    const host = createTestHost({
      manifest: writeManifest(),
      permissions: ["library:read", "library:write"],
      library: { books: [BOOK], chapters: [chapter] },
      checkpointError: "The Versions shelf is stuck.",
    });
    try {
      const client = createPluginClient(host.port);
      await expect(
        client.library.books.checkpoint({ bookId: "b1", label: "Before edits" })
      ).rejects.toMatchObject({
        code: "internal-error",
        message: "The Versions shelf is stuck.",
      });
      expect(host.checkpoints).toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("flushes a pending edit before a content write without expectedUpdatedAt", async () => {
    const chapter = chapterFixture();
    const host = writeHost(chapter);
    try {
      const client = createPluginClient(host.port);
      host.setPendingEdit("c1", "<p>Typed</p>");

      await client.library.chapters.updateContent({
        chapterId: "c1",
        content: { html: "<p>Written</p>" },
      });

      expect(chapter.content).toEqual({ html: "<p>Written</p>", text: "Written" });
    } finally {
      await host.stop();
    }
  });

  it("refuses a content write whose expectedUpdatedAt is stale", async () => {
    const chapter = chapterFixture();
    const host = writeHost(chapter);
    try {
      const client = createPluginClient(host.port);
      const stale = chapter.updatedAt - 1;
      const before = chapter.content;

      await expect(
        client.library.chapters.updateContent({
          chapterId: "c1",
          content: { html: "<p>Wrong</p>" },
          expectedUpdatedAt: stale,
        })
      ).rejects.toMatchObject({ code: "conflict" });
      expect(chapter.content).toEqual(before);
    } finally {
      await host.stop();
    }
  });

  it("refuses when a pending edit was flushed even though expectedUpdatedAt matched before", async () => {
    const chapter = chapterFixture();
    const host = writeHost(chapter);
    try {
      const client = createPluginClient(host.port);
      const expected = chapter.updatedAt;
      host.setPendingEdit("c1", "<p>Typed</p>");

      await expect(
        client.library.chapters.updateContent({
          chapterId: "c1",
          content: { html: "<p>Written</p>" },
          expectedUpdatedAt: expected,
        })
      ).rejects.toMatchObject({ code: "conflict" });

      expect(chapter.content).toEqual({ html: "<p>Typed</p>", text: "Typed" });
    } finally {
      await host.stop();
    }
  });

  it("flushes a pending edit before a Checkpoint, so the stored Chapter holds the typing", async () => {
    const chapter = chapterFixture();
    const host = writeHost(chapter);
    try {
      const client = createPluginClient(host.port);
      host.setPendingEdit("c1", "<p>Typed</p>");

      await client.library.books.checkpoint({ bookId: "b1", label: "Before edits" });

      await expect(client.library.chapters.get({ chapterId: "c1" })).resolves.toMatchObject({
        content: { html: "<p>Typed</p>", text: "Typed" },
      });
    } finally {
      await host.stop();
    }
  });

  function orderedLibrary() {
    const books = [{ ...BOOK }];
    const chapters = ["c1", "c2", "c3"].map((id, index) => ({
      ...chapterFixture(),
      id,
      title: id,
      order: index,
      updatedAt: 1_000 + index,
    }));
    return { books, chapters };
  }

  function orderedHost() {
    const library = orderedLibrary();
    const host = createTestHost({
      manifest: writeManifest(),
      permissions: ["library:read", "library:write"],
      library,
    });
    return { host, ...library };
  }

  it("updates a Chapter's title, Chapter Type, and Chapter Status, moving Last Edited", async () => {
    const chapter = chapterFixture();
    const host = writeHost(chapter);
    try {
      const client = createPluginClient(host.port);
      await expect(
        client.library.chapters.update({
          chapterId: "c1",
          title: "Renamed",
          chapterType: "prologue",
          status: "final",
        })
      ).resolves.toBeNull();

      expect(chapter).toMatchObject({ title: "Renamed", chapterType: "prologue", status: "final" });
      expect(chapter.updatedAt).toBeGreaterThan(1_000);
    } finally {
      await host.stop();
    }
  });

  it("refuses a Chapter update naming no field and an unknown Chapter, changing nothing", async () => {
    const chapter = chapterFixture();
    const host = writeHost(chapter);
    try {
      const client = createPluginClient(host.port);
      await expect(client.library.chapters.update({ chapterId: "c1" })).rejects.toMatchObject({
        code: "invalid-params",
        message: "Give at least one Chapter field to update",
      });
      await expect(
        client.library.chapters.update({ chapterId: "absent", title: "Renamed" })
      ).rejects.toMatchObject({
        code: "invalid-params",
        message: "Chapter absent does not exist",
      });
      expect(chapter.title).toBe("One");
      expect(chapter.updatedAt).toBe(1_000);
    } finally {
      await host.stop();
    }
  });

  it("reorders a Book's Chapters to the given ids", async () => {
    const { host, chapters } = orderedHost();
    try {
      const client = createPluginClient(host.port);
      await expect(
        client.library.chapters.reorder({ bookId: "b1", chapterIds: ["c3", "c1", "c2"] })
      ).resolves.toBeNull();

      await expect(client.library.chapters.list({ bookId: "b1" })).resolves.toMatchObject([
        { id: "c3", order: 0 },
        { id: "c1", order: 1 },
        { id: "c2", order: 2 },
      ]);
      expect(chapters.map((chapter) => chapter.order)).toEqual([1, 2, 0]);
    } finally {
      await host.stop();
    }
  });

  it("refuses a reorder with a missing, extra, or duplicate id, and an unknown Book", async () => {
    const { host, chapters } = orderedHost();
    try {
      const client = createPluginClient(host.port);
      const before = chapters.map((chapter) => chapter.order);
      for (const chapterIds of [
        ["c1", "c2"],
        ["c1", "c2", "c3", "absent"],
        ["c1", "c2", "c2"],
      ]) {
        await expect(
          client.library.chapters.reorder({ bookId: "b1", chapterIds })
        ).rejects.toMatchObject({ code: "invalid-params" });
      }
      await expect(
        client.library.chapters.reorder({ bookId: "absent", chapterIds: ["c1", "c2", "c3"] })
      ).rejects.toMatchObject({
        code: "invalid-params",
        message: "Book absent does not exist",
      });
      expect(chapters.map((chapter) => chapter.order)).toEqual(before);
    } finally {
      await host.stop();
    }
  });

  it("creates a Chapter at its 0-based position, shifting the later ones", async () => {
    const { host } = orderedHost();
    try {
      const client = createPluginClient(host.port);
      const { chapterId } = await client.library.chapters.create({
        bookId: "b1",
        title: "Inserted",
        position: 1,
        content: { text: "Two words" },
      });

      await expect(client.library.chapters.list({ bookId: "b1" })).resolves.toMatchObject([
        { id: "c1", order: 0 },
        { id: chapterId, title: "Inserted", order: 1, wordCount: 2 },
        { id: "c2", order: 2 },
        { id: "c3", order: 3 },
      ]);
      await expect(client.library.chapters.get({ chapterId })).resolves.toMatchObject({
        content: { text: "Two words", html: "<p>Two words</p>" },
      });
    } finally {
      await host.stop();
    }
  });

  it("creates a Chapter at the end when position is omitted", async () => {
    const { host } = orderedHost();
    try {
      const client = createPluginClient(host.port);
      const { chapterId } = await client.library.chapters.create({
        bookId: "b1",
        title: "Last",
      });

      await expect(client.library.chapters.list({ bookId: "b1" })).resolves.toMatchObject([
        { id: "c1", order: 0 },
        { id: "c2", order: 1 },
        { id: "c3", order: 2 },
        { id: chapterId, order: 3 },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("refuses a create past the Book's Chapter count and an unknown Book, adding no row", async () => {
    const { host } = orderedHost();
    try {
      const client = createPluginClient(host.port);
      await expect(
        client.library.chapters.create({ bookId: "b1", title: "Too far", position: 4 })
      ).rejects.toMatchObject({
        code: "invalid-params",
        message: "position 4 is outside 0 to 3 for Book b1",
      });
      await expect(
        client.library.chapters.create({ bookId: "absent", title: "Nowhere" })
      ).rejects.toMatchObject({
        code: "invalid-params",
        message: "Book absent does not exist",
      });
      await expect(client.library.chapters.list({ bookId: "b1" })).resolves.toHaveLength(3);
    } finally {
      await host.stop();
    }
  });

  it("deletes a Chapter, so the reads no longer serve it", async () => {
    const { host } = orderedHost();
    try {
      const client = createPluginClient(host.port);
      await expect(client.library.chapters.delete({ chapterId: "c2" })).resolves.toBeNull();

      await expect(client.library.chapters.get({ chapterId: "c2" })).resolves.toBeNull();
      await expect(client.library.chapters.list({ bookId: "b1" })).resolves.toMatchObject([
        { id: "c1" },
        { id: "c3" },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("refuses a delete of an unknown Chapter, leaving the Book alone", async () => {
    const { host } = orderedHost();
    try {
      const client = createPluginClient(host.port);
      await expect(client.library.chapters.delete({ chapterId: "absent" })).rejects.toMatchObject({
        code: "invalid-params",
        message: "Chapter absent does not exist",
      });
    } finally {
      await host.stop();
    }
  });

  it("creates an empty Book that library.books.get then reads", async () => {
    const host = createTestHost({
      manifest: writeManifest(),
      permissions: ["library:read", "library:write"],
      library: { books: [{ ...BOOK }] },
    });
    try {
      const client = createPluginClient(host.port);
      const { bookId } = await client.library.books.create({
        title: "Fresh",
        authorName: "Ada",
        genre: "Mystery",
        language: "es-AR",
      });

      await expect(client.library.books.get({ bookId })).resolves.toMatchObject({
        id: bookId,
        title: "Fresh",
        subtitle: null,
        authorName: "Ada",
        genre: "Mystery",
        language: "es-AR",
        wordCount: 0,
        targetWordCount: null,
        status: "draft",
      });

      const { bookId: bareId } = await client.library.books.create({ title: "Bare" });
      await expect(client.library.books.get({ bookId: bareId })).resolves.toMatchObject({
        title: "Bare",
        authorName: "",
        genre: null,
        language: "en",
        wordCount: 0,
        targetWordCount: null,
        status: "draft",
      });
    } finally {
      await host.stop();
    }
  });

  it("updates Book fields, and a null Genre or Target Word Count clears it", async () => {
    const book = { ...BOOK, genre: "Sci-fi", targetWordCount: 500 };
    const host = createTestHost({
      manifest: writeManifest(),
      permissions: ["library:read", "library:write"],
      library: { books: [book] },
    });
    try {
      const client = createPluginClient(host.port);
      await expect(
        client.library.books.update({ bookId: "b1", title: "Dune Messiah" })
      ).resolves.toBeNull();
      expect(book.title).toBe("Dune Messiah");

      await expect(
        client.library.books.update({ bookId: "b1", genre: null, targetWordCount: null })
      ).resolves.toBeNull();
      expect(book.genre).toBeNull();
      expect(book.targetWordCount).toBeNull();
    } finally {
      await host.stop();
    }
  });

  it("refuses a Book update naming no field and an unknown Book", async () => {
    const host = createTestHost({
      manifest: writeManifest(),
      permissions: ["library:read", "library:write"],
      library: { books: [{ ...BOOK }] },
    });
    try {
      const client = createPluginClient(host.port);
      await expect(client.library.books.update({ bookId: "b1" })).rejects.toMatchObject({
        code: "invalid-params",
        message: "Give at least one Book field to update",
      });
      await expect(
        client.library.books.update({ bookId: "absent", title: "Nowhere" })
      ).rejects.toMatchObject({
        code: "invalid-params",
        message: "Book absent does not exist",
      });
    } finally {
      await host.stop();
    }
  });

  it("marks the Book changed on a Chapter field, order, create, or delete write", async () => {
    const { host } = orderedHost();
    try {
      const client = createPluginClient(host.port);
      await client.library.books.checkpoint({ bookId: "b1", label: "Before" });
      expect(host.checkpoints).toHaveLength(1);

      await client.library.chapters.update({ chapterId: "c1", status: "revised" });
      await expect(
        client.library.books.checkpoint({ bookId: "b1", label: "After" })
      ).resolves.toMatchObject({ versionId: expect.any(String) });
      await client.library.chapters.reorder({ bookId: "b1", chapterIds: ["c2", "c1", "c3"] });
      await expect(
        client.library.books.checkpoint({ bookId: "b1", label: "After" })
      ).resolves.toMatchObject({ versionId: expect.any(String) });
      await client.library.chapters.delete({ chapterId: "c3" });
      await expect(
        client.library.books.checkpoint({ bookId: "b1", label: "After" })
      ).resolves.toMatchObject({ versionId: expect.any(String) });
    } finally {
      await host.stop();
    }
  });

  function noteFixture() {
    return {
      id: "n1",
      bookId: "b1",
      title: "Note",
      language: "en",
      tags: ["idea"],
      wordCount: 1,
      updatedAt: 2_000,
      content: { text: "Body", html: "<p>Body</p>" },
    };
  }

  function notesHost() {
    const note = noteFixture();
    const books = [{ ...BOOK }, { ...BOOK, id: "b2", title: "Dune Messiah" }];
    const host = createTestHost({
      manifest: writeManifest(),
      permissions: ["library:read", "library:write"],
      library: { books, notes: [note] },
    });
    return { host, note };
  }

  it("creates a Note in a Book, with its content and word count", async () => {
    const { host } = notesHost();
    try {
      const client = createPluginClient(host.port);
      const { noteId } = await client.library.notes.create({
        title: "Fresh",
        bookId: "b1",
        content: { text: "One two" },
      });

      await expect(client.library.notes.get({ noteId })).resolves.toMatchObject({
        bookId: "b1",
        title: "Fresh",
        tags: [],
        wordCount: 2,
        content: { text: "One two", html: "<p>One two</p>" },
      });
      await expect(client.library.notes.list({ bookId: "b1" })).resolves.toHaveLength(2);
    } finally {
      await host.stop();
    }
  });

  it("creates a Note with its Tags, trimmed and deduplicated", async () => {
    const { host } = notesHost();
    try {
      const client = createPluginClient(host.port);
      const { noteId } = await client.library.notes.create({
        title: "Tagged",
        bookId: "b1",
        tags: [" a ", "b", "a", "  "],
      });

      await expect(client.library.notes.get({ noteId })).resolves.toMatchObject({
        tags: ["a", "b"],
      });
    } finally {
      await host.stop();
    }
  });

  it("creates an Unfiled Note when bookId is omitted or null", async () => {
    const { host } = notesHost();
    try {
      const client = createPluginClient(host.port);
      const { noteId: omitted } = await client.library.notes.create({ title: "Loose" });
      const { noteId: explicit } = await client.library.notes.create({
        title: "Also loose",
        bookId: null,
      });

      await expect(client.library.notes.list({})).resolves.toMatchObject([
        { id: "n1", bookId: "b1" },
        { id: omitted, bookId: null },
        { id: explicit, bookId: null },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("updates a Note's title, content, and Tags, moving Last Edited", async () => {
    const { host, note } = notesHost();
    try {
      const client = createPluginClient(host.port);
      await expect(
        client.library.notes.update({
          noteId: "n1",
          title: "Renamed",
          content: { html: "<p>New <em>body</em></p>" },
          tags: [" a ", "b", "a", "  "],
        })
      ).resolves.toBeNull();

      await expect(client.library.notes.get({ noteId: "n1" })).resolves.toMatchObject({
        title: "Renamed",
        tags: ["a", "b"],
        wordCount: 2,
        content: { text: "New body", html: "<p>New <em>body</em></p>" },
      });
      expect(note.updatedAt).toBeGreaterThan(2_000);
    } finally {
      await host.stop();
    }
  });

  it("moves a Note to another Book and to Unfiled", async () => {
    const { host, note } = notesHost();
    try {
      const client = createPluginClient(host.port);
      await client.library.notes.update({ noteId: "n1", bookId: "b2" });
      expect(note.bookId).toBe("b2");
      await expect(client.library.notes.list({ bookId: "b1" })).resolves.toEqual([]);
      await expect(client.library.notes.list({ bookId: "b2" })).resolves.toMatchObject([
        { id: "n1" },
      ]);

      await client.library.notes.update({ noteId: "n1", bookId: null });
      expect(note.bookId).toBeNull();
      await expect(client.library.notes.list({ bookId: "b2" })).resolves.toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("refuses an unknown Note and an unknown Book, changing nothing", async () => {
    const { host, note } = notesHost();
    try {
      const client = createPluginClient(host.port);
      await expect(
        client.library.notes.update({ noteId: "absent", title: "Renamed" })
      ).rejects.toMatchObject({
        code: "invalid-params",
        message: "Note absent does not exist",
      });
      await expect(
        client.library.notes.update({ noteId: "n1", bookId: "absent" })
      ).rejects.toMatchObject({
        code: "invalid-params",
        message: "Book absent does not exist",
      });
      expect(note.title).toBe("Note");
      expect(note.bookId).toBe("b1");
    } finally {
      await host.stop();
    }
  });

  it("refuses a stale expectedUpdatedAt and writes when it matches", async () => {
    const { host, note } = notesHost();
    try {
      const client = createPluginClient(host.port);
      const expected = note.updatedAt;

      await expect(
        client.library.notes.update({
          noteId: "n1",
          title: "Wrong",
          expectedUpdatedAt: expected - 1,
        })
      ).rejects.toMatchObject({ code: "conflict" });
      expect(note.title).toBe("Note");

      await expect(
        client.library.notes.update({
          noteId: "n1",
          title: "Right",
          expectedUpdatedAt: expected,
        })
      ).resolves.toBeNull();
      expect(note.title).toBe("Right");
    } finally {
      await host.stop();
    }
  });

  it("refuses a Note write when a pending edit flushed, landing the typing", async () => {
    const { host, note } = notesHost();
    try {
      const client = createPluginClient(host.port);
      const expected = note.updatedAt;
      host.setPendingEdit("n1", "<p>Typed</p>");

      await expect(
        client.library.notes.update({
          noteId: "n1",
          content: { html: "<p>Written</p>" },
          expectedUpdatedAt: expected,
        })
      ).rejects.toMatchObject({ code: "conflict" });

      expect(note.content).toEqual({ html: "<p>Typed</p>", text: "Typed" });
    } finally {
      await host.stop();
    }
  });

  it("flushes a Note pending edit before an unguarded update", async () => {
    const { host, note } = notesHost();
    try {
      const client = createPluginClient(host.port);
      host.setPendingEdit("n1", "<p>Typed</p>");

      await client.library.notes.update({
        noteId: "n1",
        content: { html: "<p>Written</p>" },
      });

      expect(note.content).toEqual({ html: "<p>Written</p>", text: "Written" });
    } finally {
      await host.stop();
    }
  });

  it("deletes a Note, so the reads no longer serve it", async () => {
    const { host } = notesHost();
    try {
      const client = createPluginClient(host.port);
      await expect(client.library.notes.delete({ noteId: "n1" })).resolves.toBeNull();

      await expect(client.library.notes.get({ noteId: "n1" })).resolves.toBeNull();
      await expect(client.library.notes.list({})).resolves.toEqual([]);
      await expect(client.library.notes.delete({ noteId: "absent" })).rejects.toMatchObject({
        code: "invalid-params",
        message: "Note absent does not exist",
      });
    } finally {
      await host.stop();
    }
  });

  function canvasesHost() {
    const canvas = { id: "cv1", bookId: null, title: "Board", updatedAt: 3_000 };
    const host = createTestHost({
      manifest: writeManifest(),
      permissions: ["library:read", "library:write"],
      library: { canvases: [canvas] },
    });
    return { host, canvas };
  }

  it("creates an empty Canvas with a fresh id and stamped updatedAt", async () => {
    const { host } = canvasesHost();
    try {
      const client = createPluginClient(host.port);
      const untitled = await client.library.canvases.create({});
      const titled = await client.library.canvases.create({ title: "Map" });

      expect(untitled.id).not.toBe(titled.id);
      expect(untitled.updatedAt).toBeGreaterThan(0);
      await expect(client.library.canvases.get({ canvasId: untitled.id })).resolves.toMatchObject({
        id: untitled.id,
        bookId: null,
        title: "",
        updatedAt: untitled.updatedAt,
      });
      await expect(client.library.canvases.get({ canvasId: titled.id })).resolves.toMatchObject({
        title: "Map",
      });
      await expect(client.library.canvases.list({})).resolves.toHaveLength(3);
    } finally {
      await host.stop();
    }
  });

  it("adds a Text Box to a Canvas, stamps updatedAt, and refuses a stale token", async () => {
    const { host, canvas } = canvasesHost();
    try {
      const client = createPluginClient(host.port);
      const expected = canvas.updatedAt;

      await expect(
        client.library.canvases.nodes.add({
          canvasId: "cv1",
          expectedUpdatedAt: expected - 1,
          position: { x: 0, y: 0 },
          kind: "text",
          content: { text: "Stale" },
        })
      ).rejects.toMatchObject({ code: "conflict" });

      const added = await client.library.canvases.nodes.add({
        canvasId: "cv1",
        expectedUpdatedAt: expected,
        position: { x: 10, y: 20 },
        kind: "text",
        content: { text: "Hello" },
      });
      expect(added.updatedAt).toBeGreaterThan(expected);
      const full = await client.library.canvases.get({ canvasId: "cv1" });
      expect(full?.nodes).toMatchObject([
        { id: added.id, kind: "text", text: "Hello", position: { x: 10, y: 20 } },
      ]);
    } finally {
      await host.stop();
    }
  });

  it("updates a Canvas title when expectedUpdatedAt matches and refuses a stale one", async () => {
    const { host, canvas } = canvasesHost();
    try {
      const client = createPluginClient(host.port);
      const expected = canvas.updatedAt;

      await expect(
        client.library.canvases.update({
          canvasId: "cv1",
          title: "Wrong",
          expectedUpdatedAt: expected - 1,
        })
      ).rejects.toMatchObject({ code: "conflict" });
      expect(canvas.title).toBe("Board");

      const updated = await client.library.canvases.update({
        canvasId: "cv1",
        title: "Renamed",
        expectedUpdatedAt: expected,
      });
      expect(canvas.title).toBe("Renamed");
      expect(updated.id).toBe("cv1");
      expect(updated.updatedAt).toBeGreaterThan(expected);
      await expect(
        client.library.canvases.update({
          canvasId: "cv1",
          title: "Stale",
          expectedUpdatedAt: expected,
        })
      ).rejects.toMatchObject({ code: "conflict" });
      await expect(
        client.library.canvases.update({
          canvasId: "absent",
          title: "Missing",
          expectedUpdatedAt: expected,
        })
      ).rejects.toMatchObject({
        code: "invalid-params",
        message: "Canvas absent does not exist",
      });
    } finally {
      await host.stop();
    }
  });

  it("deletes a Canvas when expectedUpdatedAt matches, refuses a stale one, and refuses an unknown id", async () => {
    const { host, canvas } = canvasesHost();
    try {
      const client = createPluginClient(host.port);
      const expected = canvas.updatedAt;

      await expect(
        client.library.canvases.delete({ canvasId: "cv1", expectedUpdatedAt: expected - 1 })
      ).rejects.toMatchObject({ code: "conflict" });
      expect(canvas.id).toBe("cv1");

      await expect(
        client.library.canvases.delete({ canvasId: "cv1", expectedUpdatedAt: expected })
      ).resolves.toBeNull();
      await expect(client.library.canvases.get({ canvasId: "cv1" })).resolves.toBeNull();
      await expect(client.library.canvases.list({})).resolves.toEqual([]);
      await expect(
        client.library.canvases.delete({ canvasId: "absent", expectedUpdatedAt: expected })
      ).rejects.toMatchObject({
        code: "invalid-params",
        message: "Canvas absent does not exist",
      });
    } finally {
      await host.stop();
    }
  });
});

describe("createTestHost() File Grants", () => {
  const BYTES = new TextEncoder().encode("Maibuk reads a picked file in ranges, never by path.");
  const FILE = { name: "chapter.txt", bytes: BYTES, modified: 1_700_000_000_000 };

  function filesManifest(): PluginManifest {
    return { ...fixtureManifest(), permissions: { required: ["files:pick"], optional: [] } };
  }

  it("picks a queued file, reads a range, stats it, and releases it", async () => {
    const host = createTestHost({ manifest: filesManifest() });
    try {
      const client = createPluginClient(host.port);
      host.files.queuePick(FILE);

      const picked = await client.files.pick({ extensions: ["txt"] });
      if (picked === null) throw new Error("the pick resolved to null");
      expect(picked).toEqual({ grant: expect.any(String), name: FILE.name, size: BYTES.length });
      await expect(host.files.grants()).resolves.toEqual([picked]);

      const range = await client.files.read({ grant: picked.grant, offset: 7, length: 5 });
      expect(Object.prototype.toString.call(range)).toBe("[object ArrayBuffer]");
      expect([...new Uint8Array(range)]).toEqual([...BYTES.subarray(7, 12)]);

      await expect(client.files.stat({ grant: picked.grant })).resolves.toEqual({
        name: FILE.name,
        size: BYTES.length,
        modified: FILE.modified,
      });

      await expect(client.files.release({ grant: picked.grant })).resolves.toBeNull();
      await expect(host.files.grants()).resolves.toEqual([]);
      await expect(
        client.files.read({ grant: picked.grant, offset: 0, length: 1 })
      ).rejects.toMatchObject({ code: "file-missing" });
    } finally {
      await host.stop();
    }
  });

  it("walks a queued folder for files.pick with folder: true, granting only matching files", async () => {
    const host = createTestHost({ manifest: filesManifest() });
    try {
      const client = createPluginClient(host.port);
      host.files.queueFolderPick({
        name: "Notes",
        files: [FILE, { name: "cover.png", bytes: new Uint8Array([1]) }],
      });

      const picked = await client.files.pick({ extensions: ["txt"], folder: true });

      expect(picked).toEqual({
        folder: "Notes",
        grants: [{ grant: expect.any(String), name: FILE.name, size: BYTES.length }],
      });
      await expect(host.files.grants()).resolves.toEqual(picked?.grants);

      host.files.queueFolderPick(null);
      await expect(client.files.pick({ extensions: ["txt"], folder: true })).resolves.toBeNull();
    } finally {
      await host.stop();
    }
  });

  it("grants each queued file for files.pick with multiple: true, in order, and returns them as grants", async () => {
    const host = createTestHost({ manifest: filesManifest() });
    try {
      const client = createPluginClient(host.port);
      const OTHER = { name: "cover.png", bytes: new Uint8Array([1]) };
      const SECOND = { name: "two.txt", bytes: new Uint8Array([7, 8]) };
      host.files.queueFilesPick([FILE, OTHER, SECOND]);

      const picked = await client.files.pick({ extensions: ["txt"], multiple: true });

      expect(picked).toEqual({
        grants: [
          { grant: expect.any(String), name: FILE.name, size: BYTES.length },
          { grant: expect.any(String), name: SECOND.name, size: 2 },
        ],
      });
      await expect(host.files.grants()).resolves.toEqual(picked?.grants);

      host.files.queueFilesPick(null);
      await expect(client.files.pick({ extensions: ["txt"], multiple: true })).resolves.toBeNull();
    } finally {
      await host.stop();
    }
  });

  it("seeds the store with the files a test hands it, and makes one missing", async () => {
    const host = createTestHost({ manifest: filesManifest(), files: [FILE] });
    try {
      const client = createPluginClient(host.port);
      const [seeded] = await host.files.grants();
      expect(seeded).toEqual({ grant: expect.any(String), name: FILE.name, size: BYTES.length });
      const head = await client.files.read({ grant: seeded.grant, offset: 0, length: 4 });
      expect([...new Uint8Array(head)]).toEqual([...BYTES.subarray(0, 4)]);

      host.files.setMissing(seeded.grant);

      await expect(
        client.files.read({ grant: seeded.grant, offset: 0, length: 4 })
      ).rejects.toMatchObject({ code: "file-missing" });
      await expect(client.files.stat({ grant: seeded.grant })).rejects.toMatchObject({
        code: "file-missing",
      });
    } finally {
      await host.stop();
    }
  });

  it("refuses files.pick with permission-denied while the grant is not held", async () => {
    const host = createTestHost({
      manifest: { ...fixtureManifest(), permissions: { required: [], optional: ["files:pick"] } },
      permissions: [],
    });
    try {
      const client = createPluginClient(host.port);
      host.files.queuePick(FILE);

      await expect(client.files.pick({ extensions: ["txt"] })).rejects.toMatchObject({
        code: "permission-denied",
        permission: "files:pick",
      });
      await expect(host.files.grants()).resolves.toEqual([]);
    } finally {
      await host.stop();
    }
  });
});

describe("createTestHost() System Notifications", () => {
  function notificationsManifest(): PluginManifest {
    return {
      ...fixtureManifest(),
      permissions: { required: ["system-notifications"], optional: [] },
    };
  }

  function shown(host: ReturnType<typeof createTestHost>): string[] {
    return host.systemNotifications.log.map((entry) => entry.tag);
  }

  function createManualClock(start = 0) {
    let time = start;
    const waits: number[] = [];
    const sleeps: { at: number; release: () => void }[] = [];
    return {
      waits,
      now: () => time,
      wait: (ms: number, signal?: AbortSignal) =>
        new Promise<void>((release) => {
          waits.push(ms);
          const sleep = { at: time + ms, release };
          sleeps.push(sleep);
          signal?.addEventListener(
            "abort",
            () => {
              const index = sleeps.indexOf(sleep);
              if (index >= 0) sleeps.splice(index, 1);
              release();
            },
            { once: true }
          );
        }),
      advance(ms: number) {
        time += ms;
        for (const sleep of sleeps.filter((entry) => entry.at <= time)) {
          sleeps.splice(sleeps.indexOf(sleep), 1);
          sleep.release();
        }
      },
    };
  }

  it("shows one titled with the Plugin's name, and the same id replaces it", async () => {
    vi.useFakeTimers();
    const host = createTestHost({ manifest: notificationsManifest() });
    try {
      const client = createPluginClient(host.port);

      await expect(
        client.notifications.system({ id: "pomodoro", title: "Break time", body: "Stand up" })
      ).resolves.toBeNull();

      expect(host.systemNotifications.log).toEqual([
        {
          kind: "sent",
          tag: "tracer/pomodoro",
          title: "Tracer Fixture: Break time",
          body: "Stand up",
        },
      ]);
      expect(host.systemNotifications.active.get("tracer/pomodoro")).toEqual({
        title: "Tracer Fixture: Break time",
        body: "Stand up",
      });

      const replaced = client.notifications.system({
        id: "pomodoro",
        title: "Break is over",
        body: "Back to work",
      });
      await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1));
      await vi.advanceTimersByTimeAsync(1000);
      await vi.waitFor(() =>
        expect(host.systemNotifications.log.map((entry) => entry.kind)).toEqual([
          "sent",
          "replaced",
        ])
      );
      await replaced;
      expect(host.systemNotifications.active.size).toBe(1);
      expect(host.systemNotifications.active.get("tracer/pomodoro")).toEqual({
        title: "Tracer Fixture: Break is over",
        body: "Back to work",
      });
      expect(host.notifications).toEqual([]);
    } finally {
      vi.useRealTimers();
      await host.stop();
    }
  });

  it("cancels one, and a cancel of an unknown id is not an error", async () => {
    const host = createTestHost({ manifest: notificationsManifest() });
    try {
      const client = createPluginClient(host.port);
      await client.notifications.system({
        id: "pomodoro",
        title: "Break time",
        body: "Stand up",
      });

      await expect(client.notifications.cancel({ id: "pomodoro" })).resolves.toBeNull();

      expect(host.systemNotifications.active.size).toBe(0);
      expect(host.systemNotifications.log.at(-1)).toEqual({
        kind: "cancelled",
        tag: "tracer/pomodoro",
      });

      await expect(client.notifications.cancel({ id: "absent" })).resolves.toBeNull();
      expect(host.systemNotifications.log).toHaveLength(2);
    } finally {
      await host.stop();
    }
  });

  it("delivers three immediate sends in order, a second apart, dropping none", async () => {
    vi.useFakeTimers();
    const host = createTestHost({ manifest: notificationsManifest() });
    try {
      const client = createPluginClient(host.port);
      const sends = ["first", "second", "third"].map((id) =>
        client.notifications.system({ id, title: id, body: id })
      );

      await vi.waitFor(() => expect(shown(host)).toEqual(["tracer/first"]));
      await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1));
      expect(shown(host)).toEqual(["tracer/first"]);
      await vi.advanceTimersByTimeAsync(1000);
      await vi.waitFor(() => expect(shown(host)).toEqual(["tracer/first", "tracer/second"]));
      await vi.waitFor(() => expect(vi.getTimerCount()).toBe(1));
      await vi.advanceTimersByTimeAsync(1000);
      await vi.waitFor(() =>
        expect(shown(host)).toEqual(["tracer/first", "tracer/second", "tracer/third"])
      );

      await Promise.all(sends);
    } finally {
      vi.useRealTimers();
      await host.stop();
    }
  });

  it.each(["denied", "default"] as const)(
    "falls back to an info toast while the device answers %s",
    async (permission) => {
      const host = createTestHost({ manifest: notificationsManifest() });
      try {
        host.systemNotifications.setPermission(permission);
        const client = createPluginClient(host.port);

        await expect(
          client.notifications.system({ id: "pomodoro", title: "Break time", body: "Stand up" })
        ).resolves.toBeNull();

        expect(host.systemNotifications.log).toEqual([]);
        expect(host.notifications).toEqual([
          { variant: "info", message: "Tracer Fixture: Break time. Stand up" },
        ]);
      } finally {
        await host.stop();
      }
    }
  );

  it("reports the device's answer, whether it fires while closed, and whether it fires on time", async () => {
    const host = createTestHost({ manifest: notificationsManifest() });
    try {
      const client = createPluginClient(host.port);

      await expect(client.notifications.systemStatus()).resolves.toEqual({
        permission: "granted",
        canScheduleWhileClosed: false,
        exactTiming: true,
      });

      host.systemNotifications.setCanScheduleWhileClosed(true);
      host.systemNotifications.setExactTiming(false);
      host.systemNotifications.setPermission("denied");

      await expect(client.notifications.systemStatus()).resolves.toEqual({
        permission: "denied",
        canScheduleWhileClosed: true,
        exactTiming: false,
      });
    } finally {
      await host.stop();
    }
  });

  it("opens the Plugin's first page when the author clicks one of its notifications", async () => {
    const host = createTestHost({ manifest: notificationsManifest() });
    try {
      host.systemNotifications.click("another-plugin/x");
      host.systemNotifications.click(`${host.manifest.id}/reminder`);

      expect(host.pageNavigations).toEqual([{ pluginId: host.manifest.id, pageId: "report" }]);
    } finally {
      await host.stop();
    }
  });

  it("returns requestSystemPermission's answer, which the status then reports", async () => {
    const host = createTestHost({ manifest: notificationsManifest() });
    try {
      host.systemNotifications.requestAnswer = "default";
      const client = createPluginClient(host.port);

      await expect(client.notifications.requestSystemPermission()).resolves.toEqual({
        permission: "default",
      });
      await expect(client.notifications.systemStatus()).resolves.toEqual({
        permission: "default",
        canScheduleWhileClosed: false,
        exactTiming: true,
      });
    } finally {
      await host.stop();
    }
  });

  it("refuses requestSystemPermission with user-action-required without a user action", async () => {
    const host = createTestHost({ manifest: notificationsManifest(), userActivation: false });
    try {
      const client = createPluginClient(host.port);

      await expect(client.notifications.requestSystemPermission()).rejects.toMatchObject({
        code: "user-action-required",
      });
    } finally {
      await host.stop();
    }
  });

  it("refuses the four methods with permission-denied while the grant is not held", async () => {
    const host = createTestHost({
      manifest: {
        ...fixtureManifest(),
        permissions: { required: [], optional: ["system-notifications"] },
      },
      permissions: [],
    });
    try {
      const client = createPluginClient(host.port);
      const calls = [
        () =>
          client.notifications.system({ id: "pomodoro", title: "Break time", body: "Stand up" }),
        () => client.notifications.cancel({ id: "pomodoro" }),
        () => client.notifications.systemStatus(),
        () => client.notifications.requestSystemPermission(),
      ];

      for (const call of calls) {
        await expect(call()).rejects.toMatchObject({
          code: "permission-denied",
          permission: "system-notifications",
        });
      }
      expect(host.systemNotifications.log).toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("records a future send as scheduled, with its deadline", async () => {
    const host = createTestHost({ manifest: notificationsManifest() });
    try {
      const client = createPluginClient(host.port);
      const at = Date.now() + 60_000;

      await expect(
        client.notifications.system({ id: "alarm", title: "Wake up", body: "Stretch", at })
      ).resolves.toBeNull();

      expect(host.systemNotifications.scheduled.get("tracer/alarm")).toEqual({
        title: "Tracer Fixture: Wake up",
        body: "Stretch",
        at,
      });
      expect(host.systemNotifications.log).toContainEqual({
        kind: "scheduled",
        tag: "tracer/alarm",
        title: "Tracer Fixture: Wake up",
        body: "Stretch",
        at,
      });
      expect(host.systemNotifications.active.has("tracer/alarm")).toBe(false);
    } finally {
      await host.stop();
    }
  });

  it("follows a Date the suite fakes after the host was built", async () => {
    const host = createTestHost({ manifest: notificationsManifest() });
    try {
      vi.useFakeTimers({ now: 1_000, toFake: ["Date"] });
      const client = createPluginClient(host.port);
      const at = Date.now() + 60_000;

      await expect(
        client.notifications.system({ id: "alarm", title: "Wake up", body: "Stretch", at })
      ).resolves.toBeNull();

      expect(host.systemNotifications.scheduled.get("tracer/alarm")).toEqual({
        title: "Tracer Fixture: Wake up",
        body: "Stretch",
        at,
      });
      expect(host.systemNotifications.active.has("tracer/alarm")).toBe(false);
    } finally {
      vi.useRealTimers();
      await host.stop();
    }
  });

  it("treats an Alert at the faked now as due", async () => {
    const host = createTestHost({ manifest: notificationsManifest() });
    try {
      vi.useFakeTimers({ now: 1_000, toFake: ["Date"] });
      const client = createPluginClient(host.port);

      await expect(
        client.notifications.system({
          id: "alarm",
          title: "Wake up",
          body: "Stretch",
          at: Date.now(),
        })
      ).resolves.toBeNull();

      expect(host.systemNotifications.scheduled.has("tracer/alarm")).toBe(false);
      expect(host.systemNotifications.active.get("tracer/alarm")).toEqual({
        title: "Tracer Fixture: Wake up",
        body: "Stretch",
      });
    } finally {
      vi.useRealTimers();
      await host.stop();
    }
  });

  it("fires a scheduled one at its deadline", async () => {
    const clock = createManualClock(Date.now());
    const host = createTestHost({
      manifest: notificationsManifest(),
      now: clock.now,
      wait: clock.wait,
    });
    try {
      const client = createPluginClient(host.port);
      await client.notifications.system({
        id: "alarm",
        title: "Wake up",
        body: "Stretch",
        at: clock.now() + 60_000,
      });

      expect(clock.waits).toContain(60_000);
      expect(host.systemNotifications.active.has("tracer/alarm")).toBe(false);

      clock.advance(60_000);

      await vi.waitFor(() => {
        expect(host.systemNotifications.active.get("tracer/alarm")).toEqual({
          title: "Tracer Fixture: Wake up",
          body: "Stretch",
        });
        expect(host.systemNotifications.scheduled.has("tracer/alarm")).toBe(false);
      });
    } finally {
      await host.stop();
    }
  });

  it("falls back to a toast at the deadline when permission is denied", async () => {
    const clock = createManualClock(Date.now());
    const host = createTestHost({
      manifest: notificationsManifest(),
      now: clock.now,
      wait: clock.wait,
    });
    try {
      host.systemNotifications.setPermission("denied");
      const client = createPluginClient(host.port);
      await client.notifications.system({
        id: "alarm",
        title: "Wake up",
        body: "Stretch",
        at: clock.now() + 60_000,
      });

      expect(clock.waits).toContain(60_000);
      expect(host.notifications).toEqual([]);

      clock.advance(60_000);

      await vi.waitFor(() => {
        expect(host.notifications).toContainEqual({
          variant: "info",
          message: "Tracer Fixture: Wake up. Stretch",
        });
      });
    } finally {
      await host.stop();
    }
  });

  it("refuses the 21st pending one, but lets a send replace one of the 20", async () => {
    const host = createTestHost({ manifest: notificationsManifest() });
    try {
      const client = createPluginClient(host.port);
      const at = Date.now() + 60_000;
      await Promise.all(
        Array.from({ length: 20 }, (_, index) =>
          client.notifications.system({
            id: `alarm-${index}`,
            title: `Alarm ${index}`,
            body: "Ring",
            at,
          })
        )
      );
      expect(host.systemNotifications.scheduled.size).toBe(20);

      await expect(
        client.notifications.system({ id: "alarm-20", title: "Alarm 20", body: "Ring", at })
      ).resolves.toEqual({ error: "limit", message: expect.stringContaining("20") });
      expect(host.systemNotifications.scheduled.size).toBe(20);

      await expect(
        client.notifications.system({ id: "alarm-0", title: "Alarm again", body: "Ring", at })
      ).resolves.toBeNull();
      expect(host.systemNotifications.scheduled.size).toBe(20);
    } finally {
      await host.stop();
    }
  });

  it("cancels pending ones when the grant is lost", async () => {
    const host = createTestHost({ manifest: notificationsManifest() });
    try {
      const client = createPluginClient(host.port);
      await client.notifications.system({
        id: "alarm",
        title: "Wake up",
        body: "Stretch",
        at: Date.now() + 60_000,
      });
      expect(host.systemNotifications.scheduled.size).toBe(1);

      host.setGranted([]);

      await vi.waitFor(() => expect(host.systemNotifications.scheduled.size).toBe(0));
      expect(host.systemNotifications.log).toContainEqual({
        kind: "cancelled",
        tag: "tracer/alarm",
      });
    } finally {
      await host.stop();
    }
  });

  it("cancels pending ones when the host stops", async () => {
    const host = createTestHost({ manifest: notificationsManifest() });
    const client = createPluginClient(host.port);
    await client.notifications.system({
      id: "alarm",
      title: "Wake up",
      body: "Stretch",
      at: Date.now() + 60_000,
    });
    expect(host.systemNotifications.scheduled.size).toBe(1);

    await host.stop();

    expect(host.systemNotifications.scheduled.size).toBe(0);
    expect(host.systemNotifications.log).toContainEqual({
      kind: "cancelled",
      tag: "tracer/alarm",
    });
  });

  it("an immediate send replaces a scheduled one with the same id", async () => {
    const host = createTestHost({ manifest: notificationsManifest() });
    try {
      const client = createPluginClient(host.port);
      await client.notifications.system({
        id: "alarm",
        title: "Wake up",
        body: "Stretch",
        at: Date.now() + 60_000,
      });
      expect(host.systemNotifications.scheduled.has("tracer/alarm")).toBe(true);

      await expect(
        client.notifications.system({ id: "alarm", title: "Now", body: "Here" })
      ).resolves.toBeNull();

      expect(host.systemNotifications.scheduled.has("tracer/alarm")).toBe(false);
      expect(host.systemNotifications.active.get("tracer/alarm")).toEqual({
        title: "Tracer Fixture: Now",
        body: "Here",
      });
      expect(host.systemNotifications.log.map((entry) => entry.kind)).toEqual([
        "scheduled",
        "cancelled",
        "sent",
      ]);
    } finally {
      await host.stop();
    }
  });
});

describe("createTestHost() files.dropped", () => {
  const BYTES = new TextEncoder().encode("A dropped file is a File Grant like any other.");
  const FILE = { name: "chapter.txt", bytes: BYTES, modified: 1_700_000_000_000 };

  function dropManifest(): PluginManifest {
    return { ...fixtureManifest(), permissions: { required: ["files:pick"], optional: [] } };
  }

  type DroppedPayload = {
    page: string;
    grants: { grant: string; name: string; size: number }[];
  };

  it("delivers a drop on the Plugin's own page as grants it can read", async () => {
    const host = createTestHost({ manifest: dropManifest() });
    try {
      const client = createPluginClient(host.port);
      const events: DroppedPayload[] = [];
      await client.on("files.dropped", (payload) => events.push(payload));

      await expect(host.files.drop("report", [FILE])).resolves.toBe(true);
      await vi.waitFor(() => expect(events).toHaveLength(1));

      expect(events[0].page).toBe("report");
      expect(events[0].grants).toEqual([
        { grant: expect.any(String), name: FILE.name, size: BYTES.length },
      ]);

      const range = await client.files.read({
        grant: events[0].grants[0].grant,
        offset: 0,
        length: 5,
      });
      expect([...new Uint8Array(range)]).toEqual([...BYTES.subarray(0, 5)]);
    } finally {
      await host.stop();
    }
  });

  it("gives an unsubscribed Plugin nothing and mints no grant", async () => {
    const host = createTestHost({ manifest: dropManifest() });
    try {
      await expect(host.files.drop("report", [FILE])).resolves.toBe(false);
      await expect(host.files.grants()).resolves.toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("gives a Plugin without files:pick nothing, even after it subscribed", async () => {
    const host = createTestHost({ manifest: dropManifest() });
    try {
      const client = createPluginClient(host.port);
      const events: DroppedPayload[] = [];
      await client.on("files.dropped", (payload) => events.push(payload));

      host.setGranted([]);

      await expect(host.files.drop("report", [FILE])).resolves.toBe(false);
      expect(events).toEqual([]);
      await expect(host.files.grants()).resolves.toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("refuses a page the manifest does not contribute", async () => {
    const host = createTestHost({ manifest: dropManifest() });
    try {
      await expect(host.files.drop("shelf", [FILE])).rejects.toThrow(
        'contributes no page named "shelf"'
      );
    } finally {
      await host.stop();
    }
  });

  it("re-dropping the same file returns the same grant id", async () => {
    const host = createTestHost({ manifest: dropManifest() });
    try {
      const client = createPluginClient(host.port);
      const events: DroppedPayload[] = [];
      await client.on("files.dropped", (payload) => events.push(payload));

      await host.files.drop("report", [FILE]);
      await host.files.drop("report", [FILE]);
      await vi.waitFor(() => expect(events).toHaveLength(2));

      expect(events[1].grants[0].grant).toBe(events[0].grants[0].grant);
      await expect(host.files.grants()).resolves.toHaveLength(1);
    } finally {
      await host.stop();
    }
  });

  it("delivers two drops started back to back in order", async () => {
    const FIRST = { name: "first.txt", bytes: new TextEncoder().encode("first") };
    const SECOND = { name: "second.txt", bytes: new TextEncoder().encode("second") };
    const host = createTestHost({ manifest: dropManifest() });
    try {
      const client = createPluginClient(host.port);
      const events: DroppedPayload[] = [];
      await client.on("files.dropped", (payload) => events.push(payload));

      const first = host.files.drop("report", [FIRST]);
      const second = host.files.drop("report", [SECOND]);
      await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
      await vi.waitFor(() => expect(events).toHaveLength(2));

      expect(events.map((event) => event.grants[0].name)).toEqual(["first.txt", "second.txt"]);
    } finally {
      await host.stop();
    }
  });
});

describe("createTestHost() file saves (ADR 0040)", () => {
  const BYTES = new Uint8Array([0, 9, 8, 7, 253, 254, 255]);

  function saveManifest(): PluginManifest {
    return { ...fixtureManifest(), permissions: { required: ["files:save"], optional: [] } };
  }

  beforeEach(() => {
    vi.stubGlobal("Blob", NodeBlob);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("saves a Uint8Array and records the bytes on the host", async () => {
    const host = createTestHost({ manifest: saveManifest() });
    try {
      const client = createPluginClient(host.port);

      await expect(
        client.files.save({
          name: "export.bin",
          mimeType: "application/octet-stream",
          bytes: BYTES,
        })
      ).resolves.toEqual({ status: "saved" });

      expect(host.files.saves).toHaveLength(1);
      expect(host.files.saves[0].name).toBe("export.bin");
      expect(host.files.saves[0].mimeType).toBe("application/octet-stream");
      expect([...host.files.saves[0].bytes]).toEqual([...BYTES]);
    } finally {
      await host.stop();
    }
  });

  it("saves a Blob and an AsyncIterable byte for byte too", async () => {
    const host = createTestHost({ manifest: saveManifest() });
    try {
      const client = createPluginClient(host.port);

      await expect(
        client.files.save({
          name: "map.png",
          mimeType: "image/png",
          bytes: new Blob([BYTES], { type: "image/png" }),
        })
      ).resolves.toEqual({ status: "saved" });

      const parts = (async function* () {
        yield BYTES.subarray(0, 3);
        yield BYTES.subarray(3);
      })();
      await expect(
        client.files.save({ name: "parts.png", mimeType: "image/png", bytes: parts })
      ).resolves.toEqual({ status: "saved" });

      expect(host.files.saves.map((save) => save.name)).toEqual(["map.png", "parts.png"]);
      for (const save of host.files.saves) {
        expect([...save.bytes]).toEqual([...BYTES]);
      }
    } finally {
      await host.stop();
    }
  });

  it("reports cancelled when the test queues a cancel, recording nothing", async () => {
    const host = createTestHost({ manifest: saveManifest() });
    try {
      const client = createPluginClient(host.port);
      host.files.queueSaveCancel();

      await expect(
        client.files.save({ name: "export.bin", mimeType: "text/plain", bytes: BYTES })
      ).resolves.toEqual({ status: "cancelled" });

      expect(host.files.saves).toEqual([]);
    } finally {
      await host.stop();
    }
  });

  it("refuses files.save with permission-denied while the permission is not held", async () => {
    const host = createTestHost({
      manifest: { ...fixtureManifest(), permissions: { required: [], optional: ["files:save"] } },
      permissions: [],
    });
    try {
      const client = createPluginClient(host.port);

      await expect(
        client.files.save({ name: "export.bin", mimeType: "text/plain", bytes: BYTES })
      ).rejects.toMatchObject({ code: "permission-denied", permission: "files:save" });
      expect(host.files.saves).toEqual([]);
    } finally {
      await host.stop();
    }
  });
});

async function expectNoFrameDelivery(frame: TestFrame, workerPort: MessagePort): Promise<void> {
  const before = frame.messages.length;
  const barrier = new MessageChannel();
  const arrived = new Promise<void>((resolve) => {
    barrier.port2.onmessage = () => resolve();
  });
  workerPort.postMessage({ kind: "after-close" });
  barrier.port1.postMessage("barrier");
  await arrived;
  expect(frame.messages).toHaveLength(before);
  barrier.port1.close();
  barrier.port2.close();
}

describe("createTestHost() frames", () => {
  it("hands a mounted Frame to an onFrame handler with a working port in both directions", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);
      const frames: PluginFrame[] = [];
      client.onFrame((frame) => frames.push(frame));

      const frame = host.mountFrame("ui/clock.html");
      await vi.waitFor(() => expect(frames).toHaveLength(1));
      expect(frames[0].id).toBe(frame.id);
      expect(frames[0].id).toMatch(/^frame:\d+$/);
      expect(frames[0].src).toBe("ui/clock.html");

      const fromFrame: unknown[] = [];
      frames[0].port.onmessage = (event: MessageEvent) => fromFrame.push(event.data);
      frame.send("to the worker");
      await vi.waitFor(() => expect(fromFrame).toEqual(["to the worker"]));

      frames[0].port.postMessage("to the frame");
      await vi.waitFor(() => expect(frame.messages).toEqual(["to the frame"]));
    } finally {
      await host.stop();
    }
  });

  it("gives each mounted Frame a distinct id, and only handlers registered before it receive it", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    try {
      const client = createPluginClient(host.port);
      const early: PluginFrame[] = [];
      client.onFrame((frame) => early.push(frame));

      const first = host.mountFrame("ui/a.html");
      await vi.waitFor(() => expect(early).toHaveLength(1));
      const second = host.mountFrame("ui/b.html");
      await vi.waitFor(() => expect(early).toHaveLength(2));

      const late: PluginFrame[] = [];
      client.onFrame((frame) => late.push(frame));
      const third = host.mountFrame("ui/c.html");
      await vi.waitFor(() => expect(early).toHaveLength(3));
      expect(late.map((frame) => frame.id)).toEqual([third.id]);
      expect(new Set([first.id, second.id, third.id]).size).toBe(3);
    } finally {
      await host.stop();
    }
  });

  it("closes every mounted Frame when the host stops, and mounts no more", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    const client = createPluginClient(host.port);
    const frames: PluginFrame[] = [];
    client.onFrame((frame) => frames.push(frame));
    const frame = host.mountFrame("ui/a.html");
    await vi.waitFor(() => expect(frames).toHaveLength(1));
    expect(frame.closed).toBe(false);

    await host.stop();
    expect(frame.closed).toBe(true);
    await expectNoFrameDelivery(frame, frames[0].port);
    expect(() => host.mountFrame("ui/b.html")).toThrow("The test host has stopped");
  });

  it("closes every mounted Frame when the worker stops, and mounts no more", async () => {
    const host = createTestHost({ manifest: fixtureManifest() });
    const client = createPluginClient(host.port);
    const frames: PluginFrame[] = [];
    client.onFrame((frame) => frames.push(frame));
    const frame = host.mountFrame("ui/a.html");
    await vi.waitFor(() => expect(frames).toHaveLength(1));
    expect(frame.closed).toBe(false);

    host.stopWorker();
    expect(frame.closed).toBe(true);
    await expectNoFrameDelivery(frame, frames[0].port);
    expect(() => host.mountFrame("ui/b.html")).toThrow("The Plugin Worker has stopped");
    await host.stop();
  });
});
