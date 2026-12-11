import { describe, expect, it } from "vitest";
import { withoutSubtleCrypto } from "@/test/support/worker-crypto";

describe("withoutSubtleCrypto()", () => {
  it("installs a crypto without subtle and restores the realm's afterwards", () => {
    const original = globalThis.crypto;
    const restore = withoutSubtleCrypto();
    try {
      expect(globalThis.crypto).not.toBe(original);
      expect(globalThis.crypto.subtle).toBeUndefined();
    } finally {
      restore();
    }
    expect(globalThis.crypto).toBe(original);
    expect(globalThis.crypto.subtle).toBeDefined();
  });

  it("leaves subtle on the realm crypto's prototype untouched", () => {
    const prototype = Object.getPrototypeOf(globalThis.crypto);
    const before = Object.getOwnPropertyDescriptor(prototype, "subtle");
    const restore = withoutSubtleCrypto();
    try {
      expect(Object.getOwnPropertyDescriptor(prototype, "subtle")).toEqual(before);
    } finally {
      restore();
    }
  });

  it("keeps the members the code under test needs besides subtle", () => {
    const restore = withoutSubtleCrypto();
    try {
      const bytes = new Uint8Array(16);
      expect(globalThis.crypto.getRandomValues(bytes)).toBe(bytes);
      expect(globalThis.crypto.randomUUID).toBeTypeOf("function");
    } finally {
      restore();
    }
  });

  it("restores the realm crypto when the caller's assertion throws", () => {
    const original = globalThis.crypto;
    expect(() => {
      const restore = withoutSubtleCrypto();
      try {
        expect(globalThis.crypto.subtle).toBeUndefined();
        throw new Error("assertion failed");
      } finally {
        restore();
      }
    }).toThrow("assertion failed");
    expect(globalThis.crypto).toBe(original);
    expect(globalThis.crypto.subtle).toBeDefined();
  });

  it("restores stacked installs in last-in first-out order", () => {
    const original = globalThis.crypto;
    const outer = withoutSubtleCrypto();
    const inner = withoutSubtleCrypto();
    inner();
    expect(globalThis.crypto.subtle).toBeUndefined();
    expect(globalThis.crypto).not.toBe(original);
    outer();
    expect(globalThis.crypto).toBe(original);
    expect(globalThis.crypto.subtle).toBeDefined();
  });
});
