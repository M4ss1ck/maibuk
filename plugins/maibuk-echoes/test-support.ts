import { readFileSync } from "node:fs";
import { join } from "node:path";
import type userEvent from "@testing-library/user-event";
import type { PluginManifest } from "@/features/plugins/types";
import { parsePluginManifest } from "@/features/plugins/manifest-validate";

export type User = ReturnType<typeof userEvent.setup>;

export async function tabTo(user: User, element: HTMLElement, max = 40): Promise<void> {
  for (let i = 0; i < max && document.activeElement !== element; i++) await user.tab();
}

export async function shiftTabTo(user: User, element: HTMLElement, max = 5): Promise<void> {
  for (let i = 0; i < max && document.activeElement !== element; i++) {
    await user.tab({ shift: true });
  }
}

export function echoesManifest(): PluginManifest {
  const result = parsePluginManifest(readFileSync(join(__dirname, "manifest.json"), "utf8"), {
    builtIn: true,
  });
  if (!result.ok) throw new Error(JSON.stringify(result.problems));
  return result.manifest;
}

export function settingsStorage(): Map<string, unknown> {
  return new Map();
}
