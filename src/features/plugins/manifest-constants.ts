import { LOCAL_ID_PATTERN } from "@/features/plugins/ids";
import type { PluginLocale, PluginManifest, PluginPermissionId } from "@/features/plugins/types";
import type { Language } from "@/features/settings/types";

export const MANIFEST_LANGUAGES = ["en", "es"] as const satisfies readonly Language[];

export const PLUGIN_TARGETS = [
  "selection",
  "book",
  "chapter",
  "note",
  "canvas",
  "canvasNode",
] as const;

export const PLUGIN_PERMISSION_NAMES = [
  "library:read",
  "library:write",
  "editor:read",
  "editor:decorate",
  "editor:write",
  "secrets",
  "clipboard",
  "process",
  "serve",
  "files:pick",
  "files:save",
  "hosts:request",
  "system-notifications",
  "plugin-tools",
] as const;

export const PLUGIN_TOOL_SUMMARY_MAX = 120;

export const NETWORK_PERMISSION_PREFIX = "network:";

const PERMISSION_NAMES: ReadonlySet<string> = new Set(PLUGIN_PERMISSION_NAMES);
const HOST_LABEL = "[a-z0-9](?:[a-z0-9-]*[a-z0-9])?";
const NETWORK_HOST_PATTERN = new RegExp(
  `^(?:\\*\\.${HOST_LABEL}\\.${HOST_LABEL}(?:\\.${HOST_LABEL})*|${HOST_LABEL}(?:\\.${HOST_LABEL})*)$`
);

export function isPluginPermissionId(permission: string): permission is PluginPermissionId {
  if (PERMISSION_NAMES.has(permission)) return true;
  if (!permission.startsWith(NETWORK_PERMISSION_PREFIX)) return false;
  return NETWORK_HOST_PATTERN.test(permission.slice(NETWORK_PERMISSION_PREFIX.length));
}

export function hostMatches(host: string, pattern: string): boolean {
  if (pattern.startsWith("*.")) return host.endsWith(pattern.slice(1));
  return host === pattern;
}

type LocaleFieldKind = "string" | "list";

type LocaleFieldValue = string | readonly string[];

export interface LocaleField {
  readonly kind: LocaleFieldKind;
  readonly write: (value: LocaleFieldValue) => void;
}

export function localeField(path: string, manifest: PluginManifest): LocaleField | null {
  if (path === "name" || path === "description") {
    return {
      kind: "string",
      write: (value) => {
        if (typeof value === "string") manifest[path] = value;
      },
    };
  }
  const parts = path.split(".");
  if (parts.length !== 3 || !LOCAL_ID_PATTERN.test(parts[1])) return null;
  const [section, id, field] = parts;
  if (section === "commands") {
    const command = manifest.contributes?.commands?.find((item) => item.id === id);
    if (command === undefined) return null;
    if (field === "label") {
      return {
        kind: "string",
        write: (value) => {
          if (typeof value === "string") command.label = value;
        },
      };
    }
    if (field === "keywords") {
      return {
        kind: "list",
        write: (value) => {
          if (Array.isArray(value)) command.keywords = [...value];
        },
      };
    }
    return null;
  }
  if (section === "pages") {
    const page = manifest.contributes?.pages?.find((item) => item.id === id);
    if (page === undefined || field !== "title") return null;
    return {
      kind: "string",
      write: (value) => {
        if (typeof value === "string") page.title = value;
      },
    };
  }
  if (section === "canvasReferenceSources") {
    const source = manifest.contributes?.canvasReferenceSources?.find((item) => item.id === id);
    if (source === undefined || field !== "label") return null;
    return {
      kind: "string",
      write: (value) => {
        if (typeof value === "string") source.label = value;
      },
    };
  }
  if (section === "settingsRows") {
    const row = manifest.contributes?.settingsRows?.find((item) => item.id === id);
    if (row === undefined) return null;
    if (field === "label" || field === "description") {
      const key = field;
      return {
        kind: "string",
        write: (value) => {
          if (typeof value === "string") row[key] = value;
        },
      };
    }
    if (field === "keywords") {
      return {
        kind: "list",
        write: (value) => {
          if (Array.isArray(value)) row.keywords = [...value];
        },
      };
    }
    return null;
  }
  return null;
}

export function applyPluginLocale(manifest: PluginManifest, locale: PluginLocale): PluginManifest {
  const next = structuredClone(manifest);
  for (const [path, value] of Object.entries(locale)) {
    localeField(path, next)?.write(value);
  }
  return next;
}
