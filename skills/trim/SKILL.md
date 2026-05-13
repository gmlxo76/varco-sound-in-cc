---
description: Trim trailing silence from a WAV file — useful for cleaning external WAV files; auto-runs after every /varco-sound:create call by default
argument-hint: '<input.wav> [output.wav]'
allowed-tools: Bash(node:*)
---

# Trim (varco-sound)

Removes trailing silence (zero-padded tail) from a PCM 16-bit mono WAV file using a conservative -60 dBFS threshold by default, preserving a 50 ms tail buffer so natural reverb decay survives.

**Note:** This trim runs automatically after every `/varco-sound:create` call (and after every direct dispatcher endpoint call). This command exists for **explicit one-off trimming of external WAVs** — files you didn't generate via VARCO but want to clean.

## Parse `$ARGUMENTS`

1. If `$ARGUMENTS` begins with `[Image #N]`, strip and warn: *"varco-sound takes audio only."*
2. Whitespace-split with quoted-string preservation.
3. Classify tokens:
   - First existing file path with `.wav` extension → **input audio**.
   - Second existing-or-not-existing path with `.wav` → **output path**.
   - Other tokens → **natural language tuning** (see below).

## Natural language tuning

| User intent | Flag |
|---|---|
| `덜 보수적으로` / `더 잘라` / `aggressive trim` | `--threshold-db -50` (or -40 for very aggressive) |
| `더 보수적으로` / `더 적게 잘라` / `gentle trim` | `--threshold-db -70` |
| `tail 200ms` / `reverb 더 살려` | `--tail-ms 200` |
| `tail 짧게` / `tighter` | `--tail-ms 20` |

If the user requests "원본 그대로" / "자르지 마", explain that this command's purpose IS to trim — suggest they simply not run it.

## Build the dispatcher call

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/varco-sound.mjs" trim-silence <input> [--output OUT] [--threshold-db F] [--tail-ms N]
```

- 1 audio path only → in-place trim (overwrites input).
- 2 audio paths → first is input, second is output. Use `--output <second>`.
- Defaults: `--threshold-db -60 --tail-ms 50`.

## Output

Dispatcher prints to stdout:
- `SAVED: <abs-path>` — final file path.
- `TRIMMED: <oldBytes> → <newBytes> bytes (threshold X dB, tail Y ms)` — if anything was trimmed.
- `(no-op: no trailing silence beyond threshold)` — if input had no silence to trim.

Show the stdout verbatim. Exit codes:

| Code | Meaning |
|---|---|
| 0 | success |
| 2 | input file not found |
| 8 | unsupported WAV format (non-PCM, non-16-bit, non-mono) — v0.2.x limits |

## Limitations (v0.2.x)

- WAV only. PCM 16-bit mono only. Stereo / 24-bit / 32-bit float / MP3 / FLAC return exit 8 with a clear message.
- Trims only **trailing** silence. Leading silence is untouched (VARCO outputs don't have it).
- All-silence input is preserved at a 100 ms minimum, with a stderr warning, rather than collapsed to an empty WAV.
