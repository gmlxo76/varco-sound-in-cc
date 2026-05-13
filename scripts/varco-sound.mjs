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
import { join, dirname, basename, extname, resolve as pathResolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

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

// ---- status -------------------------------------------------------------

function pluginVersion() {
  try {
    const pkgPath = fileURLToPath(new URL("../package.json", import.meta.url));
    return JSON.parse(readFileSync(pkgPath, "utf8")).version;
  } catch {
    return "0.0.0";
  }
}

async function cmdStatus() {
  const { key, source } = resolveKey();
  const lines = [
    `Node:           ${process.version} / ${process.platform} ${process.arch}`,
    `Plugin:         varco-sound-in-cc@${pluginVersion()}`,
    `API key source: ${source}`,
    `Key (masked):   ${maskKey(key)}`,
    `Ready:          ${key ? "yes" : "no"}`
  ];
  process.stdout.write(lines.join("\n") + "\n");
  process.exit(0);
}

// ---- Audio I/O ----------------------------------------------------------

export function readAudioAsBase64(path) {
  return readFileSync(path).toString("base64");
}

export function saveAudio(b64, outPath) {
  if (!b64) throw new Error("missing audio in response");
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, Buffer.from(b64, "base64"));
}

export function pathToAbs(p) { return pathResolve(p); }

// ---- Trim trailing silence ----------------------------------------------

export class UnsupportedFormatError extends Error {}

export function trimTrailingSilence(buf, opts = {}) {
  const thresholdDb = opts.thresholdDb ?? -60;
  const tailMs = opts.tailMs ?? 50;

  if (buf.length < 44) return buf; // smaller than a WAV header — silent no-op

  // Validate WAV header (PCM 16-bit, channels and sample rate from header)
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new UnsupportedFormatError("not a RIFF/WAVE file");
  }
  // fmt chunk should be at offset 12, "fmt "
  if (buf.toString("ascii", 12, 16) !== "fmt ") {
    throw new UnsupportedFormatError("fmt chunk not at offset 12 (non-canonical WAV layout)");
  }
  const audioFormat = buf.readUInt16LE(20);
  const numChannels = buf.readUInt16LE(22);
  const sampleRate = buf.readUInt32LE(24);
  const bitsPerSample = buf.readUInt16LE(34);
  if (audioFormat !== 1) throw new UnsupportedFormatError(`audio format ${audioFormat} (PCM only)`);
  if (bitsPerSample !== 16) throw new UnsupportedFormatError(`${bitsPerSample}-bit (16-bit only in v0.2.x)`);
  if (numChannels !== 1) throw new UnsupportedFormatError(`${numChannels}-channel (mono only in v0.2.x)`);

  // data chunk should be at offset 36, "data" + 4-byte size
  if (buf.toString("ascii", 36, 40) !== "data") {
    throw new UnsupportedFormatError("data chunk not at offset 36");
  }
  const dataSize = buf.readUInt32LE(40);
  const headerLen = 44;
  const audioLen = Math.min(dataSize, buf.length - headerLen);
  const bytesPerSample = 2;
  const totalSamples = Math.floor(audioLen / bytesPerSample);

  if (totalSamples === 0) return buf;

  // Threshold: 0 dB = 32768. dB = 20*log10(value/32768). So value = 32768 * 10^(dB/20).
  const thresholdSample = Math.max(1, Math.round(32768 * Math.pow(10, thresholdDb / 20)));

  // Scan backwards for last sample above threshold
  let lastSignificant = -1;
  for (let i = totalSamples - 1; i >= 0; i--) {
    const s = buf.readInt16LE(headerLen + i * bytesPerSample);
    if (Math.abs(s) >= thresholdSample) {
      lastSignificant = i;
      break;
    }
  }

  const tailSamples = Math.round((tailMs * sampleRate) / 1000);
  const minSamples = Math.round((100 * sampleRate) / 1000); // 100ms minimum
  let keepSamples;

  if (lastSignificant === -1) {
    // File is entirely below threshold — keep 100ms and warn (handled by caller stderr)
    keepSamples = Math.min(minSamples, totalSamples);
  } else {
    keepSamples = Math.min(totalSamples, lastSignificant + 1 + tailSamples);
  }

  if (keepSamples === totalSamples) return buf; // no-op

  const newDataSize = keepSamples * bytesPerSample;
  const newHeader = Buffer.from(buf.slice(0, headerLen));
  newHeader.writeUInt32LE(36 + newDataSize, 4);   // RIFF chunk size
  newHeader.writeUInt32LE(newDataSize, 40);       // data subchunk size
  const newAudio = buf.slice(headerLen, headerLen + newDataSize);
  return Buffer.concat([newHeader, newAudio]);
}

function applyAutoTrim(paths, flags) {
  if (flags["no-trim-silence"]) return;
  const thresholdDb = parseFloat(flags["silence-threshold-db"] || "-60");
  const tailMs = parseInt(flags["silence-tail-ms"] || "50", 10);
  for (const path of paths) {
    let buf;
    try {
      buf = readFileSync(path);
    } catch { continue; }
    let trimmed;
    try {
      trimmed = trimTrailingSilence(buf, { thresholdDb, tailMs });
    } catch (e) {
      if (e instanceof UnsupportedFormatError) {
        process.stderr.write(`trim-silence skipped for ${path}: ${e.message}\n`);
      }
      continue;
    }
    if (trimmed.length !== buf.length) {
      writeFileSync(path, trimmed);
      process.stdout.write(`TRIMMED: ${path} (${buf.length} → ${trimmed.length} bytes)\n`);
    }
  }
}

// ---- Output filename resolution -----------------------------------------

function defaultOutputPath(index = 0) {
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  return join(".", "varco-sounds", `${ts}-${index + 1}.wav`);
}

export function resolveOutputPath(p, ctx) {
  if (!p) return defaultOutputPath((ctx && ctx.index) || 0);
  if (!existsSync(p)) return p;
  const dir = dirname(p);
  const ext = extname(p);
  const stem = basename(p, ext);
  for (let v = 2; v < 1000; v++) {
    const cand = join(dir, `${stem}-v${v}${ext}`);
    if (!existsSync(cand)) return cand;
  }
  throw new Error("too many filename collisions");
}

export function resolveOutputPathSeries(base, count) {
  if (count <= 1) {
    return [resolveOutputPath(base)];
  }
  if (!base) {
    const paths = [];
    for (let i = 0; i < count; i++) paths.push(defaultOutputPath(i));
    return paths;
  }
  const dir = dirname(base);
  const ext = extname(base) || ".wav";
  const stem = basename(base, ext);
  return Array.from({ length: count }, (_, i) =>
    resolveOutputPath(join(dir, `${stem}_${i + 1}${ext}`))
  );
}

// ---- Arg / flag parsing -------------------------------------------------

export function parseFlags(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const name = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith("--")) {
        flags[name] = true;
      } else {
        flags[name] = next;
        i++;
      }
    } else {
      positional.push(a);
    }
  }
  return { positional, flags };
}

// ---- Fetch loader (test fixture support via env var) --------------------

async function getFetch() {
  if (process.env.VARCO_TEST_FIXTURE) {
    const url = pathToFileURL(process.env.VARCO_TEST_FIXTURE).href;
    const mod = await import(url);
    return mod.fixtureFetch;
  }
  return globalThis.fetch;
}

// ---- Exit code mapping for HTTP errors ----------------------------------

function exitForHttpError(err) {
  if (!(err instanceof HttpError)) {
    process.stderr.write(`${err.message}\n`);
    process.exit(99);
  }
  const map = { 401: 2, 403: 2, 400: 3, 422: 4, 500: 5, 0: 6 };
  const code = map[err.status] ?? 99;
  process.stderr.write(`HTTP ${err.status}: ${err.body}\n`);
  process.exit(code);
}

// ---- HTTP wrapper -------------------------------------------------------

export const BASE_URL = process.env.VARCO_BASE_URL || "https://openapi.ai.nc.com";

export class HttpError extends Error {
  constructor(status, body) {
    super(`HTTP ${status}: ${body}`);
    this.status = status;
    this.body = body;
  }
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

export async function callEndpoint(path, body, opts = {}) {
  const key = opts.key;
  if (!key) throw new Error("no API key");
  const doFetch = opts.fetch || globalThis.fetch;
  const retryDelayMs = opts.retryDelayMs ?? 5000;
  const url = BASE_URL + path;

  for (let attempt = 1; attempt <= 2; attempt++) {
    let res;
    try {
      res = await doFetch(url, {
        method: "POST",
        headers: { "OPENAPI_KEY": key, "Content-Type": "application/json" },
        body: JSON.stringify(body)
      });
    } catch (e) {
      if (attempt === 2) throw new HttpError(0, `network: ${e.message}`);
      await sleep(retryDelayMs);
      continue;
    }
    if (res.status === 500 && attempt === 1) {
      await sleep(retryDelayMs);
      continue;
    }
    if (!res.ok) throw new HttpError(res.status, await res.text());
    return await res.json();
  }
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

// ---- Endpoint subcommands ----------------------------------------------

async function cmdText2Sound(argv) {
  const { positional, flags } = parseFlags(argv);
  const prompt = positional.join(" ").trim();
  if (!prompt) {
    process.stderr.write("text2sound: <prompt> required\n");
    process.exit(2);
  }
  const { key } = resolveKey();
  if (!key) {
    process.stderr.write("no API key. Run config-set <key> or set VARCO_OPENAPI_KEY.\n");
    process.exit(1);
  }

  const numSample = Math.max(1, Math.min(5, parseInt(flags["num-sample"] || "1", 10)));
  const body = {
    prompt,
    num_sample: numSample,
    version: flags.version || "v1"
  };

  try {
    const data = await callEndpoint("/sound/varco/v1/api/text2sound", body, {
      key, fetch: await getFetch()
    });
    if (!Array.isArray(data)) {
      process.stderr.write(`expected array response, got ${typeof data}\n`);
      process.exit(7);
    }
    const paths = resolveOutputPathSeries(flags.output || null, data.length);
    for (let i = 0; i < data.length; i++) {
      saveAudio(data[i]?.audio, paths[i]);
      process.stdout.write(`SAVED: ${pathToAbs(paths[i])}\n`);
    }
    applyAutoTrim(paths.map(pathToAbs), flags);
    process.exit(0);
  } catch (e) {
    exitForHttpError(e);
  }
}

async function cmdVariation(argv) {
  const { positional, flags } = parseFlags(argv);
  const inFile = positional[0];
  if (!inFile || !existsSync(inFile)) {
    process.stderr.write(`variation: input file not found: ${inFile}\n`);
    process.exit(2);
  }
  const { key } = resolveKey();
  if (!key) {
    process.stderr.write("no API key\n");
    process.exit(1);
  }

  const body = { source: readAudioAsBase64(inFile) };
  const num = parseInt(flags["num-sample"] || "1", 10);
  if (num > 1) body.num_sample = Math.min(5, num);
  if (flags.strength !== undefined && flags.strength !== true) {
    body.strength = parseFloat(flags.strength);
  }
  if (flags["include-begin"] !== undefined || flags["include-end"] !== undefined) {
    body.include = {
      begin: parseFloat(flags["include-begin"] || "0"),
      end: parseFloat(flags["include-end"] || "0")
    };
  }

  try {
    const data = await callEndpoint("/sound/varco/v1/api/variation", body, {
      key, fetch: await getFetch()
    });
    if (!Array.isArray(data)) {
      process.stderr.write(`expected array response, got ${typeof data}\n`);
      process.exit(7);
    }
    const paths = resolveOutputPathSeries(flags.output || null, data.length);
    for (let i = 0; i < data.length; i++) {
      saveAudio(data[i]?.audio, paths[i]);
      process.stdout.write(`SAVED: ${pathToAbs(paths[i])}\n`);
    }
    applyAutoTrim(paths.map(pathToAbs), flags);
    process.exit(0);
  } catch (e) {
    exitForHttpError(e);
  }
}

async function singleSourceCommand(name, path, argv, buildExtras = () => ({})) {
  const { positional, flags } = parseFlags(argv);
  const inFile = positional[0];
  if (!inFile || !existsSync(inFile)) {
    process.stderr.write(`${name}: input file not found: ${inFile}\n`);
    process.exit(2);
  }
  const { key } = resolveKey();
  if (!key) {
    process.stderr.write("no API key\n");
    process.exit(1);
  }
  const body = { source: readAudioAsBase64(inFile), ...buildExtras(flags) };

  try {
    const data = await callEndpoint(path, body, { key, fetch: await getFetch() });
    const out = resolveOutputPath(flags.output || null, { subcommand: name, index: 0 });
    saveAudio(data?.audio, out);
    process.stdout.write(`SAVED: ${pathToAbs(out)}\n`);
    applyAutoTrim([pathToAbs(out)], flags);
    process.exit(0);
  } catch (e) {
    exitForHttpError(e);
  }
}

async function cmdMono2Stereo(argv) {
  await singleSourceCommand("mono2stereo", "/sound/varco/v1/api/mono2stereo", argv);
}

async function cmdLooping(argv) {
  await singleSourceCommand("looping", "/sound/varco/v1/api/looping", argv, (flags) => {
    if (flags["preserve-begin"] !== undefined || flags["preserve-end"] !== undefined) {
      return {
        preserve: {
          begin: parseFloat(flags["preserve-begin"] || "0"),
          end: parseFloat(flags["preserve-end"] || "0")
        }
      };
    }
    return {};
  });
}

async function cmdEnhance(argv) {
  await singleSourceCommand("enhance", "/sound/varco/v1/api/enhance", argv);
}

async function cmdConversion(argv) {
  const { positional, flags } = parseFlags(argv);
  const src = positional[0], ref = positional[1];
  if (!src || !existsSync(src)) {
    process.stderr.write(`conversion: source file not found: ${src}\n`);
    process.exit(2);
  }
  if (!ref || !existsSync(ref)) {
    process.stderr.write(`conversion: reference file not found: ${ref}\n`);
    process.exit(2);
  }
  const { key } = resolveKey();
  if (!key) {
    process.stderr.write("no API key\n");
    process.exit(1);
  }

  const body = {
    source: readAudioAsBase64(src),
    reference: readAudioAsBase64(ref)
  };
  if (flags.ratio !== undefined && flags.ratio !== true) {
    body.ratio = parseFloat(flags.ratio);
  }
  if (flags.enhance) body.enhance = true;

  try {
    const data = await callEndpoint("/sound/varco/v1/api/conversion", body, {
      key, fetch: await getFetch()
    });
    const out = resolveOutputPath(flags.output || null, { subcommand: "conversion", index: 0 });
    saveAudio(data?.audio, out);
    process.stdout.write(`SAVED: ${pathToAbs(out)}\n`);
    applyAutoTrim([pathToAbs(out)], flags);
    process.exit(0);
  } catch (e) {
    exitForHttpError(e);
  }
}

async function cmdTrimSilence(argv) {
  const { positional, flags } = parseFlags(argv);
  const inFile = positional[0];
  if (!inFile || !existsSync(inFile)) {
    process.stderr.write(`trim-silence: input file not found: ${inFile}\n`);
    process.exit(2);
  }
  const outFile = flags.output || positional[1] || inFile;
  const thresholdDb = parseFloat(flags["threshold-db"] || "-60");
  const tailMs = parseInt(flags["tail-ms"] || "50", 10);

  const buf = readFileSync(inFile);
  let trimmed;
  try {
    trimmed = trimTrailingSilence(buf, { thresholdDb, tailMs });
  } catch (e) {
    if (e instanceof UnsupportedFormatError) {
      process.stderr.write(`trim-silence: ${e.message}\n`);
      process.exit(8);
    }
    throw e;
  }

  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, trimmed);
  process.stdout.write(`SAVED: ${pathToAbs(outFile)}\n`);
  if (trimmed.length === buf.length) {
    process.stdout.write(`(no-op: no trailing silence beyond ${thresholdDb} dB threshold)\n`);
  } else {
    process.stdout.write(`TRIMMED: ${buf.length} → ${trimmed.length} bytes (threshold ${thresholdDb} dB, tail ${tailMs} ms)\n`);
  }
  process.exit(0);
}

const handlers = {
  "status": cmdStatus,
  "config-show": cmdConfigShow,
  "config-set": cmdConfigSet,
  "config-clear": cmdConfigClear,
  "text2sound": cmdText2Sound,
  "variation": cmdVariation,
  "mono2stereo": cmdMono2Stereo,
  "looping": cmdLooping,
  "conversion": cmdConversion,
  "enhance": cmdEnhance,
  "trim-silence": cmdTrimSilence
};

// ---- Entry point (only when run as `node varco-sound.mjs ...`) ----------

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const sub = process.argv[2];
  if (!sub) {
    process.stderr.write(USAGE);
    process.exit(2);
  }
  if (sub === "--help" || sub === "-h") {
    process.stdout.write(USAGE);
    process.exit(0);
  }
  const handler = handlers[sub];
  if (!handler) {
    process.stderr.write(`unknown subcommand: ${sub}\n${USAGE}`);
    process.exit(2);
  }
  await handler(process.argv.slice(3));
}
