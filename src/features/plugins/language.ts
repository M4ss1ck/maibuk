import i18n from "@/i18n";

export function currentPluginLanguage(): string {
  return i18n.language ?? "en";
}

export function onPluginLanguageChange(listener: (language: string) => void): () => void {
  const handler = () => {
    try {
      listener(currentPluginLanguage());
    } catch (error) {
      console.error("[plugins] language listener failed:", error);
    }
  };
  i18n.on("languageChanged", handler);
  return () => {
    i18n.off("languageChanged", handler);
  };
}
