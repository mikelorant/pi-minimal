# pi-minimal

A [Pi](https://github.com/earendil-works/pi) package that adds a `--minimal`
flag for lightweight local inference.

## What `--minimal` does

When Pi is started with `--minimal`, the extension:

- Switches to the `llama-swap/local` model (errors if it is not registered).
- Turns thinking off (`reasoning_effort: "none"` on provider requests).
- Disables all tools and strips tool definitions from provider requests.
- Replaces the system prompt with `You are a concise assistant.`
- Replaces the default header with `π minimal · llama-swap/local · thinking off`.

Without the flag the extension does nothing.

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
