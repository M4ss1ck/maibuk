import { baseLanguage } from "./language";
import en from "./locales/runtime/en.json";
import es from "./locales/runtime/es.json";

type Catalog = typeof en;

export type ReaderKey = keyof Catalog;

const CATALOGS: Readonly<Record<string, Readonly<Catalog>>> = { en, es };

export function catalogFor(language: string): Readonly<Catalog> {
  return CATALOGS[baseLanguage(language)] ?? en;
}

export function translate(language: string, key: ReaderKey): string {
  const catalog = catalogFor(language) as Readonly<Record<string, string>>;
  const value = catalog[key];
  return typeof value === "string" ? value : key;
}

type TemplateValues = Readonly<Record<string, string | number>>;
const TEMPLATE_PATTERN = /\{\{(\w+)\}\}/g;

export function format(template: string, values: TemplateValues): string {
  return template.replace(TEMPLATE_PATTERN, (_match, name: string) =>
    name in values ? String(values[name]) : ""
  );
}
