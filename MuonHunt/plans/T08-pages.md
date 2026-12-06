---
id: T08
title: Validation and Sky pages
status: todo
owns:
  - src/pages/
  - validation.html
  - sky.html
  - tests/pages/
depends: [T01, T02, T03]
---
## Goal
`validation.html`: the physics against published numbers, computed live (vertical intensity, total
flux, spectrum points, range table, altitude factor, the 2017 pyramid muon count, a recovery test
of a hidden void, no false find without one), each row with the published value, the source, ours,
and a verdict; and a plain list of what is not modelled. `sky.html`: the muon sky explained with
charts drawn on canvas (spectrum, zenith dependence, how much gets through rock) and the observatory
record: the daily overflow rate and pressure of `src/data/weather.json`, their scatter and fitted
slope, stated honestly as a counter that is not a muon telescope.

## Approach
Plain TypeScript and canvas, no framework needed; same look as the app; both link back to it.
Numbers computed by the same modules the game uses.

## Done when
Both pages load without errors from the production build; tests for any new maths;
`npm run check:task -- T08`.

## Progress

## Decision log
