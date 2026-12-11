export async function loadEpubGen() {
  const real = globalThis.SharedArrayBuffer;
  if (typeof real === "function") {
    Object.defineProperty(globalThis, "SharedArrayBuffer", {
      configurable: true,
      get: () => real,
      set: () => {},
    });
  }
  try {
    const mod = await import("epub-gen-memory/bundle");
    return mod.default;
  } finally {
    if (typeof real === "function") {
      Object.defineProperty(globalThis, "SharedArrayBuffer", {
        configurable: true,
        writable: true,
        value: real,
      });
    }
  }
}
