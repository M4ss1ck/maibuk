import type { RangeRelation, Semver } from "@/features/plugins/types";

interface PartialVersion {
  readonly major: number | null;
  readonly minor: number | null;
  readonly patch: number | null;
  readonly prerelease: readonly string[];
}

interface Bounds {
  readonly lower: Semver | null;
  readonly lowerInclusive: boolean;
  readonly upper: Semver | null;
  readonly upperInclusive: boolean;
}

const NUMERIC_SOURCE = "(?:0|[1-9]\\d*)";
const PRERELEASE_IDENTIFIER_SOURCE = "(?:0|[1-9]\\d*|\\d*[A-Za-z-][0-9A-Za-z-]*)";
const BUILD_SOURCE = "[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*";

export const SEMVER_SOURCE = `${NUMERIC_SOURCE}\\.${NUMERIC_SOURCE}\\.${NUMERIC_SOURCE}(?:-${PRERELEASE_IDENTIFIER_SOURCE}(?:\\.${PRERELEASE_IDENTIFIER_SOURCE})*)?(?:\\+${BUILD_SOURCE})?`;

const VERSION_PATTERN = new RegExp(
  `^v?(${NUMERIC_SOURCE})\\.(${NUMERIC_SOURCE})\\.(${NUMERIC_SOURCE})(?:-(${PRERELEASE_IDENTIFIER_SOURCE}(?:\\.${PRERELEASE_IDENTIFIER_SOURCE})*))?(?:\\+${BUILD_SOURCE})?$`
);

const PARTIAL_PATTERN = new RegExp(
  `^(?:(x|X|\\*)|(${NUMERIC_SOURCE}))(?:\\.(?:(x|X|\\*)|(${NUMERIC_SOURCE})))?(?:\\.(?:(x|X|\\*)|(${NUMERIC_SOURCE})))?(?:-(${PRERELEASE_IDENTIFIER_SOURCE}(?:\\.${PRERELEASE_IDENTIFIER_SOURCE})*))?$`
);

function version(major: number, minor: number, patch: number): Semver {
  return { major, minor, patch, prerelease: [] };
}

export function parseSemver(value: string): Semver | null {
  const match = VERSION_PATTERN.exec(value);
  if (match === null) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] === undefined ? [] : match[4].split("."),
  };
}

function comparePrerelease(a: readonly string[], b: readonly string[]): number {
  if (a.length === 0 && b.length === 0) return 0;
  if (a.length === 0) return 1;
  if (b.length === 0) return -1;
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const left = a[index];
    const right = b[index];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    const leftNumeric = /^\d+$/.test(left);
    const rightNumeric = /^\d+$/.test(right);
    if (leftNumeric && rightNumeric) {
      const difference = Number(left) - Number(right);
      if (difference !== 0) return difference < 0 ? -1 : 1;
      continue;
    }
    if (leftNumeric !== rightNumeric) return leftNumeric ? -1 : 1;
    if (left !== right) return left < right ? -1 : 1;
  }
  return 0;
}

export function compareSemver(a: Semver, b: Semver): number {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  return comparePrerelease(a.prerelease, b.prerelease);
}

function parsePartial(text: string): PartialVersion | null {
  const match = PARTIAL_PATTERN.exec(text);
  if (match === null) return null;
  const read = (wildcard: string | undefined, number: string | undefined): number | null => {
    if (wildcard !== undefined) return null;
    return number === undefined ? null : Number(number);
  };
  const major = read(match[1], match[2]);
  const minor = major === null ? null : read(match[3], match[4]);
  const patch = minor === null ? null : read(match[5], match[6]);
  const prerelease = match[7] === undefined ? [] : match[7].split(".");
  if (prerelease.length > 0 && patch === null) return null;
  return { major, minor, patch, prerelease };
}

function filled(partial: PartialVersion): Semver {
  return {
    major: partial.major ?? 0,
    minor: partial.minor ?? 0,
    patch: partial.patch ?? 0,
    prerelease: partial.prerelease,
  };
}

function boundsFor(op: string, partial: PartialVersion): Bounds {
  if (partial.major === null) {
    return { lower: null, lowerInclusive: true, upper: null, upperInclusive: true };
  }
  const { major, minor, patch } = partial;
  if (op === "^") {
    let upper: Semver;
    if (major !== 0) upper = version(major + 1, 0, 0);
    else if (minor === null) upper = version(1, 0, 0);
    else if (minor !== 0) upper = version(0, minor + 1, 0);
    else if (patch === null) upper = version(0, 1, 0);
    else upper = version(0, 0, patch + 1);
    return { lower: filled(partial), lowerInclusive: true, upper, upperInclusive: false };
  }
  if (op === "~") {
    const upper = minor === null ? version(major + 1, 0, 0) : version(major, minor + 1, 0);
    return { lower: filled(partial), lowerInclusive: true, upper, upperInclusive: false };
  }
  if (op === ">") {
    if (patch !== null) {
      return { lower: filled(partial), lowerInclusive: false, upper: null, upperInclusive: true };
    }
    const next = minor === null ? version(major + 1, 0, 0) : version(major, minor + 1, 0);
    return { lower: next, lowerInclusive: true, upper: null, upperInclusive: true };
  }
  if (op === ">=") {
    return { lower: filled(partial), lowerInclusive: true, upper: null, upperInclusive: true };
  }
  if (op === "<") {
    const upper =
      patch !== null
        ? filled(partial)
        : minor === null
          ? version(major, 0, 0)
          : version(major, minor, 0);
    return { lower: null, lowerInclusive: true, upper, upperInclusive: false };
  }
  if (op === "<=") {
    if (patch !== null) {
      return { lower: null, lowerInclusive: true, upper: filled(partial), upperInclusive: true };
    }
    const upper = minor === null ? version(major + 1, 0, 0) : version(major, minor + 1, 0);
    return { lower: null, lowerInclusive: true, upper, upperInclusive: false };
  }
  if (patch !== null) {
    const exact = filled(partial);
    return { lower: exact, lowerInclusive: true, upper: exact, upperInclusive: true };
  }
  if (minor !== null) {
    return {
      lower: version(major, minor, 0),
      lowerInclusive: true,
      upper: version(major, minor + 1, 0),
      upperInclusive: false,
    };
  }
  return {
    lower: version(major, 0, 0),
    lowerInclusive: true,
    upper: version(major + 1, 0, 0),
    upperInclusive: false,
  };
}

function parseComparator(text: string): Bounds | null {
  const match = /^(>=|<=|>|<|\^|~|=)?(.*)$/.exec(text);
  if (match === null) return null;
  const op = match[1] ?? "";
  if (match[2] === "") return null;
  const partial = parsePartial(match[2]);
  if (partial === null) return null;
  if (op !== "" && partial.major === null) return null;
  return boundsFor(op, partial);
}

function intersectBounds(a: Bounds, b: Bounds): Bounds {
  let lower = a.lower;
  let lowerInclusive = a.lowerInclusive;
  if (b.lower !== null && (lower === null || compareSemver(b.lower, lower) > 0)) {
    lower = b.lower;
    lowerInclusive = b.lowerInclusive;
  } else if (b.lower !== null && lower !== null && compareSemver(b.lower, lower) === 0) {
    lowerInclusive = lowerInclusive && b.lowerInclusive;
  }
  let upper = a.upper;
  let upperInclusive = a.upperInclusive;
  if (b.upper !== null && (upper === null || compareSemver(b.upper, upper) < 0)) {
    upper = b.upper;
    upperInclusive = b.upperInclusive;
  } else if (b.upper !== null && upper !== null && compareSemver(b.upper, upper) === 0) {
    upperInclusive = upperInclusive && b.upperInclusive;
  }
  return { lower, lowerInclusive, upper, upperInclusive };
}

function parseMemberBounds(member: string): Bounds[] | null {
  const tokens = member.split(/\s+/).filter((token) => token !== "");
  if (tokens.length === 0) return null;
  const bounds: Bounds[] = [];
  for (const token of tokens) {
    const parsed = parseComparator(token);
    if (parsed === null) return null;
    bounds.push(parsed);
  }
  return bounds;
}

function boundsSatisfied(bounds: Bounds, candidate: Semver): boolean {
  if (bounds.lower !== null) {
    const difference = compareSemver(candidate, bounds.lower);
    if (difference < 0 || (difference === 0 && !bounds.lowerInclusive)) return false;
  }
  if (bounds.upper !== null) {
    const difference = compareSemver(candidate, bounds.upper);
    if (difference > 0 || (difference === 0 && !bounds.upperInclusive)) return false;
  }
  return true;
}

interface RangeMember {
  readonly bounds: readonly Bounds[];
}

function memberAllowsPrerelease(bounds: readonly Bounds[], candidate: Semver): boolean {
  if (candidate.prerelease.length === 0) return true;
  const tuple = `${candidate.major}.${candidate.minor}.${candidate.patch}`;
  return bounds.some((bound) =>
    [bound.lower, bound.upper].some(
      (edge) =>
        edge !== null &&
        edge.prerelease.length > 0 &&
        `${edge.major}.${edge.minor}.${edge.patch}` === tuple
    )
  );
}

function memberSatisfied(member: RangeMember, candidate: Semver): boolean {
  return (
    member.bounds.every((bounds) => boundsSatisfied(bounds, candidate)) &&
    memberAllowsPrerelease(member.bounds, candidate)
  );
}

function parseRange(range: string): RangeMember[] | null {
  const trimmed = range.trim();
  if (trimmed === "") return null;
  const members: RangeMember[] = [];
  for (const rawMember of trimmed.split("||")) {
    const member = rawMember.trim();
    if (member === "") return null;
    if (member === "*" || member === "x" || member === "X") {
      members.push({
        bounds: [boundsFor("", { major: null, minor: null, patch: null, prerelease: [] })],
      });
      continue;
    }
    const bounds = parseMemberBounds(member);
    if (bounds === null) return null;
    members.push({ bounds });
  }
  return members;
}

export function isValidRange(range: string): boolean {
  return parseRange(range) !== null;
}

export function satisfiesRange(range: string, candidate: Semver): boolean {
  const members = parseRange(range);
  if (members === null) return false;
  return members.some((member) => memberSatisfied(member, candidate));
}

function memberBounds(member: RangeMember): Bounds {
  let bounds: Bounds = {
    lower: null,
    lowerInclusive: true,
    upper: null,
    upperInclusive: true,
  };
  for (const comparator of member.bounds) bounds = intersectBounds(bounds, comparator);
  return bounds;
}

export function rangeRelation(range: string, candidate: Semver): RangeRelation {
  const members = parseRange(range);
  if (members === null) return "wants-older";
  let allBelow = true;
  for (const member of members) {
    const bounds = memberBounds(member);
    if (memberSatisfied(member, candidate)) {
      return "in-range";
    }
    const below =
      bounds.lower !== null &&
      (compareSemver(candidate, bounds.lower) < 0 ||
        (compareSemver(candidate, bounds.lower) === 0 && !bounds.lowerInclusive));
    if (!below) allBelow = false;
  }
  return allBelow ? "wants-newer" : "wants-older";
}
