import { useEffect, useState } from "react";
import type { PluginClient } from "@/plugin-sdk";
import en from "./locales/runtime/en.json";
import es from "./locales/runtime/es.json";

export type SpreadsheetsKey = keyof typeof en;

const CATALOGS: Readonly<Record<string, Readonly<typeof en>>> = { en, es };

export function baseLanguage(language: string): string {
  return language.split(/[-_]/)[0].toLowerCase();
}

export function translate(language: string, key: SpreadsheetsKey): string {
  return (CATALOGS[baseLanguage(language)] ?? en)[key];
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

export function useLanguage(client: PluginClient): string {
  const [language, setLanguage] = useState("en");
  useEffect(() => {
    let active = true;
    const apply = (next: string) => {
      if (active) setLanguage(next);
    };
    void client.language
      .get()
      .then((value) => apply(value.language))
      .catch(() => {});
    let unsubscribe: (() => Promise<void>) | null = null;
    void client
      .on("language.changed", (payload) => apply(payload.language))
      .then((off) => {
        unsubscribe = off;
      })
      .catch(() => {});
    return () => {
      active = false;
      if (unsubscribe !== null) void unsubscribe();
    };
  }, [client]);
  return language;
}
