import type {
  PluginFolderFile,
  PluginImportSite,
  PluginModulePlan,
} from "@/features/plugins/types";
import type {
  PluginModulePlanRequest,
  PluginModulePlanResponse,
} from "@/features/plugins/module-plan";

export interface PluginModulePlanOptions {
  createWorker?: () => Worker;
}

function defaultCreateWorker(): (() => Worker) | undefined {
  if (typeof Worker === "undefined") return undefined;
  return () => new Worker(new URL("./modules.worker.ts", import.meta.url), { type: "module" });
}

async function planViaWorker(
  files: readonly PluginFolderFile[],
  entry: string,
  createWorker: () => Worker
): Promise<PluginModulePlan> {
  let worker: Worker | null = null;
  try {
    worker = createWorker();
    const active = worker;
    return await new Promise<PluginModulePlan>((resolve, reject) => {
      active.onmessage = (event: MessageEvent) => {
        const message = event.data as PluginModulePlanResponse;
        if (message?.type === "result") {
          resolve(message.plan);
        } else if (message?.type === "error") {
          reject(new Error(`Plugin module planning failed: ${message.message}`));
        } else {
          reject(new Error("Unexpected message from plugin module-plan worker"));
        }
      };
      active.onerror = (event: Event | string) => {
        const detail =
          typeof event === "string"
            ? event
            : event instanceof ErrorEvent && event.message
              ? event.message
              : "worker error";
        reject(new Error(`plugin module-plan worker failed: ${detail}`));
      };
      active.onmessageerror = () => {
        reject(new Error("plugin module-plan worker message failed to deserialize"));
      };
      const request: PluginModulePlanRequest = {
        type: "plan",
        files: files.map((file) => ({ path: file.path, bytes: file.bytes })),
        entry,
      };
      try {
        active.postMessage(request);
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  } finally {
    worker?.terminate();
  }
}

export async function planPluginModules(
  files: readonly PluginFolderFile[],
  entry: string,
  options?: PluginModulePlanOptions
): Promise<PluginModulePlan> {
  const createWorker = options?.createWorker ?? defaultCreateWorker();
  if (!createWorker) {
    const { computePluginModulePlan } = await import("@/features/plugins/module-plan");
    return computePluginModulePlan(files, entry);
  }
  return planViaWorker(files, entry, createWorker);
}

export function rewritePluginImports(
  source: string,
  sites: readonly PluginImportSite[],
  urlOf: (path: string) => string
): string {
  let rewritten = source;
  const ordered = [...sites].sort((a, b) => b.start - a.start);
  for (const site of ordered) {
    const url = urlOf(site.target);
    const replacement = site.kind === "static" ? url : JSON.stringify(url);
    rewritten = rewritten.slice(0, site.start) + replacement + rewritten.slice(site.end);
  }
  return rewritten;
}
