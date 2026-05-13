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

test("variation: posts source + strength + include time-range", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-v-"));
  const inFile = join(tmp, "in.wav");
  writeFileSync(inFile, Buffer.from([1, 2, 3, 4]));
  const fix = fixture(tmp, `
    export const fixtureFetch = async (url, opts) => {
      const body = JSON.parse(opts.body);
      if (typeof body.source !== "string" || body.source.length === 0) throw new Error("no source");
      if (body.strength !== 1.5) throw new Error("strength missing/wrong: " + body.strength);
      if (body.include?.begin !== 0.5 || body.include?.end !== 2.0) throw new Error("include wrong");
      return new Response(JSON.stringify([{ audio: "UklGRg==" }]), { status: 200 });
    };
  `);
  const out = join(tmp, "x.wav");
  const r = run(["variation", inFile, "--output", out,
    "--strength", "1.5", "--include-begin", "0.5", "--include-end", "2.0"],
    { VARCO_OPENAPI_KEY: "sk_xxxxxxxxxxxxxxxxabcd" }, fix);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(out));
  rmSync(tmp, { recursive: true });
});

test("mono2stereo: posts source, writes single output", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-m-"));
  const inFile = join(tmp, "in.wav");
  writeFileSync(inFile, Buffer.from([1, 2, 3, 4]));
  const fix = fixture(tmp, `
    export const fixtureFetch = async (url, opts) => {
      if (!JSON.parse(opts.body).source) throw new Error("no source");
      return new Response(JSON.stringify({ audio: "UklGRg==" }), { status: 200 });
    };
  `);
  const out = join(tmp, "x.wav");
  const r = run(["mono2stereo", inFile, "--output", out],
    { VARCO_OPENAPI_KEY: "sk_xxxxxxxxxxxxxxxxabcd" }, fix);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(out));
  rmSync(tmp, { recursive: true });
});

test("looping: passes preserve.begin and .end", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-l-"));
  const inFile = join(tmp, "in.wav");
  writeFileSync(inFile, Buffer.from([1, 2]));
  const fix = fixture(tmp, `
    export const fixtureFetch = async (url, opts) => {
      const b = JSON.parse(opts.body);
      if (b.preserve?.begin !== 1.5 || b.preserve?.end !== 3.0) throw new Error("preserve wrong");
      return new Response(JSON.stringify({ audio: "UklGRg==" }), { status: 200 });
    };
  `);
  const out = join(tmp, "x.wav");
  const r = run(["looping", inFile, "--output", out,
    "--preserve-begin", "1.5", "--preserve-end", "3.0"],
    { VARCO_OPENAPI_KEY: "sk_xxxxxxxxxxxxxxxxabcd" }, fix);
  assert.equal(r.status, 0, r.stderr);
  rmSync(tmp, { recursive: true });
});

test("conversion: passes source + reference + ratio + enhance", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-c-"));
  const src = join(tmp, "src.wav"); writeFileSync(src, Buffer.from([1]));
  const ref = join(tmp, "ref.wav"); writeFileSync(ref, Buffer.from([2]));
  const fix = fixture(tmp, `
    export const fixtureFetch = async (url, opts) => {
      const b = JSON.parse(opts.body);
      if (!b.source || !b.reference) throw new Error("inputs missing");
      if (b.ratio !== 0.8) throw new Error("ratio wrong");
      if (b.enhance !== true) throw new Error("enhance flag missing");
      return new Response(JSON.stringify({ audio: "UklGRg==" }), { status: 200 });
    };
  `);
  const out = join(tmp, "o.wav");
  const r = run(["conversion", src, ref, "--output", out, "--ratio", "0.8", "--enhance"],
    { VARCO_OPENAPI_KEY: "sk_xxxxxxxxxxxxxxxxabcd" }, fix);
  assert.equal(r.status, 0, r.stderr);
  rmSync(tmp, { recursive: true });
});

test("enhance: writes single output WAV", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-e-"));
  const inFile = join(tmp, "in.wav");
  writeFileSync(inFile, Buffer.from([1, 2]));
  const fix = fixture(tmp, `
    export const fixtureFetch = async (url, opts) => {
      if (!JSON.parse(opts.body).source) throw new Error("no source");
      return new Response(JSON.stringify({ audio: "UklGRg==" }), { status: 200 });
    };
  `);
  const out = join(tmp, "x.wav");
  const r = run(["enhance", inFile, "--output", out],
    { VARCO_OPENAPI_KEY: "sk_xxxxxxxxxxxxxxxxabcd" }, fix);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(out));
  rmSync(tmp, { recursive: true });
});

test("missing input file → exit 2", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-mis-"));
  const r = run(["enhance", join(tmp, "nope.wav")],
    { VARCO_OPENAPI_KEY: "sk_xxxxxxxxxxxxxxxxabcd" });
  rmSync(tmp, { recursive: true });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /not found/i);
});

