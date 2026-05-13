---
description: Manage VARCO Sound API key — save, show, or clear
argument-hint: '[<api-key> | clear]'
allowed-tools: Bash(node:*)
---

# Config (varco-sound)

Manage the VARCO Sound API key used by every `create` call.

## Three forms

Parse `$ARGUMENTS`:

- **Empty** → call `config-show`.
- **Single token equal to `clear`** (case-insensitive) → call `config-clear`.
- **Anything else** (typically a key like `sk_...`) → call `config-set` with it.

```bash
# Show current state (masked):
node "${CLAUDE_PLUGIN_ROOT}/scripts/varco-sound.mjs" config-show

# Save a key:
node "${CLAUDE_PLUGIN_ROOT}/scripts/varco-sound.mjs" config-set "$ARGUMENTS"

# Clear the saved key:
node "${CLAUDE_PLUGIN_ROOT}/scripts/varco-sound.mjs" config-clear
```

Show the dispatcher stdout verbatim. The dispatcher masks the key automatically (`sk_***...xxxx`), so it is safe to surface.

## Where is the key stored?

- Windows: `%APPDATA%\varco-sound-in-cc\config.json`
- macOS / Linux: `$XDG_CONFIG_HOME/varco-sound-in-cc/config.json` or `~/.config/varco-sound-in-cc/config.json`
- File permissions: `0600` on POSIX.

## Priority

`VARCO_OPENAPI_KEY` environment variable always wins over the config file. Use the env var for CI / automation; use `config-set` for interactive sessions.

## Common follow-up

After `config-set`, suggest the user run `/varco-sound:status` to confirm `Ready: yes`.
