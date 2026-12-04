---
id: T06
title: Engine: sequencer, mixer, offline render
status: planned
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

- [ ] compile (clips, loop and cut, arp, swing)
- [ ] transport and sample-accurate block splitting
- [ ] strips, pump, sends, rack
- [ ] frames
- [ ] song replace while playing
- [ ] renderSong
- [ ] tests green

## Decision log
