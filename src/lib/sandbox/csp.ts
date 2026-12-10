export const SANDBOX_BASE_CSP_DIRECTIVES: Record<string, string> = Object.freeze({
  "default-src": "'none'",
  "script-src": "'unsafe-inline' blob:",
  "style-src": "'unsafe-inline' blob: data:",
  "img-src": "blob: data:",
  "font-src": "blob: data:",
  "media-src": "blob: data:",
  "connect-src": "'none'",
  "frame-src": "'none'",
  "worker-src": "'none'",
  "form-action": "'none'",
  "base-uri": "'none'",
  "object-src": "'none'",
});

export function buildCsp(directives: Readonly<Record<string, string>>): string {
  return Object.entries(directives)
    .map(([name, value]) => `${name} ${value}`)
    .join("; ");
}
