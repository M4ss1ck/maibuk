// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { toolRequests } from "@/plugin-sdk";
import { PLUGIN_TOOL_CALL_REQUEST } from "@/plugin-sdk/protocol";

describe("toolRequests", () => {
  it("dispatches a tool call to the named handler with its input", async () => {
    const findWords = vi.fn((input: { limit: number }) => `limit ${input.limit}`);
    const handler = toolRequests({ findWords });

    await expect(
      handler(PLUGIN_TOOL_CALL_REQUEST, { tool: "findWords", input: { limit: 3 } })
    ).resolves.toBe("limit 3");
    expect(findWords).toHaveBeenCalledWith({ limit: 3 });
  });

  it("rejects an unknown tool by naming it, including an inherited name such as toString", async () => {
    const handler = toolRequests({ findWords: () => "found" });

    await expect(handler(PLUGIN_TOOL_CALL_REQUEST, { tool: "missing", input: {} })).rejects.toThrow(
      /missing/
    );
    await expect(
      handler(PLUGIN_TOOL_CALL_REQUEST, { tool: "toString", input: {} })
    ).rejects.toThrow(/toString/);
  });

  it("falls through to the next handler for another method", async () => {
    const next = vi.fn(async () => "done");
    const handler = toolRequests({ findWords: () => "found" }, next);

    await expect(handler("command.run", { id: "open" })).resolves.toBe("done");
    expect(next).toHaveBeenCalledWith("command.run", { id: "open" });
  });

  it("throws when another method arrives with no next handler", async () => {
    const handler = toolRequests({ findWords: () => "found" });

    await expect(handler("command.run", { id: "open" })).rejects.toThrow(
      "No handler for command.run"
    );
  });
});
