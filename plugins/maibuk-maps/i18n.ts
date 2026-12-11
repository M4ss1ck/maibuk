import en from "./locales/runtime/en.json";
import es from "./locales/runtime/es.json";

type Catalog = typeof en;

type LogicalKey<Key extends string> = Key extends `${infer Base}_one`
  ? Base
  : Key extends `${infer Base}_other`
    ? Base
    : Key;

export type MapsKey = LogicalKey<keyof Catalog>;

const CATALOGS: Readonly<Record<string, Readonly<Catalog>>> = { en, es };

const ENGLISH = en as Readonly<Record<string, string>>;

export function baseLanguage(language: string): string {
  return language.split(/[-_]/)[0].toLowerCase();
}

type PluralCategory = "one" | "other";

function pluralCategory(count: number): PluralCategory {
  return Math.abs(count) === 1 ? "one" : "other";
}

function formIn(
  catalog: Readonly<Record<string, string>>,
  key: string,
  category: PluralCategory | null
): string | undefined {
  const other = catalog[`${key}_other`];
  if (category === null) return other ?? catalog[key];
  return catalog[`${key}_${category}`] ?? other ?? catalog[key];
}

export function translate(language: string, key: MapsKey, count?: number): string {
  const category = count === undefined ? null : pluralCategory(count);
  const catalog = (CATALOGS[baseLanguage(language)] ?? en) as Readonly<Record<string, string>>;
  return formIn(catalog, key, category) ?? formIn(ENGLISH, key, category) ?? key;
}

export function format(
  template: string,
  values: Readonly<Record<string, string | number>>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) =>
    name in values ? String(values[name]) : ""
  );
}

export function mediumDate(language: string, time: number): string {
  return new Intl.DateTimeFormat(language, { dateStyle: "medium" }).format(time);
}
