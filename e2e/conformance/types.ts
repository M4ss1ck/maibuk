import type { ConformancePlatformName } from "@/test/support/plugin-conformance/report";

export type ConformanceEngineName = ConformancePlatformName;

export interface RunningApp {
  isAlive(): Promise<boolean>;
  stop(): Promise<void>;
}

export interface RunDir {
  dir: string;
  configPath: string;
}
