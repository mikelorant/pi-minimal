import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import {
  loadMinimalConfig,
  type MinimalConfig,
  type MinimalThinkingLevel,
} from "./config.ts";

type Mode = "bare" | "minimal";

// OpenAI-compatible servers expect "none" where Pi uses "off".
const toReasoningEffort = (thinking: MinimalThinkingLevel) =>
  thinking === "off" ? "none" : thinking;

const DEFAULT_BUILTIN_TOOLS = ["read", "bash", "edit", "write"] as const;

// Extensions such as pi-cursor-sdk re-register these tools, which replaces
// their sourceInfo.source "builtin" with the extension's source.
const BUILTIN_TOOL_NAMES = new Set<string>([
  "read",
  "bash",
  "powershell",
  "edit",
  "write",
  "grep",
  "find",
  "ls",
]);

export default function (pi: ExtensionAPI) {
  let config: MinimalConfig | undefined;

  // Falls back to loading when a hook runs before session_start.
  const currentConfig = (ctx?: { cwd?: string }) =>
    (config ??= loadMinimalConfig(ctx?.cwd));

  pi.registerFlag("bare", {
    description: "Bare local inference mode (no tools, minimal prompt)",
    type: "boolean",
    default: false,
  });

  pi.registerFlag("minimal", {
    description:
      "Minimal local inference mode (Pi system prompt and built-in tools only)",
    type: "boolean",
    default: false,
  });

  // --bare takes precedence when both flags are passed.
  const getMode = (): Mode | undefined => {
    if (pi.getFlag("bare")) return "bare";
    if (pi.getFlag("minimal")) return "minimal";
    return undefined;
  };

  // Keeps Pi's currently active built-in tools so tools that are off by
  // default (for example grep, find, ls) stay off.
  const getBuiltinToolNames = (): string[] => {
    const builtinNames = new Set(
      (pi.getAllTools?.() ?? [])
        .filter(
          (tool) =>
            tool.sourceInfo?.source === "builtin" ||
            BUILTIN_TOOL_NAMES.has(tool.name),
        )
        .map((tool) => tool.name),
    );

    if (typeof pi.getActiveTools !== "function") return Array.from(builtinNames);

    const activeBuiltins = pi
      .getActiveTools()
      .filter((name) => builtinNames.has(name));
    if (activeBuiltins.length > 0) return activeBuiltins;

    // Another extension may have cleared the active tools before --minimal
    // ran, so fall back to Pi's default coding tools.
    return DEFAULT_BUILTIN_TOOLS.filter((name) => builtinNames.has(name));
  };

  const getTargetTools = (mode: Mode, cfg: MinimalConfig): string[] =>
    mode === "bare" ? cfg.allowedTools : getBuiltinToolNames();

  pi.on("session_start", async (_, ctx) => {
    const mode = getMode();
    if (!mode) return;

    config = loadMinimalConfig(ctx.cwd);
    const { provider, modelId } = config;
    const model = ctx.modelRegistry.find(provider, modelId);

    if (!model) throw new Error("Local model not found");

    await pi.setModel(model);
    pi.setThinkingLevel(config.thinking);
    pi.setActiveTools(getTargetTools(mode, config));
  });

  pi.on("before_agent_start", async (event, ctx) => {
    const mode = getMode();
    if (!mode) return;

    const cfg = currentConfig(ctx);

    // The thinking level is applied once at session_start so changes the
    // user makes mid-session are preserved.
    pi.setActiveTools(getTargetTools(mode, cfg));

    // --minimal keeps Pi's default system prompt but strips everything
    // extensions, context files, and skills add to it.
    if (mode === "minimal") {
      const options = event.systemPromptOptions;
      if (options) {
        const targetSet = new Set(getTargetTools(mode, cfg));
        const keepTargetKeys = <T>(record: Record<string, T> | undefined) =>
          record &&
          Object.fromEntries(
            Object.entries(record).filter(([name]) => targetSet.has(name)),
          );

        options.selectedTools = Array.from(targetSet);
        options.hiddenTools = [];
        options.contextFiles = [];
        options.skills = [];
        options.sections = {};
        options.promptGuidelines = [];
        options.appendSystemPrompt = "";
        if (options.toolSnippets) {
          options.toolSnippets = keepTargetKeys(options.toolSnippets);
        }
        if (options.toolGuidelines) {
          options.toolGuidelines = keepTargetKeys(options.toolGuidelines);
        }
      }
      return undefined;
    }

    return { systemPrompt: cfg.systemPrompt };
  });

  pi.on("before_provider_request", (event, ctx) => {
    const mode = getMode();
    if (!mode) return;

    const cfg = currentConfig(ctx);
    const targetTools = getTargetTools(mode, cfg);

    const payload = { ...(event.payload as Record<string, any>) };

    // Apply the configured reasoning effort only while the thinking level is
    // still the configured one; otherwise keep Pi's reasoning effort.
    if (
      typeof pi.getThinkingLevel !== "function" ||
      pi.getThinkingLevel() === cfg.thinking
    ) {
      payload.reasoning_effort = toReasoningEffort(cfg.thinking);
    }

    const stripToolFields = () => {
      delete payload.tools;
      delete payload.tool_choice;
      delete payload.parallel_tool_calls;
      delete payload.functions;
      delete payload.function_call;
    };

    if (targetTools.length === 0) {
      // Remove all tool definitions.
      stripToolFields();
    } else if (Array.isArray(payload.tools)) {
      // Keep only the target tool definitions.
      payload.tools = payload.tools.filter((tool) =>
        targetTools.includes(tool?.function?.name ?? tool?.name),
      );
      if (payload.tools.length === 0) stripToolFields();
    }

    // Replace system and developer instructions (--bare only).
    if (mode === "bare" && Array.isArray(payload.messages)) {
      payload.messages = [
        {
          role: "system",
          content: cfg.systemPrompt,
        },
        ...payload.messages.filter(
          (message) =>
            message.role !== "system" &&
            message.role !== "developer"
        ),
      ];
    }

    return payload;
  });
}
