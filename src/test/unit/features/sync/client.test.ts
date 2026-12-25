import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { setPassphrase, encryptMeta } from "@/features/sync/crypto";
import * as clientModule from "@/features/sync/client";

const {
  mockAuthRefresh,
  mockAuthWithPassword,
  mockAuthWithOAuth2,
  mockAuthStoreSave,
  mockAuthStoreClear,
  mockCreate,
  mockGetFullList,
  mockGetList,
  mockUpdate,
  mockDelete,
  mockSyncCreate,
  mockGetOne,
  mockGetURL,
} = vi.hoisted(() => ({
  mockAuthRefresh: vi.fn(),
  mockAuthWithPassword: vi.fn(),
  mockAuthWithOAuth2: vi.fn(),
  mockAuthStoreSave: vi.fn(),
  mockAuthStoreClear: vi.fn(),
  mockCreate: vi.fn(),
  mockGetFullList: vi.fn(),
  mockGetList: vi.fn(),
  mockUpdate: vi.fn(),
  mockDelete: vi.fn(),
  mockSyncCreate: vi.fn(),
  mockGetOne: vi.fn(),
  mockGetURL: vi.fn(),
}));

let mockAuthStoreToken = "refreshed-token";
let mockAuthStoreRecord: { id: string; email: string } | null = null;
let mockAuthStoreIsValid = true;

vi.mock("pocketbase", () => {
  return {
    default: class MockPocketBase {
      authStore = {
        save: mockAuthStoreSave,
        clear: mockAuthStoreClear,
        get token() {
          return mockAuthStoreToken;
        },
        get record() {
          return mockAuthStoreRecord;
        },
        set record(val) {
          mockAuthStoreRecord = val;
        },
        get isValid() {
          return mockAuthStoreIsValid;
        },
      };
      collection = vi.fn((name: string) => {
        if (name === "users") {
          return {
            authRefresh: mockAuthRefresh,
            authWithPassword: mockAuthWithPassword,
            authWithOAuth2: mockAuthWithOAuth2,
            create: mockCreate,
          };
        }
        if (name === "version_items") {
          return {
            getOne: mockGetOne,
            getFullList: mockGetFullList,
            create: mockSyncCreate,
          };
        }
        return {
          getOne: mockGetOne,
          getFullList: mockGetFullList,
          getList: mockGetList,
          update: mockUpdate,
          delete: mockDelete,
          create: mockSyncCreate,
        };
      });
      files = { getURL: mockGetURL };
      autoCancellation = vi.fn();
      autoClearAuthStore = vi.fn();
    },
  };
});

const {
  initClient,
  login,
  register,
  loginWithOAuth,
  restoreAuth,
  refreshAuth,
  logout,
  isAuthenticated,
  getAuthToken,
  getAuthModel,
  pushBookBlob,
  pushNoteBlob,
  pullBookBlob,
  pullNoteBlob,
  deleteRemoteBook,
  deleteRemoteNote,
  listRemoteNotes,
  listObjectsByKey,
  listRemoteBooks,
  parsePocketBaseDate,
  pushMetricsEventRow,
  pushMetricsTombstoneRow,
  pullMetricsEventRowsSince,
  pullMetricsTombstoneRowsSince,
  listRemoteVersions,
  pushVersionBlob,
  pullVersionBlob,
  normalizeServerUrl,
  pushObject,
  pullObjectContent,
  listObjects,
  listRemoteDeletedBooks,
  listRemoteDeletedNotes,
  pullObjectsSince,
  softDeleteObject,
  isKeyUniqueConstraintError,
} = await import("@/features/sync/client");

describe("normalizeServerUrl()", () => {
  it("prepends https:// when no protocol is present", () => {
    expect(normalizeServerUrl("sync.example.com")).toBe("https://sync.example.com");
  });

  it("leaves an explicit https:// URL untouched", () => {
    expect(normalizeServerUrl("https://sync.example.com")).toBe("https://sync.example.com");
  });

  it("leaves an explicit http:// URL untouched", () => {
    expect(normalizeServerUrl("http://localhost:8090")).toBe("http://localhost:8090");
  });

  it("trims surrounding whitespace", () => {
    expect(normalizeServerUrl("  sync.example.com  ")).toBe("https://sync.example.com");
  });

  it("returns empty string for blank input", () => {
    expect(normalizeServerUrl("")).toBe("");
    expect(normalizeServerUrl("   ")).toBe("");
  });
});

describe("parsePocketBaseDate()", () => {
  it("parses standard ISO 8601 dates", () => {
    expect(parsePocketBaseDate("2024-01-15T10:30:00.000Z")).toBe(
      Math.floor(new Date("2024-01-15T10:30:00.000Z").getTime() / 1000)
    );
  });

  it("parses PocketBase space-separated dates", () => {
    expect(parsePocketBaseDate("2024-01-15 10:30:00.000Z")).toBe(
      Math.floor(new Date("2024-01-15T10:30:00.000Z").getTime() / 1000)
    );
  });

  it("parses dates without timezone suffix as UTC", () => {
    expect(parsePocketBaseDate("2024-01-15 10:30:00.000")).toBe(
      Math.floor(new Date("2024-01-15T10:30:00.000Z").getTime() / 1000)
    );
  });

  it("returns 0 for empty string", () => {
    expect(parsePocketBaseDate("")).toBe(0);
  });

  it("returns 0 for garbage input", () => {
    expect(parsePocketBaseDate("not-a-date")).toBe(0);
  });

  it("returns 0 for undefined coerced to string", () => {
    expect(parsePocketBaseDate(undefined as unknown as string)).toBe(0);
  });
});

describe("generic object sync core", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    mockGetURL.mockReturnValue("https://sync.example.com/api/files/objects/r1/content.bin");
    initClient("https://sync.example.com");
    mockAuthStoreRecord = { id: "u1", email: "a@b.c" };
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("creates an object with routing fields and app_name when no remoteId is given", async () => {
    mockSyncCreate.mockResolvedValue({ id: "r1" });

    const remoteId = await pushObject({
      kind: "book",
      key: "book-1",
      group: "library-1",
      checksum: "sum-1",
      meta: "encrypted-meta",
      content: new Blob(["ciphertext"]),
    });

    expect(remoteId).toBe("r1");
    expect(mockSyncCreate).toHaveBeenCalledWith(expect.any(FormData));
    expect(mockUpdate).not.toHaveBeenCalled();
    const formData = mockSyncCreate.mock.calls[0][0] as FormData;
    expect(formData.get("user")).toBe("u1");
    expect(formData.get("app_name")).toBe("maibuk");
    expect(formData.get("kind")).toBe("book");
    expect(formData.get("key")).toBe("book-1");
    expect(formData.get("group")).toBe("library-1");
    expect(formData.get("checksum")).toBe("sum-1");
    expect(formData.get("meta")).toBe("encrypted-meta");
    expect(formData.get("deleted")).toBe("false");
    expect((formData.get("content") as File).name).toBe("book-1.bin");
  });

  it("throws when pushing an object without authentication", async () => {
    mockAuthStoreRecord = null;

    await expect(
      pushObject({
        kind: "book",
        key: "book-1",
        content: new Blob(["ciphertext"]),
      })
    ).rejects.toThrow("Not authenticated");
    expect(mockSyncCreate).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("updates an existing object when remoteId is given", async () => {
    mockUpdate.mockResolvedValue({ id: "existing-1" });

    const remoteId = await pushObject({
      kind: "note",
      key: "note-1",
      checksum: "sum-2",
      remoteId: "existing-1",
    });

    expect(remoteId).toBe("existing-1");
    expect(mockUpdate).toHaveBeenCalledWith("existing-1", expect.any(FormData));
    expect(mockSyncCreate).not.toHaveBeenCalled();
    const formData = mockUpdate.mock.calls[0][1] as FormData;
    expect(formData.get("group")).toBe("");
    expect(formData.get("checksum")).toBe("sum-2");
    expect(formData.get("meta")).toBe("");
    expect(formData.get("deleted")).toBe("false");
  });

  it.each(["create", "update"] as const)(
    "identifies a rejected note %s without exposing payloads",
    async (operation) => {
      const error = Object.assign(new Error("Failed to create record."), {
        status: 400,
        data: { data: { key: { code: "validation_not_unique", message: "private server value" } } },
      });
      (operation === "create" ? mockSyncCreate : mockUpdate).mockRejectedValueOnce(error);
      const result = await pushNoteBlob(
        "note-1",
        new Blob(["private note text"]),
        "sum",
        operation === "update" ? "remote-1" : undefined
      ).catch((failure: unknown) => failure);
      expect(result).toBeInstanceOf(Error);
      expect((result as Error).message).toContain(`objects.${operation}`);
      expect((result as Error).message).toContain("note-1");
      expect((result as Error).message).toContain("HTTP 400");
      expect((result as Error).message).toContain("key=validation_not_unique");
      expect((result as Error).message).not.toContain("private");
      expect(isKeyUniqueConstraintError(result)).toBe(true);
      if (operation === "create") expect(mockUpdate).not.toHaveBeenCalled();
    }
  );

  it("keeps connection failures identifiable without inventing an HTTP status", async () => {
    mockSyncCreate.mockRejectedValueOnce(new Error("Failed to fetch"));
    await expect(pushNoteBlob("note-1", new Blob(["text"]), "sum")).rejects.toMatchObject({
      message: "Failed to fetch [objects.create; note:note-1]",
      status: undefined,
    });
  });

  it("does not let malformed validation details replace the original failure", async () => {
    mockSyncCreate.mockRejectedValueOnce(
      Object.assign(new Error("Rejected"), {
        status: 400,
        data: {
          data: { key: null, content: { code: "private value with spaces" }, checksum: "invalid" },
        },
      })
    );
    await expect(pushNoteBlob("note-1", new Blob(["text"]), "sum")).rejects.toMatchObject({
      message: "Rejected [objects.create; note:note-1; HTTP 400]",
    });
  });

  it("identifies failures while creating a deletion marker", async () => {
    mockGetList.mockResolvedValueOnce({ items: [] });
    mockSyncCreate.mockRejectedValueOnce(Object.assign(new Error("Rejected"), { status: 403 }));
    await expect(softDeleteObject("note", "note-1")).rejects.toThrow(
      "Rejected [objects.create; note:note-1; HTTP 403]"
    );
  });

  it("returns null when pulled object content has no file", async () => {
    mockGetOne.mockResolvedValue({ id: "r1", content: "" });

    const content = await pullObjectContent("r1");

    expect(content).toBeNull();
    expect(mockGetOne).toHaveBeenCalledWith("r1");
  });

  it("returns bytes from pulled object content when the file fetch succeeds", async () => {
    const bytes = new Uint8Array([12, 34, 56]);
    mockGetOne.mockResolvedValue({ id: "r1", content: "content.bin" });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: vi.fn().mockResolvedValue(bytes.buffer),
      })
    );

    const content = await pullObjectContent("r1");

    expect(content).toEqual(bytes);
    expect(mockGetOne).toHaveBeenCalledWith("r1");
    expect(mockGetURL).toHaveBeenCalledWith({ id: "r1", content: "content.bin" }, "content.bin");
    expect(fetch).toHaveBeenCalledWith("https://sync.example.com/api/files/objects/r1/content.bin");
  });

  it("returns null when pulling an object record fails", async () => {
    mockGetOne.mockRejectedValue(new Error("not found"));

    const content = await pullObjectContent("missing");

    expect(content).toBeNull();
    expect(mockGetURL).not.toHaveBeenCalled();
  });

  it("returns null when fetching pulled object content rejects", async () => {
    mockGetOne.mockResolvedValue({ id: "r1", content: "content.bin" });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network")));

    const content = await pullObjectContent("r1");

    expect(content).toBeNull();
  });

  it("returns null when fetching pulled object content returns a non-OK response", async () => {
    const bytes = new Uint8Array([99]);
    mockGetOne.mockResolvedValue({ id: "r1", content: "content.bin" });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        arrayBuffer: vi.fn().mockResolvedValue(bytes.buffer),
      })
    );

    const content = await pullObjectContent("r1");

    expect(content).toBeNull();
  });

  it("lists objects filtered by app_name, kind, and deleted=false", async () => {
    mockGetFullList.mockResolvedValue([
      {
        id: "r1",
        kind: "book",
        key: "book-1",
        group: "",
        checksum: "sum-1",
        deleted: false,
        meta: "meta-1",
        updated: "2026-06-01 12:30:00.000Z",
      },
    ]);

    const result = await listObjects("book");

    expect(mockGetFullList).toHaveBeenCalledWith({
      filter: 'app_name = "maibuk" && kind = "book" && deleted = false',
      sort: "updated",
      fields: "id,kind,key,group,checksum,deleted,meta,updated",
    });
    expect(result).toEqual([
      {
        remoteId: "r1",
        kind: "book",
        key: "book-1",
        group: "",
        checksum: "sum-1",
        deleted: false,
        meta: "meta-1",
        updatedAt: Math.floor(new Date("2026-06-01T12:30:00.000Z").getTime() / 1000),
        updatedIso: "2026-06-01 12:30:00.000Z",
      },
    ]);
  });

  it("includes a group filter when listing objects with a group", async () => {
    mockGetFullList.mockResolvedValue([]);

    await listObjects("note", "book-1");

    expect(mockGetFullList).toHaveBeenCalledWith({
      filter: 'app_name = "maibuk" && kind = "note" && deleted = false && group = "book-1"',
      sort: "updated",
      fields: "id,kind,key,group,checksum,deleted,meta,updated",
    });
  });

  it("lists soft-deleted note rows, whose keys still hold the unique identity", async () => {
    mockGetFullList.mockResolvedValue([
      {
        id: "dead-1",
        kind: "note",
        key: "note-1",
        group: "",
        checksum: "",
        deleted: true,
        meta: "",
        updated: "2026-09-14 10:00:00.000Z",
      },
    ]);

    const result = await listRemoteDeletedNotes();

    expect(mockGetFullList).toHaveBeenCalledWith({
      filter: 'app_name = "maibuk" && kind = "note" && deleted = true',
      sort: "updated",
      fields: "id,kind,key,group,checksum,deleted,meta,updated",
    });
    expect(result).toEqual([
      {
        remoteId: "dead-1",
        entityId: "note-1",
        updatedAt: Math.floor(new Date("2026-09-14T10:00:00.000Z").getTime() / 1000),
      },
    ]);
  });

  it("lists soft-deleted book rows", async () => {
    mockGetFullList.mockResolvedValue([]);

    await listRemoteDeletedBooks();

    expect(mockGetFullList).toHaveBeenCalledWith(
      expect.objectContaining({
        filter: 'app_name = "maibuk" && kind = "book" && deleted = true',
      })
    );
  });

  it("pulls objects since an updated timestamp without filtering deleted records", async () => {
    mockGetFullList.mockResolvedValue([]);

    await pullObjectsSince("version", "2026-06-01T00:00:00.000Z");

    expect(mockGetFullList).toHaveBeenCalledWith({
      filter: 'app_name = "maibuk" && kind = "version" && updated > "2026-06-01T00:00:00.000Z"',
      sort: "updated",
      fields: "id,kind,key,group,checksum,deleted,meta,updated",
    });
  });

  it("pulls all objects for a kind when sinceIso is empty and still does not filter deleted records", async () => {
    mockGetFullList.mockResolvedValue([]);

    await pullObjectsSince("metric", "");

    expect(mockGetFullList).toHaveBeenCalledWith({
      filter: 'app_name = "maibuk" && kind = "metric"',
      sort: "updated",
      fields: "id,kind,key,group,checksum,deleted,meta,updated",
    });
  });

  it("soft-deletes an existing object", async () => {
    mockGetList.mockResolvedValue({ items: [{ id: "r1" }] });
    mockUpdate.mockResolvedValue({ id: "r1" });

    await softDeleteObject("book", "book-1");

    expect(mockGetList).toHaveBeenCalledWith(1, 1, {
      filter: 'app_name = "maibuk" && kind = "book" && key = "book-1"',
    });
    expect(mockUpdate).toHaveBeenCalledWith("r1", expect.any(FormData));
    const formData = mockUpdate.mock.calls[0][1] as FormData;
    expect(formData.get("deleted")).toBe("true");
    expect(mockSyncCreate).not.toHaveBeenCalled();
  });

  it("creates a deleted object when no existing object is found", async () => {
    mockGetList.mockResolvedValue({ items: [] });
    mockSyncCreate.mockResolvedValue({ id: "deleted-1" });

    await softDeleteObject("note", "note-1", "encrypted-delete-meta");

    expect(mockSyncCreate).toHaveBeenCalledWith(expect.any(FormData));
    expect(mockUpdate).not.toHaveBeenCalled();
    const formData = mockSyncCreate.mock.calls[0][0] as FormData;
    expect(formData.get("user")).toBe("u1");
    expect(formData.get("app_name")).toBe("maibuk");
    expect(formData.get("kind")).toBe("note");
    expect(formData.get("key")).toBe("note-1");
    expect(formData.get("group")).toBe("");
    expect(formData.get("checksum")).toBe("");
    expect(formData.get("meta")).toBe("encrypted-delete-meta");
    expect(formData.get("deleted")).toBe("true");
  });

  it("updates a raced existing object when deleted object creation hits a unique constraint", async () => {
    let lookupCount = 0;
    mockGetList.mockImplementation(async () => {
      lookupCount += 1;
      return lookupCount === 1 ? { items: [] } : { items: [{ id: "rRace" }] };
    });
    mockSyncCreate.mockRejectedValue({
      status: 400,
      data: {
        data: {
          key: { code: "validation_not_unique" },
        },
      },
    });
    mockUpdate.mockResolvedValue({ id: "rRace" });

    let thrown: unknown;
    try {
      await softDeleteObject("book", "book-race");
    } catch (error) {
      thrown = error;
    }

    const expectedFilter = 'app_name = "maibuk" && kind = "book" && key = "book-race"';
    expect(thrown).toBeUndefined();
    expect(mockGetList).toHaveBeenNthCalledWith(1, 1, 1, { filter: expectedFilter });
    expect(mockGetList).toHaveBeenNthCalledWith(2, 1, 1, { filter: expectedFilter });
    expect(mockUpdate).toHaveBeenCalledWith("rRace", expect.any(FormData));
    const formData = mockUpdate.mock.calls[0][1] as FormData;
    expect(formData.get("deleted")).toBe("true");
  });

  it("detects unique constraint errors on arbitrary fields", () => {
    expect(
      isKeyUniqueConstraintError({
        status: 400,
        data: {
          data: {
            key: { code: "validation_not_unique" },
          },
        },
      })
    ).toBe(true);
    expect(
      isKeyUniqueConstraintError({
        status: 409,
        data: {
          data: {
            checksum: { message: "Value must be unique." },
          },
        },
      })
    ).toBe(true);
  });

  it("does not treat non-unique validation as a key uniqueness error", () => {
    expect(
      isKeyUniqueConstraintError({
        status: 400,
        data: {
          data: {
            key: { code: "validation_required" },
          },
        },
      })
    ).toBe(false);
  });
});

describe("refreshAuth()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
  });

  it("returns email and token on success", async () => {
    mockAuthRefresh.mockResolvedValue({
      record: { id: "user-1", email: "user@test.com" },
    });
    mockAuthStoreToken = "new-jwt-token";

    const result = await refreshAuth();

    expect(result).toEqual({
      email: "user@test.com",
      token: "new-jwt-token",
    });
  });

  it("throws on 401 (expired token)", async () => {
    const error = new Error("Token expired");
    (error as { status?: number }).status = 401;
    mockAuthRefresh.mockRejectedValue(error);

    await expect(refreshAuth()).rejects.toThrow("Token expired");
  });

  it("throws on network error", async () => {
    mockAuthRefresh.mockRejectedValue(new Error("Failed to fetch"));

    await expect(refreshAuth()).rejects.toThrow("Failed to fetch");
  });

  it("shares one request between concurrent callers", async () => {
    let resolveRefresh!: (value: unknown) => void;
    mockAuthRefresh.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        })
    );
    mockAuthStoreToken = "shared-token";

    const first = refreshAuth();
    const second = refreshAuth();
    resolveRefresh({ record: { id: "user-1", email: "user@test.com" } });

    await expect(first).resolves.toEqual({ email: "user@test.com", token: "shared-token" });
    await expect(second).resolves.toEqual({ email: "user@test.com", token: "shared-token" });
    expect(mockAuthRefresh).toHaveBeenCalledTimes(1);
  });

  it("starts a new request once the previous one settled, even after a failure", async () => {
    mockAuthRefresh.mockRejectedValueOnce(new Error("Failed to fetch"));
    await expect(refreshAuth()).rejects.toThrow("Failed to fetch");

    mockAuthRefresh.mockResolvedValueOnce({ record: { id: "user-1", email: "user@test.com" } });
    await expect(refreshAuth()).resolves.toMatchObject({ email: "user@test.com" });
    expect(mockAuthRefresh).toHaveBeenCalledTimes(2);
  });
});

describe("login()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
  });

  it("returns email and token on success", async () => {
    mockAuthWithPassword.mockResolvedValue({
      record: { email: "user@test.com" },
    });
    mockAuthStoreToken = "login-token";

    const result = await login("user@test.com", "password");

    expect(result).toEqual({ email: "user@test.com", token: "login-token" });
    expect(mockAuthWithPassword).toHaveBeenCalledWith("user@test.com", "password");
  });
});

describe("register()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
  });

  it("creates user and auto-logs in", async () => {
    mockCreate.mockResolvedValue({});
    mockAuthWithPassword.mockResolvedValue({
      record: { email: "new@test.com" },
    });
    mockAuthStoreToken = "register-token";

    const result = await register("new@test.com", "password");

    expect(mockCreate).toHaveBeenCalledWith({
      email: "new@test.com",
      password: "password",
      passwordConfirm: "password",
    });
    expect(result).toEqual({ email: "new@test.com", token: "register-token" });
  });
});

describe("loginWithOAuth()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
  });

  it("returns email and token on success", async () => {
    mockAuthWithOAuth2.mockResolvedValue({
      record: { email: "oauth@test.com" },
    });
    mockAuthStoreToken = "oauth-token";

    const result = await loginWithOAuth("google");

    expect(result).toEqual({ email: "oauth@test.com", token: "oauth-token" });
    expect(mockAuthWithOAuth2).toHaveBeenCalledWith({ provider: "google" });
  });
});

describe("restoreAuth()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
  });

  it("calls authStore.save with the token", () => {
    restoreAuth("saved-token");

    expect(mockAuthStoreSave).toHaveBeenCalledExactlyOnceWith("saved-token");
    expect(mockAuthStoreClear).not.toHaveBeenCalled();
  });
});

describe("logout()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
  });

  it("clears the auth store", () => {
    logout();

    expect(mockAuthStoreClear).toHaveBeenCalledTimes(1);
    expect(mockAuthStoreSave).not.toHaveBeenCalled();
  });
});

describe("logout() when the client is not initialized", () => {
  it("does not throw and leaves the auth store untouched", async () => {
    vi.clearAllMocks();
    vi.resetModules();
    const freshClient = await import("@/features/sync/client");

    expect(() => freshClient.logout()).not.toThrow();
    expect(mockAuthStoreClear).not.toHaveBeenCalled();
  });
});

describe("isAuthenticated()", () => {
  it("returns true when authStore is valid", () => {
    initClient("https://sync.example.com");
    mockAuthStoreIsValid = true;
    expect(isAuthenticated()).toBe(true);
  });
});

describe("getAuthToken()", () => {
  it("returns the current token", () => {
    initClient("https://sync.example.com");
    mockAuthStoreToken = "current-token";
    expect(getAuthToken()).toBe("current-token");
  });
});

describe("getAuthModel()", () => {
  it("returns the current auth record", () => {
    initClient("https://sync.example.com");
    mockAuthStoreRecord = { id: "user-1", email: "user@test.com" };
    expect(getAuthModel()).toEqual({ id: "user-1", email: "user@test.com" });
  });
});

describe("listRemoteBooks()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
  });

  it("maps live generic book objects to SyncItemMeta using parsePocketBaseDate", async () => {
    mockGetFullList.mockResolvedValue([
      {
        id: "rec-1",
        key: "book-1",
        checksum: "abc123",
        updated: "2024-01-15 10:30:00.000Z",
      },
    ]);

    const result = await listRemoteBooks();

    expect(mockGetFullList).toHaveBeenCalledWith({
      filter: 'app_name = "maibuk" && kind = "book" && deleted = false',
      sort: "updated",
      fields: "id,kind,key,group,checksum,deleted,meta,updated",
    });
    expect(result).toEqual([
      {
        remoteId: "rec-1",
        bookId: "book-1",
        checksum: "abc123",
        updatedAt: Math.floor(new Date("2024-01-15T10:30:00.000Z").getTime() / 1000),
      },
    ]);
  });

  it("returns empty array when no remote books", async () => {
    mockGetFullList.mockResolvedValue([]);

    const result = await listRemoteBooks();

    expect(result).toEqual([]);
  });
});

describe("deleteRemoteBook()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
    mockAuthStoreRecord = { id: "user-1", email: "user@test.com" };
  });

  it("soft-deletes the matching generic book object", async () => {
    mockGetList.mockResolvedValue({ items: [{ id: "remote-1" }] });

    await deleteRemoteBook("book-1");

    expect(mockGetList).toHaveBeenCalledWith(1, 1, {
      filter: 'app_name = "maibuk" && kind = "book" && key = "book-1"',
    });
    expect(mockUpdate).toHaveBeenCalledWith("remote-1", expect.any(FormData));
    const formData = mockUpdate.mock.calls[0][1] as FormData;
    expect(formData.get("user")).toBe("user-1");
    expect(formData.get("app_name")).toBe("maibuk");
    expect(formData.get("kind")).toBe("book");
    expect(formData.get("key")).toBe("book-1");
    expect(formData.get("deleted")).toBe("true");
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("creates a deleted generic book object when no row exists", async () => {
    mockGetList.mockResolvedValue({ items: [] });
    mockSyncCreate.mockResolvedValue({ id: "deleted-1" });

    await deleteRemoteBook("missing-book");

    expect(mockSyncCreate).toHaveBeenCalledWith(expect.any(FormData));
    const formData = mockSyncCreate.mock.calls[0][0] as FormData;
    expect(formData.get("kind")).toBe("book");
    expect(formData.get("key")).toBe("missing-book");
    expect(formData.get("deleted")).toBe("true");
    expect(mockDelete).not.toHaveBeenCalled();
  });
});

describe("deleteRemoteNote()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
    mockAuthStoreRecord = { id: "user-1", email: "user@test.com" };
  });

  it("soft-deletes the matching generic note object", async () => {
    mockGetList.mockResolvedValue({ items: [{ id: "remote-note-1" }] });
    mockUpdate.mockResolvedValue({ id: "remote-note-1" });

    await deleteRemoteNote("note-1");

    expect(mockGetList).toHaveBeenCalledWith(1, 1, {
      filter: 'app_name = "maibuk" && kind = "note" && key = "note-1"',
    });
    expect(mockUpdate).toHaveBeenCalledWith("remote-note-1", expect.any(FormData));
    const formData = mockUpdate.mock.calls[0][1] as FormData;
    expect(formData.get("deleted")).toBe("true");
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it("creates a deleted generic note object when no row exists", async () => {
    mockGetList.mockResolvedValue({ items: [] });
    mockSyncCreate.mockResolvedValue({ id: "deleted-1" });

    await deleteRemoteNote("missing-note");

    expect(mockSyncCreate).toHaveBeenCalledWith(expect.any(FormData));
    const formData = mockSyncCreate.mock.calls[0][0] as FormData;
    expect(formData.get("kind")).toBe("note");
    expect(formData.get("key")).toBe("missing-note");
    expect(formData.get("deleted")).toBe("true");
    expect(mockDelete).not.toHaveBeenCalled();
  });
});

describe("pushBookBlob()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
    mockAuthStoreRecord = { id: "user-1", email: "user@test.com" };
  });

  it("creates a new generic book object when no remoteId is given", async () => {
    mockSyncCreate.mockResolvedValue({});

    await pushBookBlob("book-1", new Blob(["data"]), "checksum-abc");

    expect(mockSyncCreate).toHaveBeenCalledWith(expect.any(FormData));
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockGetList).not.toHaveBeenCalled();
    const formData = mockSyncCreate.mock.calls[0][0] as FormData;
    expect(formData.get("user")).toBe("user-1");
    expect(formData.get("app_name")).toBe("maibuk");
    expect(formData.get("kind")).toBe("book");
    expect(formData.get("key")).toBe("book-1");
    expect(formData.get("checksum")).toBe("checksum-abc");
    expect(formData.get("deleted")).toBe("false");
    expect((formData.get("content") as File).name).toBe("book-1.bin");
    expect(formData.get("encrypted_data")).toBeNull();
    expect(formData.get("book_id")).toBeNull();
  });

  it("updates the existing generic book object directly when a remoteId is given", async () => {
    mockUpdate.mockResolvedValue({});

    await pushBookBlob("book-1", new Blob(["data"]), "checksum-abc", "existing-1");

    expect(mockUpdate).toHaveBeenCalledWith("existing-1", expect.any(FormData));
    expect(mockSyncCreate).not.toHaveBeenCalled();
    expect(mockGetList).not.toHaveBeenCalled();
    const formData = mockUpdate.mock.calls[0][1] as FormData;
    expect(formData.get("user")).toBe("user-1");
    expect(formData.get("app_name")).toBe("maibuk");
    expect(formData.get("kind")).toBe("book");
    expect(formData.get("key")).toBe("book-1");
    expect(formData.get("checksum")).toBe("checksum-abc");
    expect(formData.get("deleted")).toBe("false");
    expect((formData.get("content") as File).name).toBe("book-1.bin");
    expect(formData.get("encrypted_data")).toBeNull();
    expect(formData.get("book_id")).toBeNull();
  });

  it("throws when not authenticated", async () => {
    mockAuthStoreRecord = null;

    await expect(pushBookBlob("book-1", new Blob(["data"]), "checksum")).rejects.toThrow(
      "Not authenticated"
    );
  });
});

describe("pushNoteBlob()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
    mockAuthStoreRecord = { id: "user-1", email: "user@test.com" };
  });

  it("creates a new generic note object when no remoteId is given, without an extra lookup", async () => {
    mockSyncCreate.mockResolvedValue({ id: "r1" });

    await pushNoteBlob("note-1", new Blob(["data"]), "checksum-abc");

    expect(mockSyncCreate).toHaveBeenCalledWith(expect.any(FormData));
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockGetList).not.toHaveBeenCalled();
    const formData = mockSyncCreate.mock.calls[0][0] as FormData;
    expect(formData.get("kind")).toBe("note");
    expect(formData.get("key")).toBe("note-1");
    expect(formData.get("checksum")).toBe("checksum-abc");
    expect(formData.get("deleted")).toBe("false");
    expect(formData.get("encrypted_data")).toBeNull();
    expect(formData.get("note_id")).toBeNull();
  });

  it("updates the existing generic note object directly when a remoteId is given", async () => {
    mockUpdate.mockResolvedValue({});

    await pushNoteBlob("note-1", new Blob(["data"]), "checksum-abc", "existing-note-1");

    expect(mockUpdate).toHaveBeenCalledWith("existing-note-1", expect.any(FormData));
    expect(mockSyncCreate).not.toHaveBeenCalled();
    expect(mockGetList).not.toHaveBeenCalled();
    const formData = mockUpdate.mock.calls[0][1] as FormData;
    expect(formData.get("kind")).toBe("note");
    expect(formData.get("key")).toBe("note-1");
    expect(formData.get("deleted")).toBe("false");
  });

  it("throws when not authenticated", async () => {
    mockAuthStoreRecord = null;

    await expect(pushNoteBlob("note-1", new Blob(["data"]), "checksum")).rejects.toThrow(
      "Not authenticated"
    );
  });
});

describe("pushMetricsEventRow()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
    mockAuthStoreRecord = { id: "user-1", email: "user@test.com" };
    mockGetList.mockResolvedValue({ items: [] });
    setPassphrase("test-pass");
  });

  const row = {
    client_id: "event-1",
    device_id: "device-1",
    timestamp: "2026-05-23T12:00:00.000Z",
    local_date: "2026-05-23",
    tz_offset_min: 0,
    event_type: "writing.typed",
    work_id: "book-1",
    schema_version: 1,
    encrypted_payload: "ciphertext",
  };

  it("does not create a duplicate metric object when the event key already exists", async () => {
    mockGetList.mockResolvedValue({ items: [{ id: "remote-event-1", deleted: false }] });

    await pushMetricsEventRow(row);

    expect(mockGetList).toHaveBeenCalledWith(1, 1, {
      filter: 'app_name = "maibuk" && kind = "metric" && key = "event-1"',
    });
    expect(mockSyncCreate).not.toHaveBeenCalled();
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it("treats key unique-constraint errors as already pushed", async () => {
    mockSyncCreate.mockRejectedValue({
      status: 400,
      data: {
        data: {
          key: {
            code: "validation_not_unique",
          },
        },
      },
    });

    await expect(pushMetricsEventRow(row)).resolves.toBeUndefined();
  });

  it("throws non-unique validation errors instead of marking them pushed", async () => {
    const error = {
      status: 400,
      data: {
        data: {
          key: {
            code: "validation_required",
          },
        },
      },
    };
    mockSyncCreate.mockRejectedValue(error);

    await expect(pushMetricsEventRow(row)).rejects.toMatchObject({
      cause: error,
      status: 400,
      data: error.data,
      message: expect.stringContaining("key=validation_required"),
    });
  });
});

describe("pullBookBlob()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
  });

  it("returns null when no live generic book object exists", async () => {
    mockGetFullList.mockResolvedValue([]);

    const result = await pullBookBlob("book-1");

    expect(result).toBeNull();
    expect(mockGetFullList).toHaveBeenCalledWith({
      filter: 'app_name = "maibuk" && kind = "book" && deleted = false',
      sort: "updated",
      fields: "id,kind,key,group,checksum,deleted,meta,updated",
    });
    expect(mockGetList).not.toHaveBeenCalled();
  });

  it("pulls content for the matching live generic book object", async () => {
    const bytes = new Uint8Array([1, 2, 3]);
    mockGetFullList.mockResolvedValue([
      {
        id: "remote-other",
        kind: "book",
        key: "other-book",
        checksum: "other-checksum",
        updated: "2024-01-15 10:30:00.000Z",
      },
      {
        id: "remote-1",
        kind: "book",
        key: "book-1",
        checksum: "checksum-abc",
        updated: "2024-01-15 10:30:00.000Z",
      },
    ]);
    mockGetOne.mockResolvedValue({ id: "remote-1", content: "content.bin" });
    mockGetURL.mockReturnValue("https://sync.example.com/api/files/objects/remote-1/content.bin");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: vi.fn().mockResolvedValue(bytes.buffer),
      })
    );

    const result = await pullBookBlob("book-1");

    expect(result).toEqual({ data: bytes, checksum: "checksum-abc" });
    expect(mockGetOne).toHaveBeenCalledWith("remote-1");
  });

  it("returns null when a matching generic book object has no content", async () => {
    mockGetFullList.mockResolvedValue([
      {
        id: "remote-1",
        kind: "book",
        key: "book-1",
        checksum: "checksum-abc",
        updated: "2024-01-15 10:30:00.000Z",
      },
    ]);
    mockGetOne.mockResolvedValue({ id: "remote-1", content: "" });

    const result = await pullBookBlob("book-1");

    expect(result).toBeNull();
  });

  it("uses a provided remoteId and skips the object list", async () => {
    const bytes = new Uint8Array([9, 9, 9]);
    mockGetOne.mockResolvedValue({ id: "remote-1", content: "content.bin" });
    mockGetURL.mockReturnValue("https://sync.example.com/api/files/objects/remote-1/content.bin");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: vi.fn().mockResolvedValue(bytes.buffer),
      })
    );

    const result = await pullBookBlob("book-1", "remote-1");

    expect(result).toEqual({ data: bytes, checksum: "" });
    expect(mockGetOne).toHaveBeenCalledWith("remote-1");
    expect(mockGetFullList).not.toHaveBeenCalled();
  });
});

describe("pullNoteBlob()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
  });

  it("returns null when no live generic note object exists", async () => {
    mockGetFullList.mockResolvedValue([]);

    const result = await pullNoteBlob("note-1");

    expect(result).toBeNull();
    expect(mockGetFullList).toHaveBeenCalledWith({
      filter: 'app_name = "maibuk" && kind = "note" && deleted = false',
      sort: "updated",
      fields: "id,kind,key,group,checksum,deleted,meta,updated",
    });
  });

  it("pulls content for the matching live generic note object", async () => {
    const bytes = new Uint8Array([4, 5, 6]);
    mockGetFullList.mockResolvedValue([
      {
        id: "remote-1",
        kind: "note",
        key: "note-1",
        checksum: "note-checksum",
        updated: "2024-01-15 10:30:00.000Z",
      },
    ]);
    mockGetOne.mockResolvedValue({ id: "remote-1", content: "content.bin" });
    mockGetURL.mockReturnValue("https://sync.example.com/api/files/objects/remote-1/content.bin");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: vi.fn().mockResolvedValue(bytes.buffer),
      })
    );

    const result = await pullNoteBlob("note-1");

    expect(result).toEqual({ data: bytes, checksum: "note-checksum" });
    expect(mockGetOne).toHaveBeenCalledWith("remote-1");
  });

  it("uses a provided remoteId and skips the object list", async () => {
    const bytes = new Uint8Array([7, 7]);
    mockGetOne.mockResolvedValue({ id: "remote-1", content: "content.bin" });
    mockGetURL.mockReturnValue("https://sync.example.com/api/files/objects/remote-1/content.bin");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: vi.fn().mockResolvedValue(bytes.buffer),
      })
    );

    const result = await pullNoteBlob("note-1", "remote-1");

    expect(result).toEqual({ data: bytes, checksum: "" });
    expect(mockGetOne).toHaveBeenCalledWith("remote-1");
    expect(mockGetFullList).not.toHaveBeenCalled();
  });
});

describe("pushMetricsTombstoneRow()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
    mockAuthStoreRecord = { id: "user-1", email: "user@test.com" };
    setPassphrase("test-pass");
  });

  const row = {
    client_id: "tomb-1",
    device_id: "device-1",
    deleted_at: "2026-05-23T12:00:00.000Z",
    reason: "user_purge",
  };

  it("soft-deletes an existing metric object", async () => {
    mockGetList.mockResolvedValue({ items: [{ id: "r1" }] });
    mockUpdate.mockResolvedValue({ id: "r1" });

    await pushMetricsTombstoneRow(row);

    expect(mockUpdate).toHaveBeenCalledWith("r1", expect.any(FormData));
    const fd = mockUpdate.mock.calls[0][1] as FormData;
    expect(fd.get("deleted")).toBe("true");
    expect(fd.get("kind")).toBe("metric");
    expect(fd.get("key")).toBe("tomb-1");
  });

  it("creates a deleted metric object when none exists", async () => {
    mockGetList.mockResolvedValue({ items: [] });
    mockSyncCreate.mockResolvedValue({ id: "r1" });

    await pushMetricsTombstoneRow(row);

    expect(mockSyncCreate).toHaveBeenCalled();
    const fd = mockSyncCreate.mock.calls[0][0] as FormData;
    expect(fd.get("deleted")).toBe("true");
  });

  it("throws when not authenticated", async () => {
    mockAuthStoreRecord = null;

    await expect(pushMetricsTombstoneRow(row)).rejects.toThrow("Not authenticated");
  });
});

describe("pullMetricsEventRowsSince()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
    mockAuthStoreRecord = { id: "u1", email: "a@b.c" };
    setPassphrase("test-pass");
  });

  it("returns only non-deleted rows with decrypted meta fields", async () => {
    const liveMeta = await encryptMeta({
      device_id: "d-1",
      timestamp: "2026-05-23T12:00:00.000Z",
      local_date: "2026-05-23",
      tz_offset_min: 0,
      event_type: "writing.typed",
      work_id: "book-1",
      schema_version: 1,
      encrypted_payload: "cipher",
    });
    mockGetFullList.mockResolvedValue([
      {
        id: "r1",
        kind: "metric",
        key: "e-1",
        group: "",
        checksum: "",
        deleted: false,
        meta: liveMeta,
        updated: "2026-05-23T12:00:00.000Z",
      },
      {
        id: "r2",
        kind: "metric",
        key: "e-2",
        group: "",
        checksum: "",
        deleted: true,
        meta: liveMeta,
        updated: "2026-05-23T12:01:00.000Z",
      },
    ]);

    const result = await pullMetricsEventRowsSince("2026-05-22T00:00:00.000Z");

    expect(result).toHaveLength(1);
    expect(result[0].client_id).toBe("e-1");
    expect(result[0].event_type).toBe("writing.typed");
  });

  it("includes app_name and kind in filter even when since is empty", async () => {
    mockGetFullList.mockResolvedValue([]);

    await pullMetricsEventRowsSince("");

    const call = mockGetFullList.mock.calls[0][0];
    expect(call.filter).toContain('app_name = "maibuk"');
    expect(call.filter).toContain('kind = "metric"');
    expect(call.filter).not.toContain("updated >");
  });
});

describe("pullMetricsTombstoneRowsSince()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
    mockAuthStoreRecord = { id: "u1", email: "a@b.c" };
    setPassphrase("test-pass");
  });

  it("returns only deleted rows with decrypted meta fields", async () => {
    const deadMeta = await encryptMeta({
      device_id: "d-1",
      deleted_at: "2026-05-23T12:00:00.000Z",
      reason: "user_purge",
    });
    mockGetFullList.mockResolvedValue([
      {
        id: "r1",
        kind: "metric",
        key: "t-1",
        group: "",
        checksum: "",
        deleted: true,
        meta: deadMeta,
        updated: "2026-05-23T12:00:00.000Z",
      },
      {
        id: "r2",
        kind: "metric",
        key: "e-1",
        group: "",
        checksum: "",
        deleted: false,
        meta: deadMeta,
        updated: "2026-05-23T12:01:00.000Z",
      },
    ]);

    const result = await pullMetricsTombstoneRowsSince("2026-05-22T00:00:00.000Z");

    expect(result).toHaveLength(1);
    expect(result[0].client_id).toBe("t-1");
    expect(result[0].reason).toBe("user_purge");
  });
});

describe("pullVersionBlob()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
  });

  it("returns null when record is not found", async () => {
    mockGetOne.mockRejectedValue(new Error("Not found"));

    const result = await pullVersionBlob("rec-1");

    expect(result).toBeNull();
  });
});

describe("version wrappers with encrypted meta", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
    mockAuthStoreRecord = { id: "u1", email: "a@b.c" };
    mockSyncCreate.mockReset();
    mockGetFullList.mockReset();
    setPassphrase("test-pass");
  });

  it("pushVersionBlob puts descriptive fields in encrypted meta, ids in key/group", async () => {
    mockSyncCreate.mockResolvedValue({ id: "r1" });
    await pushVersionBlob(
      {
        versionId: "v1",
        bookId: "b1",
        checksum: "c1",
        name: "Draft",
        triggerType: "manual",
        createdAt: 1000,
        wordCount: 42,
      },
      new Blob(["x"])
    );
    const fd = mockSyncCreate.mock.calls[0][0] as FormData;
    expect(fd.get("kind")).toBe("version");
    expect(fd.get("key")).toBe("v1");
    expect(fd.get("group")).toBe("b1");
    expect(fd.get("checksum")).toBe("c1");
    expect(fd.get("meta")).not.toContain("Draft");
    expect((fd.get("meta") as string).length).toBeGreaterThan(0);
  });

  it("listRemoteVersions filters by group=bookId and decrypts meta", async () => {
    const meta = await encryptMeta({
      name: "Draft",
      triggerType: "auto",
      createdAt: 1000,
      wordCount: 42,
    });
    mockGetFullList.mockResolvedValue([
      {
        id: "r1",
        kind: "version",
        key: "v1",
        group: "b1",
        checksum: "c1",
        deleted: false,
        meta,
        updated: "2026-06-16 10:00:00.000Z",
      },
    ]);
    const rows = await listRemoteVersions("b1");
    expect(mockGetFullList.mock.calls[0][0].filter).toContain('group = "b1"');
    expect(rows[0]).toMatchObject({
      remoteId: "r1",
      versionId: "v1",
      bookId: "b1",
      checksum: "c1",
      name: "Draft",
      triggerType: "auto",
      createdAt: 1000,
      wordCount: 42,
    });
  });

  it("listRemoteVersions() without bookId does not filter by group", async () => {
    mockGetFullList.mockResolvedValue([]);
    await listRemoteVersions();
    const filter = mockGetFullList.mock.calls[0][0].filter as string;
    expect(filter).not.toContain("group");
    expect(filter).toContain('kind = "version"');
  });
});

describe("metric wrappers over objects", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
    mockAuthStoreRecord = { id: "u1", email: "a@b.c" };
    mockSyncCreate.mockReset();
    mockGetFullList.mockReset();
    mockGetList.mockReset();
    mockUpdate.mockReset();
    mockGetList.mockResolvedValue({ items: [] });
    setPassphrase("test-pass");
  });

  it("pushMetricsEventRow creates kind=metric, descriptive fields encrypted in meta", async () => {
    mockSyncCreate.mockResolvedValue({ id: "r1" });
    await pushMetricsEventRow({
      client_id: "m1",
      device_id: "d1",
      timestamp: "2026-06-16T10:00:00Z",
      local_date: "2026-06-16",
      tz_offset_min: 0,
      event_type: "session",
      work_id: "w1",
      schema_version: 1,
      encrypted_payload: "PAY",
    });
    const fd = mockSyncCreate.mock.calls[0][0] as FormData;
    expect(fd.get("kind")).toBe("metric");
    expect(fd.get("key")).toBe("m1");
    expect(fd.get("meta")).not.toContain("session");
  });

  it("pushMetricsEventRow swallows unique-constraint (already pushed)", async () => {
    mockSyncCreate.mockRejectedValue({
      status: 400,
      data: { data: { key: { code: "validation_not_unique" } } },
    });
    await expect(
      pushMetricsEventRow({
        client_id: "m1",
        device_id: "d1",
        timestamp: "t",
        local_date: "d",
        tz_offset_min: 0,
        event_type: "session",
        work_id: null,
        schema_version: 1,
        encrypted_payload: "PAY",
      })
    ).resolves.toBeUndefined();
  });

  it("pushMetricsTombstoneRow soft-deletes the metric by client_id", async () => {
    mockGetList.mockResolvedValue({ items: [] });
    mockSyncCreate.mockResolvedValue({ id: "r1" });
    await pushMetricsTombstoneRow({
      client_id: "m1",
      device_id: "d1",
      deleted_at: "2026-06-16T10:00:00Z",
      reason: "category-disabled",
    });
    const fd = mockSyncCreate.mock.calls[0][0] as FormData;
    expect(fd.get("kind")).toBe("metric");
    expect(fd.get("key")).toBe("m1");
    expect(fd.get("deleted")).toBe("true");
  });

  it("pull splits deleted vs live metric rows and decrypts meta", async () => {
    const liveMeta = await encryptMeta({
      device_id: "d1",
      timestamp: "T",
      local_date: "D",
      tz_offset_min: 0,
      event_type: "session",
      work_id: null,
      schema_version: 1,
      encrypted_payload: "PAY",
    });
    const deadMeta = await encryptMeta({
      device_id: "d1",
      deleted_at: "DEL",
      reason: "category-disabled",
    });
    mockGetFullList.mockResolvedValue([
      {
        id: "r1",
        kind: "metric",
        key: "m1",
        group: "",
        checksum: "",
        deleted: false,
        meta: liveMeta,
        updated: "2026-06-16 10:00:00.000Z",
      },
      {
        id: "r2",
        kind: "metric",
        key: "m2",
        group: "",
        checksum: "",
        deleted: true,
        meta: deadMeta,
        updated: "2026-06-16 11:00:00.000Z",
      },
    ]);
    const events = await pullMetricsEventRowsSince("");
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      client_id: "m1",
      event_type: "session",
      encrypted_payload: "PAY",
    });

    mockGetFullList.mockResolvedValue([
      {
        id: "r2",
        kind: "metric",
        key: "m2",
        group: "",
        checksum: "",
        deleted: true,
        meta: deadMeta,
        updated: "2026-06-16 11:00:00.000Z",
      },
    ]);
    const tombs = await pullMetricsTombstoneRowsSince("");
    expect(tombs).toHaveLength(1);
    expect(tombs[0]).toMatchObject({
      client_id: "m2",
      deleted_at: "DEL",
      reason: "category-disabled",
    });
  });
});

describe("note wrappers over objects", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
    mockAuthStoreRecord = { id: "u1", email: "a@b.c" };
    mockCreate.mockReset();
    mockGetFullList.mockReset();
    mockGetList.mockReset();
    mockUpdate.mockReset();
  });

  it("pushNoteBlob writes kind=note", async () => {
    mockSyncCreate.mockResolvedValue({ id: "r1" });
    await pushNoteBlob("n1", new Blob(["x"]), "sum1");
    const fd = mockSyncCreate.mock.calls[0][0] as FormData;
    expect(fd.get("kind")).toBe("note");
    expect(fd.get("key")).toBe("n1");
  });

  it("listObjectsByKey asks for one item, live or deleted", async () => {
    mockGetFullList.mockResolvedValue([
      { id: "r1", kind: "note", key: "n1", checksum: "c", deleted: true, updated: "" },
    ]);

    const rows = await listObjectsByKey("note", "n1");

    const { filter } = mockGetFullList.mock.lastCall?.[0] ?? {};
    expect(filter).toContain('kind = "note" && key = "n1"');
    expect(filter).not.toContain("deleted");
    expect(rows).toEqual([expect.objectContaining({ remoteId: "r1", key: "n1", deleted: true })]);
  });

  it("listRemoteNotes maps key->noteId", async () => {
    mockGetFullList.mockResolvedValue([
      {
        id: "r1",
        kind: "note",
        key: "n1",
        group: "",
        checksum: "c",
        deleted: false,
        meta: "",
        updated: "2026-06-16 10:00:00.000Z",
      },
    ]);
    const rows = await listRemoteNotes();
    expect(rows[0]).toMatchObject({ remoteId: "r1", noteId: "n1", checksum: "c" });
  });

  it("deleteRemoteNote soft-deletes", async () => {
    mockGetList.mockResolvedValue({ items: [{ id: "r1" }] });
    mockUpdate.mockResolvedValue({ id: "r1" });
    await deleteRemoteNote("n1");
    expect((mockUpdate.mock.calls[0][1] as FormData).get("deleted")).toBe("true");
  });
});

it("legacy metrics blob functions are removed", () => {
  expect((clientModule as Record<string, unknown>).pushMetricsBlob).toBeUndefined();
  expect((clientModule as Record<string, unknown>).pullMetricsBlob).toBeUndefined();
});

describe("soft delete payload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    initClient("https://sync.example.com");
    mockAuthStoreRecord = { id: "u1", email: "a@b.c" };
  });

  it("clears the stored content when an existing Version is soft-deleted", async () => {
    mockGetList.mockResolvedValue({ items: [{ id: "r1" }] });
    mockUpdate.mockResolvedValue({ id: "r1" });

    await softDeleteObject("version", "ver-1");

    const formData = mockUpdate.mock.calls[0][1] as FormData;
    expect(formData.get("deleted")).toBe("true");
    expect(formData.get("content")).toBe("");
  });

  it("clears the stored content when a deleted row is created for a Version", async () => {
    mockGetList.mockResolvedValue({ items: [] });
    mockSyncCreate.mockResolvedValue({ id: "deleted-1" });

    await softDeleteObject("version", "ver-2");

    const formData = mockSyncCreate.mock.calls[0][0] as FormData;
    expect(formData.get("deleted")).toBe("true");
    expect(formData.get("content")).toBe("");
  });

  it("keeps the existing row's group when no group is passed, so the tombstone stays with its Book", async () => {
    mockGetList.mockResolvedValue({ items: [{ id: "r1", group: "book-9" }] });
    mockUpdate.mockResolvedValue({ id: "r1" });

    await softDeleteObject("version", "ver-3");

    expect(mockUpdate).toHaveBeenCalledWith("r1", expect.any(FormData));
    const formData = mockUpdate.mock.calls[0][1] as FormData;
    expect(formData.get("group")).toBe("book-9");
    expect(formData.get("deleted")).toBe("true");
  });

  it("sends the passed group on update, overriding the existing row's group", async () => {
    mockGetList.mockResolvedValue({ items: [{ id: "r1", group: "book-9" }] });
    mockUpdate.mockResolvedValue({ id: "r1" });

    await softDeleteObject("version", "ver-3", undefined, "book-1");

    const formData = mockUpdate.mock.calls[0][1] as FormData;
    expect(formData.get("group")).toBe("book-1");
  });

  it("sends the passed group when a deleted row is created for a Version", async () => {
    mockGetList.mockResolvedValue({ items: [] });
    mockSyncCreate.mockResolvedValue({ id: "deleted-1" });

    await softDeleteObject("version", "ver-4", undefined, "book-1");

    const formData = mockSyncCreate.mock.calls[0][0] as FormData;
    expect(formData.get("group")).toBe("book-1");
    expect(formData.get("deleted")).toBe("true");
  });
});
