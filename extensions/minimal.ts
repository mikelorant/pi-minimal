import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  const provider = "llama-swap";
  const modelId = "local";
  const systemPrompt = "You are a concise assistant.";

  pi.registerFlag("minimal", {
    description: "Minimal local inference mode",
    type: "boolean",
    default: false,
  });

  pi.on("session_start", async (_, ctx) => {
    if (!pi.getFlag("minimal")) return;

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

  pi.on("before_agent_start", async () => {
    if (!pi.getFlag("minimal")) return;

    pi.setThinkingLevel("off");
    pi.setActiveTools([]);

    return { systemPrompt };
  });

  pi.on("before_provider_request", (event) => {
    if (!pi.getFlag("minimal")) return;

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
