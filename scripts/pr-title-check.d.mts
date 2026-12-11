export interface PrTitlePlugin {
  id: string;
  name: string;
}

export function checkPrTitle(title: string, plugins: PrTitlePlugin[]): string | null;
