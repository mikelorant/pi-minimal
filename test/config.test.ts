import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { loadMinimalConfig } from "../extensions/config.ts";

const defaults = {
  provider: "llama-swap",
  modelId: "local",
  systemPrompt: "You are a concise assistant.",
  thinkingLevel: "off",
  reasoningEffort: "none",
  allowedTools: [] as string[],
};

describe("loadMinimalConfig", () => {
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;
  let tempRoot: string;
  let agentDir: string;
  let projectDir: string;

  const writeUser = (contents: unknown) =>
    writeFileSync(join(agentDir, "minimal.json"), typeof contents === "string" ? contents : JSON.stringify(contents));
  const writeProject = (contents: unknown) => {
    mkdirSync(join(projectDir, ".pi"), { recursive: true });
    writeFileSync(
      join(projectDir, ".pi", "minimal.json"),
      typeof contents === "string" ? contents : JSON.stringify(contents),
    );
  };

  beforeEach(() => {
    tempRoot = mkdtempSync(join(tmpdir(), "pi-minimal-config-"));
    agentDir = join(tempRoot, "agent");
    projectDir = join(tempRoot, "project");
    mkdirSync(agentDir);
    mkdirSync(projectDir);
    process.env.PI_CODING_AGENT_DIR = agentDir;
  });

  afterEach(() => {
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it("returns the package config.json defaults when there are no overrides", () => {
    assert.deepEqual(loadMinimalConfig(), defaults);
    assert.deepEqual(loadMinimalConfig(projectDir), defaults);
  });

  it("applies a partial user override from PI_CODING_AGENT_DIR/minimal.json", () => {
    writeUser({ modelId: "user-model" });
    assert.deepEqual(loadMinimalConfig(), { ...defaults, modelId: "user-model" });
  });

  it("applies a partial project override from <cwd>/.pi/minimal.json", () => {
    writeProject({ systemPrompt: "Project prompt." });
    assert.deepEqual(loadMinimalConfig(projectDir), { ...defaults, systemPrompt: "Project prompt." });
  });

  it("ignores the project override when no cwd is given", () => {
    writeProject({ systemPrompt: "Project prompt." });
    assert.deepEqual(loadMinimalConfig(), defaults);
  });

  it("prefers project over user over package values per field", () => {
    writeUser({ provider: "user-provider", modelId: "user-model" });
    writeProject({ modelId: "project-model", systemPrompt: "Project prompt." });
    assert.deepEqual(loadMinimalConfig(projectDir), {
      provider: "user-provider",
      modelId: "project-model",
      systemPrompt: "Project prompt.",
      thinkingLevel: "off",
      reasoningEffort: "none",
      allowedTools: [],
    });
  });

  it("applies thinkingLevel, reasoningEffort, and allowedTools overrides", () => {
    writeUser({ thinkingLevel: "high", reasoningEffort: "medium", allowedTools: ["read"] });
    assert.deepEqual(loadMinimalConfig(), {
      ...defaults,
      thinkingLevel: "high",
      reasoningEffort: "medium",
      allowedTools: ["read"],
    });
  });

  it("prefers project over user for the new fields and replaces allowedTools", () => {
    writeUser({ thinkingLevel: "low", reasoningEffort: "low", allowedTools: ["read", "grep"] });
    writeProject({ thinkingLevel: "max", allowedTools: ["bash"] });
    assert.deepEqual(loadMinimalConfig(projectDir), {
      ...defaults,
      thinkingLevel: "max",
      reasoningEffort: "low",
      allowedTools: ["bash"],
    });
  });

  it("lets an empty allowedTools override a non-empty list", () => {
    writeUser({ allowedTools: ["read"] });
    writeProject({ allowedTools: [] });
    assert.deepEqual(loadMinimalConfig(projectDir).allowedTools, []);
  });

  it("accepts every Pi thinking level", () => {
    for (const level of ["off", "minimal", "low", "medium", "high", "xhigh", "max"]) {
      writeProject({ thinkingLevel: level });
      assert.equal(loadMinimalConfig(projectDir).thinkingLevel, level);
    }
  });

  for (const value of ["none", "", 123, null, true]) {
    it(`throws when thinkingLevel is ${JSON.stringify(value)}`, () => {
      writeProject({ thinkingLevel: value });
      assert.throws(
        () => loadMinimalConfig(projectDir),
        /Invalid minimal config .*minimal\.json: "thinkingLevel" must be one of off, minimal, low, medium, high, xhigh, max/,
      );
    });
  }

  for (const value of ["read", [""], ["  "], [123], ["read", null], null, {}]) {
    it(`throws when allowedTools is ${JSON.stringify(value)}`, () => {
      writeProject({ allowedTools: value });
      assert.throws(
        () => loadMinimalConfig(projectDir),
        /Invalid minimal config .*minimal\.json: "allowedTools" must be an array of non-empty strings/,
      );
    });
  }

  it("throws a clear error naming the file for malformed JSON", () => {
    writeUser("{ not json");
    assert.throws(() => loadMinimalConfig(), /Invalid minimal config .*minimal\.json/);
  });

  it("throws for a project file that is not a JSON object", () => {
    writeProject("[]");
    assert.throws(() => loadMinimalConfig(projectDir), /expected a JSON object/);
  });

  for (const [label, value] of [
    ["empty string", ""],
    ["whitespace-only string", "   "],
    ["number", 42],
    ["null", null],
  ] as const) {
    for (const field of ["provider", "modelId", "systemPrompt", "reasoningEffort"]) {
      it(`throws when ${field} is a ${label}`, () => {
        writeProject({ [field]: value });
        assert.throws(
          () => loadMinimalConfig(projectDir),
          new RegExp(`"${field}" must be a non-empty string`),
        );
      });
    }
  }
});
