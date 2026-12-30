# Dictation conformance lane

A periodic, local check that the production dictation backends keep their
promises: the same protocol, the same latency bars, on both the web host and the
Linux native host. It drives the **production** code (the web half uses
`createWebRecognizerHost` and `cacheModelFiles` as shipped, no reimplementation)
and records a trace per model that a single report turns into one table.

It is never part of CI. It needs real models, a real browser with a fake audio
device, and (for the native half) a Linux machine, so it runs on demand and on a
schedule, not on every pull request.

## What it proves

- **The event contract holds.** Exactly one `stopped`, it is last, no event after
  it, a final is never repeated, and no error events.
- **First partial comes quickly.** The first partial lands within 0.7 s of the
  true speech onset (measured from the WAV itself, not from the engine's own
  clock) for every model except Tiny Spanish.
- **Finals land quickly.** Final line latency p50 is at or under 300 ms.
- **The UI stays responsive while dictating.** No main-thread long task over
  50 ms, and no key event over 16 ms, on the web.
- **Native stays cheap.** The native Tiny English model spends at most 45% of
  one core.

## Prerequisites

- `pnpm fetch:dictation --test-assets`: the Moonshine WASM runtime, the Linux
  native runtime, the models and the test WAVs, into `vendor/moonshine/`.
- A local `ffmpeg` (used when assembling the test assets).
- Playwright Chromium: `pnpm exec playwright install chromium`.
- The native half runs on Linux only.

## Run

```bash
pnpm conformance:dictation
```

That builds the harness, runs the web half, runs the native half (Linux), and
prints the report with the bars.

One model, web only:

```bash
node scripts/dictation-conformance/web.mjs moonshine-tiny-en-260821
```

Firefox instead of Chromium. It plays the test WAV as the microphone through a
stubbed `getUserMedia`, and counts late 10 ms timer ticks as long tasks because
Firefox does not report them:

```bash
node scripts/dictation-conformance/web.mjs --firefox tinyasr-en-es-it-pt-0b8ad96
```

One model, native only:

```bash
cd src-tauri && CONFORMANCE_MODELS=moonshine-tiny-en-260821 \
  cargo test --release dictation::runner::tests::conformance -- --ignored --nocapture
```

The report on its own:

```bash
python3 scripts/dictation-conformance/report.py
```

`web.mjs` accepts several ids (`node scripts/dictation-conformance/web.mjs a b`)
and defaults to every catalog id that runs on the web.

## Output

- `vendor/moonshine/conformance/harness-dist/`: the built harness page, with `models/` linked to `vendor/moonshine/models/`
  so the page installs models same-origin.
- `vendor/moonshine/conformance/web-<modelId>.json`: the web trace
  (`web-firefox-<modelId>.json` from Firefox). A multilingual model runs once per
  Dictation Language, as `<modelId>-<language>`, on both halves.
- `vendor/moonshine/conformance/native-<modelId>.json`: the native trace.

All of `vendor/` is git-ignored, so none of these are committed.

The trace format is shared by both halves: `summary` (load time, CPU, long
tasks, typing event max, contract violations), `events` (level events omitted),
and `trace` (one entry per final with `firstTextAudio`, `completedAudio`,
`finalLatencyMs`, `text`). Report and bars live in `report.py`; the onset
detector and matching rule in `onsets.py`.

## Bars

| Bar | Scope |
| --- | --- |
| First partial from onset p50 <= 0.7 s | every model except `moonshine-tiny-es*` (shown, marked `recorded`) |
| Final p50 <= 300 ms | every model |
| Long tasks > 50 ms == 0 | web |
| Typing event max <= 16 ms | web (Event Timing records only events >= 16 ms, so `0` means every key event was faster) |
| CPU <= 45% of one core (spec: 40%; Tiny English measures 38 to 41% run to run) | native, `moonshine-tiny-en*` |
| Contract clean | every trace |

`report.py` exits non-zero and lists every failed bar. When a bar fails, the
number is reported as it is; the thresholds are not adjusted to make it pass.

## Phrase lane (issue #285)

Proves the default Spoken Punctuation and Voice Command phrases with a real
voice: per-phrase hit rate for every Fast and Accurate model, and a prose set
that must type as text.

### What is recorded

106 English and 105 Spanish short lines, around three minutes per Dictation
Language (`src/test/support/dictation-phrase-set.ts`):

- **Voice Commands.** Every default phrase is a verb crossed with a target, so
  the script says each verb and each target at least once inside a real
  command. A default phrase no clip says is *inferred*: it scores its verb's
  hit rate times its target's. The report marks recorded and inferred rows.
  A demonstrative mark phrase ("bold that") is recorded as a whole clip and
  scored from it alone, never inferred: no clip, no row.
- **Spoken Punctuation** rides in carrier sentences, several phrases per clip.
  Each phrase is scored on its own (a table where only it acts), and English
  marks count even though they are off by default: an author may switch them on.
- **Prose** must not be misheard into an action. A sentence that runs something
  on its own text ("empezar la lista") is a command said alone, which the
  whole-line rule runs by design (ADR 0015); the report lists those apart and
  they do not fail the bar.
- **App phrases** (issue #324). Thirteen whole-line app commands per language
  (go to notes, sync now, the focus keys, Click by Name), each recorded as a
  whole clip and scored as a whole clip, never inferred. A missing clip is
  reported as *not recorded* and never fails the bar.
- **Names** (issue #274). Ten prose lines per language carrying unusual names
  and jargon (invented characters and places, rare personal names, technical
  terms), recorded last so a rerun of the recorder adds only them. Only the
  name words are scored, and only as exact written forms: case and accents
  count, and a name the model starts a new line with is typed in lowercase
  (the Interpreter lowercases a line that continues a sentence), so it misses.
  The report gives each model's name hit rate and, per line, what each take
  typed. A missing clip is *not recorded*; the names tier never fails the bar.
- **Names said alone** (issue #274). Each name of the names tier once, on its
  own: the Phrase Recording an author would make. `score.ts
  --vocabulary-from-clips` builds each run's Dictation Vocabulary from these
  clips. Never scored, never missing.

No heard forms ship yet for the click word, the numbers, or the focus keys:
English Fast hears "two" as "to" and "three" as "free" in E2E text-to-speech,
but TTS is not the author's voice, so a heard form gets added only once the
author's recordings show the same mishearing on more than one clip or model,
like any other heard form.

The gate lane (`phrase-conformance.test.ts`) fails when a default verb, target,
or Spoken Punctuation phrase is added without a line in the script.

### Record

```bash
pnpm record:dictation-phrases en     # then es
```

One continuous capture through `arecord`: read the line, press Enter, read the
next. `r` redoes the current line, `b` goes back one, `q` stops (a rerun
resumes). `--take 2` records a second take next to the first; takes average.
`--device <alsa name>` picks a microphone (`arecord -L` lists them). Clips land
in `vendor/moonshine/phrases/<lang>/` and are never committed.

### Score

```bash
pnpm conformance:dictation:phrases
```

The native half transcribes every clip with each model (the production engine,
fed faster than real time) into `vendor/moonshine/conformance/phrases-<id>.json`;
`scripts/dictation-phrases/score.ts` runs the lines through the production
Dictation Command Interpreter and writes `phrases-report.md` next to them.

To score the names tier after a Dictation Vocabulary, the baseline the context
biasing spike must beat (issue #274), pass the Vocabulary as a JSON file shaped
like the setting. Build it the way an author would: one Phrase Recording per
name in Settings → Dictation, each heard form paired with the name's written
form. A written form is typed exactly as entered, even at the start of a line.

```bash
pnpm exec tsx scripts/dictation-phrases/score.ts --vocabulary vocabulary.json
# vocabulary.json: { "en": [{ "heard": "shivawn", "written": "Siobhan" }], "es": [] }
```

The Vocabulary applies to the names tier only; every other tier scores the
shipped defaults, so the bars are unchanged by it.

Context biasing runs (issue #274, discarded; numbers and commands in
`docs/research/dictation-context-biasing.md`) set `BIAS_LABEL`,
`BIAS_KEYTERMS`, `BIAS_CONTEXT` and `BIAS_BOOST` on the native lane, then score
with `--label <label>`.

| Bar | Scope |
| --- | --- |
| Hit rate over every default phrase >= 80% | Accurate models of `SHIP_BAR_LANGUAGES` (Spanish) |
| Misheard prose triggers == 0 | every model |
| No clip missing | every model |

English is reported but not gated: its recordings are a non-native speaker's
and the misses are accent, not phrasing.

A default phrase under the bar on Accurate gets a heard form or is removed
(issue #285); the report lists them with what the model heard. A heard form is
how the models write a default word when they mishear it the same way every
time: `heard` in `VOICE_VOCABULARY` (a verb or target, tried only after the line
as heard fails to match) and `heard` on a Spoken Punctuation entry (heard →
the phrase it stands for). Add one only when the recordings show the same
mishearing on more than one clip or model; a one-off miss ("alinear zen") stays
under the bar. Carriers use common words: an unknown word makes the model end
the line before it.

## Candidate models (issue #663)

`sherpa_phrases.py` runs a model from `candidates.json` through sherpa-onnx's
Python package over the same phrase clips and control clips, and writes the
shapes the lanes above read: `phrases-<id>-<lang>.json` for `score.ts` and
`native-<id>-<lang>.json` for `report.py`. One model and language per process,
so peak RSS is that model's.

```bash
cd vendor/moonshine && uv venv .venv-sherpa && uv pip install -p .venv-sherpa/bin/python sherpa-onnx==1.13.8 numpy soundfile
# model files, individually, at the pinned commit in candidates.json, into
# vendor/moonshine/models/sherpa/<dir>/; plus silero_vad.onnx from the
# k2-fsa/sherpa-onnx asr-models release into vendor/moonshine/models/sherpa/
vendor/moonshine/.venv-sherpa/bin/python -I scripts/dictation-conformance/sherpa_phrases.py canary-180m-flash-int8 es
pnpm exec tsx scripts/dictation-phrases/score.ts   # candidates score beside the catalog
python3 scripts/dictation-conformance/report.py
```

An offline (non-streaming) model types one line per pause, as the app would:
Silero VAD cuts the lines (`--min-silence`, default 0.5 s) and each line is
decoded once, so it has no partials and its "first partial" in `report.py` is
the finished line. `--whole-clip` decodes each phrase clip as one line;
`--lines-from <trace>` cuts the control clip where another run's lines end
(Moonshine Small's), to time decoding on the same lines. A streaming model is
fed 160 ms chunks with sherpa's endpoint rules and its stream `language` set.
