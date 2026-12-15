import type { ChildProcess, SpawnOptions } from "node:child_process";

export interface ParsedRunWithEnv {
  env: Record<string, string>;
  command: string;
  args: string[];
}

export interface RunWithEnvParseError {
  error: string;
}

export type ParseRunWithEnvResult = ParsedRunWithEnv | RunWithEnvParseError;

export interface ResolvedCommand {
  file: string;
  args: string[];
}

export type SpawnFunction = (file: string, args: string[], options: SpawnOptions) => ChildProcess;

export interface RunWithEnvOptions {
  spawn?: SpawnFunction;
  execPath?: string;
  rootDir?: string;
  env?: Record<string, string | undefined>;
}

export function parseRunWithEnv(argv: readonly string[]): ParseRunWithEnvResult;
export function resolveCommand(
  command: string,
  rootDir?: string,
  execPath?: string
): ResolvedCommand;
export function runWithEnv(argv: readonly string[], options?: RunWithEnvOptions): Promise<number>;
