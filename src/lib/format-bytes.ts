type ByteUnit = "byte" | "kilobyte" | "megabyte" | "gigabyte";

const BYTE_UNITS: Array<[ByteUnit, number]> = [
  ["gigabyte", 1024 ** 3],
  ["megabyte", 1024 ** 2],
  ["kilobyte", 1024],
  ["byte", 1],
];

export function formatBytes(value: number, locale: string): string {
  const magnitude = Math.abs(value);
  let unit: ByteUnit = "byte";
  let size = 1;
  for (const [candidate, candidateSize] of BYTE_UNITS) {
    if (magnitude >= candidateSize) {
      unit = candidate;
      size = candidateSize;
      break;
    }
  }
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit,
    maximumFractionDigits: 1,
  }).format(value / size);
}
