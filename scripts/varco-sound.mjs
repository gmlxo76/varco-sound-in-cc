#!/usr/bin/env node
/*
  varco-sound-in-cc dispatcher

  Single entry point. Subcommand handlers are registered in the `handlers`
  object below. Each handler is atomic — read file, base64-encode, POST,
  decode response, write file. No intelligence; routing lives in
  skills/create/SKILL.md (read by the Claude Code agent).
*/

import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, chmodSync } from "node:fs";
import { homedir, platform } from "node:os";
import { join } from "node:path";

function configDir() {
  if (process.env.VARCO_CONFIG_DIR) return process.env.VARCO_CONFIG_DIR;
  if (platform() === "win32") {
    return join(process.env.APPDATA || join(homedir(), "AppData", "Roaming"), "varco-sound-in-cc");
  }
  const xdg = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(xdg, "varco-sound-in-cc");
}

function configFile() { return join(configDir(), "config.json"); }

function readConfigFile() {
  const f = configFile();
  if (!existsSync(f)) return null;
  try { return JSON.parse(readFileSync(f, "utf8")); }
  catch { return null; }
}

function writeConfigFile(obj) {
  const dir = configDir();
  mkdirSync(dir, { recursive: true });
  const f = configFile();
  writeFileSync(f, JSON.stringify(obj, null, 2));
  if (platform() !== "win32") {
    try { chmodSync(f, 0o600); } catch { /* best effort */ }
  }
}

function maskKey(key) {
  if (!key) return "(none)";
  const tail = key.slice(-4);
  const head = key.slice(0, 3);
  const middleLen = Math.max(8, key.length - 7);
  return `${head}${"*".repeat(middleLen)}${tail}`;
}

export function resolveKey() {
  const env = (process.env.VARCO_OPENAPI_KEY || "").trim().replace(/^['"]|['"]$/g, "");
  if (env) return { key: env, source: "env" };
  const cfg = readConfigFile();
  if (cfg && cfg.openapi_key) return { key: cfg.openapi_key.trim(), source: "config-file" };
  return { key: null, source: "none" };
}

async function cmdConfigShow() {
  const { key, source } = resolveKey();
  process.stdout.write(`source: ${source}\nkey: ${maskKey(key)}\n`);
  process.exit(0);
}

async function cmdConfigSet(args) {
  const key = (args[0] || "").trim();
  if (!key) {
    process.stderr.write("Usage: config-set <api-key>\n");
    process.exit(2);
  }
  writeConfigFile({ openapi_key: key, saved_at: new Date().toISOString() });
  process.stdout.write(`saved\nkey: ${maskKey(key)}\nfile: ${configFile()}\n`);
  process.exit(0);
}

async function cmdConfigClear() {
  const f = configFile();
  if (existsSync(f)) rmSync(f);
  process.stdout.write(`cleared\nfile: ${f}\n`);
  process.exit(0);
}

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
  "config-show": cmdConfigShow,
  "config-set": cmdConfigSet,
  "config-clear": cmdConfigClear
};

const handler = handlers[sub];
if (!handler) {
  process.stderr.write(`unknown subcommand: ${sub}\n${USAGE}`);
  process.exit(2);
}

await handler(process.argv.slice(3));
