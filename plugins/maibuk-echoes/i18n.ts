import { baseLanguage } from "./language";
import en from "./locales/runtime/en.json";
import es from "./locales/runtime/es.json";

type Catalog = typeof en;

type LogicalKey<Key extends string> = Key extends `${infer Base}_one`
  ? Base
  : Key extends `${infer Base}_other`
    ? Base
    : Key;

export type EchoKey = LogicalKey<keyof Catalog>;

const CATALOGS: Readonly<Record<string, Readonly<Catalog>>> = { en, es };

const PLURAL_RULES: Readonly<Record<string, Intl.PluralRules>> = {
  en: new Intl.PluralRules("en"),
  es: new Intl.PluralRules("es"),
};

export function catalogFor(language: string): Readonly<Catalog> {
  return CATALOGS[baseLanguage(language)] ?? en;
}

export function translate(language: string, key: EchoKey, count?: number): string {
  const catalog = catalogFor(language) as Readonly<Record<string, string>>;
  const other = catalog[`${key}_other`];
  if (count === undefined) {
    if (typeof other === "string") return other;
    const plain = catalog[key];
    return typeof plain === "string" ? plain : key;
  }
  const rules = PLURAL_RULES[baseLanguage(language)] ?? PLURAL_RULES.en;
  const form = catalog[`${key}_${rules.select(count)}`];
  if (typeof form === "string") return form;
  if (typeof other === "string") return other;
  const plain = catalog[key];
  return typeof plain === "string" ? plain : key;
}

type TemplateValues = Readonly<Record<string, string | number>>;
const TEMPLATE_PATTERN = /\{\{(\w+)\}\}/g;
const TEMPLATE_COMPILERS = new Map<string, (values: TemplateValues) => string>();

export function compileTemplate(template: string): (values: TemplateValues) => string {
  const cached = TEMPLATE_COMPILERS.get(template);
  if (cached !== undefined) return cached;
  const parts: string[] = [];
  let last = 0;
  TEMPLATE_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null = TEMPLATE_PATTERN.exec(template);
  while (match !== null) {
    parts.push(template.slice(last, match.index), match[1]);
    last = match.index + match[0].length;
    match = TEMPLATE_PATTERN.exec(template);
  }
  parts.push(template.slice(last));
  const compiled = (values: TemplateValues): string => {
    let out = "";
    for (let index = 0; index < parts.length; index++) {
      if ((index & 1) === 0) out += parts[index];
      else out += parts[index] in values ? String(values[parts[index]]) : "";
    }
    return out;
  };
  TEMPLATE_COMPILERS.set(template, compiled);
  return compiled;
}

export function format(template: string, values: TemplateValues): string {
  return compileTemplate(template)(values);
}
