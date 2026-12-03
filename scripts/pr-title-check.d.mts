export interface PrTitlePlugin {
  /** Built-in Plugin id, for example "maibuk-reader". */
  id: string;
  /** Manifest name, for example "Reader". */
  name: string;
}

/** Returns null when the title is acceptable, otherwise the reason it is not. */
export function checkPrTitle(title: string, plugins: PrTitlePlugin[]): string | null;
