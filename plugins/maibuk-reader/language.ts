export function baseLanguage(language: string): string {
  return language.split(/[-_]/)[0].toLowerCase();
}
