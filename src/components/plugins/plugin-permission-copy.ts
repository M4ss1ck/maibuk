export type PermissionTranslate = (key: string, options?: Record<string, unknown>) => string;

const PERMISSION_COPY_KEYS: Record<string, string> = {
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
  "system-notifications": "systemNotifications",
};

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
  const key = PERMISSION_COPY_KEYS[permission];
  if (key === undefined) return { title: permission, detail: "" };
  return {
    title: t(`plugins.permissions.${key}`),
    detail: t(`plugins.permissions.${key}Detail`),
  };
}
