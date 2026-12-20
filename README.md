# pi-minimal

A [Pi](https://github.com/earendil-works/pi) package that adds `--bare`
and `--minimal` flags for lightweight local inference.

## Install

```sh
pi install git:github.com/mikelorant/pi-minimal
```

Or load it for a single run:

```sh
pi -e git:github.com/mikelorant/pi-minimal
```

A local checkout also works: use its path in place of the git URL.

Then run `pi --bare` or `pi --minimal`.

## Modes

- `--bare`: just the model. Your own short system prompt, no tools by
  default.
- `--minimal`: Pi's own clean default prompt and built-in tools. Nothing
  from extensions, `AGENTS.md`, or skills.
- Both flags: `--bare` wins.
- Neither flag: the extension does nothing.

| | `--bare` | `--minimal` |
| --- | --- | --- |
| **System prompt** | Replaced with the configured `systemPrompt` | Pi's default prompt, rebuilt from only the active built-in tools |
| **`AGENTS.md`, skills, extension prompt injections** | Dropped (the whole prompt is replaced) | Dropped (context files, skills, extension sections, guidelines, and appended prompts are cleared) |
| **Active tools** | Configured `allowedTools` (none by default) | Pi's currently active built-in tools only |
| **Extension / MCP tools** | Removed from provider requests | Disabled and removed from provider requests |
| **Model** | Configured `provider` / `modelId` (`llama-swap/local`); errors if not registered | Same |
| **Thinking** | `thinkingLevel` applied (`off` by default) | Same |
| **Reasoning effort** | `reasoning_effort` set from `reasoningEffort` (`none` by default) | Same |
| **Config fields used** | `provider`, `modelId`, `systemPrompt`, `thinkingLevel`, `reasoningEffort`, `allowedTools` | `provider`, `modelId`, `thinkingLevel`, `reasoningEffort` |

### `--bare`

- No tools unless listed in `allowedTools`.
- System prompt is the configured one: `You are a concise assistant.` by
  default.
- All other tool definitions are stripped from provider requests.

```sh
pi --bare
```

### `--minimal`

- Keeps Pi's default system prompt, built from the active built-in
  tools (`read`, `bash`, `edit`, `write`, ...).
- Built-in tools that are off by default (`grep`, `find`, `ls`) stay off,
  unless you enabled them with `--tools` or `defaultTools`.
- Extensions such as `context-mode` and `pi-subagents` can no longer
  add conflicting tool instructions to the prompt.
- `allowedTools` and `systemPrompt` are not used.

```sh
pi --minimal
```

## Configuration

Defaults live in [`config.json`](config.json):

```json
{
  "provider": "llama-swap",
  "modelId": "local",
  "systemPrompt": "You are a concise assistant.",
  "thinkingLevel": "off",
  "reasoningEffort": "none",
  "allowedTools": []
}
```

| Field | Default | Valid values | Used by |
| --- | --- | --- | --- |
| `provider` | `llama-swap` | Non-empty string | `--bare`, `--minimal` |
| `modelId` | `local` | Non-empty string | `--bare`, `--minimal` |
| `systemPrompt` | `You are a concise assistant.` | Non-empty string | `--bare` |
| `thinkingLevel` | `off` | `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max` | `--bare`, `--minimal` |
| `reasoningEffort` | `none` | Non-empty string, sent as the raw `reasoning_effort` value (for example `none`, `minimal`, `low`, `medium`, `high`, `xhigh`) | `--bare`, `--minimal` |
| `allowedTools` | `[]` | Array of non-empty strings; `[]` disables all tools | `--bare` |

Notes:

- `thinkingLevel` goes to Pi's `setThinkingLevel`. `off` disables
  thinking.
- `reasoningEffort` is the wire value, so OpenAI uses `none`, not `off`.
- `allowedTools` goes to Pi's `setActiveTools` and filters the provider
  payload's `tools`. An empty list also removes every tool-related field.

### Overrides

Later files win, field by field:

1. `config.json` in the package (defaults)
2. `~/.pi/agent/minimal.json` (user; honours `PI_CODING_AGENT_DIR`)
3. `<project>/.pi/minimal.json` (project)

`allowedTools` replaces the whole list instead of merging. Invalid JSON
or values make `--bare` and `--minimal` fail with an error naming the
file.

Example `.pi/minimal.json`: keep the default provider and system prompt,
and use a different model and tools.

```json
{
  "modelId": "other",
  "allowedTools": ["read", "grep"]
}
```

## Tests

```sh
npm test
```

Tests use `node:test` and run TypeScript natively, so a recent Node.js is
required.
