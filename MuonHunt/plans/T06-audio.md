---
id: T06
title: Synthesized sound
status: done
owns:
  - src/audio/
  - tests/audio/
depends: [T00]
---
## Goal
`AudioApi` (`src/contracts/audio.ts`) with Web Audio only, no files: soft muon ticks (varied,
rate-limited to about 15 a second), a quiet desert wind that breathes, a warm chime for a find, a
low double thud for a miss, a rising three-note flourish for stars, a deep stone thud and grit for
digging, a paper rustle for a page, a small click, a soft thunk for placing a detector.

## Approach
`src/audio/audio.ts` exports `createAudio()`. Nothing is created before `unlock()`; safe to call
anything before it, and in a browser without Web Audio. A master gain with a limiter; muted means
suspended. Levels gentle: nothing harsh at full volume.

## Done when
`npm run check:task -- T06` passes (tests may use a fake AudioContext).

## Progress
- 2026-12-05: `src/audio/audio.ts` is done. `createAudio()` takes no arguments; it also exports
  `MAX_TICKS_PER_SECOND` (15). Graph: every voice goes to one master gain (0.8), then a
  DynamicsCompressor set as a limiter (threshold -12 dB, ratio 14), then the destination.
  - `unlock()` builds the context (and two seconds of seeded white noise that every noisy sound
    reuses) on the first call, resumes it, and starts the wind if `ambience(true)` was asked
    earlier. A context that cannot be built leaves every later call a no-op.
  - `setMuted(true)` suspends the context; `setMuted(false)` resumes it. While muted, `tick` and
    `play` make no nodes at all. Muted before `unlock()` stays asleep after it.
  - `tick()`: a short sine blip (1.5 to 3.4 kHz, a little downward chirp, random loudness) with a
    hiss of high noise; calls closer than 1/15 s on the audio clock are dropped.
  - `play()`: click, place (a case set on stone, with a little brass), find (A major arpeggio of
    bell partials), miss (two low thuds), star (three rising notes), dig (deep thud, rumble and 22
    grains of grit), page (four bursts of band-passed noise).
  - `ambience(on)`: two looping noise layers (a low body and a thin whistle) whose cutoffs and
    levels are moved by four slow oscillators (periods of 11 to 21 s), so the wind breathes; fades
    in over 2.5 s and out over 1.2 s.
  - `dispose()` stops the wind, closes the context, and turns everything after it into a no-op.
- 21 tests in `tests/audio/audio.test.ts` against a fake AudioContext: nothing is built before
  unlock; safe without Web Audio and with a constructor that throws; one context only; tick rate
  limit (about 15 in a simulated second); mute and unmute; wind starts once and can restart; every
  sound starts and stops what it schedules, keeps every voice at or under 0.6 and every
  exponential ramp above zero; no `Math.random` anywhere; dispose closes once.
- Checked in a real browser, not only the fake: each sound rendered offline in headless Chromium
  through the real graph (`OfflineAudioContext`), no NaN in any of them. Peak sample (full scale
  1.0), from `shots/scene/audio-render.mjs`: click 0.09, place 0.18, find 0.40, miss 0.48, star
  0.18, dig 0.31, page 0.11, tick 0.06, wind 0.09. Nothing was listened to by a person: how they
  sound is untested.
- `npm run check:task -- T06` passes.

## Decision log
- Sounds are decoration, not data: a tick says a muon reached a detector, not how many were
  counted. The app calls `tick()` on the scene's `muon-hit` events (at most about 12 a second);
  the 15 a second cap is a second guard.
- No `Math.random`: a small seeded generator (mulberry32) fills the noise and varies the ticks and
  the grit, so the sound design is the same on every visit and the test can say so.
- Levels were chosen low on purpose (the loudest voice peaks near -8 dBFS before any volume knob).
  The quietest, the click and the tick, were raised once after measuring; the operator may want
  them higher or lower.
- Muted means suspended, as the plan says, rather than a gain of zero: a muted page costs no audio
  thread time.
- **Edit by the T05 owner, with the author idle (2026-12-05, plan T05 revision 3).** `createAudio` makes its
  AudioContext after the first frame, when the page is idle (a timer where there is no `requestIdleCallback`),
  instead of inside the first click: the app agent measured 41 to 67 ms there. The context starts asleep and
  nothing sounds before `unlock()`: `unlocked` gates `play`, `tick`, `setMuted` and the wind, so no sound is queued
  to burst out at the first gesture. `unlock()` wakes it (it builds one itself if the click came first). The
  contract is unchanged. Tests: `tests/audio/audio.test.ts` ("the context is made when the page is idle").
- **Edit by the T05 owner (2026-12-06, plan T05 revision 4).** `createAudio` cuts a wind at once when it is stopped while the
  context's clock is not running (muted, or the browser kept it asleep), when the sound is muted while one is fading out, and on
  dispose; and has `settled()` (the gesture has done its work). `createAudio()` is typed `AudioApi & { settled(): boolean }`; the
  contract is unchanged. Tests: `tests/audio/audio.test.ts` ("a wind that is stopped while the clock is not running", "settled").
