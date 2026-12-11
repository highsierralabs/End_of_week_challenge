# 03 · Cabinet

Status — complete

Owns — src/cabinet/, tests/cabinet/, references/cabinet/

Depends on — 00 and the 01 interface

## Goal

Make three paper studies that reward close inspection.

## Approach

Build interactive phases, inclination and relative diameter plates with sources, accessible actions and shared typography.

## Acceptance

Verify scientific limits, linked date and target, keyboard, touch layouts and return to the spread.

## Progress

All three working plates are implemented. The observer’s arm sets the illuminated fraction, the orbit ring carries a planet through the ascending and descending nodes, and repeated paper discs measure the relative sizes of any pair of planets. Experiments can follow the atlas date or use a local paper setting. Closing the cabinet preserves the atlas.

`npm run check` passed the phase, node and diameter tests. The integrated cabinet was also exercised under a nested serving path in Chromium, Firefox and WebKit. The browser test checked the pointer arm, keyboard tabs and range endpoints, reset to the observed date, node crossings, the tilt switch, Jupiter measured with Mercury, the Earth special case, modal close and reopen, and all three studies at a 360-pixel viewport. Touch emulation covered all tabs in three engines and a continuous drag in Chromium. Desktop and narrow screenshots were inspected. Each run built and served its own private copy using an ephemeral port and closed its browser and listener.

Reproduce the integrated test from this folder with `node tests/cabinet/browser.mjs --integrated --engine=chromium`, substituting `firefox` or `webkit` as desired. Without `--integrated` the same checks exercise a cabinet fixture that can change the underlying atlas state while the dialog is closed.

## Decision log

Preserve the eight-planet selection inside the cabinet as a local specimen until the atlas changes its selected planet. Render an Earth phase as an explicitly hypothetical eye position. The phase plate fixes the bright limb to the right. Use JPL volume-equivalent mean radii and freeze the node model at J2000 with circular equal-sized orbits. Put Earth in the ecliptic by definition. Give Mercury’s enlarged ring enough room to clear its captions. Use the artwork of each globe for identification and exclude Saturn’s rings when measuring its diameter. Sources and formulae are recorded in references/cabinet/SOURCES.md.
