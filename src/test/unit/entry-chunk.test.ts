import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { stripQuery, walkEntryGraph } from "../support/entry-graph";

const SRC_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const FORBIDDEN_FILES = ["manifest-schema.ts", "manifest-validate.ts"];

describe("the web entry chunk", () => {
  const walk = walkEntryGraph(SRC_ROOT);
  const reachable = walk.files;
  const bareImports = walk.specifiers
    .map(stripQuery)
    .filter((specifier) => specifier === "zod" || specifier.startsWith("zod/"));

  it("reaches the app entry to prove the walk works", () => {
    expect([...reachable].some((file) => file.endsWith("/App.tsx"))).toBe(true);
  });

  it("does not statically import zod, manifest-schema, or manifest-validate", () => {
    const validatorFiles = [...reachable].filter((file) =>
      FORBIDDEN_FILES.some((name) => file.endsWith(`/${name}`))
    );
    expect(validatorFiles).toEqual([]);
    expect(bareImports).toEqual([]);
  });
});
