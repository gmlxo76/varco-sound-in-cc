import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const DISPATCHER = "scripts/varco-sound.mjs";

function run(args, envOverride = {}, fixturePath = null) {
  const env = { ...process.env, ...envOverride };
  if (fixturePath) env.VARCO_TEST_FIXTURE = fixturePath;
  return spawnSync("node", [DISPATCHER, ...args], { encoding: "utf8", env });
}

function fixture(tmp, body) {
  const f = join(tmp, "fix.mjs");
  writeFileSync(f, body);
  return f;
}

test("text2sound: POST body shape + saves single output", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-t2s-"));
  const fix = fixture(tmp, `
    export const fixtureFetch = async (url, opts) => {
      const body = JSON.parse(opts.body);
      if (body.prompt !== "barking dog") throw new Error("prompt missing");
      if (body.num_sample !== 1) throw new Error("num_sample default");
      if (body.version !== "v1") throw new Error("version default");
      return new Response(JSON.stringify([{ audio: "UklGRg==" }]), { status: 200 });
    };
  `);
  const out = join(tmp, "x.wav");
  const r = run(["text2sound", "barking", "dog", "--output", out],
    { VARCO_OPENAPI_KEY: "sk_xxxxxxxxxxxxxxxxabcd" }, fix);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /SAVED:/);
  assert.ok(existsSync(out));
  rmSync(tmp, { recursive: true });
});

test("text2sound: num_sample 3 writes 3 files with _N suffix", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-t2s-"));
  const fix = fixture(tmp, `
    export const fixtureFetch = async () =>
      new Response(JSON.stringify([
        { audio: "UklGRg==" }, { audio: "UklGRg==" }, { audio: "UklGRg==" }
      ]), { status: 200 });
  `);
  const out = join(tmp, "x.wav");
  const r = run(["text2sound", "pp", "--output", out, "--num-sample", "3"],
    { VARCO_OPENAPI_KEY: "sk_xxxxxxxxxxxxxxxxabcd" }, fix);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(join(tmp, "x_1.wav")));
  assert.ok(existsSync(join(tmp, "x_2.wav")));
  assert.ok(existsSync(join(tmp, "x_3.wav")));
  rmSync(tmp, { recursive: true });
});

test("text2sound: no key → exit 1, no fetch attempted", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-nokey-"));
  const r = run(["text2sound", "pp"], { VARCO_OPENAPI_KEY: "", VARCO_CONFIG_DIR: tmp });
  rmSync(tmp, { recursive: true });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /no api key/i);
});

test("text2sound: 401 → exit 2", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-t2s-"));
  const fix = fixture(tmp, `
    export const fixtureFetch = async () =>
      new Response("forbidden", { status: 401 });
  `);
  const r = run(["text2sound", "pp"],
    { VARCO_OPENAPI_KEY: "sk_xxxxxxxxxxxxxxxxabcd" }, fix);
  rmSync(tmp, { recursive: true });
  assert.equal(r.status, 2);
});

test("text2sound: 400 → exit 3", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-t2s-"));
  const fix = fixture(tmp, `
    export const fixtureFetch = async () =>
      new Response("bad prompt", { status: 400 });
  `);
  const r = run(["text2sound", "pp"],
    { VARCO_OPENAPI_KEY: "sk_xxxxxxxxxxxxxxxxabcd" }, fix);
  rmSync(tmp, { recursive: true });
  assert.equal(r.status, 3);
});
