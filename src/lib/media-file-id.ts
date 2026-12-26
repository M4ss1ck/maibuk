const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const WHOLE = new RegExp(`^${UUID}$`);

export function isMediaFileId(value: string): boolean {
  return WHOLE.test(value);
}

export function mediaFileIdsIn(text: string): Set<string> {
  return new Set(text.match(new RegExp(UUID, "g")));
}
