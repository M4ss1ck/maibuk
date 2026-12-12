import { afterEach, describe, expect, it, vi } from "vitest";
import { deleteSyncAccount } from "../../../e2e/support/sync";

const SERVER_URL = "http://sync.test";
const TOKEN = "superuser-token-sentinel";
const ACCOUNT_ID = "account123";

function stubFetch(status: number) {
  const fetchMock = vi.fn(async () => ({ ok: status >= 200 && status < 300, status }) as Response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("deleteSyncAccount", () => {
  it("resolves when the server deletes the account", async () => {
    const fetchMock = stubFetch(204);
    await expect(deleteSyncAccount(SERVER_URL, TOKEN, ACCOUNT_ID)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith(
      `${SERVER_URL}/api/collections/users/records/${ACCOUNT_ID}`,
      {
        method: "DELETE",
        headers: { "content-type": "application/json", Authorization: TOKEN },
      }
    );
  });

  it("resolves when the account is already gone", async () => {
    stubFetch(404);
    await expect(deleteSyncAccount(SERVER_URL, TOKEN, ACCOUNT_ID)).resolves.toBeUndefined();
  });

  it("throws the method, pathname and status when the delete fails", async () => {
    stubFetch(500);
    await expect(deleteSyncAccount(SERVER_URL, TOKEN, ACCOUNT_ID)).rejects.toThrow(
      `sync server: DELETE /api/collections/users/records/${ACCOUNT_ID} -> 500`
    );
  });

  it("throws on an expired superuser token without naming it", async () => {
    stubFetch(401);
    const error = await deleteSyncAccount(SERVER_URL, TOKEN, ACCOUNT_ID).catch(
      (caught: unknown) => caught
    );
    expect(error).toBeInstanceOf(Error);
    const message = (error as Error).message;
    expect(message).toBe(`sync server: DELETE /api/collections/users/records/${ACCOUNT_ID} -> 401`);
    expect(message).not.toContain(TOKEN);
  });
});
