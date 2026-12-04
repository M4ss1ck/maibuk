/** Builds a CSP meta-tag value from directives, joined in insertion order. */
export function buildCsp(directives: Readonly<Record<string, string>>): string {
  return Object.entries(directives)
    .map(([name, value]) => `${name} ${value}`)
    .join("; ");
}
