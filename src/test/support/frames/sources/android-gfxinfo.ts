import { FrameReportRefused, type FrameSample } from "@/test/support/frames/frame-report";

const SECTION = "---PROFILEDATA---";
const NS_PER_MS = 1_000_000;

export interface GfxinfoFrames {
  frames: FrameSample[];
  flaggedRows: number;
  staleRows: number;
}

interface Row {
  intendedVsync: number;
  frameCompleted: number;
}

interface Bounds {
  sinceNs: number;
  untilNs: number;
}

function bounds(text: string): Bounds {
  const since = /Stats since: (\d+)ns/.exec(text);
  const uptime = /Uptime: (\d+)/.exec(text);
  return {
    sinceNs: since ? Number(since[1]) : 0,
    untilNs: uptime ? Number(uptime[1]) * NS_PER_MS : Number.POSITIVE_INFINITY,
  };
}

function parseSections(text: string, flagged: Set<string>, stale: Set<string>): Row[] {
  const rows: Row[] = [];
  const { sinceNs, untilNs } = bounds(text);
  const parts = text.split(SECTION);
  for (let i = 1; i < parts.length; i += 2) {
    const lines = parts[i]
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;
    const header = lines[0].split(",").map((name) => name.trim());
    const col = (name: string) => header.indexOf(name);
    const flags = col("Flags");
    const intended = col("IntendedVsync");
    const completed = col("FrameCompleted");
    if (flags < 0 || intended < 0 || completed < 0) {
      throw new FrameReportRefused(
        "framestats header lacks Flags, IntendedVsync, or FrameCompleted"
      );
    }
    for (const line of lines.slice(1)) {
      const cells = line.split(",");
      if (cells.length < header.length - 1) continue;
      if (Number(cells[flags]) !== 0) {
        flagged.add(`${cells[intended]}:${cells[completed]}`);
        continue;
      }
      const intendedVsync = Number(cells[intended]);
      const frameCompleted = Number(cells[completed]);
      if (!(intendedVsync > 0) || !(frameCompleted >= intendedVsync)) continue;
      if (intendedVsync < sinceNs || frameCompleted > untilNs) {
        stale.add(`${intendedVsync}:${frameCompleted}`);
        continue;
      }
      rows.push({ intendedVsync, frameCompleted });
    }
  }
  return rows;
}

export function parseGfxinfoFramestats(dumps: string[]): GfxinfoFrames {
  const flagged = new Set<string>();
  const stale = new Set<string>();
  const byVsync = new Map<string, Row>();
  let sections = 0;
  for (const dump of dumps) {
    if (typeof dump !== "string") throw new FrameReportRefused("framestats dump is not text");
    sections += Math.floor(dump.split(SECTION).length / 2);
    for (const row of parseSections(dump, flagged, stale))
      byVsync.set(`${row.intendedVsync}:${row.frameCompleted}`, row);
  }
  if (sections === 0) {
    throw new FrameReportRefused(
      "no PROFILEDATA section: is the app running, and was framestats asked for?"
    );
  }
  const rows = [...byVsync.values()].sort((a, b) => a.intendedVsync - b.intendedVsync);
  return {
    frames: rows.map((row) => ({
      startMs: row.intendedVsync / NS_PER_MS,
      durationMs: (row.frameCompleted - row.intendedVsync) / NS_PER_MS,
    })),
    flaggedRows: flagged.size,
    staleRows: stale.size,
  };
}

export function parseSurfaceFlingerLatency(text: string): number {
  const first = text.trim().split(/\r?\n/)[0]?.trim() ?? "";
  const period = /^\d+$/.test(first) ? Number(first) : Number.NaN;
  if (!(period > 0)) {
    throw new FrameReportRefused(`SurfaceFlinger reported no refresh period ("${first}")`);
  }
  return period / NS_PER_MS;
}
