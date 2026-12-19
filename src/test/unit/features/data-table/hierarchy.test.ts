import { describe, expect, it } from "vitest";
import { resolveHierarchy } from "@/features/data-table/hierarchy";

describe("resolveHierarchy", () => {
  it("returns flat when the table has neither tree rows nor groups", () => {
    expect(resolveHierarchy({})).toBe("flat");
    expect(resolveHierarchy({ tree: undefined, groupBy: undefined })).toBe("flat");
    expect(resolveHierarchy({ tree: false, groupBy: "" })).toBe("flat");
  });

  it("returns tree when the table has tree rows", () => {
    expect(resolveHierarchy({ tree: true })).toBe("tree");
    expect(resolveHierarchy({ tree: () => [] })).toBe("tree");
  });

  it("returns group when the table has groups", () => {
    expect(resolveHierarchy({ groupBy: "status" })).toBe("group");
  });

  it("rejects a table that combines tree rows and groups", () => {
    expect(() => resolveHierarchy({ tree: true, groupBy: "status" })).toThrow(
      "A Data Table has tree rows or groups, not both"
    );
  });
});
