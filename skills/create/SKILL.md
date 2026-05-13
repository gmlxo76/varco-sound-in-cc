---
description: Generate or transform sound via VARCO Sound API — natural language routes to text2sound / variation / mono2stereo / looping / conversion / enhance based on input arity + intent
argument-hint: '[input.wav] [reference.wav] <natural language intent>'
allowed-tools: Bash(node:*)
---

# Create (varco-sound)

The single user-facing command for all sound work. Routes user intent + 0–2 audio inputs to one or more underlying VARCO Sound endpoints. You (the Claude Code agent) parse the request, pick the right endpoint(s), and call the dispatcher.

## Step 1 — Parse `$ARGUMENTS`

1. If `$ARGUMENTS` begins with `[Image #N]` (Claude Code's image-attach placeholder), strip it and warn the user: *"varco-sound only accepts audio files as input — image-to-sound is a GUI-only feature of sound.varco.ai, not the API."*
2. Whitespace-split with quoted-string preservation.
3. Classify each token:
   - Existing file path with `.wav` / `.mp3` / `.flac` / `.ogg` → **audio input**.
   - Existing file path with another audio-ish extension (`.m4a`, `.opus`) → also **audio input**, warn it may be rejected by VARCO.
   - Everything else → **natural language intent**.
4. Determine **arity** = number of audio inputs (0, 1, or 2).

## Step 2 — Route by arity + intent

### Arity 0 — generate from text

Primary: `text2sound`. Extract the clean sound description from the intent.

Detect chained post-processing in the same sentence (bilingual cues):

| Intent contains | Chain |
|---|---|
| `loop` / `seamless` / `루프` / `끊김 없이` / `반복` / `무한` | → `looping` |
| `stereo` / `spatial` / `wider` / `panned` / `입체` / `공간감` / `스테레오` | → `mono2stereo` |
| `denoise` / `clean` / `clear` / `noise` / `노이즈` / `잡음` / `깨끗` / `클린` | → `enhance` |
| `N variations` / `N개 변형` / `베리에이션 N개` | `text2sound num_sample=N` (no chain) |

Multiple cues → apply standard order (see §4).

### Arity 1 — transform single input

Map the intent verb to an endpoint:

| Intent contains | Endpoint |
|---|---|
| `loop` / `seamless` / `루프` / `끊김 없이` / `반복` | `looping` |
| `stereo` / `spatial` / `wider` / `입체감` / `공간감` / `스테레오` | `mono2stereo` |
| `denoise` / `clean` / `noise` / `노이즈` / `잡음` / `깨끗` | `enhance` |
| `variation` / `variants` / `베리에이션` / `여러 버전` / `다양` / `변형` | `variation` |

Multiple ops → chain in standard order.

If you can extract `num_sample` from the intent (e.g. "5개", "5 variations") for `variation`, pass `--num-sample N`. Default is 1.

If "강하게" / "stronger" / "강한 변형" → `--strength 2.0`. "살짝" / "slight" → `--strength 0.5`. Default unstated.

If you can identify a preserve range for `looping` (e.g. "1.5초부터 3초까지 살리고") → `--preserve-begin 1.5 --preserve-end 3.0`.

### Arity 2 — style transfer

First input = source, second = reference (unless intent explicitly reverses). → `conversion`.

Detect ratio cue:
- `slight` / `원본 유지` → `--ratio 0.5`
- `natural` / `비슷하게` (or unstated) → `--ratio 1.0`
- `fully` / `완전히` / `완전 다른` → `--ratio 1.5`

Detect denoise add-on: `+denoise` / `+노이즈 제거` → `--enhance`.

## Step 3 — Build the dispatcher call(s)

Single-call (no chain):

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/varco-sound.mjs" <subcommand> <args...> --output <user-or-default>
```

Each call ends with a `SAVED: <abs-path>` line on stdout; capture that for chaining.

## Step 4 — Chaining order (quality priority)

If multiple operations are requested in one invocation, reorder to this canonical sequence (cleaner outputs at each stage):

1. `enhance` (denoise first)
2. `conversion` (style transfer on clean source)
3. `variation` (apply after the source is shaped)
4. `mono2stereo` (channel expansion late)
5. `looping` (last — loop on final length)

Announce the chosen order in one line before dispatching. If the user objects, they can override per-call.

Chain implementation:

1. Create a temp dir for the invocation: `.varco-tmp/<UTC>-<6char-rand>/`
2. Each intermediate dispatcher call saves into that dir as `step1.wav`, `step2.wav`, …
3. Parse the `SAVED:` line from each call to know the absolute path for the next call.
4. The last call uses the user's requested final path (or the default `./varco-sounds/...`).
5. On full success, remove the temp dir.
6. On any chain step failure, halt the chain and tell the user where the intermediate file is so they can retry from that point.

## Step 5 — Auto post-processing (trim trailing silence)

**Default behavior:** every dispatcher endpoint call automatically trims trailing silence from the output WAV(s) before returning. This handles the structural quirk that VARCO `text2sound` / `variation` always return a fixed ~10-second payload — short outputs sit at the start with seconds of zero-padded tail. The trim uses a conservative -60 dBFS threshold and a 50 ms tail buffer so natural reverb decay survives.

You don't need to add anything for this to happen — it's the default.

**Opt out** when the user explicitly wants the raw VARCO output (e.g. "원본 그대로", "padding 살려", "trim 하지 마", "no trim", "raw"):

```bash
node "${CLAUDE_PLUGIN_ROOT}/scripts/varco-sound.mjs" <subcommand> <args...> --no-trim-silence
```

**Tune** when the user wants different aggressiveness:

| User intent | Add to dispatcher call |
|---|---|
| `덜 잘라` / `더 보수적` / `더 살려` | `--silence-threshold-db -70` (or `--silence-tail-ms 200`) |
| `더 잘라` / `더 깔끔하게` / `aggressive` | `--silence-threshold-db -50` (or -40) |
| `reverb tail 200ms 살려` | `--silence-tail-ms 200` |

When a trim happens, the dispatcher prints an extra `TRIMMED: <oldBytes> → <newBytes>` line after the `SAVED:` line — surface that to the user so they see what was cut.

## Step 6 — Default output paths

- If the user said "save to X" or "output X" in the intent → use X.
- If the user did not specify → `./varco-sounds/<UTC-timestamp>-<n>.wav` (dispatcher default).
- For `text2sound` / `variation` with `num_sample > 1` and a single `--output foo.wav`, dispatcher writes `foo_1.wav`, `foo_2.wav`, ….
- For path collisions (file already exists), dispatcher auto-versions: `foo.wav` → `foo-v2.wav`.

## Edge cases

| Situation | Do |
|---|---|
| Path contains spaces | Require user to quote. `/varco-sound:create "my sound.wav" "..."`. |
| No key configured | Dispatcher exits 1 before any HTTP. Surface: *"Run `/varco-sound:config <key>` first."* |
| 401 / 403 from VARCO | Dispatcher exits 2. Suggest re-entering the key. |
| Ambiguous 1-input intent ("좀 더 좋게") | Ask the user which operation: enhance / mono2stereo / conversion. Don't guess. |
| Mention of unsupported endpoint (`image2sound`, `video2sound`) | Explain those are GUI-only on sound.varco.ai. Offer to run `text2sound` instead with a prompt the user provides. |
| Image file attached (`[Image #N]` or `.png`/`.jpg`) | Reject — varco-sound takes audio only. |

## Dispatcher subcommand reference

Each is atomic. You call one or more in sequence.

| Subcommand | Args |
|---|---|
| `text2sound` | `<prompt>` `[--output PATH]` `[--num-sample N]` `[--version v1|v2]` |
| `variation` | `<input>` `[--output PATH]` `[--num-sample N]` `[--strength F]` `[--include-begin T]` `[--include-end T]` |
| `mono2stereo` | `<input>` `[--output PATH]` |
| `looping` | `<input>` `[--output PATH]` `[--preserve-begin T]` `[--preserve-end T]` |
| `conversion` | `<source>` `<reference>` `[--output PATH]` `[--ratio F]` `[--enhance]` |
| `enhance` | `<input>` `[--output PATH]` |
| `trim-silence` | `<input>` `[--output PATH]` `[--threshold-db F]` `[--tail-ms N]` |

All endpoint subcommands additionally accept `--no-trim-silence`, `--silence-threshold-db F`, `--silence-tail-ms N` for controlling the auto-trim post-processing step (see §5).

Each emits `SAVED: <abs-path>` on success (one line per output file), or stderr + non-zero exit on failure. Exit code legend:

| Code | Meaning |
|---|---|
| 0 | success |
| 1 | no API key configured |
| 2 | auth (401/403) — also: missing input file |
| 3 | bad request (400) |
| 4 | validation error (422) |
| 5 | server error (500 after retry) |
| 6 | network error |
| 7 | malformed response |
| 8 | unsupported WAV format (trim-silence path) |

## Cost note

Each non-chain dispatcher call = 1 VARCO credit unit (varies by endpoint). Chaining 3 ops = 3 calls. Surface a rough estimate to the user if they're chaining heavy ops on long audio.
