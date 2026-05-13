# Changelog

All notable changes to this project will be documented in this file. Format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); semver per [SemVer](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.2.0] - 2026-05-13 — auto-trim trailing silence + /varco-sound:trim command

### Added

- **`/varco-sound:trim <input.wav> [output.wav]`** — new 4th slash command. Trims trailing silence from PCM 16-bit mono WAV files (in-place by default, or to a separate file with the second argument or `--output`). Natural-language tuning of threshold / tail buffer supported. Useful for cleaning external WAVs you didn't generate via VARCO.
- **`trim-silence` dispatcher subcommand** — 1:1 backing for the slash command. `node varco-sound.mjs trim-silence <input> [--output PATH] [--threshold-db -60] [--tail-ms 50]`. 0 credits, pure local WAV header rewrite.
- **Auto-trim on every endpoint** — `text2sound` / `variation` / `mono2stereo` / `looping` / `conversion` / `enhance` now automatically apply `trim-silence` to each saved output as the final step. Conservative -60 dBFS threshold + 50 ms tail buffer preserves reverb decay. New `TRIMMED:` stdout line reports byte savings when a trim actually fires.
- **Per-call overrides** — every endpoint accepts `--no-trim-silence` (opt out), `--silence-threshold-db F` (default -60), `--silence-tail-ms N` (default 50).
- **Exit code 8** for unsupported WAV format (non-PCM-16-bit-mono) on the `trim-silence` path.

### Why

VARCO `text2sound` and `variation` return a structurally fixed ~10-second WAV regardless of prompt content — short outputs (clicks, blips, single hits) sit at the start with seconds of zero-padded tail. Users had to manually trim every output to get a usable file. The plugin now handles this as the final step of every operation.

### Notes

- Only **trailing** silence is trimmed. Leading silence is untouched — VARCO doesn't front-pad.
- v0.2.0 supports PCM 16-bit mono WAV only. Stereo / 24-bit / float / MP3 / FLAC return exit 8 with a clear message. Multi-format support is roadmapped for v0.2.1+.
- All-silence input is preserved at a 100 ms minimum rather than collapsed to an empty WAV.
- Sibling spec doc: `docs/superpowers/specs/2026-05-13-varco-sound-trim-silence-design.md` in the Night Hunters consumer repo.

## [0.1.1] - 2026-05-13 — fix API base URL + header name

### Fixed

- **Base URL** corrected from `https://api.varco.ai` (docs host, returns 301 to /en/error/404) to `https://openapi.ai.nc.com` (actual API host per the VARCO Authentication reference page).
- **Auth header name** changed from `openapi_key` (lowercase, as listed in each endpoint's per-parameter table) to `OPENAPI_KEY` (uppercase, as shown in the canonical Authentication reference example). HTTP headers are case-insensitive on the wire, but matching the canonical form avoids ambiguity for any picky middleware.
- Unit test in `tests/http.test.mjs` updated to assert the new base URL and header casing.

### Notes

- Discovered when calling `text2sound` from the live plugin returned an HTML 301 redirect to `/en/error/404` instead of a JSON audio payload — confirmed via direct `curl` probe to `https://openapi.ai.nc.com/sound/varco/v1/api/text2sound` (correct response: JSON array with base64 WAV body).
- `VARCO_BASE_URL` env var still overrides the default if needed.

## [0.1.0] - 2026-05-13 — initial release

### Added

- `/varco-sound:status` — diagnostic (Node version, plugin version, API key source/mask, readiness). Does not call VARCO.
- `/varco-sound:config` — three forms (`<key>` to save, no args to show, `clear` to delete). Saves to `~/.config/varco-sound-in-cc/config.json` (POSIX) or `%APPDATA%\varco-sound-in-cc\config.json` (Windows), permissions 0600 on POSIX.
- `/varco-sound:create` — single user-facing command that routes natural language + 0–2 audio inputs to one or more of VARCO Sound's 6 endpoints (text2sound, variation, mono2stereo, looping, conversion, enhance), chaining in quality-priority order when multiple operations are requested.
- Node dispatcher with 1:1 subcommand wrappers per VARCO endpoint (`text2sound`, `variation`, `mono2stereo`, `looping`, `conversion`, `enhance`) plus `status`, `config-show`, `config-set`, `config-clear`.
- Bilingual (Korean / English) intent keyword tables in `skills/create/SKILL.md`.
- Unit tests for argv parsing, config resolution + masking, HTTP wrapper with retries, base64 audio I/O, filename collision versioning, multi-sample `_N` suffix, exit-code mapping (1 no-key, 2 auth, 3 bad-request, 4 validation, 5 server, 6 network, 7 malformed-response).
- Apache-2.0 LICENSE and NOTICE crediting structural lineage to the `codex-image-in-cc` family.

### Notes

- No external runtime dependencies. Node 18+ built-in `fetch` only.
- No batch orchestrator (`sound-pipeline`) in this release — see design spec §10 for future work.
- Image-to-sound / video-to-sound input not supported (currently GUI-only on `sound.varco.ai`).
- Multi-track output not supported (API returns mixed audio only).
- Authentication: `openapi_key` HTTP header. Resolution priority: `VARCO_OPENAPI_KEY` env var > plugin-managed config file.
- Override the API base URL via `VARCO_BASE_URL` env var if needed (defaults to `https://api.varco.ai`).
