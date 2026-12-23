import "i18next";
import en from "@/locales/en.json";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    strictInterpolationChecks: false;
    resources: {
      translation: typeof en;
    };
  }
}
