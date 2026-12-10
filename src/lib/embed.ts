export const EMBED_PATH = "/embed";

export function isEmbedPath(pathname: string): boolean {
  return pathname === EMBED_PATH;
}
