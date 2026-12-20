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
    const { provider, modelId } = config;
    const model = ctx.modelRegistry.find(provider, modelId);

    if (!model) throw new Error("Local model not found");

    await pi.setModel(model);
    pi.setThinkingLevel("off");
    pi.setActiveTools([]);

    // Replace the default header.
    if (ctx.hasUI) {
      ctx.ui.setHeader((_tui, theme) => ({
        render(_width: number): string[] {
          return [
            theme.fg("accent", "π minimal") +
              theme.fg("dim", ` · ${provider}/${modelId} · thinking off`),
            "",
          ];
        },
        invalidate() {},
      }));
    }
  });

  pi.on("before_agent_start", async (_, ctx) => {
    if (!pi.getFlag("minimal")) return;

    const { systemPrompt } = currentConfig(ctx);

    pi.setThinkingLevel("off");
    pi.setActiveTools([]);

    return { systemPrompt };
  });

  pi.on("before_provider_request", (event, ctx) => {
    if (!pi.getFlag("minimal")) return;

    const { systemPrompt } = currentConfig(ctx);

    const payload = { ...(event.payload as Record<string, any>) };

    // Disable reasoning.
    payload.reasoning_effort = "none";

    // Remove all tool definitions.
    delete payload.tools;
    delete payload.tool_choice;
    delete payload.parallel_tool_calls;
    delete payload.functions;
    delete payload.function_call;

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
