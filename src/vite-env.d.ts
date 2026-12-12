/// <reference types="vite/client" />
/// <reference types="wicg-file-system-access" />

interface ImportMetaEnv {
  readonly VITE_BUILD_TARGET: "web" | "tauri" | undefined;
  readonly VITE_E2E_BUILTIN_SEED: "1" | undefined;
  readonly VITE_E2E_ENDPOINT_SEAM: "1" | undefined;
  readonly VITE_E2E_UPDATE_SEAM: "1" | undefined;
  readonly VITE_PLUGIN_CONFORMANCE?: string;
  readonly VITE_PLUGIN_BENCH?: string;
  readonly VITE_PLUGIN_BENCH_DRIVER?: string;
  readonly TAURI_ENV_PLATFORM: "linux" | "windows" | "macos" | "android" | "ios" | undefined;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
