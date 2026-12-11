import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { getOS } from "@/lib/platform";

import en from "@/locales/en.json";
import es from "@/locales/es.json";

const supportedLanguages = ["en", "es"] as const;
type SupportedLanguage = (typeof supportedLanguages)[number];

const resources = {
  en: { translation: en },
  es: { translation: es },
} as const;

const fallbackLng: SupportedLanguage = "en";

function normalizeLocale(localeStr: string): SupportedLanguage {
  const lang = localeStr.split("-")[0].toLowerCase();
  if (supportedLanguages.includes(lang as SupportedLanguage)) {
    return lang as SupportedLanguage;
  }
  return fallbackLng;
}

i18n.use(initReactI18next).init({
  resources,
  lng: fallbackLng,
  fallbackLng,
  defaultNS: "translation",
  ns: ["translation"],
  interpolation: {
    escapeValue: false,
  },
  react: {
    useSuspense: false,
  },
});

export async function detectSystemLocale(): Promise<SupportedLanguage> {
  try {
    const os = await getOS();
    const systemLocale = await os.locale();
    if (systemLocale) {
      return normalizeLocale(systemLocale);
    }
  } catch (error) {
    console.warn("Failed to detect system locale:", error);
  }
  return fallbackLng;
}

export default i18n;
export { supportedLanguages, type SupportedLanguage };
