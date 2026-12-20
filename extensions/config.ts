import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const THINKING_LEVELS = ["off", "minimal", "low", "medium", "high", "xhigh", "max"] as const;

export type MinimalThinkingLevel = (typeof THINKING_LEVELS)[number];

export interface MinimalConfig {
  provider: string;
  modelId: string;
  systemPrompt: string;
  thinkingLevel: MinimalThinkingLevel;
  reasoningEffort: string;
  allowedTools: string[];
}

const stringKeys = ["provider", "modelId", "systemPrompt", "reasoningEffort"] as const;

const configKeys = [...stringKeys, "thinkingLevel", "allowedTools"] as const;

const packageConfigPath = fileURLToPath(new URL("../config.json", import.meta.url));

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isThinkingLevel(value: unknown): value is MinimalThinkingLevel {
  return THINKING_LEVELS.some((level) => level === value);
}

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

  for (const key of stringKeys) {
    const value = record[key];
    if (value === undefined) continue;
    if (!isNonEmptyString(value)) {
      throw new Error(`Invalid minimal config ${path}: "${key}" must be a non-empty string`);
    }
    config[key] = value;
  }

  const thinkingLevel = record.thinkingLevel;
  if (thinkingLevel !== undefined) {
    if (!isThinkingLevel(thinkingLevel)) {
      throw new Error(
        `Invalid minimal config ${path}: "thinkingLevel" must be one of ${THINKING_LEVELS.join(", ")}`,
      );
    }
    config.thinkingLevel = thinkingLevel;
  }

  const allowedTools = record.allowedTools;
  if (allowedTools !== undefined) {
    if (!Array.isArray(allowedTools) || !allowedTools.every(isNonEmptyString)) {
      throw new Error(
        `Invalid minimal config ${path}: "allowedTools" must be an array of non-empty strings`,
      );
    }
    config.allowedTools = [...allowedTools];
  }

  return config;
}

/**
 * Loads the minimal config. Precedence (highest first):
 * `<cwd>/.pi/minimal.json`, `<agentDir>/minimal.json`, `<packageRoot>/config.json`.
 * Fields merge individually; `allowedTools` is replaced as a whole.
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
      throw new Error(`Invalid minimal config: "${key}" is missing`);
    }
  }
  return merged as MinimalConfig;
}
