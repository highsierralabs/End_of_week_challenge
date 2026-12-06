---
id: T03
title: Sites, levels and the daily hunt
status: done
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
- 2026-12-05 Pass 1: five sites, eight levels, the daily hunt and `tests/sites/geometry.test.ts`
  (geometric facts: pads in air, secrets in the analysis box and in view of two allowed pads,
  contrast along sight lines, grid size, daily region over 400 dates).
- 2026-12-05 Pass 2: every level tuned by simulation with the scripted analyst
  (`tests/sites/analyst.ts`, run by `tests/sites/solvable.test.ts`). It looks after 1, 2, 4, 8 ...
  days and acts when its answer has not moved between looks. Seeds: the level's own (FNV-1a of its
  id, which the game store uses) and three more. `npm run check:task -- T03` passes (94 tests).
- Measured on the level's own seed (days; detector-days; error of the claim from the target's
  centre; par):
  1 test block: 2 d; 2; 0.25 m; par 3. 2 big void: 8 d; 8; "north" (streak at u -0.06, v 0.40);
  par 12. 3 how far up: 8 d; 16; 0.7 m; par 24. 4 narrow passage: 2 d; 4; 2.4 m (inside the
  corridor); par 6. 5 rumor: 6 days of survey with barometer on, nothing; par 12 (a rumored
  chamber shows by day 2). 6 lost stope: 4 d; 8; 0.9 m; par 12. 7 open pipe: 4 d; 8; par 12.
  8 sealed vault: 2 d; 4; 0.2 m; par 6. Daily, ten dates a week apart: 4 to 16 d (8 to 32), errors
  1.0 to 2.9 m, eight of ten within par 24.
- The other three seeds of each level are all answered correctly; at least two of the four (the
  real one among them) are within par everywhere.
- 2026-12-05 Re-measured after the engine's 3D-spot gate changed (a spot needs counts to prefer it
  by 5 sigma and two telescopes at least 8 degrees apart that each see it at 2.5 sigma; one
  telescope gives a streak and no spot). Real seed, days; detector-days; error; par: 1 test block
  2; 2; 0.25 m; 3. 2 big void 8; 8; north; 12. 3 how far up 8; 16; 0.7 m; 24. 4 narrow passage
  2; 4; 2.1 m; 6. 6 lost stope 4; 8; 0.7 m; 12. 7 open pipe 4; 8; 12. 8 sealed vault 2; 4; 0.2 m;
  6 (3D spot with duct-3 + duct-4: 0.03 to 0.16 m). Daily: 2 to 8 days (4 to 16), median 8, par 12,
  seven of ten within it. Level 5 unchanged. Levels 1, 4 and 8 and the real-seed run of 7 and 3
  sit at the shortest the analyst's schedule allows (a look at day 1 and a second at day 2).

## Decision log
- 2026-12-05 Level 1 states the room's height (one view gives direction only). The block is 30 m
  high and the room small (3 x 2.5 x 3 m): with a 14 m block the patch was 70 sigma on day 1 and
  there was no picture to watch forming. Now 13 sigma on day 1 and 30 after a week.
- 2026-12-05 Level 2 is a `choose` answer (direction). The void is kept at the gallery's
  cross-section (2.1 x 8 m, 30 m long, tilted 26 degrees) and is decidable: peak at v 0.40, u -0.06
  (the options split at 0.15). Standard telescopes only, so it takes about a week; with large ones
  it was found in two days.
- 2026-12-05 Level 3 and the daily hunt use the Queen's Chamber and Grand Gallery pads, where a
  telescope of any size fits; the corridor pad was too narrow for a large one. After 8 days one
  telescope offers no 3D spot and two offer one within 2.5 m. Wording of the briefing is "not
  reliably how far": one view does carry some depth information (in a test the one-view spot was
  0.9 m off at 32 days on one seed, and 3 to 11 m off on others), so the text does not say "cannot".
- 2026-12-05 Level 4 (changed after visitor QA): the live number led a tester 7.5 m off, to a
  ridge of balls near the face (+61 against +65 at the corridor on a 3 day run). Measured with
  hill climbs on `engine.hypothesis` (`climbMeter` in tests/sites/analyst.ts: east, north, height
  and radius): the global maximum is in the corridor, but only 3 of 8 readable climbs end there.
  Tried and dropped: a corridor running east to west (no 3D spot offered under the strict gate),
  pads spread 26 m apart (the far pad sees 5 sigma in 3 days), a shorter or bigger corridor. The two
  spots are in one line (12 m apart in the descending passage, about 33 degrees between the sight
  lines), which fixes direction and not depth. So the level has `meter: 'after'`, tolerance 3.5 m
  (the 3D spot lands 3 m above the corridor), `preciseM` 5 (half the length plus a little), and the
  briefing and a hint say that two spots in one line cannot fix depth. The passage is 1.05 m wide:
  small and standard fit, large does not, and the text now says exactly that.
- 2026-12-05 Levels 1 and 3 also have `meter: 'after'`. Level 1 (one telescope): with the height
  kept at 18 m every readable climb ends in the room (5/5, 8/8, 3/3 on three seeds), with it let go
  some end 2 to 9 m along the line of sight at the same number. Level 3: the largest number is on
  the chamber (19 sigma) and the 3D spot and the sight-line crossing lead to it, but about half the
  readable climbs from the sight lines end on smaller peaks (13 sigma) 6 to 13 m away, and the
  marker starts in the flat middle of the box. Only level 5 shows the number live: nothing hidden,
  the best number in 60 climbs is 2.9 sigma with the barometer on and 11.3 with it off.
- 2026-12-05 Level 5 is set at the mine (Nevada, like the pressure record), with pads `adit` (10 m
  of rock) and `mouth` (20 m); `junction` (31 m of rock) showed only 0.1 % and 3 sigma, so it is not
  used. With the barometer off the adit leans 0.48 % (35 sigma overall, smoothed bins to 10 sigma)
  on the level's seed over its first 6 days; with it on, nothing. A 3D spot is not produced by the
  lean, so "same place from two viewpoints" and the spot gate are what separate a room from the
  weather, and the lesson says that chance blips are normal (8 to 22 % of empty radiographs).
- 2026-12-05 Level 6 hints (after visitor QA): hint 2 sent visitors to the two ends of the tunnel,
  which share no rock. Now it says a telescope sees about as far to each side as the rock is thick,
  hint 3 gives the stope's height and distance from the portal (about 60 m in), hint 4 names the
  spots 45 m and 63 m in, and the pad labels give their distance from the portal and are listed in
  that order, as the briefing says.
- 2026-12-05 Level 6 hides a stope (4 x 3.5 x 7 m, long side across the tunnel so two spots along it
  can cross) and an ore lens; small telescopes only. At 6 x 5 x 9 m it took two days; with the
  stricter 3D gate 5 x 3.5 x 7 m took two days again (par would have been 6) and 4 x 3 x 6 m took 8
  to 256, so 4 x 3.5 x 7 m (4, 4, 2 and 8 days on four seeds) was taken.
- 2026-12-05 Level 7: the cone is smaller (30 m radius at the foot, 24 m high) with a 4 m radius
  pipe, open 10 to 18 m and plugged 0 to 10 m; at 40 m radius the plug took 16 to 32 days with
  large telescopes. The plug is 5 to 9 times weaker than the open top in the test value, so a hasty
  visitor answers "open". The analyst needs the same answer at three looks in a row.
- 2026-12-05 Level 8: the cask is 2.2 m across and 2.4 m tall, the stack of concrete 2.5 x 1.8 x
  2.5 m. With a 1.8 m cask and a 3 x 2 x 3 m stack the 3D picture offered the stack. Now the cask is
  offered from every pair of duct pads that sees it; the stack is 5 to 8 times weaker in the test
  value from the pair that covers all four bays. A pair that cannot see bay 3 (`duct-1`, `duct-5`)
  can only find the stack: that is the trap. With the stricter 3D gate only `duct-3` + `duct-4`
  (under the wall west of bay 3 and under bay 3: opposite sides of the cask) put both telescopes
  on the cask; with `duct-2` + `duct-4`, which scans all four bays, one telescope sees it and no 3D
  spot is offered, so the radiographs and the height in the hint do the work. The briefing and the
  last hint say this in words, and the duct pad labels now name the bay each lies under.
- 2026-12-05 Sideways pads stand 1 m off the ground (engine rule): every `ground` pad of the
  block, pyramid, cone, mine and vault was raised from 0.2 or 0.3 m to 1 m, and a test keeps it so.
- 2026-12-05 The test block and its trench stand on the ground (nothing is modelled below y = 0);
  its altitude is the Nevada station's, 1539 m.
- 2026-12-05 Detector-days do not depend on size, so a level that allows a larger telescope is
  easier; sizes are the difficulty knob (levels 1 to 3 standard, 4 and 8 small or standard, 5 and
  7 large, 6 small, daily standard).
- 2026-12-05 Positions inside the pyramid are from memory of published plans, rounded; not checked
  against a source in this build.

## Revision 2 (2026-12-05): chapter 2, levels 9 to 11
Three more campaign levels using what chapter 1 taught in new ways, tuned by simulation exactly as
chapter 1 was (analyst solvability across at least four seeds, texts-versus-data test, honest par,
hints that never mislead, the real discovery any of them echoes cited as chapter 1 does):
- 9 "The sealed door": the pyramid, the hidden thing is DENSE (a granite plug in a passage): the
  opposite sign; lesson: the colours mean denser or emptier and the claim's sign matters.
- 10 "How many rooms?": a `choose` answer (one, two or three chambers): tell separate patches from
  one smeared patch and from chance blips; lesson about resolution.
- 11 "Thick rock, patient count": a small void under a lot of rock where flux is low and the visitor
  must choose large telescopes and days; lesson: the count rate sets the time.
Their data may live in a new file under src/sites/ (for example chapter2.ts) appended to `LEVELS`.
Done when: `npm run check:task -- T03` passes and the campaign list shows them.

### Progress (revision 2)
- 2026-12-05 Levels 9 to 11 are in `src/sites/chapter2.ts` and appended to `LEVELS` in `index.ts`
  (`CHAPTER1` is `levels.ts`). New pad `queen-north` in the pyramid. Tests: `tests/sites/chapter2.test.ts`
  (solvability on four seeds, honest par, the idea of each level), the chapter 2 block of
  `tests/sites/texts.test.ts`; `geometry.test.ts` now takes any number of levels. `npm run check:task
  -- T03` passes (160 tests) and so does `-- T05` (257).
- Measured on each level's own seed (days; detector-days; error; par; four seeds all right):
  9 sealed door 8; 8; 0.04 m; 12 (seeds 8, 8, 8, 8). 10 how many rooms 8; 16; "three"; 24 (8, 8, 8, 4
  days). 11 thick rock 32; 64; 1.3 m; 96 (32, 32, 16, 16 days).

### Decision log (revision 2)
- 9: the granite plug in a passage is too faint: 3 m of granite in the ascending passage under 55 m of
  rock is a 2 to 5 % change, nothing in 8 days; a door across the Grand Gallery (the whole 8.6 m
  of its height replaced by granite) is a 25 % change. So level 9 is a door, 1.5 m thick, across the
  gallery, seen from a new pad in the Queen's Chamber aimed up and north (`queen-north`, at the
  north wall, aimed 15 degrees east of north so that the door is near the middle of its view).
  Straight up the door lies at the edge of the view and takes 4 times as long. The idea is the sign
  (dense, magenta; the marker starts on "Empty space" and the judge says "right place, wrong kind"),
  plus a passage on the drawings fixing depth: one telescope's line meets the gallery at one place
  (error 0.04 to 0.1 m). A 5 x 4 x 5 m air pocket is a cyan decoy as strong as the door. Nothing
  here echoes a real discovery, and the text says the door is invented.
- 10: back at the test block, so the geometry is clean: two 3 m rooms 12 m apart one above the other
  over the middle of the trench (one patch from `trench-mid`) and a third to the east (a second
  patch). The yard telescope, aimed up and north from the south, pulls the stack apart into two
  patches: three in all. One telescope in the trench answers "two" on all seeds: that is the trap,
  and "a count is a minimum" is the lesson. Large telescopes (the yard view is faint through
  40 m of block; standard ones take 32 to 64 days). A patch is counted the way an eye reads it:
  a blob at 5 sigma or more cut off from a stronger one by a dip of 30 % of its own height
  (`countPatches`; counting regions at a fixed share of the maximum merged the three patches at long
  exposures). The analyst answers when every telescope has shown a patch and the same count has come
  at three looks in a row. One, two and three rooms in the data are answered "one", "two" and
  "three"; with nothing hidden no count of 2 or more is seen at two looks in a row.
- 11: a 4 m chamber 74 m up under more than 100 m of limestone; two large telescopes (queen and gallery).
  3 m took 32 to 128 days, 4 m takes 16 to 32. Standard telescopes take four times as long (128 days),
  small ones are out of reach: the point. The 3D spot appears earlier than the pictures agree (first
  near the chamber at 4 to 8 days with large telescopes); the careful analyst waits until both pictures
  show the patch at 4 sigma and the spot has stopped moving, and the hint says so ("a week gives a
  first guess at best"). Par 96 is 1.5 times that, so a quick visitor who trusts the first spot is
  far under par.
- The meters of levels 9 to 11 are `after`. Nothing in them echoes a real discovery.

### Revision 2, visitor QA round 3 (2026-12-06)
- 10 redone. The tester's labels (the engine's peaks: connected regions at 4 sigma or more, three at
  most per telescope) merged the three lobes after day 3 and showed a chance patch of 4.2 to 4.5
  sigma by day 8. Now the rooms are further apart in the yard picture (the stack 17 m apart, the
  third room at x = 12.5, the yard pad moved 4 m closer, the block's analysis box widened to
  x +-14), so the yard marks three separate patches from day 2 and the trench two, and the sight
  lines cross in three places. The rule taught (hints, lesson, `chooseRooms` in the analyst) is the
  real one: count the places where a line from one telescope crosses a line from the other; a room
  grows as you count and shows in both, a chance patch shows in one and fades. The analyst counts
  crossings, not labels. Chance patches: the noise of a telescope depends on its name (the game
  calls them A, B), place, aim and size and hardly on the rooms, so small moves of the rooms did not
  change it; the trench pad moved 0.5 m (to -0.5, 0.5), which gives clean trench pictures (two
  labels at every day from 3 to 14) for both A and B. Pads are now trench-mid and yard, large only.
  Verified: days 5 to 8, both orders of placing, trench 2 and yard 3 labels, 3 crossings; nothing
  hidden gives no crossing at two looks in a row (8 seeds, both orders). Analyst: 4 days, 8
  detector-days on the level's seed, par 12 (seeds 4, 8, 8 days).
- 9: the choice of pad is real now and the texts say what each buys: the passage to the Queen's
  Chamber shows nothing above the speckle in two weeks, straight up is slower, the gallery spot
  looks along the gallery (28 degrees to its axis, error 1.5 m against 0.4 m for the spot aimed
  north, which looks across it at 77 degrees). The air pocket is the one secret that is not the
  target; its `label` is "air pocket", for the judge ("that is a different, empty pocket").
- 11: hint 4 said "a little west and north" of the gallery pad; the chamber is 13 m west and 12 m
  south of it. Now "west of the passages and north of the middle of the pyramid", and
  `tests/sites/compass.test.ts` checks every sentence with north, south, east, west or a picture
  side against the data and fails for a sentence that has no check.
- Campaign list: the game shows the site's name under a level's title, and the site's description
  when the title equals the name (levels 1 and 8). Titles of 1 and 8 changed ("The hidden room",
  "What is in the vault?") and a test keeps every title off the site names.

### Telescope names (2026-12-06)
The engine's counts depend on a telescope's name, and the game names them with the first free letter
(`LETTERS` in `src/game/store.ts`: A, B, C ...). The analyst now does the same by default
(`GAME_IDS` in `tests/sites/analyst.ts`; it used d1, d2) and every solvability test runs under every
naming a player can get (`namings`, `everyNaming`, `tests/sites/support.ts`): A then B, B then A (a
telescope removed and placed again), and a lone A or B; the daily under every ordered pair of A, B, C
and with all three. A level must be right under each, the real seed within par, and par must be 1.3 to
2 times the slowest naming's need on the real seed. Hill-climb tests run under the same names.
Changed: level 2 par 12 to 6 (4 days); level 6 stope 4 x 3.5 x 7 m to 6 x 4 x 8 m (small telescopes
took 4 to 32 days under B, A; now 2 and 4) with par 12; level 4 par 6 now measured on standard
telescopes, the game's default (2 days; small ones take 4 to 16 and need not meet par); level 10's
analyst looks at 1, 2, 3, 4, 5, 6, 8 ... days (3 and 4 days, par 12); daily par 12 to 16 (10 of 10
within par for A,B; 8 to 10 for the other pairs). Unchanged: 1 (par 3), 3 (24), 5 (12), 7 (12),
8 (6), 9 (12), 11 (96).
