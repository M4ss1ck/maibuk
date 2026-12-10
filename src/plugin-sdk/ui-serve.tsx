import { BatchingRemoteConnection } from "@remote-dom/core/elements";
import type { RemoteConnection, RemoteMutationRecord } from "@remote-dom/core";
import { ThreadMessagePort } from "@quilted/threads";
import type { ComponentType } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import type { HostRequestHandler, PluginClient } from "@/plugin-sdk/index";
import {
  PLUGIN_UI_MOUNT_REQUEST,
  PLUGIN_UI_UNMOUNT_REQUEST,
  type PluginUiMountParams,
  type PluginUiUnmountParams,
} from "@/plugin-sdk/protocol";
import { installPluginUiElements } from "@/plugin-sdk/ui";
import {
  createMountBudget,
  createRemovalWatch,
  renderingWithin,
  type MountBudget,
} from "@/plugin-sdk/ui-node-budget";
import { PluginUiMutationObserver } from "@/plugin-sdk/ui-observer";
import { PLUGIN_UI_LIMITS } from "@/plugin-sdk/ui-table";

export function splitMutationRecords(
  records: readonly RemoteMutationRecord[],
  max: number
): RemoteMutationRecord[][] {
  if (records.length <= max) return [records as RemoteMutationRecord[]];
  const batches: RemoteMutationRecord[][] = [];
  for (let start = 0; start < records.length; start += max) {
    batches.push(records.slice(start, start + max));
  }
  return batches;
}

function ensureRemoteElements(): void {
  installPluginUiElements();
}

export type PluginUiPages = Record<string, ComponentType>;

export type PluginUiAttach = (connection: RemoteConnection) => {
  container: Element;
  detach(): void;
};

export function observeContainer(): PluginUiAttach {
  return (connection) => {
    const container = document.createElement("div");
    const observer = new PluginUiMutationObserver(connection);
    observer.observe(container);
    return {
      container,
      detach() {
        observer.disconnect();
      },
    };
  };
}

export const PLUGIN_UI_BATCH_MS = 16;

export function frameBatch(): (flush: () => void) => void {
  let last = -Infinity;
  return (flush) => {
    const wait = last + PLUGIN_UI_BATCH_MS - performance.now();
    const run = () => {
      last = performance.now();
      flush();
    };
    if (wait <= 0) queueMicrotask(run);
    else setTimeout(run, wait);
  };
}

interface HostConnectionImports {
  mutate(records: readonly RemoteMutationRecord[]): Promise<void>;
  call(id: string, method: string, ...args: readonly unknown[]): Promise<unknown>;
}

interface MountedSurface {
  reactRoot: Root;
  budget: MountBudget;
  connection: BatchingRemoteConnection;
  thread: ThreadMessagePort<HostConnectionImports>;
  port: MessagePort;
  detach(): void;
  close(): void;
}

export interface ServePluginUiOptions {
  pages: PluginUiPages;
  settingsRows?: PluginUiPages;
  onHostRequest?: HostRequestHandler;
  attach?: PluginUiAttach;
}

function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, 0);
  });
}

export function servePluginUi(
  client: Pick<PluginClient, "onHostRequest">,
  options: ServePluginUiOptions
): void {
  const attach = options.attach ?? observeContainer();
  const mounted = new Map<string, MountedSurface>();

  function watchRemovals(connection: BatchingRemoteConnection, budget: MountBudget): void {
    const watch = createRemovalWatch(budget);
    const queue = connection.mutate.bind(connection);
    connection.mutate = (records) => {
      watch.observe(records);
      queue(records);
    };
  }

  function mount({ surface, kind, page, port }: PluginUiMountParams): null {
    if (mounted.has(surface)) {
      throw new Error(`Surface ${surface} is already mounted`);
    }
    const settingsRow = kind === "settingsRow";
    const registry = settingsRow ? options.settingsRows : options.pages;
    const Page = registry?.[page];
    if (Page === undefined) {
      throw new Error(settingsRow ? `Unknown Settings row ${page}` : `Unknown page ${page}`);
    }

    ensureRemoteElements();

    port.start();

    const thread = new ThreadMessagePort<HostConnectionImports>(port);
    const state = { closed: false };
    const hostConnection: RemoteConnection = {
      mutate: (records) => {
        for (const batch of splitMutationRecords(records, PLUGIN_UI_LIMITS.maxRecordsPerBatch)) {
          if (state.closed) return;
          void thread.imports.mutate(batch).catch(() => {});
        }
      },
      call: (id, method, ...args) => {
        if (state.closed) {
          return Promise.reject(new Error(`The Remote UI mount ${surface} is closed`));
        }
        return thread.imports.call(id, method, ...args);
      },
    };

    const connection = new BatchingRemoteConnection(hostConnection, { batch: frameBatch() });
    const budget = createMountBudget();
    watchRemovals(connection, budget);
    const { container, detach } = attach(connection);
    const reactRoot = createRoot(container);
    renderingWithin(budget, () => flushSync(() => reactRoot.render(<Page />)));

    mounted.set(surface, {
      reactRoot,
      budget,
      connection,
      thread,
      port,
      detach,
      close() {
        state.closed = true;
      },
    });
    return null;
  }

  async function teardown(entry: MountedSurface): Promise<null> {
    entry.reactRoot.unmount();
    await nextTask();
    entry.connection.flush();
    entry.detach();
    entry.close();
    entry.thread.close();
    entry.port.close();
    return null;
  }

  function unmount({ surface }: PluginUiUnmountParams): null | Promise<null> {
    const entry = mounted.get(surface);
    if (entry === undefined) return null;
    mounted.delete(surface);
    entry.budget.dispose();
    return teardown(entry);
  }

  client.onHostRequest((method, params) => {
    switch (method) {
      case PLUGIN_UI_MOUNT_REQUEST:
        return mount(params as PluginUiMountParams);
      case PLUGIN_UI_UNMOUNT_REQUEST:
        return unmount(params as PluginUiUnmountParams);
      default:
        if (options.onHostRequest === undefined) throw new Error(`No handler for ${method}`);
        return options.onHostRequest(method, params);
    }
  });
}
