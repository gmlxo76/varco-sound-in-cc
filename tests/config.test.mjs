import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DISPATCHER = "scripts/varco-sound.mjs";

function run(args, envOverride = {}) {
  return spawnSync("node", [DISPATCHER, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...envOverride }
  });
}

test("config-show with no key reports 'none'", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-cfg-"));
  const r = run(["config-show"], { VARCO_CONFIG_DIR: tmp, VARCO_OPENAPI_KEY: "" });
  rmSync(tmp, { recursive: true });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /source:\s*none/i);
});

test("config-set writes file and masks key", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-cfg-"));
  const r = run(["config-set", "sk_abcdef1234567890wxyz"], { VARCO_CONFIG_DIR: tmp });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /saved/i);
  assert.match(r.stdout, /sk_\*+wxyz/);
  const file = join(tmp, "config.json");
  assert.ok(existsSync(file));
  const j = JSON.parse(readFileSync(file, "utf8"));
  assert.equal(j.openapi_key, "sk_abcdef1234567890wxyz");
  rmSync(tmp, { recursive: true });
});

test("config-show reports source 'config-file' after set", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-cfg-"));
  run(["config-set", "sk_xxxxxxxxxxxxxxxxabcd"], { VARCO_CONFIG_DIR: tmp });
  const r = run(["config-show"], { VARCO_CONFIG_DIR: tmp, VARCO_OPENAPI_KEY: "" });
  rmSync(tmp, { recursive: true });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /source:\s*config-file/i);
  assert.match(r.stdout, /sk_\*+abcd/);
});

test("env var beats config file", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-cfg-"));
  run(["config-set", "sk_FROM_FILE_xxxxxxxxxx"], { VARCO_CONFIG_DIR: tmp });
  const r = run(["config-show"], {
    VARCO_CONFIG_DIR: tmp,
    VARCO_OPENAPI_KEY: "sk_FROM_ENV_yyyyyyyy1234"
  });
  rmSync(tmp, { recursive: true });
  assert.match(r.stdout, /source:\s*env/i);
  assert.match(r.stdout, /sk_\*+1234/);
});

test("config-clear removes file", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-cfg-"));
  run(["config-set", "sk_xxxxxxxxxxxxxxxxxxxx"], { VARCO_CONFIG_DIR: tmp });
  const r = run(["config-clear"], { VARCO_CONFIG_DIR: tmp });
  assert.equal(r.status, 0);
  assert.ok(!existsSync(join(tmp, "config.json")));
  rmSync(tmp, { recursive: true });
});

test("env whitespace and quotes trimmed", () => {
  const r = run(["config-show"], { VARCO_OPENAPI_KEY: '  "sk_xxxxxxxxxxxxabcd"  ' });
  assert.match(r.stdout, /sk_\*+abcd/);
});

test("status reports Node + plugin + key + readiness (env)", () => {
  const r = run(["status"], { VARCO_OPENAPI_KEY: "sk_xxxxxxxxxxxxxxxxabcd" });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /Node:/);
  assert.match(r.stdout, /Plugin:\s*varco-sound-in-cc@/);
  assert.match(r.stdout, /API key source:\s*env/);
  assert.match(r.stdout, /Key \(masked\):\s*sk_\*+abcd/);
  assert.match(r.stdout, /Ready:\s*yes/);
});

test("status reports Ready: no when no key", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-cfg-"));
  const r = run(["status"], { VARCO_CONFIG_DIR: tmp, VARCO_OPENAPI_KEY: "" });
  rmSync(tmp, { recursive: true });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Ready:\s*no/);
});
