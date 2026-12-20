# pi-minimal

A [Pi](https://github.com/earendil-works/pi) package that adds `--bare`
and `--minimal` flags for lightweight local inference.

## Modes

| Flag        | System prompt                | Tools                                    |
| ----------- | ---------------------------- | ---------------------------------------- |
| `--bare`    | Configured `systemPrompt`    | Configured `allowedTools` (none default) |
| `--minimal` | Pi's default system prompt   | Pi's active built-in tools only          |

Both modes switch to the configured model (`llama-swap/local` by
default; errors if it is not registered), apply the configured
`thinkingLevel`, and set `reasoning_effort` on provider requests from
`reasoningEffort`. If both flags are passed, `--bare` wins. Without
either flag the extension does nothing.

### `--bare`

Nothing but the model: no tools unless listed in `allowedTools`, and the
system prompt is replaced with the configured one, `You are a concise
assistant.` by default. All other tool definitions are stripped from
provider requests.

```sh
pi --bare
```

### `--minimal`

Pi as usual, but trimmed: Pi's default system prompt is kept and only
Pi's currently active built-in tools (`read`, `bash`, `edit`, `write`,
...) stay enabled. Built-in tools that are off by default (such as
`grep`, `find`, `ls`) are not turned on, but are kept if you enabled
them with `--tools` or `defaultTools`. Tools from extensions and MCP
servers are disabled and removed from provider requests. `allowedTools` and `systemPrompt` are not used.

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

- `thinkingLevel` is passed to Pi's `setThinkingLevel`. It must be one of
  `off`, `minimal`, `low`, `medium`, `high`, `xhigh`, or `max`. `"off"` is
  Pi's `ThinkingLevel` for disabling thinking, including on OpenAI
  endpoints.
- `reasoningEffort` is written to the provider payload's
  `reasoning_effort` field. This is the raw wire value, so OpenAI uses
  `"none"` (not `"off"`) to disable reasoning; other values include
  `"minimal"`, `"low"`, `"medium"`, `"high"`, and `"xhigh"`.
- `allowedTools` (`--bare` only) is passed to Pi's `setActiveTools` and
  used to filter the provider payload's `tools`. An empty array disables all tools and removes
  every tool-related field from the payload. For example,
  `"allowedTools": ["read", "grep"]` enables only `read` and `grep`.

Override any subset of these fields in either of these optional files.
Later entries win, field by field:

1. `config.json` in the package (defaults)
2. `~/.pi/agent/minimal.json` (user; honours `PI_CODING_AGENT_DIR`)
3. `<project>/.pi/minimal.json` (project)

For example, `.pi/minimal.json` containing `{ "modelId": "other" }` keeps
the default provider and system prompt. `allowedTools` replaces the
whole list rather than merging, so `{ "allowedTools": ["read"] }` overrides
`[]` and `{ "allowedTools": [] }` overrides a previous list.
`provider`, `modelId`, `systemPrompt`, and `reasoningEffort` must be
non-empty strings, `thinkingLevel` must be a valid level, and
`allowedTools` must be an array of non-empty strings; invalid JSON or
values make `--bare` and `--minimal` fail with an error naming the file.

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

## Tests

```sh
npm test
```

Tests use `node:test` and run TypeScript natively, so a recent Node.js is
required.
