export type PluginTranslate = (key: string, options?: Record<string, unknown>) => string;

export function asPluginTranslate(t: unknown): PluginTranslate {
  return t as PluginTranslate;
}
