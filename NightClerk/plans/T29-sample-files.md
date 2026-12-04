# T29 · Preserve native samples with the paper

Status: complete

Owns: src/samples/**, tests/samples.test.js, scripts/qa/samples.mjs, limited T02 recorder disclosure and T22 handover attachments.

Depends on: T02, T19, T22, T27

## Goal

The handover’s plotted lines are rounded for the page. Give the clerk access to the actual samples behind a signed probe measurement, both at the desk and in an offline handover.

## Approach

Offer a small download link under Read traces as text. Use long-format CSV with native sample index, channel, sample count, capture duration, relative milliseconds and normalized amplitude. Preserve unequal sample counts on their respective time bases. Identify each synthetic recording and shift by a public code where available. Never include a future event, answer, private note or operational file. Include the same inert attachment per event in the script-free portable handover. Do not add a toolbar or navigation entry.

## Acceptance

Cross-check every emitted sample and timestamp, including endpoints, one-sample and unequal channel fixtures. Numerically reconstruct a pinned reading, compare active and downloaded evidence byte for byte, and open the standalone report without scripts/network to download the recordings. Confirm phone layout and cached station size.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

At 320 pixels, 15 live recordings from the three editions matched their corresponding script-free offline handover downloads byte for byte. Every sample and the pinned readout matched the seeded data. The three checked handovers were 136,045–224,916 bytes.
