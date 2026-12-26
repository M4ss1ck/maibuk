export interface LetterCell {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const WIDEST_LETTER = 0.8;

function runs(length: number, isFilled: (at: number) => boolean): [number, number][] {
  const found: [number, number][] = [];
  let from = -1;
  for (let at = 0; at <= length; at += 1) {
    const filled = at < length && isFilled(at);
    if (filled && from < 0) from = at;
    if (!filled && from >= 0) {
      found.push([from, at]);
      from = -1;
    }
  }
  return found;
}

export function letterCells(
  alpha: (x: number, y: number) => number,
  width: number,
  height: number
) {
  const columns = Array.from({ length: width }, (_, x) => x);
  const rows = Array.from({ length: height }, (_, y) => y);
  const inked = runs(height, (y) => columns.some((x) => alpha(x, y) > 0));
  const tallest = Math.max(0, ...inked.map(([top, bottom]) => bottom - top));
  const lines: [number, number][] = [];
  for (const [top, bottom] of inked) {
    const last = lines.at(-1);
    const isMark = last && (last[1] - last[0] < tallest * 0.4 || bottom - top < tallest * 0.4);
    if (last && isMark && top - last[1] < tallest * 0.3) last[1] = bottom;
    else lines.push([top, bottom]);
  }
  return lines.flatMap(([top, bottom]) => {
    const widest = Math.max(1, Math.round((bottom - top) * WIDEST_LETTER));
    return runs(width, (x) => rows.slice(top, bottom).some((y) => alpha(x, y) > 0)).flatMap(
      ([left, right]) => {
        const parts = Math.ceil((right - left) / widest);
        const step = (right - left) / parts;
        return Array.from(
          { length: parts },
          (_, part): LetterCell => ({
            left: (left + part * step) / width,
            right: (left + (part + 1) * step) / width,
            top: top / height,
            bottom: bottom / height,
          })
        );
      }
    );
  });
}

const SCAN_WIDTH = 960;

export function lettersIn(picture: HTMLCanvasElement): LetterCell[] {
  const scan = document.createElement("canvas");
  scan.width = Math.min(SCAN_WIDTH, picture.width);
  scan.height = Math.max(1, Math.round((scan.width * picture.height) / picture.width));
  const context = scan.getContext("2d", { willReadFrequently: true });
  if (!context) return [];
  context.drawImage(picture, 0, 0, scan.width, scan.height);
  const { data } = context.getImageData(0, 0, scan.width, scan.height);
  return letterCells((x, y) => data[(y * scan.width + x) * 4 + 3], scan.width, scan.height);
}
