export function provideSessionStorage(target: Window): void {
  try {
    void target.sessionStorage.length;
  } catch {
    const values = new Map<string, string>();
    Object.defineProperty(target, "sessionStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    });
  }
}
