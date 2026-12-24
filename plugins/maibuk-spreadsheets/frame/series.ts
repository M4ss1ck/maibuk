const NUMBER_OR_DATE_PREFIX = /^['\d\s.,:/+\-%$€£()]*$/;

export function labelAt(source: string, offset: number): string | null {
  const match = /^(.*?)(\d+)$/su.exec(source);
  if (!match) return null;
  const [, prefix, digits] = match;
  if (prefix.startsWith("=") || NUMBER_OR_DATE_PREFIX.test(prefix)) return null;
  if (!Number.isNaN(Number(source))) return null;
  const target = BigInt(digits) + BigInt(offset);
  const value = (target < 0n ? 0n : target).toString();
  return prefix + (digits.startsWith("0") ? value.padStart(digits.length, "0") : value);
}
