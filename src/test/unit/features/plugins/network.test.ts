import { describe, expect, it, vi } from "vitest";
import { pluginFetch } from "@/features/plugins/network";
import { createMemoryPluginSecretStore } from "@/features/plugins/secret-store";
import type { PluginFetchAdapter } from "@/lib/platform/types";
import { PLUGIN_STREAM_CHUNK_MAX_BYTES, utf8ByteLength } from "@/plugin-sdk/protocol";

const URL_ = "https://api.example.com/data";

function dripStream(...pieces: (string | Uint8Array)[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      if (index >= pieces.length) {
        controller.close();
        return;
      }
      const piece = pieces[index++];
      controller.enqueue(typeof piece === "string" ? encoder.encode(piece) : piece);
    },
  });
}

type Chunk = { text: string } | { bytes: ArrayBuffer };

function textOf(chunk: Chunk): string {
  if (!("text" in chunk)) throw new Error("expected a text chunk");
  return chunk.text;
}

function bytesOf(chunk: Chunk): ArrayBuffer {
  if (!("bytes" in chunk)) throw new Error("expected a bytes chunk");
  return chunk.bytes;
}

async function collect(body: AsyncIterable<Chunk>): Promise<string[]> {
  const chunks: string[] = [];
  for await (const chunk of body) chunks.push(textOf(chunk));
  return chunks;
}

async function collectBytes(body: AsyncIterable<Chunk>): Promise<ArrayBuffer[]> {
  const chunks: ArrayBuffer[] = [];
  for await (const chunk of body) chunks.push(bytesOf(chunk));
  return chunks;
}

function joinBytes(chunks: ArrayBuffer[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(new Uint8Array(chunk), offset);
    offset += chunk.byteLength;
  }
  return joined;
}

function expectWithinSerializedCap(chunks: string[]): void {
  for (const chunk of chunks) {
    expect(utf8ByteLength(JSON.stringify({ text: chunk }))).toBeLessThanOrEqual(
      PLUGIN_STREAM_CHUNK_MAX_BYTES
    );
  }
}

function storeWith(entries: Record<string, string> = {}) {
  const store = createMemoryPluginSecretStore();
  for (const [name, value] of Object.entries(entries)) {
    void store.set("p1", name, value);
  }
  return store;
}

describe("pluginFetch(): secret header injection", () => {
  it("injects the named secret into the declared header, and never returns the value", async () => {
    const value = "sk-live-not-a-real-token-123";
    const store = storeWith({ token: value });
    let received: Headers | undefined;
    const fetch = vi.fn<PluginFetchAdapter>(async (_url, init) => {
      received = new Headers(init.headers);
      return new Response(dripStream("hello"), { status: 200, statusText: "OK" });
    });

    const stream = await pluginFetch(
      { url: URL_, secretHeaders: { authorization: "token" } },
      { pluginId: "p1", store, fetch }
    );
    expect(received?.get("authorization")).toBe(value);

    const chunks = await collect(stream.body);
    expect(chunks.join("")).toBe("hello");
    expect(JSON.stringify(stream.result)).not.toContain(value);
    for (const chunk of chunks) expect(JSON.stringify({ text: chunk })).not.toContain(value);
  });

  it("refuses invalid-params and sends nothing when a named secret is not set", async () => {
    const fetch = vi.fn<PluginFetchAdapter>();
    await expect(
      pluginFetch(
        { url: URL_, secretHeaders: { authorization: "token" } },
        { pluginId: "p1", store: storeWith(), fetch }
      )
    ).rejects.toMatchObject({ name: "PluginApiError", code: "invalid-params" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses invalid-params when a secret header collides with one the Plugin set", async () => {
    const fetch = vi.fn<PluginFetchAdapter>();
    await expect(
      pluginFetch(
        {
          url: URL_,
          headers: { Authorization: "Bearer explicit" },
          secretHeaders: { authorization: "token" },
        },
        { pluginId: "p1", store: storeWith({ token: "v" }), fetch }
      )
    ).rejects.toMatchObject({ name: "PluginApiError", code: "invalid-params" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("never leaks a secret value in a transport error message", async () => {
    const value = "sk-live-not-a-real-token-123";
    const fetch = vi.fn<PluginFetchAdapter>(async () => {
      throw new TypeError("Failed to fetch");
    });
    const error = await pluginFetch(
      { url: URL_, secretHeaders: { authorization: "token" } },
      { pluginId: "p1", store: storeWith({ token: value }), fetch }
    ).then(
      () => {
        throw new Error("expected a refusal");
      },
      (e: unknown) => e as { message?: string; code?: string }
    );
    expect(error.code).toBe("network-error");
    expect(String(error.message)).not.toContain(value);
  });
});

describe("pluginFetch(): secret placeholder injection", () => {
  async function expectInvalidParams(
    params: Parameters<typeof pluginFetch>[0],
    store = storeWith({ token: "value" })
  ): Promise<void> {
    const fetch = vi.fn<PluginFetchAdapter>();
    await expect(pluginFetch(params, { pluginId: "p1", store, fetch })).rejects.toMatchObject({
      name: "PluginApiError",
      code: "invalid-params",
    });
    expect(fetch).not.toHaveBeenCalled();
  }

  it("substitutes a secret into the URL path without encoding a colon", async () => {
    let receivedUrl: string | undefined;
    const fetch = vi.fn<PluginFetchAdapter>(async (url) => {
      receivedUrl = url;
      return new Response(null, { status: 200, statusText: "OK" });
    });
    await pluginFetch(
      {
        url: "https://api.telegram.org/bot<TOKEN>/getMe",
        secretPlaceholders: { "<TOKEN>": "token" },
      },
      { pluginId: "p1", store: storeWith({ token: "123:ABC" }), fetch }
    );
    expect(receivedUrl).toBe("https://api.telegram.org/bot123:ABC/getMe");
  });

  it("percent-encodes a path value so it cannot change the URL structure", async () => {
    let receivedUrl: string | undefined;
    const fetch = vi.fn<PluginFetchAdapter>(async (url) => {
      receivedUrl = url;
      return new Response(null, { status: 200, statusText: "OK" });
    });
    await pluginFetch(
      {
        url: "https://api.example.com/f/<TOKEN>/x",
        secretPlaceholders: { "<TOKEN>": "token" },
      },
      { pluginId: "p1", store: storeWith({ token: "a/b?c#d%e" }), fetch }
    );
    expect(receivedUrl).toBe("https://api.example.com/f/a%2Fb%3Fc%23d%25e/x");
  });

  it("encodes a query value with encodeURIComponent", async () => {
    let receivedUrl: string | undefined;
    const fetch = vi.fn<PluginFetchAdapter>(async (url) => {
      receivedUrl = url;
      return new Response(null, { status: 200, statusText: "OK" });
    });
    await pluginFetch(
      {
        url: "https://api.example.com/data?token=<TOKEN>&x=1",
        secretPlaceholders: { "<TOKEN>": "token" },
      },
      { pluginId: "p1", store: storeWith({ token: "a&b=c+d e" }), fetch }
    );
    expect(receivedUrl).toBe("https://api.example.com/data?token=a%26b%3Dc%2Bd%20e&x=1");
  });

  it("substitutes a body value raw and byte-exact for non-ASCII secrets", async () => {
    let receivedBody: string | undefined;
    const fetch = vi.fn<PluginFetchAdapter>(async (_url, init) => {
      receivedBody = init.body as string;
      return new Response(null, { status: 200, statusText: "OK" });
    });
    await pluginFetch(
      {
        url: URL_,
        method: "POST",
        body: '{"text":"<TOKEN>"}',
        secretPlaceholders: { "<TOKEN>": "token" },
      },
      { pluginId: "p1", store: storeWith({ token: "ñ€" }), fetch }
    );
    const expected = '{"text":"ñ€"}';
    expect(receivedBody).toBe(expected);
    expect([...new TextEncoder().encode(receivedBody as string)]).toEqual([
      ...new TextEncoder().encode(expected),
    ]);
  });

  it("replaces a repeated placeholder everywhere in one pass without touching placeholder text inside a secret", async () => {
    let receivedUrl: string | undefined;
    let receivedBody: string | undefined;
    const fetch = vi.fn<PluginFetchAdapter>(async (url, init) => {
      receivedUrl = url;
      receivedBody = init.body as string;
      return new Response(null, { status: 200, statusText: "OK" });
    });
    await pluginFetch(
      {
        url: "https://api.example.com/bot__A__/__A__?q=__B__",
        method: "POST",
        body: "__A__ __A__",
        secretPlaceholders: { __A__: "a", __B__: "b" },
      },
      { pluginId: "p1", store: storeWith({ a: "x__B__y", b: "b" }), fetch }
    );
    expect(receivedUrl).toBe("https://api.example.com/botx__B__y/x__B__y?q=b");
    expect(receivedBody).toBe("x__B__y x__B__y");
  });

  it.each([
    ["host", "https://TOKEN.example.com/data"],
    ["userinfo", "https://user:TOKEN@api.example.com/data"],
    ["port", "https://api.example.com:TOKEN/data"],
    ["fragment", "https://api.example.com/data#TOKEN"],
  ])("refuses invalid-params when a placeholder appears in the %s", async (_where, url) => {
    await expectInvalidParams({ url, secretPlaceholders: { TOKEN: "token" } });
  });

  it("refuses invalid-params when a placeholder is absent from the url and body", async () => {
    await expectInvalidParams({
      url: URL_,
      body: "{}",
      secretPlaceholders: { TOKEN: "token" },
    });
  });

  it("refuses invalid-params for an empty placeholder", async () => {
    await expectInvalidParams({ url: URL_, secretPlaceholders: { "": "token" } });
  });

  it("refuses invalid-params when one placeholder contains another", async () => {
    await expectInvalidParams(
      {
        url: "https://api.example.com/TOKENDATA",
        secretPlaceholders: { TOK: "a", TOKEN: "b" },
      },
      storeWith({ a: "one", b: "two" })
    );
  });

  it("refuses invalid-params with the secret name when a placeholder's secret is not set", async () => {
    const fetch = vi.fn<PluginFetchAdapter>();
    await expect(
      pluginFetch(
        {
          url: "https://api.example.com/TOKEN",
          secretPlaceholders: { TOKEN: "token" },
        },
        { pluginId: "p1", store: storeWith(), fetch }
      )
    ).rejects.toMatchObject({
      name: "PluginApiError",
      code: "invalid-params",
      message: "secret token is not set",
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses invalid-params when substitution changes the URL origin", async () => {
    await expectInvalidParams(
      { url: "https:TOKEN", secretPlaceholders: { TOKEN: "token" } },
      storeWith({ token: "evil.example.com" })
    );
  });

  it("never leaks a substituted secret in a transport error message", async () => {
    const value = "sk-live-not-a-real-token-123";
    const fetch = vi.fn<PluginFetchAdapter>(async () => {
      throw new TypeError("Failed to fetch");
    });
    const error = await pluginFetch(
      {
        url: "https://api.example.com/bot<TOKEN>",
        secretPlaceholders: { "<TOKEN>": "token" },
      },
      { pluginId: "p1", store: storeWith({ token: value }), fetch }
    ).then(
      () => {
        throw new Error("expected a refusal");
      },
      (e: unknown) => e as { message?: string; code?: string }
    );
    expect(error.code).toBe("network-error");
    expect(String(error.message)).not.toContain(value);
    expect(String(error.message)).toContain("api.example.com");
  });

  it("never leaks a substituted secret in a refused redirect error message", async () => {
    const value = "sk-live-not-a-real-token-123";
    const fetch = vi.fn<PluginFetchAdapter>(
      async () => new Response("moved", { status: 302, statusText: "Found" })
    );
    const error = await pluginFetch(
      {
        url: "https://api.example.com/bot<TOKEN>",
        secretPlaceholders: { "<TOKEN>": "token" },
      },
      { pluginId: "p1", store: storeWith({ token: value }), fetch }
    ).then(
      () => {
        throw new Error("expected a refusal");
      },
      (e: unknown) => e as { message?: string; code?: string }
    );
    expect(error.code).toBe("network-error");
    expect(error.message).toBe("redirect refused");
    expect(String(error.message)).not.toContain(value);
  });

  it("replaces a substituted secret in returned header values and statusText, but not the body", async () => {
    const value = "sk-live-not-a-real-token-123";
    const fetch = vi.fn<PluginFetchAdapter>(
      async () =>
        new Response(dripStream(`body ${value}`), {
          status: 200,
          statusText: `OK ${value}`,
          headers: { "x-echo": `prefix ${value} suffix` },
        })
    );
    const stream = await pluginFetch(
      {
        url: "https://api.example.com/bot<TOKEN>",
        secretPlaceholders: { "<TOKEN>": "token" },
      },
      { pluginId: "p1", store: storeWith({ token: value }), fetch }
    );
    expect(stream.result.statusText).toBe("OK <TOKEN>");
    expect(stream.result.headers["x-echo"]).toBe("prefix <TOKEN> suffix");
    expect((await collect(stream.body)).join("")).toBe(`body ${value}`);
  });

  it.each([
    ["host", "https://<T>.example.com/x"],
    ["userinfo", "https://<T>@api.example.com/x"],
    ["port", "https://api.example.com:<T>/x"],
    ["fragment", "https://api.example.com/x#<T>"],
    ["userinfo of a URL with no slashes", "https:u<T>@api.example.com/x"],
    ["port of a URL with no slashes", "https:api.example.com:<T>/x"],
  ])("refuses invalid-params and sends nothing for a placeholder in the %s", async (_part, url) => {
    const fetch = vi.fn<PluginFetchAdapter>();
    await expect(
      pluginFetch(
        { url, secretPlaceholders: { "<T>": "token" } },
        { pluginId: "p1", store: storeWith({ token: "8080" }), fetch }
      )
    ).rejects.toMatchObject({ code: "invalid-params" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    ["userinfo with no slashes", "https:user:1234@api.example.com/x", "1234"],
    ["host with no slashes", "https:1234.example.com/x", "1234"],
    ["host after three slashes", "https:///1234.example.com/x", "1234"],
    ["userinfo after backslashes", "https:\\\\1234@api.example.com/x", "1234"],
    ["port that normalizes to the secret", "https:api.example.com:08080/x", "8080"],
  ])(
    "refuses a placeholder the URL parser reads as part of the %s, even when the secret matches it",
    async (_part, url, secret) => {
      const placeholder = url.includes("08080") ? "08080" : "1234";
      const fetch = vi.fn<PluginFetchAdapter>();
      await expect(
        pluginFetch(
          { url, secretPlaceholders: { [placeholder]: "pin" } },
          { pluginId: "p1", store: storeWith({ pin: secret }), fetch }
        )
      ).rejects.toMatchObject({ code: "invalid-params" });
      expect(fetch).not.toHaveBeenCalled();
    }
  );

  it("replaces a lowercase percent-encoded form a server echoes back", async () => {
    const fetch = vi.fn<PluginFetchAdapter>(
      async () => new Response(null, { status: 200, headers: { "x-echo": "/a%2fb" } })
    );
    const stream = await pluginFetch(
      { url: "https://api.example.com/<T>", secretPlaceholders: { "<T>": "token" } },
      { pluginId: "p1", store: storeWith({ token: "a/b" }), fetch }
    );
    expect(stream.result.headers["x-echo"]).toBe("/<T>");
  });

  it("replaces the percent-encoded form a server echoes back from the path or query", async () => {
    const fetch = vi.fn<PluginFetchAdapter>(
      async () =>
        new Response(null, {
          status: 200,
          statusText: "OK",
          headers: { "x-path": "/a%2Fb:c", "x-query": "k=a%2Fb%3Ac" },
        })
    );
    const stream = await pluginFetch(
      {
        url: "https://api.example.com/<T>?k=<T>",
        secretPlaceholders: { "<T>": "token" },
      },
      { pluginId: "p1", store: storeWith({ token: "a/b:c" }), fetch }
    );
    expect(fetch.mock.calls[0]?.[0]).toBe("https://api.example.com/a%2Fb:c?k=a%2Fb%3Ac");
    expect(stream.result.headers["x-path"]).toBe("/<T>");
    expect(stream.result.headers["x-query"]).toBe("k=<T>");
  });
});

describe("pluginFetch(): the request", () => {
  it("passes the method, body, and Plugin headers through", async () => {
    let init: RequestInit | undefined;
    const fetch = vi.fn<PluginFetchAdapter>(async (_url, request) => {
      init = request;
      return new Response(null, { status: 200, statusText: "OK" });
    });
    await pluginFetch(
      {
        url: URL_,
        method: "POST",
        headers: { "content-type": "application/json" },
        body: '{"a":1}',
      },
      { pluginId: "p1", store: storeWith(), fetch }
    );
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe('{"a":1}');
    expect(new Headers(init?.headers).get("content-type")).toBe("application/json");
  });

  it("refuses redirects on every request", async () => {
    let init: RequestInit | undefined;
    const fetch = vi.fn<PluginFetchAdapter>(async (_url, request) => {
      init = request;
      return new Response(null, { status: 200, statusText: "OK" });
    });
    await pluginFetch({ url: URL_ }, { pluginId: "p1", store: storeWith(), fetch });
    expect(init?.redirect).toBe("error");
  });
});

describe("pluginFetch(): streaming", () => {
  it("returns the head, and no error, for an HTTP 404", async () => {
    const fetch = vi.fn<PluginFetchAdapter>(
      async () => new Response(dripStream("missing"), { status: 404, statusText: "Not Found" })
    );
    const stream = await pluginFetch({ url: URL_ }, { pluginId: "p1", store: storeWith(), fetch });
    expect(stream.result).toMatchObject({ status: 404, statusText: "Not Found" });
    expect((await collect(stream.body)).join("")).toBe("missing");
  });

  it("yields nothing for a response with no body", async () => {
    const fetch = vi.fn<PluginFetchAdapter>(
      async () => new Response(null, { status: 204, statusText: "No Content" })
    );
    const stream = await pluginFetch({ url: URL_ }, { pluginId: "p1", store: storeWith(), fetch });
    expect(stream.result.status).toBe(204);
    expect(await collect(stream.body)).toEqual([]);
  });

  it("splits a 200 KB body into chunks each within 64 KB that rejoin to the body", async () => {
    const text = "a".repeat(200 * 1024);
    const fetch = vi.fn<PluginFetchAdapter>(
      async () => new Response(dripStream(text), { status: 200, statusText: "OK" })
    );
    const stream = await pluginFetch({ url: URL_ }, { pluginId: "p1", store: storeWith(), fetch });
    const chunks = await collect(stream.body);
    expect(chunks.length).toBeGreaterThan(1);
    expectWithinSerializedCap(chunks);
    expect(chunks.join("")).toBe(text);
  });

  it("counts JSON escaping: a body of newlines and backslashes stays within the cap", async () => {
    const text = "\n\\".repeat(100_000);
    const fetch = vi.fn<PluginFetchAdapter>(
      async () => new Response(dripStream(text), { status: 200, statusText: "OK" })
    );
    const stream = await pluginFetch({ url: URL_ }, { pluginId: "p1", store: storeWith(), fetch });
    const chunks = await collect(stream.body);
    expect(chunks.length).toBeGreaterThan(1);
    expectWithinSerializedCap(chunks);
    expect(chunks.join("")).toBe(text);
  });

  it("keeps an emoji-heavy 200 KB body within the cap and never cuts a surrogate pair", async () => {
    const text = "😀".repeat(50_000);
    const fetch = vi.fn<PluginFetchAdapter>(
      async () => new Response(dripStream(text), { status: 200, statusText: "OK" })
    );
    const stream = await pluginFetch({ url: URL_ }, { pluginId: "p1", store: storeWith(), fetch });
    const chunks = await collect(stream.body);
    expect(chunks.length).toBeGreaterThan(1);
    expectWithinSerializedCap(chunks);
    expect(chunks.join("")).toBe(text);
    expect(chunks.join("")).not.toContain("\uFFFD");
  });

  it("keeps a multi-byte character whole when a read splits its bytes", async () => {
    const text = "café 😀 — fin";
    const bytes = new TextEncoder().encode(text);
    const fetch = vi.fn<PluginFetchAdapter>(
      async () =>
        new Response(dripStream(bytes.slice(0, 4), bytes.slice(4)), {
          status: 200,
          statusText: "OK",
        })
    );
    const stream = await pluginFetch({ url: URL_ }, { pluginId: "p1", store: storeWith(), fetch });
    const chunks = await collect(stream.body);
    expect(chunks.join("")).toBe(text);
    expect(chunks.join("")).not.toContain("\uFFFD");
  });

  it("delivers each read as its own chunk, so SSE events arrive in order and live", async () => {
    const fetch = vi.fn<PluginFetchAdapter>(
      async () =>
        new Response(dripStream("data: a\n\n", "data: b\n\n"), {
          status: 200,
          statusText: "OK",
          headers: { "content-type": "text/event-stream" },
        })
    );
    const stream = await pluginFetch({ url: URL_ }, { pluginId: "p1", store: storeWith(), fetch });
    expect(await collect(stream.body)).toEqual(["data: a\n\n", "data: b\n\n"]);
  });

  it("throws network-error when a read fails mid-stream, after the chunks already sent", async () => {
    const encoder = new TextEncoder();
    const failing = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("first"));
      },
      pull(controller) {
        controller.error(new Error("ECONNRESET"));
      },
    });
    const fetch = vi.fn<PluginFetchAdapter>(
      async () => new Response(failing, { status: 200, statusText: "OK" })
    );
    const stream = await pluginFetch({ url: URL_ }, { pluginId: "p1", store: storeWith(), fetch });

    const received: string[] = [];
    const error = await (async () => {
      try {
        for await (const chunk of stream.body) received.push(textOf(chunk));
        return null;
      } catch (e) {
        return e as { code?: string };
      }
    })();
    expect(received).toEqual(["first"]);
    expect(error?.code).toBe("network-error");
  });

  it("aborts the request when the consumer stops iterating", async () => {
    const signals: AbortSignal[] = [];
    const fetch = vi.fn<PluginFetchAdapter>(async (_url, init) => {
      signals.push(init.signal as AbortSignal);
      return new Response(dripStream("one", "two"), { status: 200, statusText: "OK" });
    });
    const stream = await pluginFetch({ url: URL_ }, { pluginId: "p1", store: storeWith(), fetch });
    for await (const _chunk of stream.body) break;
    expect(signals[0]?.aborted).toBe(true);
  });
});

describe("pluginFetch(): arrayBuffer response bodies", () => {
  it("returns the exact bytes of a non-UTF-8 body, rejoined across chunks", async () => {
    const bytes = new Uint8Array([0xff, 0xfe, 0x00, 0x80, 0x41]);
    const fetch = vi.fn<PluginFetchAdapter>(
      async () => new Response(dripStream(bytes), { status: 200, statusText: "OK" })
    );
    const stream = await pluginFetch(
      { url: URL_, responseType: "arrayBuffer" },
      { pluginId: "p1", store: storeWith(), fetch }
    );
    const chunks = await collectBytes(stream.body);
    expect(chunks.length).toBeGreaterThan(0);
    expect([...joinBytes(chunks)]).toEqual([...bytes]);
  });

  it("splits a 200 KB binary body into chunks each within the cap that rejoin to the body", async () => {
    const bytes = new Uint8Array(200 * 1024 + 123);
    for (let index = 0; index < bytes.length; index++) bytes[index] = index % 256;
    const fetch = vi.fn<PluginFetchAdapter>(
      async () => new Response(dripStream(bytes), { status: 200, statusText: "OK" })
    );
    const stream = await pluginFetch(
      { url: URL_, responseType: "arrayBuffer" },
      { pluginId: "p1", store: storeWith(), fetch }
    );
    const chunks = await collectBytes(stream.body);
    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(Object.prototype.toString.call(chunk)).toBe("[object ArrayBuffer]");
      expect(chunk.byteLength).toBeLessThanOrEqual(PLUGIN_STREAM_CHUNK_MAX_BYTES);
    }
    expect(new Set(chunks).size).toBe(chunks.length);
    expect([...joinBytes(chunks)]).toEqual([...bytes]);
  });
});

describe("pluginFetch(): redirects", () => {
  const MODES = [
    ["text", undefined],
    ["arrayBuffer", "arrayBuffer"],
  ] as const;

  it.each(MODES)(
    "refuses a 302 as network-error and aborts the request in %s mode",
    async (_mode, responseType) => {
      const signals: AbortSignal[] = [];
      const fetch = vi.fn<PluginFetchAdapter>(async (_url, init) => {
        signals.push(init.signal as AbortSignal);
        return new Response("moved", {
          status: 302,
          statusText: "Found",
          headers: { location: "https://other.example.com/" },
        });
      });
      await expect(
        pluginFetch({ url: URL_, responseType }, { pluginId: "p1", store: storeWith(), fetch })
      ).rejects.toMatchObject({
        name: "PluginApiError",
        code: "network-error",
        message: "redirect refused",
      });
      expect(signals[0]?.aborted).toBe(true);
    }
  );

  it.each(MODES)(
    "refuses any other 3xx, with or without a Location in %s mode",
    async (_mode, responseType) => {
      const fetch = vi.fn<PluginFetchAdapter>(
        async () => new Response(null, { status: 300, statusText: "Multiple Choices" })
      );
      await expect(
        pluginFetch({ url: URL_, responseType }, { pluginId: "p1", store: storeWith(), fetch })
      ).rejects.toMatchObject({ code: "network-error", message: "redirect refused" });
    }
  );

  it.each(MODES)(
    "returns a 304 Not Modified as an ordinary head, not a redirect in %s mode",
    async (_mode, responseType) => {
      const fetch = vi.fn<PluginFetchAdapter>(
        async () => new Response(null, { status: 304, statusText: "Not Modified" })
      );
      const stream = await pluginFetch(
        { url: URL_, responseType },
        { pluginId: "p1", store: storeWith(), fetch }
      );
      expect(stream.result).toMatchObject({ status: 304, statusText: "Not Modified" });
      expect(await collect(stream.body)).toEqual([]);
    }
  );
});

describe("pluginFetch(): transport failures", () => {
  it("turns a rejected fetch into a network-error", async () => {
    const fetch = vi.fn<PluginFetchAdapter>(async () => {
      throw new TypeError("Failed to fetch");
    });
    await expect(
      pluginFetch({ url: URL_ }, { pluginId: "p1", store: storeWith(), fetch })
    ).rejects.toMatchObject({ name: "PluginApiError", code: "network-error" });
  });

  it("turns a refused redirect into a network-error, with no secret in the message", async () => {
    const value = "sk-live-not-a-real-token-123";
    const fetch = vi.fn<PluginFetchAdapter>(async () => {
      throw new TypeError("Failed to fetch: redirect mode is set to error");
    });
    const error = await pluginFetch(
      { url: URL_, secretHeaders: { authorization: "token" } },
      { pluginId: "p1", store: storeWith({ token: value }), fetch }
    ).then(
      () => {
        throw new Error("expected a refusal");
      },
      (e: unknown) => e as { message?: string; code?: string }
    );
    expect(error.code).toBe("network-error");
    expect(String(error.message)).not.toContain(value);
  });
});
