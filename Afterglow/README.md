# Afterglow

**A synth studio in your browser for writing 80s synthwave. Program drums on a step grid, draw a bass line and a lead
in a piano roll, shape the sounds on modelled synths, and mix it. Then take the song away as a WAV, a link, a song
file, or a video of the neon scene that plays along.**

![The studio plays the demo song Slant light: the playhead crosses the drum grid and the song's clips while the scene's sun pulses, then play mode fills the window with the sun, the mountains and the grid running toward the horizon](docs/screenshots/afterglow.gif)

Live: **https://highsierralabs.github.io/End_of_week_challenge/afterglow/**

Every sound in Afterglow is computed by its own code, sample by sample: there are no recordings in it. A drum machine
with twelve synthesized voices, a subtractive synth with a four-pole ladder filter, a four-operator FM synth, an
effects rack and a mastering chain all run in one AudioWorklet. The same engine, the same code, renders the WAV in a
worker and runs in the tests in Node, so what the tests measure is what a visitor hears.

You do not need to know how to write music to use it. Six finished demo songs open with one press. Key lock keeps
the piano roll to the notes of the song's key. A composer writes a whole new song in one of five styles, or writes or
varies any single part when you ask.

It runs in current desktop and phone browsers. Nothing leaves the device; a shared song travels inside its link.

## What you can do

- **Open a demo and take it apart.** Six original songs (Slant light, Water folds, Kiln steps, Pocket kite, Passing
  windows, Tin procession), each six to eight tracks and five or more sections long. Mute, solo and loop any part.
- **Write.** The song is a grid of tracks and sections. Each cell holds a clip: a pattern on the drum grid, or notes in
  the piano roll, with a note's length, velocity and pitch under your pointer. Clips are one to eight bars and can be
  shared between sections. Tempo, swing, key and scale apply to the whole song. Every edit can be undone.
- **Get shown round.** A six-step tour points at the real controls on a first visit, and can be taken again from
  the song menu.
- **Get help.** "New song" writes a complete song from a seed in one of five styles (outrun, dreamwave, darksynth,
  nightdrive, arcade). In the clip editor, **Write this part** writes the selected clip for its role (drums, bass,
  chords, arpeggio, lead, pad) and **Vary this part** changes a few notes or many. Each is one undo away.
- **Shape the sound.** Every instrument's panel is drawn from its parameter table: oscillators, filter, envelopes, LFO,
  unison and glide on the subtractive synth; algorithms, ratios and feedback on the FM synth; tune, decay, tone and
  level for each drum voice. 28 subtractive patches, 12 FM patches, 6 drum kits and 5 effect racks to start from.
- **Mix.** Level, pan, mute, solo, low cut and sends to chorus, tape delay and reverb on every track; a pump that
  ducks the other tracks on each kick; glue compression, tape saturation and a limiter on the master.
- **Watch.** Four scenes (a horizon with a striped sun, an oscilloscope, a lattice, and a neon tunnel flown at one
  ring per beat), eight palettes, all driven by the beat, the drums, each track's level, the notes and the chord.
  Play mode shows the scene full screen with the title.
- **Take it away.** A 16-bit stereo WAV with the reverb's tail; a link that carries the whole song in its fragment;
  an Afterglow song file; a video of the scene with the song's sound, recorded while it plays once.

![The studio at desktop size: the song grid of six tracks across seven sections on the left, the drum grid of the selected chorus clip on the right, the drum machine's kick voice below it, and the scene's sun in the dock](docs/screenshots/studio.jpg)

![The piano roll with the lead's chorus clip: yellow notes over the chord names Am, Fadd9, Cadd9 and Gsus2, the rows of the key highlighted, with the subtractive synth's oscillators below](docs/screenshots/roll.jpg)

![The phone's views side by side: the song grid, the piano roll with Write this part and Vary this part, the bass synth's oscillator panel, and the scene with its palettes and play mode](docs/screenshots/phone.jpg)

![Play mode with the tunnel scene: octagonal neon rings running to a bright vanishing point, coloured wall strips and note streaks, the title Slant light in the corner](docs/screenshots/tunnel.jpg)

More pictures: [the synth panel](docs/screenshots/synth.jpg), [the mixer](docs/screenshots/mixer.jpg),
[the export dialog](docs/screenshots/export.jpg), [play mode with the horizon](docs/screenshots/play.jpg).

## How it works

[`architecture.md`](architecture.md) is the design, written before the code; [`plans/`](plans/) holds one file per
task with its decision log. In short:

- **One engine, three homes.** `src/dsp/engine` takes messages in and gives samples out. The AudioWorklet wraps it
  for playing, a worker wraps it to render the WAV faster than real time, and vitest wraps it in Node. Time is 96 ticks
  to a bar; the engine splits its 128-sample block at every event, so a note starts on its exact sample.
- **The song is plain immutable JSON.** Edits are pure functions through one store, which keeps the undo history,
  saves to local storage and hands the new song to the engine. A share link is that JSON, deflated and base64url
  encoded in the URL's fragment; opening one validates and repairs it, since a link is untrusted input.
- **Pure layers.** The contracts, the DSP and the composer never touch the DOM, a clock or `Math.random`; randomness
  comes from a seeded generator, so a song renders to the same samples every time.
- **Audio code is written not to allocate while it plays.** The instruments render a block at a time into buffers
  made in advance, so the garbage collector has little to do on the audio thread (what is left is measured below).
- **The composer** writes from a seed, a style, the key and a chord progression: song forms with intros, builds,
  breaks and outros; drum patterns with fills; bass lines that lock to the kick; voiced chords, pads and arpeggios;
  leads whose second phrase develops the first.
- **The picture** is raw WebGL2, fed each frame with the beat's phase, drum hits, track levels, the spectrum and the
  chord root. The video records the scene's canvas and the engine's output together, with the sound delayed to meet
  the picture.

Stack: TypeScript 6 (strict), Vite 8, Preact 11 with signals (its only runtime dependency), vitest 5, Playwright.

## How it was built

The run had an orchestrator in Claude Code (Claude Fable 5.2, and Claude Opus 5.5 for its last two hours) that wrote
the design, the contracts, the plans, the smoke test and the integration, and built no feature itself. The building
was split by plan between Claude Opus 5.5 subagents and Codex agents (GPT-6.2 Astra). Codex took pure layers that need
no browser: the FM synth, the effects rack, the state, the composer, the presets and the demo songs. Opus took the DSP
core, the subtractive synth, the drum machine, the engine, the audio host, and every view, since those needed a
browser, which Codex's sandbox could not start. Each side reviewed the other's work: three independent Codex reviews (engine and host, 29 findings; the views, 25 and 22)
were reproduced by the orchestrator and fixed, declined with a reason, or deferred (below). Every revision after the
first version was checked as a candidate commit, the committed tree plus only that revision's files, through the full
check, the build and the smoke test before it was committed.

## What was verified, and how

- **The full check**, as CI runs it (`npm run check`): typecheck, lint and 1,340 unit and integration tests in 89
  files, on the released commit's tree.
- **The smoke test** (`npm run smoke`, [`scripts/smoke.mjs`](scripts/smoke.mjs)): the production build served under
  `/afterglow/` as GitHub Pages serves it, in GPU Chromium at 1440x900 with a mouse and at 390x844 with touch, then
  with the software renderer; 76 checks, driven through controls found by their accessible names. Among them: no
  request outside the subfolder; no sound before the start gesture; six demos, the first opens, plays and is heard;
  the scene is drawn and moves; Space plays and stops, except on a control reached by keyboard, where it acts on the
  control; a step toggled and a knob turned by keyboard each undo in one step; "Write this part" writes a part and one
  undo takes it all back; the song menu starts the tour, its card inside the window, and Escape ends it; nothing
  overflows the window; every control in the export dialog has a name; the copied
  link opens the same song in a new page; the WAV is 16-bit stereo at 48 kHz, the song plus a 4 s tail long
  (101.63 s for a 97.63 s song) and not silent; the video is a WebM by its first bytes; the song file reads back; a
  reload keeps the song; no page error.
- **Timing and sound in Node.** Notes start on their exact sample; every drum voice's first sample sounds 1 ms after
  its hit at 44.1 and 48 kHz; no instrument or effect lets out a NaN or an infinity under hostile settings; the
  revised drum machine's output equals the first version's, sample for sample, on 17 reference renders (its builder's
  comparison, not repeated by the orchestrator); the demos
  render to their measured length, level and peak (slow tests).
- **Speed and garbage** (`npm run test:slow`, on the development machine, one core, in Node): a busy eight-track
  test song costs 13.8% of real time (it was 50.7% in the first assembled version, before the instruments rendered a
  block at a time). Each instrument alone leaves 1 to 20 bytes of garbage per 128-sample block while it plays. The
  assembled studio still leaves about 550 bytes per block, about 200 kB a second; its source was not found (it is
  not the drum machine, whose removal leaves 543). Every demo song and the default new song of each style render
  through the mastering chain to a whole-song RMS between -19.1 and -17.1 dBFS with the peak held at -0.3 dB.
- **Picture and sound together.** The recorded video's offset between picture and sound was measured two ways by
  the export's builder: between -15 and +15 ms by the browser's own timing, and between -10 and -40 ms from the
  file's timestamps.
- **A visitor's pass** in the browser by an agent that had built none of the views, on the production build at
  desktop and phone sizes, acting only through visible controls. It found two major problems (a tall drawer let the
  piano roll cover the drawer's buttons; the drum grid did not follow the playhead and hid its page buttons) and ten
  smaller ones; nine of the twelve were fixed and checked again in the browser before release. The report and what
  was done about each finding are in [`docs/reviews/visitor-qa-20261204.md`](docs/reviews/visitor-qa-20261204.md).
  A second, shorter pass on the build with those fixes found no blocker, major or minor problem; of its three polish
  findings, all three were fixed: the phone's tempo buttons (39 px, under the studio's 40 px touch rule) and two
  toasts that briefly covered a control. Skip links to the editor and the sound panel were added for keyboard users.

## Limits

- **Nobody has listened to it.** Everything about the sound was measured, not heard: levels, peaks, spectra, timing.
  The music was judged by reading the notes. The demo songs' crest factor is high (about 18 dB) for the genre; they
  are quieter than commercial masters.
- **Tested in Chromium**, at a phone's size but not on a phone. Firefox (Playwright's build, on the desktop) was
  checked only for the first steps: it starts its sound, plays a demo and draws the scenes with no error, and it
  showed one layout defect, fixed before release (the scene dock drawn at half its width). Nothing else was tried in
  Firefox. Safari was not tried at all: Playwright's WebKit on Windows has no Web Audio, so it could not stand in.
  Recording an MP4 (Safari's format) was never exercised.
- **A looped section in a video** can catch the next section's downbeat at the end of the recording. Fixing it needs
  a change to the engine's play message (a loop count); deferred.
- **The demos were written by the first composer.** The composer was revised late in the run; the six demos were
  arranged, mixed and measured before that and were deliberately not rewritten. New songs and written parts use the
  revised composer.
- **Chord and key names use sharps only** (A# where a musician writes Bb): found by the visitor pass and left, since
  the note names live in the frozen contracts.
- **The first load is about 280 kB of compressed script** (190 kB for the studio, 42 kB each for the audio worklet and
  the export worker), all fetched before the studio starts.

## Run it

```bash
npm ci
npm run dev           # http://127.0.0.1:5230/ ; dev/*.html are per-module test pages
npm run check         # typecheck, lint, unit and integration tests (CI runs this)
npm run test:slow     # speed, garbage and long renders, one file at a time
npm run build         # dist/
npm run smoke         # the production build in GPU Chromium, from a subfolder, desktop and phone
node scripts/shot.mjs # the README pictures (needs a build and ffmpeg)
node scripts/clip.mjs # the lead clip (needs a build and ffmpeg)
```

`AGENTS.md` says how to work on it: the installed versions, the rules for several agents in one tree, and the
gotchas found along the way.

## Build cost

What the build took, from Claude Code's own records of the session: its usage meter, and the transcripts of the main
session and its 30 subagents, summed by [`tools/build-cost.mjs`](../tools/build-cost.mjs). The run started on
3 December 2026 at 18:28 Pacific. The figures stop at 06:04 on 4 December, when this section was written: the code,
the pictures, the reviews and the rest of this README were done, and the release commit, the gate, the tag, the push
and the check of the live site were still to come.

| | |
|---|---|
| Elapsed, wall clock | 11 h 36 min, of which the main session was stopped for 7 h 18 min (below) |
| Model time, as metered (API time, subagents included; many ran in parallel) | 9 h 35 min |
| Models | Claude Fable 5.2 (`claude-fable-5-2`) for the main session until 21:34; Claude Opus 5.5 (`claude-opus-5-5`) for the main session from 04:52 and for all 30 subagents |
| API responses | 2,473 |
| Output tokens | 3,655,431 |
| Input tokens: uncached / written to cache / read from cache | 5,084 / 9,301,240 / 578,614,494 |
| Cost at API prices, as metered by Claude Code | $260.68 |
| The account's weekly meter (all models) during the run | from 60% to 73% |

| Agent | API responses | Output | Cache writes | Cache reads | First to last response |
|---|---:|---:|---:|---:|---:|
| Main session, Claude Fable 5.2 (design, contracts, plans, integration, smoke test, until the model limit) | 268 | 590,998 | 1,057,390 | 141,504,455 | 18:28 to 21:34 |
| Main session, Claude Opus 5.5 (integration, pictures, QA fixes routed, release) | 130 | 93,499 | 305,042 | 30,640,059 | 04:52 to 06:04 |
| Subagent: T01 DSP core: oscillators, filters, envelopes | 35 | 112,193 | 199,616 | 4,852,061 | 18 min |
| Subagent: T02 subtractive synth | 47 | 121,225 | 297,442 | 8,459,468 | 21 min |
| Subagent: T04 drum machine | 65 | 131,529 | 318,297 | 12,270,741 | 24 min |
| Subagent: T06 engine: sequencer, mixer, offline render | 54 | 124,819 | 228,452 | 9,370,205 | 22 min |
| Subagent: T07 audio host: worklet, WAV, export worker, recorder | 59 | 101,428 | 205,524 | 9,923,389 | 19 min |
| Subagent: T10 UI kit and theme | 100 | 166,663 | 294,516 | 18,905,293 | 26 min |
| Subagent: T11 visualizer: stage, palettes, three scenes | 73 | 144,006 | 273,521 | 14,596,650 | 33 min |
| Subagent: T14 app shell and song view | 86 | 163,962 | 382,202 | 22,835,303 | 29 min |
| Subagent: T15 clip editors: drum grid and piano roll | 80 | 171,837 | 369,529 | 20,605,560 | 28 min |
| Subagent: T16 instrument, mixer and effects panels | 92 | 148,695 | 347,206 | 20,623,264 | 27 min |
| Subagent: T17 scene view, play mode, export and share | 116 | 157,337 | 371,448 | 29,216,097 | 35 min |
| Subagent: T19 write and vary a part in the studio | 113 | 135,262 | 329,987 | 26,071,507 | 32 min |
| Subagent: T20 guided tour | 34 | 41,245 | 146,270 | 4,320,913 | 9 min |
| Subagent: Audio host revision from the Codex review | 68 | 100,368 | 237,509 | 12,490,784 | 31 min |
| Subagent: DSP core and subtractive synth rendered by block | 99 | 180,154 | 366,530 | 24,870,097 | 33 min |
| Subagent: Drum machine rendered by block | 72 | 100,195 | 249,556 | 14,531,912 | 20 min |
| Subagent: Editors revision from the Codex reviews | 70 | 104,655 | 775,075 | 14,810,755 | 40 min |
| Subagent: Engine revision from the Codex review | 45 | 110,912 | 243,147 | 8,484,688 | 20 min |
| Subagent: Fixes: piano roll refit, engine fault message, compact song files | 47 | 29,681 | 149,774 | 5,580,355 | 6 min |
| Subagent: Fourth scene: the tunnel | 52 | 53,485 | 162,214 | 7,782,352 | 13 min |
| Subagent: Panels revision from the Codex reviews | 76 | 64,962 | 207,821 | 12,523,021 | 21 min |
| Subagent: QA fixes: clip editors | 55 | 38,959 | 153,529 | 7,381,900 | 11 min |
| Subagent: QA fixes: composer panel, mixer, scene tab | 54 | 32,508 | 152,467 | 7,061,534 | 7 min |
| Subagent: QA fixes: shell and tour | 34 | 28,054 | 141,703 | 4,402,642 | 9 min |
| Subagent: QA fixes: skip links, toasts, Firefox dock | 33 | 32,251 | 117,741 | 3,621,160 | 7 min |
| Subagent: Scene and export revision from the Codex reviews | 100 | 85,007 | 278,610 | 21,958,021 | 26 min |
| Subagent: Second visitor QA pass | 36 | 30,080 | 150,005 | 3,585,192 | 14 min |
| Subagent: Shell revision from the Codex reviews | 136 | 122,344 | 314,759 | 32,092,983 | 33 min |
| Subagent: UI kit revision from the Codex reviews | 63 | 84,359 | 210,409 | 10,605,819 | 16 min |
| Subagent: Visitor QA pass in the browser | 81 | 52,759 | 263,949 | 12,636,314 | 21 min |

How to read these:

- **The dollar figure is an estimate, not a bill.** The run was on a subscription. $260.68 is what Claude Code's meter
  says the same calls would cost at API prices.
- **The main session stopped for seven hours.** At 21:34 it reached the account's separate limit for Claude Fable,
  with the weekly meter at 72%, and made no call until 04:52, when it went on with Claude Opus 5.5. The subagents
  running at 21:34 finished their work; their reports waited. So the wall clock overstates the work: the model time is
  the better measure.
- **Codex's work is not in these figures.** Sixteen jobs ran on Codex (GPT-6.2 Astra) on its own account: six builds
  (the FM synth, the effects rack, the state, the composer, the presets, the demo songs), six revisions of them, the
  three independent code reviews, and one probe of its sandbox. What Codex spent was not measured.
- **Almost all input is cache reads.** Every API call re-reads the conversation so far, so 2,473 calls read 579
  million tokens from cache while writing 9.3 million new ones.
- **The weekly meter is the account's, not this session's.** If any other session ran on the account during the
  build, the thirteen points are an upper bound on this build's share. The run was given the 40 points left in the
  week and had used 13 when this was written: the hours before the reset ran out, not the allowance, mostly because of
  the seven-hour stop.
- **Not counted:** the build machine's own work (the unit, slow, smoke and browser runs, the renders, the pictures and
  the clip), and the GitHub Actions run that deploys the site.
