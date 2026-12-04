# T68 · Replay the interval between the reference pin and probe

Status: verified on an isolated production build

Owns: scoped recorder and listening transport, audio scheduling, tests/listen.test.js and scripts/qa/pinned-replay.mjs.

Depends on: T19, T27 and the recorder’s shared sample clock.

## Goal

Replay one explicitly measured interval in chronological order. Use the existing speed and sound controls. Keep the pin fixed, preserve the signed record and leave the ordinary whole-capture controls available.

## Approach

Read the two native probe positions at the moment the visitor requests interval replay. Hold those positions through playback, speed changes and sound changes. Bound both the visual transport and scheduled voices to the same endpoint. Show the interval action only when a pin defines a usable measure or a previously frozen measure can be replayed. Honor manual inspection, disposal, hidden pages and reduced motion.

## Acceptance

Check forward and backward intervals, a single non-integer-millisecond sample step, normal and quarter speed, both ends of zoomed windows, repeated replay and switching back to the full capture. Verify actual Web Audio scheduling and decoded amplitudes against the same sample clock. Exercise keyboard and narrow touch layouts, blocked or absent sound, modal closure, page lifecycle and untouched signatures.

## Results

Replay interval appears in the existing transport after pinning and moving the probe. It snapshots the two native grid positions, sorts them in time and plays once. An explicitly played interval remains available for repeat, including after a backwards measurement finishes on its pin. Manual inspection, pin edits or starting a full capture release the frozen interval. The normal restart button always starts the full capture. Pausing, changing speeds and switching voices within an interval preserve its end.

The sound buffer contains only the chosen segment, interpolated on each channel’s original grid. Short segments hold their first sample while the requested audio device starts, with the existing 1.2-second fallback to silent playback. Segment boundaries taper inside the buffer. Audibility depends on the signal and duration; a single short step provides little time to distinguish pitches.

`npm run check` passed 140 tests. Unit checks compared both native grids, fractional endpoints, taper and pitch at both rates. Production Chromium exercised keyboard and touch at 320 CSS pixels, silent and audible intervals, a one-step span of 2000/383 ms, direction reversal, repeated and paused playback, speed and channel switching, zoom/pan, reduced-motion update count, full-capture restart, pagehide, closed review and unchanged saved fields. An analyser observed the selected B and A pitches through the real output gains. The test also checked the exact scheduled duration, frame count and sample values of the buffers passed to the native audio graph. Both unavailable and indefinitely suspended Web Audio completed at the selected endpoint in silent mode. The cursor lands on the native probe step. The audio buffer has finite sample-rate resolution.

The production smoke, threshold and three-engine handheld-return checks passed. Firefox and WebKit also completed a backwards interval and its repeat at the original end sample. These checks use emulated phone layouts and the browser audio graph. Speaker latency, hardware loudness and physical handset behavior remain unmeasured.
