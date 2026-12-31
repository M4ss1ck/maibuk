export function shortDate(date: Date, locale: string, now: Date = new Date()): string {
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat(
    locale,
    sameYear ? { month: "short", day: "numeric" } : { month: "short", year: "numeric" }
  ).format(date);
}
