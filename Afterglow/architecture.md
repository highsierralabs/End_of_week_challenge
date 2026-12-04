# Afterglow: architecture

Afterglow is a synth studio in the browser. A visitor opens a finished song or asks for a new one,
changes its patterns on a step grid and a piano roll, turns the knobs of three synthesized
instruments, mixes it through chorus, tape delay and reverb, watches a scene move with it, and
takes it away as a WAV, a link or a video. Everything heard is computed in the page: no samples,
no audio libraries, no requests after the first load.

`§n` in plans and code comments means section n of this file.

## 1. What the operator asked for

| Answer | Consequence |
|---|---|
| Afterglow, a synth studio | Step sequencer, modeled synths, drum machine, mixer, export |
| Opus and Codex Astra build; the orchestrator integrates | Work is cut into plans with disjoint paths against frozen contracts (§3, §9) |
| Desktop and phone alike | One responsive layout, pointer events everywhere, both widths in the smoke test (§7) |
| Balanced build-out | The backlog (`plans/BACKLOG.md`) mixes depth, content and finish |
| Demo songs, key lock and a composer | §6 |
| Neon grid look | §7 |
| Visualizer with video | §8 |

## 2. Stack

| Choice | Why |
|---|---|
| TypeScript 6, strict, `noUncheckedIndexedAccess` | The contracts are types; several agents write against them at once |
| Vite 8 | Static output with relative URLs (`base: './'`), worklet and worker bundling |
| Preact 11 and `@preact/signals` | A studio is many small controls bound to one song; signals redraw only what changed. About 5 kB. The only runtime dependencies |
| One AudioWorklet running our own DSP | Sample-accurate sequencing, a real ladder filter, and the same code in Node tests and in export (§4). Web Audio's built-in nodes can do none of the three |
| Raw WebGL2 for the visualizer | A few full-screen and instanced passes; no scene graph needed |
| Canvas 2D for the piano roll and drum grid | Hundreds of cells redrawn while dragging; DOM would be slower and harder to hit-test |
| vitest in Node, Playwright in GPU Chromium | Unit tests for every pure layer; the smoke test drives the built site under `/afterglow/` |
| System fonts | No external requests, nothing to license |

Node `>=24.14.1 <25`. Versions are pinned exactly in `package.json`; `AGENTS.md` lists them.

## 3. Layers

```
src/contracts   types, constants, the few pure helpers everyone must agree on        frozen
src/dsp/core    oscillators, filters, envelopes, delay lines, noise, FFT (tests)     pure
src/dsp/sub     the subtractive synth        src/dsp/fm     the FM synth              pure
src/dsp/drums   the drum machine             src/dsp/fx     the effects rack          pure
src/dsp/engine  sequencer, mixer, offline render: the studio as messages in, samples out   pure
src/dsp/registry.ts   the one list of instruments and the rack (orchestrator's)
src/composer    writes drums, bass, chords, arpeggios and leads from a seed          pure
src/presets     instrument patches and drum kits (data)
src/demos       the demo songs and the "new song" builder (data + composer)
src/state       song edits as pure functions, undo, the signal store, storage, share links
src/audio       main-thread host: AudioContext, worklet, analyser, WAV, export worker, recorder
src/ui/kit      knob, fader, button, toggle, select, dialog, tabs; theme.css
src/ui/...      the views: top bar, song, clip editors, instrument, mixer, export, tour
src/viz         visualizer scenes, palettes, the stage that runs them
src/app         entry point and wiring
```

Rules, enforced by `eslint.config.js` where they can be:

- **Pure layers** (`contracts`, `dsp`, `composer`) import only each other, never the DOM, a clock
  or `Math.random`. Randomness comes from a seeded generator (`src/dsp/core`), so a song renders
  to the same samples every time.
- **`src/contracts` is frozen.** A change is a contract change request to the orchestrator,
  recorded in `plans/T00-foundation.md`.
- **The song is plain immutable JSON** (`contracts/song.ts`). Every edit makes a new `Song`
  through a function in `src/state`; nothing else writes one.
- **The engine is the only thing that makes sound**, and the host is the only thing that talks
  to it. Views call the host through the store, never the worklet.

## 4. Sound

**One engine, three homes.** `src/dsp/engine` implements `EngineCore`: `handle(message)`,
`process(left, right)`, `drain()`. The AudioWorklet processor wraps one for playback; the export
worker wraps one and runs it faster than real time; vitest wraps one in Node. A WAV is therefore
made by the same engine from the same song as what the visitor heard, rendered from a fresh
start, and timing, tuning and levels are tested without a browser. It is not sample-identical to
a live playing: modulation runs free while the transport is stopped, as on hardware, so a live
LFO is wherever it had got to when Play was pressed (review finding 6, `docs/reviews/`).

**Time.** 6 ticks to a 16th step, 96 to a bar (`contracts/music.ts`). The engine converts ticks to
samples with the tempo and the one swing function `swingTick`, and splits its 128-frame block at
every event, so a note starts on its exact sample.

**Song to events.** For each track, the section's clip loops for the section's length. With the
arpeggiator on, held clip notes are turned into a run by the rule in `ArpSettings`. Drum tracks
use the note's pitch as a lane index.

**Signal path.**

```
track: instrument -> low cut -> level, pan -> pump (ducked by kick hits) -+-> master sum
                                                                          +-> chorus / delay / reverb sends
rack:  sends -> chorus, tape delay, reverb -> added to master sum
       master sum -> glue compressor -> tape saturation -> limiter -> out
```

The pump is an envelope the engine restarts on every kick (lane 0 of a drum track), not a
compressor: it is exact, cheap and the same in export.

**Instruments** (each publishes a `ParamSpec` table; panels and presets are drawn from it):

- `drums`: twelve synthesized lanes (analog-style kick, snare, clap, rim, hats, three toms,
  cowbell, crash, ride), each with tune, decay, tone, level and pan, and a gated room for the
  snare, clap and toms inside the instrument.
- `sub`: a subtractive synth, mono or 8-voice poly: two band-limited oscillators with pulse
  width modulation and sync, a sub oscillator, noise, a 4-pole ladder filter with drive, two
  envelopes, an LFO, unison, glide.
- `fm`: a four-operator FM synth with eight algorithms and feedback, for bells, electric
  pianos and hard basses.

**Budget.** The worklet has 2.67 ms per 128 frames at 48 kHz. Target: a full eight-track song
under 35% of that on the development machine and under real time on a mid-range phone. Process
loops do not allocate.

## 5. State

`src/state` holds the song in one signal. Edits are pure functions `(song, ...args) => Song`
applied through `store.edit(label, fn)`, which records undo history (coalescing a drag into one
step), saves to `localStorage` after a pause, and hands the new song to the host. Knob drags use
the host's fast path (`setParam`) while moving and one `edit` on release.

A share link is the song as JSON with short keys, deflated (`CompressionStream`) and
base64url-encoded in the URL fragment: `#s=...`. Nothing is sent to a server. Loading validates
and repairs: a link is untrusted input.

## 6. Help for people who do not write music

- **Demo songs** (`src/demos`): finished, original songs to open and take apart.
- **Key lock**: the piano roll offers only the notes of the song's key (`song.keyLock`), and
  the composer writes only in key.
- **The composer** (`src/composer`): pure functions from a seed, a style, the key and a chord
  progression to notes: a drum pattern with fills, a bass line, voiced chords, an arpeggio source,
  a lead with a repeating motif. The studio uses it for "new song", for "write this part again"
  and for "vary".

All music here is original. No part reproduces an existing song's melody, bass line or lyrics;
common progressions and drum idioms of the genre are the shared vocabulary they have always been.

## 7. Look and layout

Neon grid: flat near-black panels on a dark indigo ground, thin glowing rules, lit pads. Colour
means something: each track role has one hue (drums magenta, bass orange, chords violet,
arp cyan, lead yellow, pad teal, keys green, fx white) used for its clips, pads, meters and knobs.
Tokens live in `src/ui/kit/theme.css`; views use the tokens, never raw colours.

One layout, two shapes. At 900 px and wider: top bar, the song grid on the left, the selected
clip's editor in the middle, the instrument and mixer below or beside, the visualizer in a dock.
Narrower: the same views as full-width tabs with a bottom tab bar, and the transport always in
reach. All input is pointer events; every control works by keyboard and has an accessible name;
`prefers-reduced-motion` stills the visualizer's camera and the UI transitions.

Audio starts on the first gesture (a "Start" overlay), as browsers require.

## 8. Picture and take-away

`src/viz` runs one `VizScene` at a time on a WebGL2 canvas, fed a `VizFrame` (beat phase, drum
impulses, per-track levels, recent notes, spectrum, waveform, chord root) by the host. Scenes are
original; palettes are shared. A play mode shows the scene full screen with the song title.

- **WAV**: rendered off line by the engine in a worker, 16-bit stereo at 48 kHz, with the tail.
- **Link**: §5.
- **Video**: the scene canvas (`captureStream`) and the master output (`MediaStreamDestination`)
  recorded together by `MediaRecorder` while the song plays once, saved as WebM or MP4 as the
  browser offers.

## 9. Tasks

Each path belongs to exactly one plan in `plans/` (`owns:` in its frontmatter;
`npm run plans:check` proves no overlap). The first version is T00 to T18; later units are added
as plans and listed in `plans/BACKLOG.md`.

| Plan | Paths | Builder |
|---|---|---|
| T00 foundation | `src/contracts/`, `src/dsp/registry.ts`, configs, `scripts/check-task.mjs`, docs | orchestrator |
| T01 dsp-core | `src/dsp/core/` | Opus |
| T02 sub synth | `src/dsp/sub/` | Opus |
| T03 fm synth | `src/dsp/fm/` | Astra |
| T04 drums | `src/dsp/drums/` | Opus |
| T05 fx rack | `src/dsp/fx/` | Astra |
| T06 engine | `src/dsp/engine/` | Opus |
| T07 audio host | `src/audio/` | Opus |
| T08 state | `src/state/` | Astra |
| T09 composer | `src/composer/` | Astra |
| T10 ui kit | `src/ui/kit/`, `dev/kit.*` | Opus |
| T11 visualizer | `src/viz/`, `dev/viz.*` | Opus |
| T12 presets | `src/presets/` | Astra |
| T13 demos | `src/demos/` | Astra |
| T14 app shell and song view | `src/app/`, `index.html`, `src/ui/shell/`, `src/ui/song/` | Opus |
| T15 clip editors | `src/ui/editors/` | Opus |
| T16 instrument and mixer panels | `src/ui/panels/` | Opus |
| T17 export, share, video, play mode | `src/ui/export/`, `src/ui/scene/` | Opus |
| T18 smoke test and capture scripts | `scripts/smoke.mjs`, `scripts/shot.mjs`, `scripts/serve.mjs` | orchestrator |

Order: T00; then T01, T06, T08, T09, T10, T11 together; T02 to T05 when T01 is in; T07 when T06
is in; T12 to T17 when what each depends on is in; T18 with the first version.

## 10. How it is verified

- **Unit tests** in Node for every pure layer: tuning to the cent by FFT, alias levels, filter
  response, envelope times, event timing to the sample, swing, arpeggio rule, determinism (one
  song rendered twice gives identical samples), no NaN, limiter ceiling, song validation and
  repair, share-link round trip, composer output in key.
- **Smoke test** on the production build served under `/afterglow/` in GPU Chromium at a
  desktop and a phone size: boots, starts audio, plays a demo (the analyser hears it), edits a
  step, turns a knob, exports a WAV (parsed back), opens a share link, runs the visualizer,
  records a short video, and raises no page error.
- **The repository gate** (`node tools/gate.mjs` at the root) at the first version and at
  release.
