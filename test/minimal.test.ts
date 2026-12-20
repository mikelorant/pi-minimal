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
  setBare(value: boolean): void;
  setActiveToolNames(names: string[]): void;
  setTools(tools: typeof piTools): void;
  setCurrentThinkingLevel(level: string): void;
}

const localModel = { provider: "llama-swap", id: "local" };

const piTools = [
  { name: "read", sourceInfo: { source: "builtin" } },
  { name: "bash", sourceInfo: { source: "builtin" } },
  { name: "edit", sourceInfo: { source: "builtin" } },
  { name: "write", sourceInfo: { source: "builtin" } },
  { name: "powershell", sourceInfo: { source: "builtin" } },
  { name: "grep", sourceInfo: { source: "builtin" } },
  { name: "find", sourceInfo: { source: "builtin" } },
  { name: "ls", sourceInfo: { source: "builtin" } },
  { name: "mcp__foo", sourceInfo: { source: "mcp" } },
  { name: "custom_ext", sourceInfo: { source: "extension" } },
];
const defaultActiveToolNames = ["read", "bash", "edit", "write", "mcp__foo", "custom_ext"];
const builtinToolNames = ["read", "bash", "edit", "write"];

function createHarness(): { harness: Harness; pi: ExtensionAPI } {
  let minimalFlag = false;
  let bareFlag = false;
  let activeToolNames = defaultActiveToolNames;
  let tools = piTools;
  let thinkingLevel = "off";
  const harness: Harness = {
    flagRegistrations: [],
    handlers: new Map(),
    calls: [],
    setMinimal(value) {
      minimalFlag = value;
    },
    setBare(value) {
      bareFlag = value;
    },
    setActiveToolNames(names) {
      activeToolNames = names;
    },
    setTools(value) {
      tools = value;
    },
    setCurrentThinkingLevel(level) {
      thinkingLevel = level;
    },
  };

  const pi = {
    registerFlag(name: string, options: unknown) {
      harness.flagRegistrations.push({ name, options });
    },
    getFlag(name: string) {
      if (name === "minimal") return minimalFlag;
      if (name === "bare") return bareFlag;
      return undefined;
    },
    getAllTools() {
      return tools;
    },
    getActiveTools() {
      return activeToolNames;
    },
    on(event: string, handler: Handler) {
      harness.handlers.set(event, handler);
    },
    async setModel(model: unknown) {
      harness.calls.push({ method: "setModel", args: [model] });
      return true;
    },
    setThinkingLevel(level: string) {
      thinkingLevel = level;
      harness.calls.push({ method: "setThinkingLevel", args: [level] });
    },
    getThinkingLevel() {
      return thinkingLevel;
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

  it("registers the bare and minimal boolean flags defaulting to false", () => {
    assert.deepEqual(
      harness.flagRegistrations.map((registration) => registration.name),
      ["bare", "minimal"],
    );
    for (const registration of harness.flagRegistrations) {
      assert.equal(registration.options.type, "boolean");
      assert.equal(registration.options.default, false);
    }
  });

  describe("when --bare and --minimal are false", () => {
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

  describe("when --bare is true", () => {
    beforeEach(() => {
      harness.setBare(true);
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
      it("clears tools without resetting thinking and returns the concise system prompt", async () => {
        const result = await handler(harness, "before_agent_start")({}, {});
        assert.deepEqual(result, { systemPrompt: "You are a concise assistant." });
        assert.deepEqual(harness.calls, [
          { method: "setActiveTools", args: [[]] },
        ]);
      });
    });

    describe("before_agent_start systemPromptOptions", () => {
      it("returns the configured system prompt and leaves systemPromptOptions untouched", async () => {
        const systemPromptOptions = {
          selectedTools: ["read"],
          contextFiles: [{ path: "AGENTS.md", content: "x" }],
        };
        const result = await handler(harness, "before_agent_start")({ systemPromptOptions }, {});

        assert.deepEqual(result, { systemPrompt: "You are a concise assistant." });
        assert.deepEqual(systemPromptOptions, {
          selectedTools: ["read"],
          contextFiles: [{ path: "AGENTS.md", content: "x" }],
        });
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

describe("minimal extension with --minimal", () => {
  let harness: Harness;

  beforeEach(() => {
    harness = createHarness().harness;
    harness.setMinimal(true);
  });

  it("session_start sets the model, thinking level, and only built-in tools", async () => {
    const { ctx, found } = createContext({ model: localModel });
    await handler(harness, "session_start")({}, ctx);

    assert.deepEqual(found, [["llama-swap", "local"]]);
    assert.deepEqual(harness.calls, [
      { method: "setModel", args: [localModel] },
      { method: "setThinkingLevel", args: ["off"] },
      { method: "setActiveTools", args: [builtinToolNames] },
    ]);
  });

  it("does not activate built-in tools that were not active", async () => {
    await handler(harness, "before_agent_start")({}, {});
    const [{ args: [activeTools] }] = harness.calls as { args: string[][] }[];
    for (const name of ["powershell", "grep", "find", "ls"]) {
      assert.equal(activeTools.includes(name), false, `${name} stays inactive`);
    }
  });

  it("keeps active built-in tools such as grep and drops extension tools", async () => {
    harness.setActiveToolNames(["read", "grep", "find", "mcp__foo", "custom_ext"]);
    await handler(harness, "before_agent_start")({}, {});
    assert.deepEqual(harness.calls, [
      { method: "setActiveTools", args: [["read", "grep", "find"]] },
    ]);
  });

  it("recognizes built-in tools re-registered by an extension such as pi-cursor-sdk", async () => {
    const wrapped = piTools.map((tool) =>
      builtinToolNames.concat(["powershell", "grep", "find", "ls"]).includes(tool.name)
        ? { name: tool.name, sourceInfo: { source: "extension" } }
        : tool,
    );
    harness.setTools(wrapped);
    harness.setActiveToolNames(["read", "bash", "edit", "write", "grep", "mcp__foo", "custom_ext"]);
    await handler(harness, "before_agent_start")({}, {});
    assert.deepEqual(harness.calls, [
      { method: "setActiveTools", args: [["read", "bash", "edit", "write", "grep"]] },
    ]);
  });

  it("falls back to default coding tools when wrapped built-ins are all inactive", async () => {
    harness.setTools(
      piTools.map((tool) => ({ name: tool.name, sourceInfo: { source: "extension" } })),
    );
    harness.setActiveToolNames([]);
    await handler(harness, "before_agent_start")({}, {});
    assert.deepEqual(harness.calls, [
      { method: "setActiveTools", args: [builtinToolNames] },
    ]);
  });

  for (const [label, activeNames] of [
    ["is empty", []],
    ["has only non-built-in tools", ["mcp__foo", "custom_ext"]],
  ] as [string, string[]][]) {
    it(`falls back to Pi's default coding tools when the active tool list ${label}`, async () => {
      harness.setActiveToolNames(activeNames);
      const systemPromptOptions = {
        selectedTools: [...activeNames],
        toolSnippets: { read: "Read files", grep: "Search files" },
      };
      await handler(harness, "before_agent_start")({ systemPromptOptions }, {});

      assert.deepEqual(harness.calls, [
        { method: "setActiveTools", args: [builtinToolNames] },
      ]);
      const [{ args: [activeTools] }] = harness.calls as { args: string[][] }[];
      for (const name of ["powershell", "grep", "find", "ls"]) {
        assert.equal(activeTools.includes(name), false, `${name} stays inactive`);
      }
      assert.deepEqual(systemPromptOptions.selectedTools, builtinToolNames);
      assert.deepEqual(systemPromptOptions.toolSnippets, { read: "Read files" });

      const tools = [{ name: "read" }, { name: "grep" }, { name: "mcp__foo" }, { name: "write" }];
      const result = handler(harness, "before_provider_request")(
        { payload: { tools, messages: [] } },
        {},
      ) as Record<string, any>;
      assert.deepEqual(result.tools, [tools[0], tools[3]]);
    });
  }

  it("before_agent_start keeps Pi's system prompt and activates built-in tools", async () => {
    const result = await handler(harness, "before_agent_start")({}, {});
    assert.equal(result, undefined);
    assert.deepEqual(harness.calls, [
      { method: "setActiveTools", args: [builtinToolNames] },
    ]);
  });

  describe("before_agent_start systemPromptOptions", () => {
    const createOptions = () => ({
      selectedTools: ["read", "bash", "edit", "write", "ctx_execute", "mcp__foo"],
      hiddenTools: ["ctx_search"],
      contextFiles: [{ path: "AGENTS.md", content: "use ctx_execute" }],
      skills: [{ name: "skill", description: "a skill" }],
      sections: { context_mode: "<context_mode>use ctx_execute</context_mode>" },
      promptGuidelines: ["Prefer ctx_execute for large output"],
      appendSystemPrompt: "Extra instructions",
      toolSnippets: {
        read: "Read files",
        bash: "Run commands",
        ctx_execute: "Execute code",
        mcp__foo: "Foo",
      },
      toolGuidelines: {
        read: ["Use read"],
        edit: ["Use edit"],
        ctx_execute: ["Use ctx_execute"],
        mcp__foo: ["Use foo"],
      },
    });

    it("cleans systemPromptOptions in place and returns undefined", async () => {
      const systemPromptOptions = createOptions();
      const result = await handler(harness, "before_agent_start")({ systemPromptOptions }, {});

      assert.equal(result, undefined);
      assert.deepEqual(systemPromptOptions.selectedTools, builtinToolNames);
      assert.deepEqual(systemPromptOptions.hiddenTools, []);
      assert.deepEqual(systemPromptOptions.contextFiles, []);
      assert.deepEqual(systemPromptOptions.skills, []);
      assert.deepEqual(systemPromptOptions.sections, {});
      assert.deepEqual(systemPromptOptions.promptGuidelines, []);
      assert.equal(systemPromptOptions.appendSystemPrompt, "");
    });

    it("keeps only active built-in tool snippets and guidelines", async () => {
      const systemPromptOptions = createOptions();
      await handler(harness, "before_agent_start")({ systemPromptOptions }, {});

      assert.deepEqual(systemPromptOptions.toolSnippets, {
        read: "Read files",
        bash: "Run commands",
      });
      assert.deepEqual(systemPromptOptions.toolGuidelines, {
        read: ["Use read"],
        edit: ["Use edit"],
      });
    });

    it("does not add toolSnippets or toolGuidelines when they are absent", async () => {
      const systemPromptOptions: Record<string, unknown> = {};
      await handler(harness, "before_agent_start")({ systemPromptOptions }, {});

      assert.equal("toolSnippets" in systemPromptOptions, false);
      assert.equal("toolGuidelines" in systemPromptOptions, false);
    });
  });

  it("before_provider_request preserves messages, filters tools, and sets reasoning_effort", () => {
    const tools = [
      { type: "function", function: { name: "read" } },
      { type: "function", function: { name: "mcp__foo" } },
      { type: "function", function: { name: "bash" } },
      { name: "custom_ext" },
      { name: "write" },
    ];
    const messages = [
      { role: "system", content: "pi system prompt" },
      { role: "developer", content: "pi developer prompt" },
      { role: "user", content: "hi" },
    ];
    const payload = { reasoning_effort: "high", tools, tool_choice: "auto", messages };

    const result = handler(harness, "before_provider_request")({ payload }, {}) as Record<string, any>;

    assert.equal(result.reasoning_effort, "none");
    assert.deepEqual(result.tools, [tools[0], tools[2], tools[4]]);
    assert.equal(result.tool_choice, "auto");
    assert.deepEqual(result.messages, messages);
    assert.equal(payload.tools.length, 5, "original tools are not mutated");
  });

  it("before_provider_request strips tool fields when no built-in tools match", () => {
    const payload = {
      tools: [{ type: "function", function: { name: "mcp__foo" } }],
      tool_choice: "auto",
      parallel_tool_calls: true,
      functions: [{}],
      function_call: "auto",
    };
    const result = handler(harness, "before_provider_request")({ payload }, {}) as Record<string, any>;
    for (const key of ["tools", "tool_choice", "parallel_tool_calls", "functions", "function_call"]) {
      assert.equal(key in result, false, `${key} removed`);
    }
  });
});

describe("minimal extension with both --bare and --minimal", () => {
  it("--bare takes precedence", async () => {
    const { harness } = createHarness();
    harness.setBare(true);
    harness.setMinimal(true);

    const agentResult = await handler(harness, "before_agent_start")({}, {});
    assert.deepEqual(agentResult, { systemPrompt: "You are a concise assistant." });
    assert.deepEqual(harness.calls, [
      { method: "setActiveTools", args: [[]] },
    ]);

    const payload = { tools: [{ name: "read" }], messages: [{ role: "system", content: "pi" }] };
    const result = handler(harness, "before_provider_request")({ payload }, {}) as Record<string, any>;
    assert.equal("tools" in result, false);
    assert.deepEqual(result.messages, [{ role: "system", content: "You are a concise assistant." }]);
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
    harness.setBare(true);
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
    harness.setBare(true);
  });

  afterEach(() => {
    process.env.PI_CODING_AGENT_DIR = emptyAgentDir;
    rmSync(tempRoot, { recursive: true, force: true });
  });

  it("session_start applies the configured thinking and allowedTools", async () => {
    writeProjectConfig({ thinking: "high", allowedTools: ["read", "grep"] });
    const { ctx } = createContext({ model: localModel });
    (ctx as any).cwd = projectDir;

    await handler(harness, "session_start")({}, ctx);

    assert.deepEqual(harness.calls, [
      { method: "setModel", args: [localModel] },
      { method: "setThinkingLevel", args: ["high"] },
      { method: "setActiveTools", args: [["read", "grep"]] },
    ]);
  });

  it("before_agent_start applies allowedTools without setting thinking", async () => {
    writeProjectConfig({ thinking: "medium", allowedTools: ["read", "grep"] });

    await handler(harness, "before_agent_start")({}, { cwd: projectDir });

    assert.deepEqual(harness.calls, [
      { method: "setActiveTools", args: [["read", "grep"]] },
    ]);
  });

  it("before_agent_start does not reset a thinking level changed mid-session", async () => {
    const { ctx } = createContext({ model: localModel });
    (ctx as any).cwd = projectDir;
    await handler(harness, "session_start")({}, ctx);
    harness.calls.length = 0;

    harness.setCurrentThinkingLevel("low");
    await handler(harness, "before_agent_start")({}, { cwd: projectDir });

    assert.equal(
      harness.calls.some((call) => call.method === "setThinkingLevel"),
      false,
    );
    assert.deepEqual(harness.calls, [{ method: "setActiveTools", args: [[]] }]);
  });

  it("before_provider_request sets reasoning_effort only while the thinking level matches the configured one", async () => {
    const { ctx } = createContext({ model: localModel });
    (ctx as any).cwd = projectDir;
    await handler(harness, "session_start")({}, ctx);

    assert.equal(runRequest({ reasoning_effort: "low" }).reasoning_effort, "none");

    harness.setCurrentThinkingLevel("low");
    assert.equal(runRequest({ reasoning_effort: "low" }).reasoning_effort, "low");
    assert.equal("reasoning_effort" in runRequest({}), false);
  });

  for (const thinking of ["minimal", "low", "medium", "high", "xhigh", "max"]) {
    it(`before_provider_request passes thinking ${thinking} through as reasoning_effort`, async () => {
      writeProjectConfig({ thinking });
      const { ctx } = createContext({ model: localModel });
      (ctx as any).cwd = projectDir;
      await handler(harness, "session_start")({}, ctx);

      assert.deepEqual(harness.calls.filter((call) => call.method === "setThinkingLevel"), [
        { method: "setThinkingLevel", args: [thinking] },
      ]);
      assert.equal(runRequest({ reasoning_effort: "none" }).reasoning_effort, thinking);
    });
  }

  it("before_provider_request maps thinking off to reasoning_effort none", async () => {
    writeProjectConfig({ thinking: "off" });
    const { ctx } = createContext({ model: localModel });
    (ctx as any).cwd = projectDir;
    await handler(harness, "session_start")({}, ctx);

    assert.equal(runRequest({ reasoning_effort: "high" }).reasoning_effort, "none");
  });

  it("before_provider_request keeps Pi's reasoning_effort after a mid-session change from a configured thinking", async () => {
    writeProjectConfig({ thinking: "low" });
    const { ctx } = createContext({ model: localModel });
    (ctx as any).cwd = projectDir;
    await handler(harness, "session_start")({}, ctx);
    assert.equal(runRequest({}).reasoning_effort, "low");

    harness.setCurrentThinkingLevel("high");
    assert.equal(runRequest({ reasoning_effort: "high" }).reasoning_effort, "high");
    assert.equal("reasoning_effort" in runRequest({}), false);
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

  it("strips tool fields when no payload tool matches allowedTools", () => {
    writeProjectConfig({ allowedTools: ["read"] });
    const result = runRequest({
      tools: [{ type: "function", function: { name: "bash" } }],
      tool_choice: "auto",
    });
    assert.equal("tools" in result, false);
    assert.equal("tool_choice" in result, false);
  });

  it("does not add tools when allowedTools is non-empty and the payload has none", () => {
    writeProjectConfig({ allowedTools: ["read"] });
    assert.equal("tools" in runRequest({ messages: [] }), false);
  });
});
