---
id: T06
title: Engine: sequencer, mixer, offline render
status: in-progress
owner: Opus
owns:
  - src/dsp/engine/
  - tests/dsp/engine/
depends: [T00]
updated: 2026-12-03
---

# T06 Engine: sequencer, mixer, offline render

## Goal

The studio as a pure function: messages in, samples out (`EngineCore` in
`src/contracts/engine.ts`, architecture §4). It turns a `Song` into sample-accurate note events,
drives one `Instrument` per track, mixes them through each track's strip into the master and the
three sends, runs the `FxRack`, and reports position, meters and note-ons. It is built against
the contracts only, so it does not wait for the real instruments: `src/dsp/registry.ts` (the
orchestrator's) supplies placeholders now and the real ones later.

## Approach

- `createEngine(sampleRate: number, registry: DspRegistry): EngineCore` in `engine.ts`.
- **Compile, then play.** On every `song` message compile each section to one sorted event list
  per track: `{ tick (swung, fractional), on: boolean, pitch, velocity }`. Rules:
  - the section's clip for a track loops for the section's length (`bars * 96` ticks) and is cut
    at the section end: a note sounding at the boundary gets its note-off at the boundary;
  - a note's off is at `t + d`; give every note at least 1 ms of length; when the same pitch
    starts again while still sounding, the earlier note's off comes first;
  - with `track.arp.on`, the clip notes are not played directly: apply the rule written on
    `ArpSettings` in `src/contracts/song.ts` exactly (random mode uses a stateless hash of
    `song.seed`, the track index and the step tick, so it is the same in every render);
  - swing: an event at straight tick `t` plays at `swingTick(t, song.swing)`; apply it to note
    starts and ends alike, after the arpeggiator;
  - drum tracks (`kind === 'drums'`): pitch is the lane index, no note-off needed.
- **Sample-accurate.** `process` works in blocks of at most `MAX_BLOCK` frames. For each block
  find the events whose sample time falls inside it, and split the block at each: handle the
  event, then render up to the next. Keep the transport position as a double in ticks; ticks per
  sample is `bpm * 24 / 60 / sampleRate`. Section changes and loops happen at the exact sample
  too. A tempo change takes effect at the next block.
- **Transport.** `play` (section, tick, once), `stop` (all notes off on every track, tails ring,
  position kept), `loop` (one section, or null for the song; the song wraps to its top at the
  end unless started with `once`, in which case the transport stops and `ended` is posted).
  Live `noteOn`/`noteOff` go straight to the track's instrument at the next block start and
  work with the transport stopped.
- **Song replaced while playing.** Keep instruments by track id (create for new ids, drop for
  removed ones, recreate when `kind` changed). Set every parameter whose value differs from what
  was last applied (missing id means the spec default). If a track's compiled events for the
  current section changed, release its sounding notes and continue from the playhead without
  retriggering notes that began earlier. Never click: no instrument `reset()` on a song message.
- **Strip, per track** (mix ids in `MIX_PARAMS`): instrument output -> low cut (a 12 dB/oct
  high-pass at `mix.lowCut`, skipped at 20 Hz) -> gain (dB) and equal-power pan, smoothed over
  about 10 ms -> pump -> master sum and the three sends (post-fader). Mute and solo: if any track
  is soloed only soloed tracks sound; muting ramps, never clicks.
- **Pump.** One envelope for the whole engine, restarted by every note-on of lane 0 (kick) on a
  drum track, whether or not that track is audible: it falls to 0 in about 5 ms, then rises to 1
  over `duck.release` beats with a smooth ease-out. A track's gain is multiplied by
  `1 - mix.duck * duck.depth * (1 - envelope)`. Report the envelope in each frame.
- **Rack.** Zero the send buffers each block, accumulate, call `rack.processSends(...)` then
  `rack.processMaster(...)`. `fx` parameters with ids in `ENGINE_FX_PARAMS` are the engine's own;
  pass all others to the rack.
- **Frames.** Post a `frame` message at least every 1024 samples while playing or while any
  track peak is above -90 dB: position, per-track post-fader peaks since the last frame, master
  peaks, `rack.gainReduction()`, pump, and the note-ons since the last frame.
- **Offline.** `renderSong(song: Song, registry: DspRegistry, opts: RenderOptions): RenderResult`
  in `render.ts`: a fresh engine, `play` with `once` (or the section looped `loops` times), run
  until `ended` plus the tail, call `onProgress` about 50 times.
- No allocation in `process` after the song is compiled: preallocate buffers of `MAX_BLOCK`,
  reuse event cursors. `drain()` may allocate the messages it returns.

Until T01 lands you have no shared filter: write the low cut and the smoothing inline (a few
lines each). Do not import from `src/dsp/core` unless it exists when you start; if it does, you may.

## Interfaces

- `src/dsp/engine/index.ts` exports `createEngine`, `renderSong`, and `compileSection(song, sectionIndex): CompiledSection` (also used by tests and by the validation page later).

## Checks (tests under `tests/dsp/engine/`, using small test instruments defined in the tests)

Use a test instrument that writes an impulse on the sample of each note-on, and a pass-through rack.

- A note at step n of a 120 bpm song starts on sample `round(n * 6 * sampleRate * 60 / 120 / 24)` exactly (within 1 sample), at 44100 and 48000 Hz, for steps across several bars and blocks.
- Swing 1/3 moves the off 16ths to the triplet position and leaves the on 16ths alone.
- A one-bar clip in a four-bar section plays four times; a four-bar clip in a two-bar section is cut, and its sounding note is released at the boundary.
- The arpeggiator: for a held A minor triad, up mode, rate 6, two octaves, the pitches are 57 60 64 69 72 76 57 ...; down, upDown (no repeated end notes) and asPlayed orders; a new chord restarts the run; gate sets the length; random mode is the same on two renders and differs with the seed.
- Section order, `loop` of one section, the song wrapping to its top, `once` ending with an `ended` message and the transport stopped.
- Song replaced mid-play: no retrigger of earlier notes, changed parameters reach the instrument, removed tracks fall silent, position is kept.
- Mute, solo, gain (-6 dB halves the amplitude within 1%), pan law (centre is -3 dB each side), sends reach the rack's buffers.
- Pump: after a kick the frame's `duck` falls below 0.05 and is back above 0.99 after `duck.release` beats; a track with `mix.duck` 1 is attenuated accordingly, one with 0 is not.
- Determinism: the same messages give bit-identical output on two engines; the output is the same whether `process` is called with 128-frame or 4096-frame buffers.
- `renderSong` length is the song length plus the tail; progress reaches 1.
- Live `noteOn` sounds with the transport stopped.
- No allocation check: run 2000 blocks of a busy song and assert `process` time is stable (print ms per block) and that the heap does not grow by more than a small bound when measured around the loop (best effort).

`npm run check:task -- T06` passes.

## Progress

- [x] compile (clips, loop and cut, arp, swing)
- [x] transport and sample-accurate block splitting
- [x] strips, pump, sends, rack
- [x] frames
- [x] song replace while playing
- [x] renderSong
- [x] tests green

## Decision log

- 2026-12-03 Time is an integer sample count since an origin (section start, play, tempo change); an event at swung tick e falls on sample ceil((e - originTick) * samplesPerTick - 1e-7). Ticks are never accumulated per block, so rounding cannot depend on block size, and at 48 kHz / 120 bpm every grid event lands on its exact sample.
- 2026-12-03 The engine always renders whole internal 128-frame blocks and stages them, so `process` gives bit-identical output for any buffer size (tested with 1, 77, 128, 1000 and 4096). A message handled while part of a block is still staged takes effect at the next internal block; in the worklet (always 128) nothing is ever staged between calls.
- 2026-12-03 Arp `down` is the `up` run (pitch order repeated over the octaves upward) reversed, highest first; the literal reading (descending order, then repeated upward) gives 64 60 57 76 72 69, which no arpeggiator plays. `upDown` is up then back down without repeating either end (period 2n - 2). `asPlayed` orders by start, ties by pitch. `random` picks entry hash3(song.seed, track index, step tick) mod length from the up run. Recorded because ArpSettings does not spell out down.
- 2026-12-03 Arp details the contract leaves open: a pitch held twice gets one entry (velocity of the first); entries above 127 are dropped; rate is rounded and at least 1, octaves clamped 1..4, gate clamped 0.05..1; the arpeggio note takes the velocity of the clip note it came from. Drum tracks ignore `arp.on`.
- 2026-12-03 Compile order: place clips (loop, cut at the section end), arpeggiate, swing starts and ends, then the 1 ms minimum length (in swung time, so swing cannot shrink a note below it), then the cut at the section end, then the same-pitch rule (an earlier note of the same pitch ends where the new one starts). Sort: tick, offs before ons, pitch, input order.
- 2026-12-03 Clip notes with t outside [0, clip length), a non-finite field, a melodic pitch outside 0..127 or a drum lane outside 0..11 are skipped. A clip id missing from the track is silence. Sections of 0 bars are skipped by the transport; if every section is empty the transport stops.
- 2026-12-03 The sequencer keeps a per-track `held` table and only sends a note-off for a pitch it started, so a stray sequenced off never cuts a note played by hand.
- 2026-12-03 `loop` set while playing takes effect at the end of the current section (to jump at once, the host sends `play` for that section). `play` defaults to section 0, tick 0 as the contract says; `stop` keeps the position.
- 2026-12-03 `panic` resets every instrument and the rack (an immediate cut, by intent), stops the transport and drops tracks that were fading out.
- 2026-12-03 Mute and solo: a track sounds when it is not muted and (no track is soloed or it is soloed); mute wins over solo.
- 2026-12-03 Strip smoothing: one-pole, time constant 2.5 ms (about 98% in 10 ms) on left and right gain (level, pan, mute and solo folded in), each send and the duck amount. A new strip starts settled at its targets, so the first note is not faded in. -60 dB is silence (gain 0), as the MIX_PARAMS hint says. The low cut is a 12 dB/oct Butterworth state-variable high-pass, its frequency eased per block, bypassed at or below 20.5 Hz.
- 2026-12-03 Removed tracks, and the old instrument of a track whose kind changed, are not dropped at once: they get allNotesOff and ramp to silence through their strip, then are dropped at the next song message. Dropping at once would click.
- 2026-12-03 Pump shape: from its current value, a straight fall to 0 over 5 ms, then 1 - (1 - x)^2 over `duck.release` beats (quadratic ease-out). A live kick on a drum track restarts it too, at the next block start. The frame's `duck` is the envelope at the end of the block.
- 2026-12-03 Instrument seeds are hash3(song.seed, FNV-1a(track id), 0), so a track keeps its seed when tracks are reordered. The rack is created with a fixed seed. An unknown instrument kind falls back to `sub`. Only the first MAX_TRACKS tracks are played.
- 2026-12-03 Frames: posted at the end of the internal block every 1024 samples while playing or while any track or the master peak is above -90 dB, and once at every play, stop, end and panic so the host never shows a stale `playing`. `process` writes frames into preallocated arrays (frames.ts) and `drain` builds the message objects; a queue nobody drains merges new frames into its last slot instead of growing.
- 2026-12-03 `renderSong` length is the sum of the engine's own section lengths in samples (ceil per section) plus round(tail * sampleRate); a section render is loops times that section. It renders through `process` in 4096-frame chunks and reports progress at most about 50 times, ending with exactly 1.
- 2026-12-03 Allocation: V8 boxes a float passed to a call it does not inline. The strips therefore read the per-block numbers from a shared MixBus object and the pump its rise length from a field, which took the engine from about 16 bytes per strip per block to none while stopped. What remains while playing (about 2.4 bytes per block on average for a busy song) is the velocity passed to Instrument.noteOn, once per note-on; the contract signature makes that unavoidable in V8, and engines that NaN-box numbers do not allocate there.
- 2026-12-03 Nothing here imports src/dsp/core (being written in parallel): the low cut, the smoothers and the hashes are inline in this folder.

## Revision 2 (2026-12-03)

Recorded by the orchestrator at integration. To be handed to an engine builder in one follow-up
once the effects rack's allocation fix (plans/T05-fx-rack.md, Revision 2) has landed, so the
follow-up starts from a green gate.

- **drain() allocates on every call.** Reported by the audio host's builder and confirmed by the
  orchestrator in the source: `src/dsp/engine/frames.ts` creates `const out: FromEngine[] = []`
  before it looks at the queue, and `src/audio/worklet.ts` calls `drain()` after every 128-frame
  block. Frames are queued every 1024 samples, so about seven calls in eight allocate an array
  that is thrown away: roughly 330 a second at 48 kHz, in the audio thread. Fix: return one
  shared, frozen empty array when the queue is empty, with a test that an empty drain returns
  the same object and that many empty drains do not grow the heap.
- **A stale label.** `tests/dsp/engine/perf.slow.test.ts` (renamed from `perf.test.ts` by the
  orchestrator on 2026-12-03, contents unchanged) prints "placeholder registry" for the cost
  and allocation lines; the registry has held the real instruments and rack since
  EOWC-CHG-20261203-088.
- **The allocation test is green again** (updated 2026-12-03 20:10). With the first real rack it
  measured about 60 bytes per block, stopped and playing alike; the rack was the cause. With the
  revised rack it reads 0.15 B/block stopped and 2.38 playing with silent instruments, observed
  three times by the orchestrator and once by the rack's builder. Do not loosen this test.
- **Resolved (2026-12-03 20:20): the test's third printed figure was an undercount, and the
  cause is not in the engine.** The line for the real registry, playing, read 52.86 and 64.14
  B/block. Measured again by the orchestrator with each part alone in its own process and
  windows checked to contain no collection (`tests/integration/alloc-*.slow.test.ts`), the real
  studio grows the heap by 154 kB per block on the busy song. The instruments allocate (the
  subtractive synth 51 kB per block with voices held, the drum machine 92 kB when playing),
  through per-sample calls into the DSP core whose returned numbers are boxed; their plans carry
  the revisions. The engine with silent instruments stays at 2.38 B/block. The old figure was
  low because collections ran inside its 20,000-block window.
- Findings of the independent review of the engine, when it has run, are added here.

Progress:

- [x] rack allocation fix landed; engine gate green again (2026-12-03 20:03, `npm run test:slow`)
- [ ] drain() on an empty queue allocates nothing
- [ ] label corrected
- [ ] review findings addressed

### Review findings for this revision (added 2026-12-03 20:35)

An independent review by the other model (Codex Astra) is in `docs/reviews/engine-review-20261203.md`:
29 findings, each with a failing demonstration in `shots/review/` that the orchestrator re-ran
(31 failing, 6 passing, as reported). The numbers below are that document's. For every engine
finding: fix it and move its demonstration into `tests/dsp/engine/` as a regression test, or
decline it here with the reason and the evidence. A demonstration is never dropped because it fails.

In the orchestrator's order of what a visitor would notice:

1. **#2 Pump.** Shortening `duck.release` while the pump recovers takes the envelope out of
   range: -17.4 measured on a unit signal. A knob drag must never do that.
2. **#3 Every song message recompiles everything, in the audio thread.** Measured by the
   orchestrator for ordinary songs: 0.75 ms for the 14-bar test song and 2.9 ms (up to 3.8) for
   the same parts over 8 sections and 64 bars, more than one 128-frame block, whether a note, a
   knob or only the title changed; the reviewer's 2,048-note arpeggio took 227 ms. Compile only
   what changed: detect unchanged music per section and track by content (the message is a
   structured clone, so identity is gone), skip compilation entirely for edits that touch no
   notes, clip assignment, arpeggiator, swing or bars, and replace the arpeggiator's repeated
   scan with a table. Targets on the 64-bar song: under 0.3 ms when no music changed, under
   1 ms when one clip changed; report what the 2,048-note case takes afterwards.
3. **#7 Swing and tempo edits.** A swing change while playing can replay a hit; a tempo change
   while stopped moves the stopped position.
4. **#10 Play once against a section loop.** `once` must end and post `ended` even when a
   section loop was selected; keep the counted loops the section export uses.
5. **#5 A new song inherits the old song's instrument seed** when a track id and kind match.
6. **#8 An edit elsewhere on a track cuts a note that is sounding.** The first version's plan
   asked for exactly this (the orchestrator's specification); reconcile held pitches one by one
   instead, which falls out of item 2's per-track change detection.
7. **#9, #11, #13, #14, #24, #26, #27, #28** and **#23** (the empty drain, already listed above).

Decided by the orchestrator, not to be implemented:

- **#6 Live playback and export differ after an idle wait.** Modulation runs free while the
  transport is stopped, as on hardware. The architecture's sentence that a WAV is "the same
  samples the visitor heard" claimed too much and is corrected: an export is the same engine and
  the same song rendered from a fresh start. No reset on Play.
- **#29 Arpeggio "down" order.** The first version's reading (the "up" run reversed across the
  octaves) stands; the contract's comment is clarified to say so.
