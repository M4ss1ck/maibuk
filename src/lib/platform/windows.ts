const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;

export const TAURI_PLATFORM = env?.TAURI_ENV_PLATFORM ?? null;

export const IS_WINDOWS = env?.VITE_BUILD_TARGET !== "web" && TAURI_PLATFORM === "windows";
