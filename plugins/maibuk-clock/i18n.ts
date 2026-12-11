import en from "./locales/runtime/en.json";
import es from "./locales/runtime/es.json";

type Catalog = typeof en;

export type ClockKey = keyof Catalog;

const CATALOGS: Readonly<Record<string, Readonly<Catalog>>> = { en, es };

function baseLanguage(language: string): string {
  return language.split(/[-_]/)[0].toLowerCase();
}

export function catalogFor(language: string): Readonly<Catalog> {
  return CATALOGS[baseLanguage(language)] ?? en;
}

export function translate(language: string, key: ClockKey): string {
  const value = catalogFor(language)[key];
  return typeof value === "string" ? value : key;
}
