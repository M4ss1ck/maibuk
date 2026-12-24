import { describe, expect, it } from "vitest";
import type { PluginClient } from "@/plugin-sdk";
import { listPlaceTargets } from "./transfer";

const client = {
  library: {
    books: { list: async () => [{ id: "b1", title: "Saga" }] },
    chapters: {
      list: async () => [
        { id: "c1", title: "One" },
        { id: "c2", title: "" },
      ],
    },
    notes: {
      list: async () => [
        { id: "n1", title: "  ", bookId: null },
        { id: "n2", title: "", bookId: "b1" },
      ],
    },
  },
} as unknown as PluginClient;

const labels = async (language: string) =>
  (await listPlaceTargets(client, language)).map((target) => target.label);

describe("listPlaceTargets", () => {
  it("names a Chapter or Note without a title", async () => {
    expect(await labels("en")).toEqual([
      "Saga: One",
      "Saga: Untitled chapter",
      "Untitled note",
      "Saga: Untitled note",
    ]);
    expect(await labels("es")).toEqual([
      "Saga: One",
      "Saga: Capítulo sin título",
      "Nota sin título",
      "Saga: Nota sin título",
    ]);
  });
});
