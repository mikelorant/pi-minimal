# pi-minimal

A [Pi](https://github.com/earendil-works/pi) package that adds a `--minimal`
flag for lightweight local inference.

## What `--minimal` does

When Pi is started with `--minimal`, the extension:

- Switches to the configured model, `llama-swap/local` by default (errors
  if it is not registered).
- Turns thinking off (`reasoning_effort: "none"` on provider requests).
- Disables all tools and strips tool definitions from provider requests.
- Replaces the system prompt with the configured one, `You are a concise
  assistant.` by default.
- Replaces the default header with `π minimal · llama-swap/local · thinking off`.

Without the flag the extension does nothing.

## Configuration

Defaults live in [`config.json`](config.json):

```json
{
  "provider": "llama-swap",
  "modelId": "local",
  "systemPrompt": "You are a concise assistant."
}
```

Override any subset of these fields in either of these optional files.
Later entries win, field by field:

1. `config.json` in the package (defaults)
2. `~/.pi/agent/minimal.json` (user; honours `PI_CODING_AGENT_DIR`)
3. `<project>/.pi/minimal.json` (project)

For example, `.pi/minimal.json` containing `{ "modelId": "other" }` keeps
the default provider and system prompt. Each field must be a non-empty
string; invalid JSON or values make `--minimal` fail with an error naming
the file.

## Install

```sh
pi install <path-or-git-url>
```

Or load it for a single run:

```sh
pi -e <path-or-git-url>
```

Then run `pi --minimal`.

## Tests

```sh
npm test
```

Tests use `node:test` and run TypeScript natively, so a recent Node.js is
required.
