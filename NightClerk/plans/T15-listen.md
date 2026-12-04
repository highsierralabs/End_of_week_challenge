# T15 · Listen to the strips

Status: complete

Owns: src/listen/**, tests/listen.test.js

Depends on: T00, T02

## Goal

Offer a second way to compare the timing and relative strength of marks on the two channels.

## Approach

An optional sonification panel translates normalized amplitude into the loudness of two distinct tones. Play the hut channels together and singly with a synchronized transport. Distinguish synthetic mapping from recorded sound; do not autoplay. Keep timing relationships consistent, stop when leaving the slip, and provide visible feedback and a silent equivalent.

## Acceptance

Test mapping, duration and channel isolation. Exercise fresh gesture, stop/restart, closed dialogs, blocked audio and reduced motion.

## Progress

Implemented a closed-by-default listening panel. A deliberate Play tones gesture starts both sample-aligned voices. The channel selector changes the output mix while the recording continues. The transport shows the strip clock and the total duration. Reduced motion keeps the display still until the take ends.

Three unit tests measure actual sample envelopes, channel isolation, duration, endpoint taper, reproducibility and combined headroom. The whole project check passed. A Chromium browser fixture served freshly built modules under the release prefix and measured the actual Web Audio graph on the opening case. Its 330/550 Hz FFT peaks measured −47.6/−87.3 dB for A, −93.5/−48.8 dB for B and −49.2/−48.4 dB for both in one run. These measurements establish electrical output and channel switching; speaker playback was not auditioned.

The same fixture exercised stop, restart, natural completion, a modal opening over the desk, review closure, disclosure closure, a synthetic visibility change and explicit disposal. A narrow touch layout with reduced motion returned no horizontal overflow or scoped WCAG A/AA axe findings. Keyboard activation, missing Web Audio, a rejected resume and a stalled resume all reached the expected UI state.

## Decisions

The two voices share one buffer timeline. Each uses the recorder’s linear interpolation at the playback sample rate; its sample amplitude controls the loudness of a fixed 330 or 550 Hz sine. A short endpoint taper avoids switching clicks. Output mixing is mono so the two tones remain available through a single speaker. Creating the context on a user gesture, ending a stalled resume and disposing it on close keeps audio optional.
