# T07 · Signal school

Status: complete

Owns: src/field-guide/**, tests/field-guide.test.js

Depends on: T00, T04

## Goal

Teach two practical skills: tracking a signal back to its input and lining clocks up on the same feature.

## Approach

Replace the text-only manual with a pocket handbook. Draw a navigable, original signal path diagram for main hut, Juniper, replay and local test; an interactive clock comparison based on the NIST ordinary WWV seconds pulse; and clear linked provenance. Keep the station standing orders one tap away. Use no live external assets.

## Acceptance

Exercise the stations and time training with mouse, touch and keyboard. Verify NIST duration, cycle count, interpretation, credit, no hidden answers and small-screen use.

## Progress

The manual opens on the shared standing orders. Four selectable signal paths trace the main hut heads, Juniper's original reel, a relayed display and a calibration jack. The practice scope lets visitors shift one recorded mark against a reference, check the alignment and try another offset. It reads no shift data.

The full project check passed with 19 tests at the integration point, including the three T07 checks. Those exercise the 40 ms window, five cycles, every possible slider setting for four practice offsets, axis mapping and each diagram’s source and destination.

Chromium exercised all three chapters through the published-layout Field manual button at the nested production route at 1250, 390 and 320 px wide. Keyboard arrows switched chapters and adjusted the scope, and touch alone solved the alignment exercise on both narrow viewports. The check exercised incorrect and correct feedback, fresh offsets, returning to the same practice after switching chapters, disclosure of three source links and unchanged shift storage after closing. No overflow or browser errors appeared. Axe found no WCAG A/AA violations in the three chapters at those widths. The phone views were also inspected visually.

## Decisions

The two clocks are a training diagram, with a deliberately introduced offset. The practice references the leading edge of an ordinary WWV seconds mark at the transmitter. The 1 kHz burst lasts 5 ms, with 10 ms of silence before it and 25 ms after. Draw only the known interval. The screen gives numerical edges as well as traces to support visitors who cannot distinguish the plotted cycles.

The values were checked on 2026-12-04 against the U.S. National Institute of Standards and Technology's [WWV broadcast specification](https://www.nist.gov/pml/time-and-frequency-division/time-distribution/radio-station-wwv/wwv-and-wwvh-digital-time-code) and [Special Publication 250-67, figure 2.6](https://doi.org/10.6028/NIST.SP.250-67). Duration, frequency, onset and silence windows agree exactly. Five cycles follows from the specified frequency and duration. The scope and diagrams were drawn here. The manual credits the source and links [NIST's reuse statement](https://www.nist.gov/copyrights-disclaimers). No agency image or recording is bundled.
