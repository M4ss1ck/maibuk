import en from "@/locales/en.json";
import es from "@/locales/es.json";
import type { DictationLanguage } from "@/features/dictation/types";
import { getCommand, isPluginCommandDef, type CommandId } from "@/lib/shortcut-registry";

const LOCALES: Readonly<Record<DictationLanguage, unknown>> = { en, es };

function lookupKey(root: unknown, key: string): unknown {
  let current = root;
  for (const part of key.split(".")) {
    if (typeof current !== "object" || current === null) return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

export function labelPhrase(id: CommandId, language: DictationLanguage): string | null {
  const definition = getCommand(id);
  if (isPluginCommandDef(definition)) {
    const supplied =
      definition.labels[language] ??
      (definition.defaultLanguage === language ? definition.label : undefined);
    return supplied ?? null;
  }
  const value = lookupKey(LOCALES[language], definition.labelKey);
  if (typeof value !== "string") return null;
  if (value.includes("{{")) return null;
  return value;
}

export const VOICE_LABEL_EXCLUSIONS: Readonly<Partial<Record<CommandId, string>>> = {};
