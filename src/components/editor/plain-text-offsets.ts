import type { Node as ProseMirrorNode } from "@tiptap/pm/model";

export interface PlainTextSegment {
  textStart: number;
  textEnd: number;
  pmStart: number;
}

export interface PlainTextMap {
  text: string;
  segments: PlainTextSegment[];
}

export function buildPlainTextMap(doc: ProseMirrorNode): PlainTextMap {
  const range = { from: 0, to: doc.content.size };
  let text = "";
  const segments: PlainTextSegment[] = [];
  doc.nodesBetween(range.from, range.to, (node, pos, parent, index) => {
    if (node.isBlock && pos > 0) text += "\n\n";
    const serializer = node.type.spec.toText;
    if (serializer) {
      text += serializer({ node, pos, parent, index, range });
      return false;
    }
    const value = node.isText ? (node.text ?? "") : "";
    if (value.length === 0) return;
    const textStart = text.length;
    segments.push({ textStart, textEnd: textStart + value.length, pmStart: pos });
    text += value;
  });
  return { text, segments };
}

export function pmToPlainOffset(map: PlainTextMap, pos: number): number {
  const segments = map.segments;
  if (segments.length === 0) return 0;
  let low = 0;
  let high = segments.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    const segment = segments[mid];
    if (segment.pmStart + (segment.textEnd - segment.textStart) >= pos) high = mid;
    else low = mid + 1;
  }
  if (low === segments.length) {
    return segments[segments.length - 1].textEnd;
  }
  const segment = segments[low];
  if (pos <= segment.pmStart) return segment.textStart;
  return segment.textStart + (pos - segment.pmStart);
}

export function plainOffsetToPm(map: PlainTextMap, offset: number, bias: "start" | "end"): number {
  const segments = map.segments;
  if (segments.length === 0) return 0;
  const first = segments[0];
  const last = segments[segments.length - 1];
  const lastEnd = last.pmStart + (last.textEnd - last.textStart);
  if (offset <= 0) return first.pmStart;
  if (offset >= map.text.length) return lastEnd;

  if (bias === "start") {
    let low = 0;
    let high = segments.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (segments[mid].textEnd > offset) high = mid;
      else low = mid + 1;
    }
    if (low === segments.length) return lastEnd;
    const segment = segments[low];
    if (offset <= segment.textStart) return segment.pmStart;
    return segment.pmStart + (offset - segment.textStart);
  }

  let low = 0;
  let high = segments.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (segments[mid].textEnd <= offset) low = mid + 1;
    else high = mid;
  }
  if (low === segments.length) return lastEnd;
  const next = segments[low];
  if (offset > next.textStart) return next.pmStart + (offset - next.textStart);
  if (low === 0) return first.pmStart;
  const previous = segments[low - 1];
  return previous.pmStart + (previous.textEnd - previous.textStart);
}

export function plainRangeToPmRange(
  map: PlainTextMap,
  from: number,
  to: number
): { from: number; to: number } | null {
  const start = Math.min(from, to);
  const end = Math.max(from, to);
  const pmFrom = plainOffsetToPm(map, start, "start");
  const pmTo = Math.max(pmFrom, plainOffsetToPm(map, end, "end"));
  if (pmFrom === pmTo) return null;
  return { from: pmFrom, to: pmTo };
}

export function pmRangeToPlainRange(
  map: PlainTextMap,
  from: number,
  to: number
): { from: number; to: number } {
  const start = pmToPlainOffset(map, Math.min(from, to));
  const end = pmToPlainOffset(map, Math.max(from, to));
  return { from: Math.min(start, end), to: Math.max(start, end) };
}
