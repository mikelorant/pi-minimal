# Changelog

## [0.2.1]

### Removed

- The broken `ctx.ui.setHeader` call that replaced the default header
  in `--minimal` mode; Pi's default header is now left untouched.

## [0.2.0]

### Added

- `config.json` holds the `provider`, `modelId`, and `systemPrompt`
  that were previously hardcoded in the extension.
- Optional overrides in `~/.pi/agent/minimal.json` (or
  `$PI_CODING_AGENT_DIR/minimal.json`) and `<project>/.pi/minimal.json`;
  project overrides user, which overrides the package defaults.

## [0.1.0]

### Added

- `--minimal` flag for local inference mode: selects `llama-swap/local`,
  turns thinking off, disables all tools, uses a concise system prompt,
  and shows a custom header.
