import { afterEach, expect, it, vi } from "vitest";
import {
  getAuthToken,
  initClient,
  listObjects,
  pullObjectContent,
  restoreAuth,
} from "@/features/sync/client";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("keeps sending the token after a 401, so a later list is never read as a guest", async () => {
  const sentTokens: (string | null)[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    sentTokens.push(new Headers(init.headers).get("Authorization"));
    return sentTokens.length === 1
      ? Response.json({ status: 401, message: "Unauthorized", data: {} }, { status: 401 })
      : Response.json({ page: 1, perPage: 1000, totalItems: 0, totalPages: 0, items: [] });
  });
  initClient("https://sync.example.test");
  restoreAuth("session-token");

  expect(await pullObjectContent("remote-1")).toBeNull();
  await listObjects("book");

  expect(sentTokens).toEqual(["session-token", "session-token"]);
  expect(getAuthToken()).toBe("session-token");
});
