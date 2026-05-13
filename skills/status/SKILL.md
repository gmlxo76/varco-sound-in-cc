---
description: Diagnostic for varco-sound-in-cc — Node version, plugin version, API key state, readiness
allowed-tools: Bash(node:*)
---

# Status (varco-sound)

Reports Node version, plugin version, API key resolution source (env / config-file / none), masked key tail, and whether the plugin is ready to call the VARCO Sound API.

Does NOT make a billable API call. Safe to invoke at any time.

Run:

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/varco-sound.mjs" status
```

Show the dispatcher stdout to the user verbatim. If `Ready: no`, advise the user:

> No API key configured. Either run `/varco-sound:config <your-key>` to save it persistently, or set `VARCO_OPENAPI_KEY` in your shell environment for one-off / CI use.
