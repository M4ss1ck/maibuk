function stripTrailingSlashes(path: string): string {
  let end = path.length;
  while (end > 1 && path[end - 1] === "/") end--;
  return path.slice(0, end);
}

export function basename(path: string, suffix?: string): string {
  const trimmed = stripTrailingSlashes(path);
  const base = trimmed.slice(trimmed.lastIndexOf("/") + 1);
  return suffix && base.endsWith(suffix) ? base.slice(0, -suffix.length) : base;
}

export function extname(path: string): string {
  const base = basename(path);
  const dot = base.lastIndexOf(".");
  if (dot <= 0 || base.slice(0, dot).replace(/\./g, "") === "") return "";
  return base.slice(dot);
}

export function dirname(path: string): string {
  if (path === "") return ".";
  const trimmed = stripTrailingSlashes(path);
  const slash = trimmed.lastIndexOf("/");
  if (slash < 0) return ".";
  if (slash === 0) return "/";
  return trimmed.slice(0, slash);
}

export function resolve(...segments: string[]): string {
  const resolved: string[] = [];
  for (const segment of segments) {
    if (segment === "") continue;
    if (segment.startsWith("/")) resolved.length = 0;
    for (const part of segment.split("/")) {
      if (part === "" || part === ".") continue;
      if (part === "..") resolved.pop();
      else resolved.push(part);
    }
  }
  return `/${resolved.join("/")}`;
}
