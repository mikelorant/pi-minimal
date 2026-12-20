import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export interface MinimalConfig {
  provider: string;
  modelId: string;
  systemPrompt: string;
}

const configKeys = ["provider", "modelId", "systemPrompt"] as const;

const packageConfigPath = fileURLToPath(new URL("../config.json", import.meta.url));

function readConfigFile(path: string): Partial<MinimalConfig> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid minimal config ${path}: ${reason}`);
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`Invalid minimal config ${path}: expected a JSON object`);
  }

  const record = parsed as Record<string, unknown>;
  const config: Partial<MinimalConfig> = {};
  for (const key of configKeys) {
    const value = record[key];
    if (value === undefined) continue;
    if (typeof value !== "string" || value.trim() === "") {
      throw new Error(`Invalid minimal config ${path}: "${key}" must be a non-empty string`);
    }
    config[key] = value;
  }
  return config;
}

/**
 * Loads the minimal config. Precedence (highest first):
 * `<cwd>/.pi/minimal.json`, `<agentDir>/minimal.json`, `<packageRoot>/config.json`.
 */
export function loadMinimalConfig(cwd?: string): MinimalConfig {
  const agentDir = process.env.PI_CODING_AGENT_DIR || join(homedir(), ".pi", "agent");
  const overridePaths = [join(agentDir, "minimal.json")];
  if (cwd) overridePaths.push(join(cwd, ".pi", "minimal.json"));

  const merged: Partial<MinimalConfig> = readConfigFile(packageConfigPath);
  for (const path of overridePaths) {
    if (existsSync(path)) Object.assign(merged, readConfigFile(path));
  }

  for (const key of configKeys) {
    if (merged[key] === undefined) {
      throw new Error(`Invalid minimal config: "${key}" must be a non-empty string`);
    }
  }
  return merged as MinimalConfig;
}
