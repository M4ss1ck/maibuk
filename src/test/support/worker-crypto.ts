export function withoutSubtleCrypto(): () => void {
  const original = globalThis.crypto;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  const standIn = {
    getRandomValues: original.getRandomValues.bind(original),
    randomUUID: original.randomUUID?.bind(original),
  } as unknown as Crypto;
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    enumerable: descriptor?.enumerable ?? true,
    writable: true,
    value: standIn,
  });
  return () => {
    if (descriptor === undefined) Reflect.deleteProperty(globalThis, "crypto");
    else Object.defineProperty(globalThis, "crypto", descriptor);
  };
}
