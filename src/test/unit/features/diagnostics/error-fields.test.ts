import { describe, expect, it } from "vitest";
import { errorFields } from "@/features/diagnostics";

describe("errorFields()", () => {
  it("never returns the error message", () => {
    const error = Object.assign(new Error("My Secret Novel could not be saved"), {
      code: "SAVE_FAILED",
    });

    const fields = errorFields(error);

    expect(fields).toEqual({ errorClass: "Error", errorCode: "SAVE_FAILED" });
    expect(JSON.stringify(fields)).not.toContain("My Secret Novel");
    expect(fields).not.toHaveProperty("message");
  });

  it("keeps only built-in error class names", () => {
    expect(errorFields(new TypeError("bad")).errorClass).toBe("TypeError");
    expect(errorFields(new RangeError("bad")).errorClass).toBe("RangeError");
    expect(errorFields(new SyntaxError("bad")).errorClass).toBe("SyntaxError");
    expect(errorFields(new ReferenceError("bad")).errorClass).toBe("ReferenceError");
    expect(errorFields(new DOMException("bad", "QuotaExceededError")).errorClass).toBe(
      "QuotaExceededError"
    );

    const named = new Error("bad");
    named.name = "My Secret Novel";
    expect(errorFields(named)).toEqual({ errorClass: "Error" });
  });

  it("keeps a code only when it is uppercase and bounded", () => {
    expect(errorFields({ name: "Error", code: "ABC_123" })).toEqual({
      errorClass: "Error",
      errorCode: "ABC_123",
    });
    expect(errorFields({ code: "My Secret Novel" })).toEqual({ errorClass: "Error" });
    expect(errorFields({ name: "Error", code: "A".repeat(41) })).toEqual({ errorClass: "Error" });
  });

  it("handles non-error values", () => {
    expect(errorFields("My Secret Novel")).toEqual({ errorClass: "Error" });
    expect(errorFields(null)).toEqual({ errorClass: "Error" });
    expect(errorFields(undefined)).toEqual({ errorClass: "Error" });
  });

  it("never throws when reading a property throws", () => {
    const throwingName = {
      get name(): string {
        throw new Error("My Secret Novel");
      },
    };
    const throwingCode = {
      name: "TypeError",
      get code(): string {
        throw new Error("My Secret Novel");
      },
    };

    expect(errorFields(throwingName)).toEqual({ errorClass: "Error" });
    expect(errorFields(throwingCode)).toEqual({ errorClass: "Error" });
  });
});
