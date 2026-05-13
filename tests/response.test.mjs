import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readAudioAsBase64, saveAudio } from "../scripts/varco-sound.mjs";

test("readAudioAsBase64 round-trips bytes", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-aud-"));
  const f = join(tmp, "in.wav");
  writeFileSync(f, Buffer.from([0x52, 0x49, 0x46, 0x46]));
  const b64 = readAudioAsBase64(f);
  assert.equal(b64, "UklGRg==");
  rmSync(tmp, { recursive: true });
});

test("saveAudio decodes base64 and writes file", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-aud-"));
  const out = join(tmp, "out.wav");
  saveAudio("UklGRg==", out);
  assert.ok(existsSync(out));
  const buf = readFileSync(out);
  assert.deepEqual([...buf], [0x52, 0x49, 0x46, 0x46]);
  rmSync(tmp, { recursive: true });
});

test("saveAudio throws on missing audio key", () => {
  assert.throws(() => saveAudio(undefined, "/tmp/x.wav"), /missing audio/i);
});

test("saveAudio creates parent directory", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-aud-"));
  const out = join(tmp, "sub1", "sub2", "out.wav");
  saveAudio("UklGRg==", out);
  assert.ok(existsSync(out));
  rmSync(tmp, { recursive: true });
});
