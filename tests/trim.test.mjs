import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { trimTrailingSilence, UnsupportedFormatError } from "../scripts/varco-sound.mjs";

const DISPATCHER = "scripts/varco-sound.mjs";

function wavBuf(samplesInt16, sampleRate = 48000) {
  const dataBytes = samplesInt16.length * 2;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0, "ascii");
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8, "ascii");
  buf.write("fmt ", 12, "ascii");
  buf.writeUInt32LE(16, 16);             // fmt chunk size
  buf.writeUInt16LE(1, 20);              // PCM
  buf.writeUInt16LE(1, 22);              // mono
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32);              // block align
  buf.writeUInt16LE(16, 34);             // bits per sample
  buf.write("data", 36, "ascii");
  buf.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < samplesInt16.length; i++) {
    buf.writeInt16LE(samplesInt16[i], 44 + i * 2);
  }
  return buf;
}

test("trims trailing zero samples preserving signal + tail buffer", () => {
  const sr = 48000;
  // 1000 samples of loud audio (constant 30000, well above any threshold)
  // followed by 1 second of zeros
  const signal = new Array(1000).fill(30000);
  const padding = new Array(sr).fill(0);
  const input = wavBuf([...signal, ...padding], sr);
  const out = trimTrailingSilence(input, { thresholdDb: -60, tailMs: 50 });
  // expected: 1000 signal samples + 50ms tail (2400 samples) = 3400 samples
  const expectedSamples = 1000 + Math.round(50 * sr / 1000);
  const expectedBytes = 44 + expectedSamples * 2;
  assert.equal(out.length, expectedBytes);
  assert.equal(out.readUInt32LE(40), expectedSamples * 2);
});

test("no-op when no trailing silence present", () => {
  const samples = Array.from({ length: 1000 }, (_, i) => (i % 2 ? 5000 : -5000));
  const input = wavBuf(samples);
  const out = trimTrailingSilence(input, { thresholdDb: -60, tailMs: 50 });
  assert.equal(out.length, input.length);
  // Same reference returned (or at least equal bytes)
  assert.deepEqual(Buffer.from(out), input);
});

test("all-silence WAV trims to 100ms minimum", () => {
  const sr = 48000;
  const samples = new Array(sr * 2).fill(0); // 2s of zeros
  const input = wavBuf(samples, sr);
  const out = trimTrailingSilence(input, { thresholdDb: -60, tailMs: 50 });
  const expectedSamples = Math.round(100 * sr / 1000); // 4800 samples = 100ms
  assert.equal(out.length, 44 + expectedSamples * 2);
});

test("stricter threshold cuts more aggressively", () => {
  const sr = 48000;
  // Signal with quiet tail (around -45 dB)
  const loud = 30000;
  const quiet = Math.round(32768 * Math.pow(10, -45 / 20)); // ~184
  const signal = [loud, loud, loud, loud, loud];
  const quietTail = new Array(1000).fill(quiet);
  const silence = new Array(sr).fill(0);
  const input = wavBuf([...signal, ...quietTail, ...silence], sr);

  const lenient = trimTrailingSilence(input, { thresholdDb: -60, tailMs: 0 });
  const strict = trimTrailingSilence(input, { thresholdDb: -40, tailMs: 0 });
  assert.ok(strict.length < lenient.length,
    `strict ${strict.length} should be < lenient ${lenient.length}`);
});

test("larger tail-ms keeps more reverb decay", () => {
  const sr = 48000;
  const signal = [20000, 15000, 10000, 5000, 1000];
  const silence = new Array(sr).fill(0);
  const input = wavBuf([...signal, ...silence], sr);

  const short = trimTrailingSilence(input, { thresholdDb: -60, tailMs: 10 });
  const long = trimTrailingSilence(input, { thresholdDb: -60, tailMs: 200 });
  assert.ok(long.length > short.length);
  assert.equal(long.length - short.length, Math.round(190 * sr / 1000) * 2);
});

test("non-WAV buffer throws UnsupportedFormatError", () => {
  const fake = Buffer.alloc(200);
  fake.write("OGGS", 0, "ascii"); // OGG magic, not RIFF
  assert.throws(() => trimTrailingSilence(fake), UnsupportedFormatError);
});

test("8-bit PCM WAV throws UnsupportedFormatError", () => {
  const buf = wavBuf([10000, -10000, 0]);
  buf.writeUInt16LE(8, 34); // change bits per sample to 8
  assert.throws(() => trimTrailingSilence(buf), UnsupportedFormatError);
});

test("stereo WAV throws UnsupportedFormatError", () => {
  const buf = wavBuf([10000, -10000, 0]);
  buf.writeUInt16LE(2, 22); // change channel count to 2
  assert.throws(() => trimTrailingSilence(buf), UnsupportedFormatError);
});

test("buffer smaller than header is silent no-op", () => {
  const tiny = Buffer.from([0x52, 0x49, 0x46, 0x46]);
  const out = trimTrailingSilence(tiny);
  assert.deepEqual(Buffer.from(out), tiny);
});

// CLI integration
function run(args, envOverride = {}) {
  return spawnSync("node", [DISPATCHER, ...args], {
    encoding: "utf8",
    env: { ...process.env, ...envOverride }
  });
}

test("CLI: trim-silence subcommand trims file in-place by default", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-trim-"));
  const file = join(tmp, "in.wav");
  const sr = 48000;
  const signal = [30000, 25000, 20000, 15000];
  const padding = new Array(sr).fill(0);
  writeFileSync(file, wavBuf([...signal, ...padding], sr));
  const origSize = readFileSync(file).length;

  const r = run(["trim-silence", file]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /SAVED:/);
  assert.match(r.stdout, /TRIMMED:/);

  const newSize = readFileSync(file).length;
  assert.ok(newSize < origSize);
  rmSync(tmp, { recursive: true });
});

test("CLI: trim-silence --output writes to separate file", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-trim-"));
  const inFile = join(tmp, "in.wav");
  const outFile = join(tmp, "out.wav");
  writeFileSync(inFile, wavBuf([20000, ...new Array(48000).fill(0)]));
  const origBytes = readFileSync(inFile).length;

  const r = run(["trim-silence", inFile, "--output", outFile]);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(existsSync(outFile));
  assert.equal(readFileSync(inFile).length, origBytes);  // input untouched
  assert.ok(readFileSync(outFile).length < origBytes);
  rmSync(tmp, { recursive: true });
});

test("CLI: trim-silence on already-clean file is a no-op", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-trim-"));
  const file = join(tmp, "clean.wav");
  const samples = Array.from({ length: 1000 }, (_, i) => (i % 2 ? 10000 : -10000));
  writeFileSync(file, wavBuf(samples));

  const r = run(["trim-silence", file]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /no-op/);
  rmSync(tmp, { recursive: true });
});

test("CLI: trim-silence rejects unsupported format with exit 8", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-trim-"));
  const file = join(tmp, "stereo.wav");
  const buf = wavBuf([1000, -1000]);
  buf.writeUInt16LE(2, 22);
  writeFileSync(file, buf);

  const r = run(["trim-silence", file]);
  assert.equal(r.status, 8);
  assert.match(r.stderr, /mono only/);
  rmSync(tmp, { recursive: true });
});

test("CLI: missing input file → exit 2", () => {
  const r = run(["trim-silence", "/nonexistent/file.wav"]);
  assert.equal(r.status, 2);
});
