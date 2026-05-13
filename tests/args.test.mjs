import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const DISPATCHER = "scripts/varco-sound.mjs";

test("prints usage when no subcommand", () => {
  const r = spawnSync("node", [DISPATCHER], { encoding: "utf8" });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /Usage:/);
});

test("prints usage on --help", () => {
  const r = spawnSync("node", [DISPATCHER, "--help"], { encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Usage:/);
  assert.match(r.stdout, /status/);
  assert.match(r.stdout, /config-show/);
  assert.match(r.stdout, /text2sound/);
});

test("exits non-zero on unknown subcommand", () => {
  const r = spawnSync("node", [DISPATCHER, "bogus"], { encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /unknown subcommand/i);
});
