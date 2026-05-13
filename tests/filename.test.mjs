import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolveOutputPath, resolveOutputPathSeries } from "../scripts/varco-sound.mjs";

test("returns unchanged when no collision", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-fn-"));
  const p = join(tmp, "out.wav");
  assert.equal(resolveOutputPath(p), p);
  rmSync(tmp, { recursive: true });
});

test("versions existing file to -v2", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-fn-"));
  const p = join(tmp, "out.wav");
  writeFileSync(p, "x");
  assert.equal(resolveOutputPath(p), join(tmp, "out-v2.wav"));
  rmSync(tmp, { recursive: true });
});

test("versions multiple existing files to -v3", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-fn-"));
  writeFileSync(join(tmp, "out.wav"), "x");
  writeFileSync(join(tmp, "out-v2.wav"), "x");
  assert.equal(resolveOutputPath(join(tmp, "out.wav")), join(tmp, "out-v3.wav"));
  rmSync(tmp, { recursive: true });
});

test("series adds _N suffix and matches count", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-fn-"));
  const base = join(tmp, "out.wav");
  const series = resolveOutputPathSeries(base, 3);
  assert.deepEqual(series, [
    join(tmp, "out_1.wav"),
    join(tmp, "out_2.wav"),
    join(tmp, "out_3.wav")
  ]);
  rmSync(tmp, { recursive: true });
});

test("series with count 1 returns single path unchanged", () => {
  const tmp = mkdtempSync(join(tmpdir(), "varco-fn-"));
  const p = join(tmp, "single.wav");
  assert.deepEqual(resolveOutputPathSeries(p, 1), [p]);
  rmSync(tmp, { recursive: true });
});

test("default path when output is null", () => {
  const [p] = resolveOutputPathSeries(null, 1);
  assert.match(p.replace(/\\/g, "/"), /varco-sounds\/\d{4}-\d{2}-\d{2}T[\d-]+Z-1\.wav$/);
});
