import { resolve } from "node:path";
import { defineConfig, mergeConfig } from "vite";
import base from "../../vite.config";

const APP_PAGE_PLUGIN = "maibuk-startup-screen";

export default defineConfig((env) => {
  const baseConfig = typeof base === "function" ? base(env) : base;
  const isolation = baseConfig.preview?.headers ?? {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "credentialless",
  };
  const plugins = (baseConfig.plugins ?? []).filter(
    (plugin) => !(plugin && "name" in plugin && plugin.name === APP_PAGE_PLUGIN)
  );
  return mergeConfig(
    { ...baseConfig, plugins },
    {
      root: import.meta.dirname,
      publicDir: false,
      server: { port: 5197, strictPort: true, headers: isolation },
      preview: { port: 5197, strictPort: true, headers: isolation },
      build: {
        outDir: resolve(import.meta.dirname, "../../vendor/moonshine/conformance/harness-dist"),
        emptyOutDir: true,
        rolldownOptions: { input: resolve(import.meta.dirname, "harness.html") },
      },
    }
  );
});
