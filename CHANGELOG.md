# Changelog

## [0.5.0]

### Changed

- `thinking` is now the single config key for thinking. It is passed to
  Pi's `setThinkingLevel` at session start and sent as the provider
  payload's `reasoning_effort`, where `off` becomes `none` and every
  other level is sent unchanged.

### Removed

- The `thinkingLevel` and `reasoningEffort` config keys. Replace them
  with `thinking` in `config.json`, `~/.pi/agent/minimal.json`, and
  `<project>/.pi/minimal.json`. The old keys are now ignored.

## [0.4.5]

### Fixed

- Thinking level changes made mid-session (for example with Shift+Tab or
  `/thinking`) are no longer reset to the configured `thinkingLevel` on
  every user message. The configured level is now applied only at
  session start.
- The configured `reasoningEffort` is applied to provider requests only
  while the current thinking level equals the configured
  `thinkingLevel`, so Pi's own `reasoning_effort` is sent after the user
  changes the thinking level.

## [0.4.4]

### Fixed

- `--minimal` now recognizes Pi's built-in tools (`read`, `bash`,
  `powershell`, `edit`, `write`, `grep`, `find`, `ls`) by name when
  another extension, such as `pi-cursor-sdk`, wraps or re-registers
  them. Re-registration replaces the tool's `builtin` source, which left
  `--minimal` with no tools in interactive TUI mode.

## [0.4.3]

### Fixed

- `--minimal` now falls back to Pi's default coding tools (`read`,
  `bash`, `edit`, `write`) when no built-in tools are active, for
  example when another extension cleared the active tools on startup
  before `--minimal` switched models. Previously the session ended up
  with no tools.

## [0.4.2]

### Fixed

- `--minimal` now cleans Pi's system prompt options before the prompt is
  built: `AGENTS.md` and other context files, skills, extension prompt
  sections, prompt guidelines, appended system prompt, hidden tools, and
  tool snippets or guidelines for non-active tools are dropped. Extensions
  such as `context-mode` and `pi-subagents` no longer inject conflicting
  tool instructions.

### Changed

- README rewritten into shorter sections with a `--bare` vs `--minimal`
  comparison table and a configuration field table.

## [0.4.1]

### Fixed

- `--minimal` now keeps only Pi's currently active built-in tools
  instead of enabling every registered built-in tool, so tools that are
  off by default (such as `grep`, `find`, `ls`, `powershell`) are no
  longer turned on. Extension and MCP tools are still dropped.

## [0.4.0]

### Added

- `--bare` flag: the previous `--minimal` behavior. Uses the configured
  `systemPrompt` and `allowedTools`, plus the configured model,
  `thinkingLevel`, and `reasoningEffort`.

### Changed

- `--minimal` now keeps Pi's default system prompt and enables only
  Pi's built-in tools (`sourceInfo.source === "builtin"`), plus the
  configured model, `thinkingLevel`, and `reasoningEffort`. Use
  `--bare` for the previous behavior.
- When both flags are passed, `--bare` takes precedence.
- Provider requests drop all tool fields when no tool remains after
  filtering.

## [0.3.0]

### Added

- `thinkingLevel`, `reasoningEffort`, and `allowedTools` config fields
  (in `config.json` and the user/project `minimal.json` overrides).
  `thinkingLevel` is passed to `pi.setThinkingLevel`, `reasoningEffort`
  to the provider payload's `reasoning_effort`, and `allowedTools` to
  `pi.setActiveTools` and the provider payload's `tools` filter.

### Changed

- Defaults are unchanged in behavior: thinking `off`, reasoning effort
  `none`, and no tools. A non-empty `allowedTools` keeps only the listed
  tool definitions in provider requests.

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
