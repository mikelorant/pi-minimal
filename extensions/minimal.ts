import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { loadMinimalConfig, type MinimalConfig } from "./config.ts";

export default function (pi: ExtensionAPI) {
  let config: MinimalConfig | undefined;

  // Falls back to loading when a hook runs before session_start.
  const currentConfig = (ctx?: { cwd?: string }) =>
    (config ??= loadMinimalConfig(ctx?.cwd));

  pi.registerFlag("minimal", {
    description: "Minimal local inference mode",
    type: "boolean",
    default: false,
  });

  pi.on("session_start", async (_, ctx) => {
    if (!pi.getFlag("minimal")) return;

    config = loadMinimalConfig(ctx.cwd);
    const { provider, modelId, thinkingLevel, allowedTools } = config;
    const model = ctx.modelRegistry.find(provider, modelId);

    if (!model) throw new Error("Local model not found");

    await pi.setModel(model);
    pi.setThinkingLevel(thinkingLevel);
    pi.setActiveTools(allowedTools);
  });

  pi.on("before_agent_start", async (_, ctx) => {
    if (!pi.getFlag("minimal")) return;

    const { systemPrompt, thinkingLevel, allowedTools } = currentConfig(ctx);

    pi.setThinkingLevel(thinkingLevel);
    pi.setActiveTools(allowedTools);

    return { systemPrompt };
  });

  pi.on("before_provider_request", (event, ctx) => {
    if (!pi.getFlag("minimal")) return;

    const { systemPrompt, reasoningEffort, allowedTools } = currentConfig(ctx);

    const payload = { ...(event.payload as Record<string, any>) };

    // Set the configured reasoning effort.
    payload.reasoning_effort = reasoningEffort;

    if (allowedTools.length === 0) {
      // Remove all tool definitions.
      delete payload.tools;
      delete payload.tool_choice;
      delete payload.parallel_tool_calls;
      delete payload.functions;
      delete payload.function_call;
    } else if (Array.isArray(payload.tools)) {
      // Keep only the allowed tool definitions.
      payload.tools = payload.tools.filter((tool) =>
        allowedTools.includes(tool?.function?.name ?? tool?.name),
      );
    }

    // Replace system and developer instructions.
    if (Array.isArray(payload.messages)) {
      payload.messages = [
        {
          role: "system",
          content: systemPrompt,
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
