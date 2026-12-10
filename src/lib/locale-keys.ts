import type { ParseKeys, TFunction } from "i18next";
import type en from "@/locales/en.json";

export type LocaleKey = LocaleStringKey | LocaleArrayKey;

export type StringKeyPath<T, Prefix extends string = ""> = T extends string
  ? Prefix
  : T extends readonly string[]
    ? never
    : T extends object
      ? {
          [K in Extract<keyof T, string>]: StringKeyPath<
            T[K],
            Prefix extends "" ? K : `${Prefix}.${K}`
          >;
        }[Extract<keyof T, string>]
      : never;

type ArrayKeyPath<T, Prefix extends string = ""> = T extends readonly string[]
  ? Prefix
  : T extends string
    ? never
    : T extends object
      ? {
          [K in Extract<keyof T, string>]: ArrayKeyPath<
            T[K],
            Prefix extends "" ? K : `${Prefix}.${K}`
          >;
        }[Extract<keyof T, string>]
      : never;

export type LocaleStringKey = StringKeyPath<typeof en>;

export type LocaleArrayKey = ArrayKeyPath<typeof en>;

export type StringTranslate = (key: LocaleStringKey, options?: Record<string, unknown>) => string;

export type KeyTranslate = (
  key: LocaleKey,
  options?: Record<string, unknown>
) => string | readonly string[];

export function asStringTranslate(t: TFunction): StringTranslate {
  return (key, options) => t(key, options) as string;
}

export function asKeyTranslate(t: TFunction): KeyTranslate {
  return (key, options) => t(key as ParseKeys, options) as string | readonly string[];
}
