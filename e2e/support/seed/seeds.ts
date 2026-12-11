import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { JSDOM } from "jsdom";
import { createServer, type ViteDevServer } from "vite";

export const REPO_ROOT = resolve(import.meta.dirname, "../../..");
export const SEED_DIR = resolve(REPO_ROOT, "e2e/.output/seeds");

export function installDomGlobals(): void {
  if (typeof globalThis.DOMParser !== "undefined") return;
  const { window } = new JSDOM("<!doctype html><html><body></body></html>");
  const g = globalThis as Record<string, unknown>;
  for (const key of ["window", "document", "DOMParser", "Node", "HTMLElement", "Element"]) {
    g[key] = key === "window" ? window : (window as unknown as Record<string, unknown>)[key];
  }
}

export function createSsrServer(): Promise<ViteDevServer> {
  return createServer({
    root: REPO_ROOT,
    configFile: resolve(REPO_ROOT, "vite.config.ts"),
    mode: "production",
    logLevel: "error",
    appType: "custom",
    server: { middlewareMode: true, hmr: false, ws: false },
    plugins: [
      {
        name: "e2e-seeds-no-watch",
        configResolved(config) {
          (config.server as { watch: unknown }).watch = null;
        },
      },
    ],
    optimizeDeps: { noDiscovery: true, include: [] },
    ssr: { noExternal: ["lucide-react"] },
  });
}

export async function writeSeedFiles(): Promise<string[]> {
  installDomGlobals();
  const server = await createSsrServer();
  try {
    const mod = (await server.ssrLoadModule("/e2e/support/seed/build-seeds.ts")) as {
      buildAllSeeds: () => Promise<Record<string, Uint8Array>>;
    };
    const seeds = await mod.buildAllSeeds();
    await mkdir(SEED_DIR, { recursive: true });
    await Promise.all(
      Object.entries(seeds).map(([name, bytes]) =>
        writeFile(resolve(SEED_DIR, `${name}.sqlite`), bytes)
      )
    );
    return Object.keys(seeds);
  } finally {
    await server.close();
  }
}
