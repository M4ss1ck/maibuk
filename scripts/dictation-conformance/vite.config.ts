import { resolve } from "node:path";
import { defineConfig, mergeConfig } from "vite";
import base from "../../vite.config";

export default defineConfig((env) => {
  const baseConfig = typeof base === "function" ? base(env) : base;
  const isolation = baseConfig.preview?.headers ?? {
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Embedder-Policy": "credentialless",
  };
  return mergeConfig(baseConfig, {
    root: __dirname,
    publicDir: false,
    server: { port: 5197, strictPort: true, headers: isolation },
    preview: { port: 5197, strictPort: true, headers: isolation },
    build: {
      outDir: resolve(__dirname, "../../vendor/moonshine/conformance/harness-dist"),
      emptyOutDir: true,
      rollupOptions: { input: resolve(__dirname, "harness.html") },
    },
  });
});
