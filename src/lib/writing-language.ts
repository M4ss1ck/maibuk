export type WritingLanguage = string;

export function baseLanguage(tag: string | null | undefined): string | null {
  const base = tag?.split(/[-_]/)[0]?.toLowerCase();
  return base && /^[a-z]{2,8}$/.test(base) ? base : null;
}

export function resolveWritingLanguage({
  own,
  book,
  app,
}: {
  own?: string | null;
  book?: string | null;
  app: string;
}): WritingLanguage {
  return own?.trim() || book?.trim() || app;
}

export function languageDisplayName(tag: string): string {
  try {
    return new Intl.DisplayNames([tag], { type: "language" }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}

export function withLanguageOption(
  options: { value: string; label: string }[],
  tag: string
): { value: string; label: string }[] {
  if (!tag.trim() || options.some((option) => option.value === tag)) return options;
  return [...options, { value: tag, label: languageDisplayName(tag) }];
}
