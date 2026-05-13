#!/usr/bin/env node
/*
  varco-sound-in-cc dispatcher

  Single entry point. Subcommand handlers are registered in the `handlers`
  object below. Each handler is atomic — read file, base64-encode, POST,
  decode response, write file. No intelligence; routing lives in
  skills/create/SKILL.md (read by the Claude Code agent).
*/

const USAGE = `Usage: varco-sound.mjs <subcommand> [args...]

Diagnostic:
  status                          Check Node, plugin version, API key state.

Config:
  config-show                     Show current API key state (masked).
  config-set <key>                Save API key to config file.
  config-clear                    Delete config file.

VARCO Sound endpoints (1:1 wrappers):
  text2sound  <prompt> [--output PATH] [--num-sample N] [--version v1|v2]
  variation   <input>  [--output PATH] [--num-sample N] [--strength F]
                       [--include-begin T] [--include-end T]
  mono2stereo <input>  [--output PATH]
  looping     <input>  [--output PATH] [--preserve-begin T] [--preserve-end T]
  conversion  <source> <reference> [--output PATH] [--ratio F] [--enhance]
  enhance     <input>  [--output PATH]

Exit codes:
  0 success, 1 no key, 2 auth, 3 bad-request, 4 validation,
  5 server, 6 network, 7 malformed-response.
`;

const sub = process.argv[2];

if (!sub) {
  process.stderr.write(USAGE);
  process.exit(2);
}
if (sub === "--help" || sub === "-h") {
  process.stdout.write(USAGE);
  process.exit(0);
}

const handlers = {
  // populated by later subcommand modules
};

const handler = handlers[sub];
if (!handler) {
  process.stderr.write(`unknown subcommand: ${sub}\n${USAGE}`);
  process.exit(2);
}

await handler(process.argv.slice(3));
