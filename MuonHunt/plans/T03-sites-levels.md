---
id: T03
title: Sites, levels and the daily hunt
status: todo
owns:
  - src/sites/
  - tests/sites/
depends: [T00, T01, T02]
---
## Goal
architecture.md section 5: the five sites and the eight campaign levels plus the daily hunt, tuned
by simulation so each is solvable, fair and teaches its one idea.

## Required exports (`src/sites/index.ts`)
- `SITES: Record<SiteId, SiteDef>`, `LEVELS: LevelDef[]` (campaign order 1..8),
  `dailyLevel(isoDate: string): LevelDef` (order 0, id `daily-YYYY-MM-DD`; a pyramid with one
  hidden chamber from a hash of the date; same date, same level; always solvable).

## Approach
- Read the contracts `site.ts`, `level.ts`, `geometry.ts`, `detector.ts`.
- The pyramid after published figures (simplified, said so in the site blurb): base 230 m, height
  139 m, limestone 2.2; Queen's chamber floor about 21 m up near the central axis; King's chamber
  floor about 43 m up; Grand Gallery 46.7 m long, 8.6 m high, 2.1 m wide, rising southward at
  about 26 degrees from the Queen's chamber level to the King's chamber; ascending and descending
  passages; the entrance on the north face about 17 m up. Facts for the briefings: the 2017 muon
  discovery of a void at least 30 m long above the Grand Gallery with a cross-section like the
  gallery's (Morishima et al., Nature 552, 386), and the North Face Corridor, about 9 m long and
  2 m by 2 m behind the north-face chevrons, characterized in 2023 (Procureur et al., Nature
  Communications 14, 1144). The game's hidden rooms are inspired by these, not surveys of them.
- Other sites: sizes small enough that enough muons get through (check with the flux table).
  Every site's detector pads are outside solid material (inside a chamber, passage or in the open).
  `analysis` boxes are tight around where secrets can be, with voxels that keep the grid at or
  below about 64 x 48 x 64.
- Levels as in architecture.md section 5. Level 1 must be solvable in a few days with one
  standard detector; later ones need more days, a second viewpoint or care. Level 5 has no secret
  and is answered by "nothing", with weather on and the barometer correction offByDefault with a
  toggle. Level 7 is a `choose` answer. Level 8 a `locate` of the dense cask.
- Briefings: short paragraphs, plain words, written for a curious visitor who has never heard of
  muons. Level 1 teaches reading the colours. Hints go from gentle to nearly the answer.
- parDetectorDays: set from simulation (about 1.3 to 2 times what the scripted analyst needs).

## Done when
- A test per level: a scripted analyst (using only the analysis and engine modules: allowed pads,
  detector count and sizes; no reading of `secrets` except to score) reaches a correct answer
  within parDetectorDays, for at least two seeds. For `nothing`: no smoothed bin beyond 5 sigma
  with the barometer on, and at least one beyond 4 sigma somewhere (or a clear overall excess) with
  it off. For the daily: 10 different dates are solvable.
- `npm run check:task -- T03` passes.

## Progress

## Decision log
