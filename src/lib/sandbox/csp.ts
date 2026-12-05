/**
 * The base CSP of every sandboxed document (Frame CSP, D4): the only sources
 * are the document's own `blob:` and `data:` resources, plus inline style.
 * `script-src` needs `'unsafe-inline'` for the host shim; `blob:` is where a
 * Frame's own URLs live.
 * `connect-src`, `frame-src`, and `worker-src` are `'none'`: a Frame reaches
 * no network, no nested frame, and starts no Worker; `form-action`, `base-uri`,
 * and `object-src` are `'none'` too.
 */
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

/** Builds a CSP meta-tag value from directives, joined in insertion order. */
export function buildCsp(directives: Readonly<Record<string, string>>): string {
  return Object.entries(directives)
    .map(([name, value]) => `${name} ${value}`)
    .join("; ");
}
