# T31 · Make successive fresh duty nights feel fresh

Status: complete

Owns: src/roster/fresh.js, tests/fresh.test.js, limited T01 metadata extraction in src/cases.js. Parent wires the desk picker.

Depends on: T01, T09, T14

## Goal

Random seeds are replayable, but a visitor on a second or third duty night can draw much of yesterday’s paperwork. Use the local shelf to prioritize cases they have seen least recently.

## Approach

Apply the choice only when explicitly drawing a fresh ordinary night. Rank a small bounded group of random candidate seeds against public story keys from this device’s recent duty shifts. Use the existing case generator’s shape/row selection without allocating waveforms. Preserve every pre-existing link, original first night, common UTC posting and comparison series. Do not condition sampling on the visitor’s calls, accuracy or notes.

## Acceptance

Across a large seeded simulation compare distinct stories and immediate repeats with independent uniform draws. Check existing and maximum seed identities, absent/blocked/empty archive, no infinite loops on collisions, real nested browser picker and warm phone interaction. Document true limits rather than guaranteeing zero repetition.

## Progress

Planned before implementation. Update this section at the unit boundary.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Across 1,024 five-night plain-duty simulations the local picker issued a mean 17.15 distinct original stories versus 14.45 with uniform draws. Mean adjacent repeats fell to 0.009 from 1.384. On a 320px, 4×-slowed Chromium desk 12 signed shifts matched the recorded candidate selection. Eleven warm switches had a median 41 ms to the second rendered frame.
