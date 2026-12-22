import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
import { spellCheckService } from "@/lib/spellcheck";
import type { WorkerRequest, WorkerResponse } from "@/lib/spellcheck/types";

export type FakeSpellCheckWorkerOptions = {
  misspelled?: Iterable<string>;
  suggestions?: Record<string, string[]>;
};

export type FakeSpellCheckWorkerHandle = {
  restore: () => void;
  setMisspelledWords: (words: Iterable<string>) => void;
  readonly workers: FakeSpellCheckWorker[];
};

type FakeState = {
  misspelled: Set<string>;
  addedWords: Set<string>;
  suggestions: Map<string, string[]>;
};

export class FakeSpellCheckWorker {
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null;
  terminated = false;
  readonly received: WorkerRequest[] = [];

  constructor(
    private readonly state: FakeState = {
      misspelled: new Set(),
      addedWords: new Set(),
      suggestions: new Map(),
    }
  ) {}

  postMessage(message: WorkerRequest): void {
    this.received.push(message);
    queueMicrotask(() => this.handle(message));
  }

  terminate(): void {
    this.terminated = true;
  }

  private reply(message: WorkerResponse): void {
    if (!this.terminated) this.onmessage?.({ data: message } as MessageEvent<WorkerResponse>);
  }

  private handle(message: WorkerRequest): void {
    if (message.type === "init") {
      this.reply({ type: "ready" });
    } else if (message.type === "addWord") {
      this.state.addedWords.add(message.word);
    } else if (message.type === "check") {
      const misspelled = message.words.filter(
        (word) => this.state.misspelled.has(word) && !this.state.addedWords.has(word)
      );
      this.reply({ type: "checked", id: message.id, misspelled });
    } else {
      this.reply({
        type: "suggestions",
        id: message.id,
        word: message.word,
        suggestions: this.state.suggestions.get(message.word) ?? [],
      });
    }
  }
}

function installGlobal(name: string, value: unknown): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
  Object.defineProperty(globalThis, name, {
    configurable: true,
    enumerable: descriptor?.enumerable ?? true,
    writable: true,
    value,
  });
  return () => {
    if (descriptor === undefined) Reflect.deleteProperty(globalThis, name);
    else Object.defineProperty(globalThis, name, descriptor);
  };
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

export function installFakeSpellCheckWorker(
  options: FakeSpellCheckWorkerOptions = {}
): FakeSpellCheckWorkerHandle {
  const state: FakeState = {
    misspelled: new Set(options.misspelled ?? []),
    addedWords: new Set(),
    suggestions: new Map(Object.entries(options.suggestions ?? {})),
  };
  const workers: FakeSpellCheckWorker[] = [];

  class InstalledWorker extends FakeSpellCheckWorker {
    constructor() {
      super(state);
      workers.push(this);
    }
  }

  const restoreWorker = installGlobal("Worker", InstalledWorker);

  const originalFetch = globalThis.fetch;
  const fakeFetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = requestUrl(input);
    if (url.includes("dictionary-en") || url.includes("dictionary-es")) {
      return Promise.resolve({
        arrayBuffer: () => Promise.resolve(new Uint8Array([0]).buffer),
      } as Response);
    }
    if (originalFetch) return originalFetch(input, init);
    return Promise.reject(new Error(`fetch is not available in this test (requested ${url})`));
  };
  const restoreFetch = installGlobal("fetch", fakeFetch);

  let restored = false;
  return {
    workers,
    setMisspelledWords(words: Iterable<string>) {
      state.misspelled = new Set(words);
    },
    restore() {
      if (restored) return;
      restored = true;
      spellCheckService.destroy();
      restoreFetch();
      restoreWorker();
    },
  };
}

export function withFakeSpellCheckWorker(
  options: FakeSpellCheckWorkerOptions = {}
): FakeSpellCheckWorkerHandle {
  let installed: FakeSpellCheckWorkerHandle | null = null;

  const handle: FakeSpellCheckWorkerHandle = {
    restore() {
      installed?.restore();
    },
    setMisspelledWords(words: Iterable<string>) {
      if (!installed)
        throw new Error("withFakeSpellCheckWorker is not installed (outside a test?)");
      installed.setMisspelledWords(words);
    },
    get workers() {
      return installed?.workers ?? [];
    },
  };

  beforeEach(() => {
    installed = installFakeSpellCheckWorker(options);
  });
  afterEach(() => {
    cleanup();
    installed?.restore();
    installed = null;
  });

  return handle;
}
