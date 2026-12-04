# T19 · Recorder playback

Status: complete

Owns: no shared ownership; revise T02 recorder and T15 listening through their existing owner

Depends on: T02, T15, T18

## Goal

Let a visitor follow the real recorded marks as a movable playhead reads the two channels together.

## Approach

Build a quiet-by-default playback transport that drives the actual recorded samples and the synchronized visual inspection cursor. Support real and slow replay, pause and repeat from the start, optional sonification and key/touch control. Preserve direct manual inspection, zoom, pin and the printed waveform. Prefer one consistent transport over separate sound and sight controls.

## Acceptance

Measured positions and sample amplitudes agree during first, middle and last playback frames. Optional tones remain synchronized. Check pause/resume, repeat, seeking, backgrounding, reduced motion, two open recorders and audio-denied operation. Inspect the normal production page on desktop and phone.

## Progress

The recorder contains one replay transport. Start, pause, resume and restart drive the same sample cursor used by direct inspection. Real time and quarter speed share a time origin; switching speeds preserves the current capture position. Silent playback uses the browser clock. Selecting A, B or both starts synthesized amplitude-mapped tones from the current position and transfers the playhead to the audio clock. Reduced motion advances the playhead in quarter-second steps. A manual seek pauses replay, an existing pin stays on its recorded sample, and opening another slip stops the old transport.

Two new numerical tests cover time offsets, both speeds, endpoints and stable tone pitches during slow playback. The complete project check and nested production smoke passed. In Chromium, an early, middle, paused and final sample on the opening recording matched the displayed milliseconds and both original channel amplitudes. Silent playback created no audio graph. Pause held, zoom and the fixed pin survived, and sample inspection took back the cursor. A real analyser distinguished the 330/550 Hz voices. In one run, maximum displayed-time differences from the audio graph were 2.5 ms at quarter speed over 35 sampled animation frames and 10.4 ms at real speed over 15. This compares the graph clock with the rendered sample, excluding sound-device output latency.

The built desktop and 320/390 px touch views were exercised. Reduced-motion refreshes were bounded during replay. Opening and closing a review, synthetic document visibility loss, and unavailable audio left usable controls. Expanded transport controls fit at both phone widths. Recorder-scoped WCAG A/AA scans returned zero violations. The full-site QA also identified a separately corrected midshift docket label and now waits for the actual dawn heading before auditing dawn.

## Decisions

The recorder owns sample placement and receives replay time through its controller. The transport owns a single active clock. Tones at quarter speed retain their original pitch with a longer amplitude envelope. Switching A and B updates output gains on that same timeline. A missing, rejected or interrupted audio device returns replay to the silent clock.
