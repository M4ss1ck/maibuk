import { afterEach, describe, expect, it, vi } from "vitest";
import { spellCheckService } from "@/lib/spellcheck";
import type { WorkerRequest, WorkerResponse } from "@/lib/spellcheck/types";
import {
  type FakeSpellCheckWorker,
  type FakeSpellCheckWorkerHandle,
  installFakeSpellCheckWorker,
} from "@/test/support/fake-spellcheck-worker";

let installed: FakeSpellCheckWorkerHandle | null = null;

function install(options?: Parameters<typeof installFakeSpellCheckWorker>[0]) {
  installed = installFakeSpellCheckWorker(options);
  return installed;
}

afterEach(() => {
  installed?.restore();
  installed = null;
});

function installedWorker(): FakeSpellCheckWorker {
  return new Worker("spellcheck.worker.ts") as unknown as FakeSpellCheckWorker;
}

const INIT: WorkerRequest = {
  type: "init",
  lang: "en",
  aff: new Uint8Array([1]),
  dic: new Uint8Array([2]),
};

describe("installFakeSpellCheckWorker", () => {
  it("installs a Worker global that answers the spellcheck protocol", async () => {
    install({ misspelled: ["ola"], suggestions: { ola: ["hola"] } });
    const worker = installedWorker();
    const responses: WorkerResponse[] = [];
    worker.onmessage = (event) => responses.push(event.data);

    worker.postMessage(INIT);
    worker.postMessage({ type: "check", id: 1, words: ["hola", "ola"] });
    worker.postMessage({ type: "addWord", word: "ola" });
    worker.postMessage({ type: "check", id: 2, words: ["hola", "ola"] });
    worker.postMessage({ type: "suggest", id: 3, word: "ola" });
    await vi.waitFor(() => expect(responses).toHaveLength(4));

    expect(responses).toEqual([
      { type: "ready" },
      { type: "checked", id: 1, misspelled: ["ola"] },
      { type: "checked", id: 2, misspelled: [] },
      { type: "suggestions", id: 3, word: "ola", suggestions: ["hola"] },
    ]);
  });

  it("reports every word as correct by default and tracks setMisspelledWords", async () => {
    const handle = install();
    await spellCheckService.init("en");
    expect(await spellCheckService.check(["hola", "mundo"])).toEqual([]);

    handle.setMisspelledWords(["mundo"]);
    expect(await spellCheckService.check(["hola", "mundo"])).toEqual(["mundo"]);
  });

  it("lets the real spellCheckService init and check through the fake Worker and fetch", async () => {
    install({ misspelled: ["ola"] });

    await spellCheckService.init("es");
    expect(spellCheckService.isReady()).toBe(true);
    expect(await spellCheckService.check(["hola", "ola"])).toEqual(["ola"]);
    expect(await spellCheckService.suggest("ola")).toEqual([]);
  });

  it("records the messages the service sends, dictionary bytes included", async () => {
    const handle = install();
    await spellCheckService.init("en");
    await spellCheckService.check(["hola"]);

    const received: WorkerRequest[] = handle.workers[0]?.received ?? [];
    expect(received[0]).toMatchObject({ type: "init", lang: "en" });
    const init = received[0];
    if (init?.type !== "init") throw new Error("the Worker never got an init");
    expect(Array.from(init.dic)).toEqual([0]);
    expect(received.some((message) => message.type === "check")).toBe(true);
  });

  it("restore puts Worker and fetch back and resets the singleton", async () => {
    const originalWorker = globalThis.Worker;
    const originalFetch = globalThis.fetch;
    const handle = install({ misspelled: ["ola"] });
    await spellCheckService.init("en");
    expect(spellCheckService.isReady()).toBe(true);

    handle.restore();
    installed = null;

    expect(globalThis.Worker).toBe(originalWorker);
    expect(globalThis.fetch).toBe(originalFetch);
    expect(spellCheckService.isReady()).toBe(false);
    expect(await spellCheckService.check(["ola"])).toEqual([]);
    expect(handle.workers[0]?.terminated).toBe(true);
  });

  it("does not answer after terminate, while a live worker still does", async () => {
    install();
    const dead = installedWorker();
    const live = installedWorker();
    const deadResponses: WorkerResponse[] = [];
    dead.onmessage = (event) => deadResponses.push(event.data);
    const liveReady = new Promise<WorkerResponse>((resolve) => {
      live.onmessage = (event) => resolve(event.data);
    });

    dead.terminate();
    dead.postMessage(INIT);
    live.postMessage(INIT);
    await liveReady;

    expect(deadResponses).toEqual([]);
  });
});
