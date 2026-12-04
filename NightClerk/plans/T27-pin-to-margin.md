# T27 · Cite the recorder in a signed margin

Status: complete

Owns: src/margins/**, tests/margins.test.js, scripts/qa/margins.mjs; parent authorizes narrow integration in src/main.js and src/recorder.js (T02, T04, T19).

Depends on: T13, T19, T22

## Goal

A clerk can already cite four returns, but saving a measurement from the instrument requires copying times and amplitudes by hand. Make the current reading available in the existing margin editor.

## Approach

Put a single action in the expanded draft margin. Obtain time, A/B amplitudes and, when present, fixed pin and signed interval from the currently mounted duty recorder. Append a short legible transcription to the existing pencil text through its regular persistence path. Respect 280 characters without clipping an existing note or inventing precision. Keep the control out of signed reviews. No new saved-state schema.

## Acceptance

Verify identical sample time and amplitudes to the physical display at first and last positions, reversed interval and offscreen pin, two open recorders, and a full note. Browser flow through immediate reload, signing, printable offline handover; show focus/feedback at 320px.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

The active instrument can append its exact displayed time and amplitudes to the signed pencil note. A pin adds time and signed distance. The 320-pixel browser flow compared original samples and both interval directions, exercised a full note and another open recorder, then reloaded, signed and reopened the export offline.
