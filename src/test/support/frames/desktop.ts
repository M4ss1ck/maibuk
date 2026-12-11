export interface FindExecutableOptions {
  envVar: string;
  env: Record<string, string | undefined>;
  home: string;
  isFile: (path: string) => boolean;
}

export function findExecutable(name: string, opts: FindExecutableOptions): string | null {
  const { envVar, env, home, isFile } = opts;
  const fromEnv = env[envVar];
  if (fromEnv && isFile(fromEnv)) return fromEnv;
  const dirs = (env.PATH ?? "").split(":").filter((dir) => dir.length > 0);
  for (const dir of dirs) {
    const candidate = `${dir}/${name}`;
    if (isFile(candidate)) return candidate;
  }
  const cargo = `${home}/.cargo/bin/${name}`;
  return isFile(cargo) ? cargo : null;
}

export interface DesktopPrerequisite {
  name: string;
  envVar: string;
  install: string;
}

export const DESKTOP_PREREQUISITES: readonly DesktopPrerequisite[] = [
  { name: "tauri-driver", envVar: "TAURI_DRIVER", install: "cargo install tauri-driver --locked" },
  {
    name: "WebKitWebDriver",
    envVar: "WEBKIT_WEBDRIVER",
    install: "sudo apt install webkit2gtk-driver",
  },
];

export function missingPrerequisiteMessage(p: DesktopPrerequisite): string {
  return `${p.name} not found (looked in $${p.envVar}, PATH, ~/.cargo/bin): install it with \`${p.install}\``;
}

export interface DesktopBuildStamp {
  lane: "frames";
  profile: "release";
  frontendFlags: Record<string, string>;
  commit: string;
  binarySize: number;
  binaryMtimeMs: number;
}

function isStamp(value: unknown): value is DesktopBuildStamp {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  const flags = v.frontendFlags;
  return (
    typeof v.lane === "string" &&
    typeof v.profile === "string" &&
    typeof v.commit === "string" &&
    typeof v.binarySize === "number" &&
    typeof v.binaryMtimeMs === "number" &&
    typeof flags === "object" &&
    flags !== null &&
    Object.values(flags).every((flag) => typeof flag === "string")
  );
}

function sameFlags(a: Record<string, string>, b: Record<string, string>): boolean {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => a[key] === b[key]);
}

export function stampMismatch(stamp: unknown, expected: DesktopBuildStamp): string | null {
  if (!isStamp(stamp)) return "no stamp";
  if (stamp.lane !== expected.lane) return "built by another lane";
  if (stamp.profile !== expected.profile) {
    return `built with the ${stamp.profile} profile, expected ${expected.profile}`;
  }
  if (stamp.commit !== expected.commit) {
    return `built at commit ${stamp.commit}, now ${expected.commit}`;
  }
  if (!sameFlags(stamp.frontendFlags, expected.frontendFlags)) return "frontend flags differ";
  if (stamp.binarySize !== expected.binarySize || stamp.binaryMtimeMs !== expected.binaryMtimeMs) {
    return "the binary changed since the frame lane built it (another lane rebuilt it)";
  }
  return null;
}

export function displayServer(env: Record<string, string | undefined>): string {
  if (env.XDG_SESSION_TYPE) return env.XDG_SESSION_TYPE;
  if (env.WAYLAND_DISPLAY) return "wayland";
  if (env.DISPLAY) return "x11";
  return "none";
}

export function desktopBuildDecision(
  reuse: boolean,
  binaryExists: boolean,
  stamp: unknown,
  expected: DesktopBuildStamp
): { build: boolean; reason: string } {
  if (!binaryExists) return { build: true, reason: "no desktop binary" };
  if (!reuse) return { build: true, reason: "no --reuse-build" };
  const mismatch = stampMismatch(stamp, expected);
  if (mismatch !== null) return { build: true, reason: mismatch };
  return { build: false, reason: "reusing" };
}
