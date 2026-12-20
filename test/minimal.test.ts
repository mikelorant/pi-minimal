import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, beforeEach, describe, it } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import minimal from "../extensions/minimal.ts";

type Handler = (event: any, ctx: any) => unknown;

interface Harness {
  flagRegistrations: { name: string; options: any }[];
  handlers: Map<string, Handler>;
  calls: { method: string; args: unknown[] }[];
  setMinimal(value: boolean): void;
}

const localModel = { provider: "llama-swap", id: "local" };

function createHarness(): { harness: Harness; pi: ExtensionAPI } {
  let minimalFlag = false;
  const harness: Harness = {
    flagRegistrations: [],
    handlers: new Map(),
    calls: [],
    setMinimal(value) {
      minimalFlag = value;
    },
  };

  const pi = {
    registerFlag(name: string, options: unknown) {
      harness.flagRegistrations.push({ name, options });
    },
    getFlag(name: string) {
      return name === "minimal" ? minimalFlag : undefined;
    },
    on(event: string, handler: Handler) {
      harness.handlers.set(event, handler);
    },
    async setModel(model: unknown) {
      harness.calls.push({ method: "setModel", args: [model] });
      return true;
    },
    setThinkingLevel(level: unknown) {
      harness.calls.push({ method: "setThinkingLevel", args: [level] });
    },
    setActiveTools(tools: unknown) {
      harness.calls.push({ method: "setActiveTools", args: [tools] });
    },
  } as unknown as ExtensionAPI;

  minimal(pi);
  return { harness, pi };
}

function createContext(options: { model?: unknown }) {
  const found: [string, string][] = [];
  const ctx = {
    modelRegistry: {
      find(provider: string, id: string) {
        found.push([provider, id]);
        return options.model;
      },
    },
  };
  return { ctx, found };
}

function handler(harness: Harness, event: string): Handler {
  const registered = harness.handlers.get(event);
  assert.ok(registered, `${event} handler registered`);
  return registered;
}

// Isolate tests from any real ~/.pi/agent/minimal.json.
const emptyAgentDir = mkdtempSync(join(tmpdir(), "pi-minimal-agent-"));
const originalAgentDir = process.env.PI_CODING_AGENT_DIR;

before(() => {
  process.env.PI_CODING_AGENT_DIR = emptyAgentDir;
});

after(() => {
  if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
  else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  rmSync(emptyAgentDir, { recursive: true, force: true });
});

describe("minimal extension", () => {
  let harness: Harness;

  beforeEach(() => {
    harness = createHarness().harness;
  });

  it("registers the minimal boolean flag defaulting to false", () => {
    assert.equal(harness.flagRegistrations.length, 1);
    const [registration] = harness.flagRegistrations;
    assert.equal(registration.name, "minimal");
    assert.equal(registration.options.type, "boolean");
    assert.equal(registration.options.default, false);
  });

  describe("when --minimal is false", () => {
    it("session_start is a no-op", async () => {
      const { ctx, found } = createContext({ model: localModel });
      const result = await handler(harness, "session_start")({}, ctx);
      assert.equal(result, undefined);
      assert.deepEqual(found, []);
      assert.deepEqual(harness.calls, []);
    });

    it("before_agent_start is a no-op", async () => {
      const result = await handler(harness, "before_agent_start")({}, {});
      assert.equal(result, undefined);
      assert.deepEqual(harness.calls, []);
    });

    it("before_provider_request is a no-op", () => {
      const payload = { messages: [{ role: "system", content: "x" }], tools: [{}] };
      const result = handler(harness, "before_provider_request")({ payload }, {});
      assert.equal(result, undefined);
      assert.deepEqual(harness.calls, []);
    });
  });

  describe("when --minimal is true", () => {
    beforeEach(() => {
      harness.setMinimal(true);
    });

    describe("session_start", () => {
      it("looks up llama-swap/local", async () => {
        const { ctx, found } = createContext({ model: localModel });
        await handler(harness, "session_start")({}, ctx);
        assert.deepEqual(found, [["llama-swap", "local"]]);
      });

      it("throws when the model is missing", async () => {
        const { ctx } = createContext({ model: undefined });
        await assert.rejects(
          async () => handler(harness, "session_start")({}, ctx),
          /Local model not found/,
        );
        assert.deepEqual(harness.calls, []);
      });

      it("sets model, thinking off, and no tools by default", async () => {
        const { ctx } = createContext({ model: localModel });
        await handler(harness, "session_start")({}, ctx);

        assert.deepEqual(harness.calls, [
          { method: "setModel", args: [localModel] },
          { method: "setThinkingLevel", args: ["off"] },
          { method: "setActiveTools", args: [[]] },
        ]);
      });
    });

    describe("before_agent_start", () => {
      it("sets thinking off, clears tools, and returns the concise system prompt", async () => {
        const result = await handler(harness, "before_agent_start")({}, {});
        assert.deepEqual(result, { systemPrompt: "You are a concise assistant." });
        assert.deepEqual(harness.calls, [
          { method: "setThinkingLevel", args: ["off"] },
          { method: "setActiveTools", args: [[]] },
        ]);
      });
    });

    describe("before_provider_request", () => {
      const run = (payload: Record<string, unknown>) =>
        handler(harness, "before_provider_request")({ payload }, {}) as Record<string, any>;

      it("disables reasoning and removes tool-related fields", () => {
        const payload = {
          model: "local",
          reasoning_effort: "high",
          tools: [{ type: "function" }],
          tool_choice: "auto",
          parallel_tool_calls: true,
          functions: [{}],
          function_call: "auto",
          messages: [],
        };
        const result = run(payload);

        assert.equal(result.reasoning_effort, "none");
        assert.equal(result.model, "local");
        for (const key of ["tools", "tool_choice", "parallel_tool_calls", "functions", "function_call"]) {
          assert.equal(key in result, false, `${key} removed`);
        }
        assert.equal("tools" in payload, true, "original payload is not mutated");
      });

      it("replaces system and developer messages with a single system message", () => {
        const result = run({
          messages: [
            { role: "system", content: "old system" },
            { role: "user", content: "hi" },
            { role: "developer", content: "old developer" },
            { role: "assistant", content: "hello" },
            { role: "user", content: "again" },
          ],
        });

        assert.deepEqual(result.messages, [
          { role: "system", content: "You are a concise assistant." },
          { role: "user", content: "hi" },
          { role: "assistant", content: "hello" },
          { role: "user", content: "again" },
        ]);
      });

      it("leaves payloads without a messages array without messages", () => {
        const result = run({ input: "text" });
        assert.equal(result.reasoning_effort, "none");
        assert.equal("messages" in result, false);
        assert.equal(result.input, "text");
      });
    });
  });
});

describe("minimal extension with config overrides", () => {
  let tempRoot: string;
  let agentDir: string;
  let projectDir: string;
  let harness: Harness;

  const writeUserConfig = (config: unknown) =>
    writeFileSync(join(agentDir, "minimal.json"), JSON.stringify(config));
  const writeProjectConfig = (config: unknown) => {
    mkdirSync(join(projectDir, ".pi"), { recursive: true });
    writeFileSync(join(projectDir, ".pi", "minimal.json"), JSON.stringify(config));
  };

  beforeEach(() => {
    tempRoot = mkdtempSync(join(tmpdir(), "pi-minimal-override-"));
    agentDir = join(tempRoot, "agent");
    projectDir = join(tempRoot, "project");
    mkdirSync(agentDir);
    mkdirSync(projectDir);
    process.env.PI_CODING_AGENT_DIR = agentDir;
    harness = createHarness().harness;
    harness.setMinimal(true);
  });

  afterEach(() => {
    process.env.PI_CODING_AGENT_DIR = emptyAgentDir;
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it("session_start uses the overridden provider and modelId in lookup", async () => {
    writeUserConfig({ provider: "user-provider", modelId: "user-model" });
    writeProjectConfig({ modelId: "project-model" });
    const overriddenModel = { provider: "user-provider", id: "project-model" };
    const { ctx, found } = createContext({ model: overriddenModel });
    (ctx as any).cwd = projectDir;

    await handler(harness, "session_start")({}, ctx);

    assert.deepEqual(found, [["user-provider", "project-model"]]);
    assert.deepEqual(harness.calls[0], { method: "setModel", args: [overriddenModel] });
  });

  it("before_agent_start and before_provider_request use the overridden systemPrompt", async () => {
    writeProjectConfig({ systemPrompt: "Project prompt." });
    const { ctx } = createContext({ model: localModel });
    (ctx as any).cwd = projectDir;
    await handler(harness, "session_start")({}, ctx);

    const agentResult = await handler(harness, "before_agent_start")({}, ctx);
    assert.deepEqual(agentResult, { systemPrompt: "Project prompt." });

    const payload = { messages: [{ role: "user", content: "hi" }] };
    const result = handler(harness, "before_provider_request")({ payload }, ctx) as Record<string, any>;
    assert.deepEqual(result.messages[0], { role: "system", content: "Project prompt." });
  });

  it("hooks load the config from ctx.cwd when session_start has not run", async () => {
    writeProjectConfig({ systemPrompt: "Lazy prompt." });
    const agentResult = await handler(harness, "before_agent_start")({}, { cwd: projectDir });
    assert.deepEqual(agentResult, { systemPrompt: "Lazy prompt." });
  });

  it("hooks fall back to the user and package config without a ctx.cwd", async () => {
    writeUserConfig({ systemPrompt: "User prompt." });
    const agentResult = await handler(harness, "before_agent_start")({}, {});
    assert.deepEqual(agentResult, { systemPrompt: "User prompt." });
  });
});

describe("minimal extension with thinking and tool overrides", () => {
  let tempRoot: string;
  let agentDir: string;
  let projectDir: string;
  let harness: Harness;

  const writeProjectConfig = (config: unknown) => {
    mkdirSync(join(projectDir, ".pi"), { recursive: true });
    writeFileSync(join(projectDir, ".pi", "minimal.json"), JSON.stringify(config));
  };
  const runRequest = (payload: Record<string, unknown>) =>
    handler(harness, "before_provider_request")({ payload }, { cwd: projectDir }) as Record<string, any>;

  beforeEach(() => {
    tempRoot = mkdtempSync(join(tmpdir(), "pi-minimal-tools-"));
    agentDir = join(tempRoot, "agent");
    projectDir = join(tempRoot, "project");
    mkdirSync(agentDir);
    mkdirSync(projectDir);
    process.env.PI_CODING_AGENT_DIR = agentDir;
    harness = createHarness().harness;
    harness.setMinimal(true);
  });

  afterEach(() => {
    process.env.PI_CODING_AGENT_DIR = emptyAgentDir;
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it("session_start applies the configured thinkingLevel and allowedTools", async () => {
    writeProjectConfig({ thinkingLevel: "high", allowedTools: ["read", "grep"] });
    const { ctx } = createContext({ model: localModel });
    (ctx as any).cwd = projectDir;

    await handler(harness, "session_start")({}, ctx);

    assert.deepEqual(harness.calls, [
      { method: "setModel", args: [localModel] },
      { method: "setThinkingLevel", args: ["high"] },
      { method: "setActiveTools", args: [["read", "grep"]] },
    ]);
  });

  it("before_agent_start applies the configured thinkingLevel and allowedTools", async () => {
    writeProjectConfig({ thinkingLevel: "medium", allowedTools: ["read", "grep"] });

    await handler(harness, "before_agent_start")({}, { cwd: projectDir });

    assert.deepEqual(harness.calls, [
      { method: "setThinkingLevel", args: ["medium"] },
      { method: "setActiveTools", args: [["read", "grep"]] },
    ]);
  });

  it("before_provider_request uses the configured reasoningEffort", () => {
    writeProjectConfig({ reasoningEffort: "high" });
    assert.equal(runRequest({ reasoning_effort: "none" }).reasoning_effort, "high");
  });

  it("strips all tool fields when allowedTools is empty", () => {
    writeProjectConfig({ allowedTools: [] });
    const result = runRequest({
      tools: [{ type: "function", function: { name: "read" } }],
      tool_choice: "auto",
      parallel_tool_calls: true,
      functions: [{}],
      function_call: "auto",
    });
    for (const key of ["tools", "tool_choice", "parallel_tool_calls", "functions", "function_call"]) {
      assert.equal(key in result, false, `${key} removed`);
    }
  });

  it("keeps tool fields and filters tools to allowedTools when non-empty", () => {
    writeProjectConfig({ allowedTools: ["read", "grep"] });
    const tools = [
      { type: "function", function: { name: "read" } },
      { type: "function", function: { name: "bash" } },
      { type: "function", function: { name: "grep" } },
      { name: "read" },
      { name: "write" },
    ];
    const payload = { tools, tool_choice: "auto", parallel_tool_calls: true };

    const result = runRequest(payload);

    assert.deepEqual(result.tools, [tools[0], tools[2], tools[3]]);
    assert.equal(result.tool_choice, "auto");
    assert.equal(result.parallel_tool_calls, true);
    assert.equal(payload.tools.length, 5, "original tools are not mutated");
  });

  it("does not add tools when allowedTools is non-empty and the payload has none", () => {
    writeProjectConfig({ allowedTools: ["read"] });
    assert.equal("tools" in runRequest({ messages: [] }), false);
  });
});
