const TARGETS: Record<string, string> = {
  x86_64: "x86_64",
  "arm64-v8a": "aarch64",
  "armeabi-v7a": "armv7",
  x86: "i686",
};

export function tauriAndroidTarget(abi: string): string | null {
  return TARGETS[abi.trim()] ?? null;
}
