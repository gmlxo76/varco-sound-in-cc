# varco-sound-in-cc

[![License](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)
[![Node](https://img.shields.io/badge/node-%3E%3D18.18-brightgreen.svg)](https://nodejs.org)

> 🇰🇷 한국어 자세한 사용 가이드: [GUIDE.md](GUIDE.md)

Claude Code plugin that wraps NCSoft **VARCO Sound** REST API as three slash commands. The user-facing surface is intentionally minimal — `status`, `config`, and **`create`**. All six underlying VARCO Sound endpoints (text2sound, variation, mono2stereo, looping, conversion, enhance) are routed automatically by the `create` command's SKILL.md based on natural-language intent and input arity.

Sibling structural pattern to [`codex-image-in-cc`](https://github.com/gmlxo76/codex-image-in-cc) — same dispatcher / skill / marketplace conventions. **Not a fork** — independent implementation that calls VARCO directly over HTTPS.

## Requirements

- Claude Code with plugin support.
- Node.js 18.18 or later (uses the built-in `fetch`).
- A VARCO API key (`openapi_key`). Sign up at [api.varco.ai](https://api.varco.ai).

No Codex CLI required. No Python required. No external runtime dependencies.

## Install

### From GitHub

```bash
claude plugin marketplace add gmlxo76/varco-sound-in-cc
claude plugin install varco-sound@varco-sound-in-cc
```

### From a local clone

```bash
git clone https://github.com/gmlxo76/varco-sound-in-cc.git
cd varco-sound-in-cc
claude plugin marketplace add "$PWD"
claude plugin install varco-sound@varco-sound-in-cc
```

Then restart Claude Code if needed. Default install scope is `user`; pass `--scope project` or `--scope local` to limit installation.

## Plugin skills

Four user-invoked slash commands:

| Command | Purpose |
|---|---|
| `/varco-sound:status` | Node / plugin version / API key state / readiness. Does not call VARCO. |
| `/varco-sound:config` | Save / show / clear API key (or use `VARCO_OPENAPI_KEY` env var). |
| `/varco-sound:create` | Single command for all sound work. Agent routes 0–2 audio inputs + natural language to 1+ of VARCO's 6 endpoints. Auto-trims trailing silence from every output. |
| `/varco-sound:trim` | Trim trailing silence from any PCM 16-bit mono WAV file. Useful for cleaning external WAVs you didn't generate via VARCO. |

## First-time setup

```bash
/varco-sound:config sk_your_api_key_here
/varco-sound:status
# → Ready: yes
```

Or set the env var (preferred for CI / automation):

```bash
export VARCO_OPENAPI_KEY=sk_your_api_key_here
```

## Usage examples

```bash
# Pure text-to-sound
/varco-sound:create "어두운 동굴 속 물방울 떨어지는 소리"

# Text-to-sound + chained looping
/varco-sound:create "공포 BGM, 끊김 없이 루프되게"

# Modify a single input (agent picks the right endpoint)
/varco-sound:create wind.wav "노이즈 빼줘"
/varco-sound:create wind.wav "끊김 없이 루프되게"
/varco-sound:create wind.wav "모노라서 평면적이야 입체감 줘"
/varco-sound:create wind.wav "베리에이션 5개"

# Chained transforms
/varco-sound:create wind.wav "노이즈 빼고 루프"
# → enhance → looping (quality-priority order, announced before dispatching)

# Style transfer (two inputs)
/varco-sound:create source.wav reference.wav "톤을 ref처럼"
/varco-sound:create source.wav reference.wav "원본 유지 + 노이즈 제거"

# Explicit endpoint name (overrides intent inference)
/varco-sound:create wind.wav "variation 5개"
```

## How `create` routes (summary)

| Input arity | Intent | → VARCO endpoint(s) |
|---|---|---|
| 0 | text only | `text2sound` (+ optional chain to `looping` / `mono2stereo` / `enhance`) |
| 1 | "loop" / "루프" | `looping` |
| 1 | "stereo" / "입체감" | `mono2stereo` |
| 1 | "noise" / "노이즈" | `enhance` |
| 1 | "variation" / "베리에이션 N개" | `variation` |
| 1 | multiple ops | chain in quality-priority order |
| 2 | "convert" / "이거처럼" | `conversion` |

Full routing logic, bilingual keyword tables, chaining details, and dispatcher reference: [`skills/create/SKILL.md`](skills/create/SKILL.md).

## Auto-trim of trailing silence (v0.2.0)

VARCO `text2sound` / `variation` return a fixed ~10-second WAV regardless of prompt — short outputs sit at the start with seconds of zero-padded tail. Every endpoint in this plugin now automatically removes that padding as the final step, using a conservative `-60 dBFS` threshold and a `50 ms` tail buffer (so natural reverb decay survives). You'll see an extra `TRIMMED: <oldBytes> → <newBytes>` line on stdout when a trim fires.

Opt out per call:
```bash
/varco-sound:create "..." --no-trim-silence    # raw VARCO output
```

Tune aggressiveness:
```bash
# More conservative (preserves longer reverb tails)
/varco-sound:create "..."  with --silence-threshold-db -70

# More aggressive (tighter clip, may cut quieter tails)
/varco-sound:create "..."  with --silence-threshold-db -50
```

Or manually trim an arbitrary WAV file:
```bash
/varco-sound:trim path/to/your-recording.wav
/varco-sound:trim input.wav output.wav    # leave input untouched, write trimmed copy
```

## What's intentionally not supported

| Feature | Why not |
|---|---|
| Image-to-sound, video-to-sound | GUI-only on `sound.varco.ai`; not exposed via the B2B API |
| Multi-track output | API returns mixed audio only; multitrack is a GUI feature |
| Job polling / webhooks | API is synchronous |
| Credit balance fetch | No endpoint for it |
| Batch orchestrator (`sound-pipeline`) | Reserved for v0.2+. Iterate with repeat `create` calls for now. |

See [`docs/superpowers/specs/2026-05-13-varco-sound-in-cc-design.md`](https://github.com/gmlxo76/varco-sound-in-cc/blob/main/docs) (in the spec) for the full design.

## Development

```bash
npm test                  # node --test on all tests/*.test.mjs
npm run validate:plugin   # claude plugin validate .
npm run status            # smoke-test the dispatcher
```

After editing plugin skills during a `claude --plugin-dir .` session, run `/reload-plugins`.

The dispatcher is a single file (`scripts/varco-sound.mjs`) with one subcommand handler per VARCO endpoint plus diagnostic / config subcommands. All HTTP I/O lives there; intelligence (intent routing, chaining) lives in `skills/create/SKILL.md`.

## License

[Apache-2.0](LICENSE).

Built independently. Not affiliated with or endorsed by NCSoft / NC AI.
