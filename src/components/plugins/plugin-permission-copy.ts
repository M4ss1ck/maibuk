import type { StringTranslate } from "@/lib/locale-keys";

export type PermissionTranslate = StringTranslate;

const PERMISSION_COPY_KEYS = {
  "library:read": "read",
  "library:write": "libraryWrite",
  "editor:read": "editorRead",
  "editor:decorate": "decorate",
  "editor:write": "editorWrite",
  secrets: "secrets",
  clipboard: "clipboard",
  process: "process",
  serve: "serve",
  "files:pick": "filesPick",
  "files:save": "filesSave",
  "hosts:request": "hostsRequest",
  "system-notifications": "systemNotifications",
  "plugin-tools": "pluginTools",
} as const;

type PermissionCopySuffix = (typeof PERMISSION_COPY_KEYS)[keyof typeof PERMISSION_COPY_KEYS];

export function pluginPermissionCopy(
  permission: string,
  t: PermissionTranslate
): { title: string; detail: string } {
  if (permission.startsWith("network:")) {
    return {
      title: t("plugins.permissions.network", { host: permission.slice("network:".length) }),
      detail: t("plugins.permissions.networkDetail"),
    };
  }
  const key: PermissionCopySuffix | undefined = (
    PERMISSION_COPY_KEYS as Record<string, PermissionCopySuffix | undefined>
  )[permission];
  if (key === undefined) return { title: permission, detail: "" };
  return {
    title: t(`plugins.permissions.${key}`),
    detail: t(`plugins.permissions.${key}Detail`),
  };
}
