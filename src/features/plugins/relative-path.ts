export function normalizeRelativePath(value: string): string {
  return value
    .split("/")
    .filter((segment) => segment !== "" && segment !== ".")
    .join("/");
}
