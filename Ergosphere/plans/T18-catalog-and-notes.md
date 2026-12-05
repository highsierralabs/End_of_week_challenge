---
id: T18
title: Catalog browser and physics notes
status: done
milestone: first-version
owner: T18 builder (Claude Code subagent)
owns:
  - src/ui/catalog/
  - src/ui/notes/
  - tests/ui/catalog/
  - tests/ui/notes/
depends: [T00, T09, T12, T13]
updated: 2026-12-05
---

# T18 Catalog browser and physics notes

## Goal

Two panels. The catalog is where a visit starts: known black holes with their measured values
and sources, and the scenarios. The notes panel is where the build keeps its promise of honest
physics: what is computed, by which method, and what is approximate, in a visitor's words.

## Approach

- **Catalog** (`src/ui/catalog/panel.tsx`, dock left, open on first visit):
  - Known holes grouped by kind (stellar, supermassive, mergers), each a card: name, a line of
    what it is, mass and distance with uncertainties, spin or "not measured", and "Open". An
    expander shows every `Measured` with its source as a link (DOI or arXiv) and its status
    (measured, model-dependent, lower limit, assumed). Values come from T09; the card never
    restates a number of its own.
  - A size strip: the selected holes' horizons drawn to scale against familiar lengths (a
    city, the Sun, Mercury's orbit, the solar system), log scale.
  - Scenarios from `src/registry/scenarios.ts`, grouped; those whose `needs` are not met are
    hidden.
  - "Build your own" at the top.
  - Search by name.
- **Notes** (`src/ui/notes/panel.tsx`, dock right or modal on narrow screens):
  - Collects `PhysicsNote`s from `src/registry/notes.ts` (each physics plan writes its own in
    its folder), grouped by feature, with a search box.
  - Each note: a short explanation, then "What is approximate here" as a list, then sources.
  - A standing "About the physics" page assembled from the same notes: the table of
    architecture §5.10 as the visitor sees it. If a feature has no note, the page lists it as
    "undocumented" (a visible gap the orchestrator will see).
  - Context links: `openNote(id)` on services, so an overlay switch or a "diagram" tag opens its
    note.
  - General notes owned by this plan (`src/ui/notes/notes.ts`): how to read the picture, what
    the units mean, what "time warp" does and does not do, the list of things this sandbox does
    not model (magnetic fields, jets, radiation pressure, thick disks, neutron stars, charge).
- Minimal markup in note bodies: paragraphs, emphasis, a list, inline maths as plain text.
  Rendered without `innerHTML`.

## Interfaces

The two `panel.tsx` files; `openNote(id)` wired through services.

As built (2026-12-04):

- `src/ui/catalog/panel.tsx`: `panels` with one `PanelDef`, id `catalog`, dock left, order 10.
  `src/ui/notes/panel.tsx`: id `notes`, dock right, order 90. **Each component is the panel's
  content only**; the shell (T14) wraps it in the kit's `Panel` with the definition's title,
  icon and dock. The catalog should be open on a first visit; the contract has no field for
  that, so the shell goes by the id.
- `src/ui/notes/request.ts`: `requestNote(id)`, `noteRequest`, `takeNoteRequest()`. **T14's
  `AppServices.openNote(id)` calls `requestNote(id)` and then shows the panel `notes`**; the
  panel opens the note when it is, or next becomes, mounted. An unknown id is reported to the
  visitor in the panel.
- The catalog uses `app.openScenario`, `app.loadScene`, `app.caption`, `app.has` and
  `app.openNote`. A known hole opens through the first available scenario with
  `group: 'known'` and `knownHole: <its id>`; with none it opens as `sceneOfHole(hole)`
  (`open.ts`). "Build your own" opens the first available scenario of group `build`, else
  `blankScene()`.
- For other plans: `formatMeasured`, `shortCite`, `linksOf` (`src/ui/catalog/measured.ts`) turn
  a `Measured` and a source into text and links; `SearchField` (`src/ui/catalog/`) is a text
  search box in the kit's look; `NoteBody` and `Citations` (`src/ui/notes/body.tsx`) draw note
  text and sources without building markup; `scrollWithin` (`src/ui/catalog/scroll.ts`).
- Note ids this plan owns: `general-reading-the-picture`, `general-units`,
  `general-time-warp`, `general-not-modelled`, `catalog-sizes`.

## Checks (tests under `tests/ui/`)

- Every known hole renders a card whose numbers equal T09's formatted values; every source
  link is a DOI or arXiv address; a hole with no measured spin says so.
- The notes renderer never produces HTML from note text (a note containing markup is shown
  literally); search finds a note by a word in its body.
- The "About the physics" page lists every registered feature and flags those without a note.
- In the browser at both widths: opening a hole from the catalog loads it; keyboard operable;
  names present.
- `npm run check:task -- T18` passes.

## Progress

- [x] Catalog cards from the data, with sources
- [x] Size strip
- [x] Scenario list (works with none; tried in the browser with made-up scenarios)
- [x] Notes panel and renderer
- [x] "About the physics" page with the undocumented-feature flag
- [x] General notes (four, and one on the size strip)
- [x] Checks: `npm run check:task -- T18` PASS on 2026-12-04, 100 tests in 7 files. In the
  browser (a scratch page in `shots/` on the dev server, Chromium at 1440 by 900 and at 412 by
  915 with a coarse pointer): 102 checks passed, 50 and 52. Opening Sagittarius A* by
  pointer and Cygnus X-1 by keyboard loaded them into the store; every control had a name
  (107 in the catalog and 94 in the notes at the wide size); at the phone size none was under
  40 px; no sideways overflow; no page error; a note holding markup made no element. Firefox
  at both sizes: opened a hole and a note, no error. Not done: the panels inside the real app
  shell (T14 does not exist yet), and a screen reader.

## Revisions

### Rev 2: the catalog at 24 holes (2026-12-05)

T09 added 13 holes (24 in all), an intermediate-mass kind, a companion that is a black hole
(OJ 287), a companion period seen from the Earth, and a `disruption` record for a star torn
apart (ASASSN-14li, AT2018hyz). `tests/ui/catalog/cards.test.ts` failed 6 tests.

- `cards.ts`: a group "The star it tore at" for `disruption` (the data's description of the
  star, then its mass, the penetration factor, the impact parameter where given, and the
  assumed radius and temperature, each with status and source); the companion's group is
  titled from `companion.kind` (`companionTitle`: "Its companion black hole" for OJ 287); a
  period with `periodIsObserved` is labelled "as seen from the Earth"; `nameInSentence` puts
  "The black hole in Omega Centauri" in lower case inside a sentence (`sizes.ts`, `open.ts`).
- Tests derive every count and list from the data; new tests for the disruption group, the
  companion title and the observed period, and `nameInSentence`.
- `src/tour/scenes.ts` (T29, by the brief): `TOUR_DISK` imports `DISPLAY_KELVIN.supermassive`
  (8,000 K) instead of 5,500 K. A note is in T29's plan.
- Checks: `npm run check:task -- T18` PASS, 142 tests in 7 files; `-- T29` PASS, 29 tests (one
  earlier run printed FAIL, cause not seen; two runs after passed). Production build on port
  5308, Chromium at 1440 by 900 and at 412 by 915 with touch (`shots/t18-rev2.mjs`): 24 cards
  in four groups in kind order; no sideways overflow before or after opening cards; at the
  phone size no control under 40 px; the chosen hole's name stays inside the strip for Holmberg
  15A, Omega Centauri, OJ 287 and ASASSN-14li; no page error. Screenshots
  `shots/t18r2-*.png` looked at.
- Not done: the data have no event date for a disruption, so the card shows none of its own;
  the year is in the data's blurb ("seen in 2014"), which the card shows.

### Rev 3: a merger opens on the merger (2026-12-05)

- `scenarioForHole` prefers a `group: 'merger'` scenario naming the hole (`knownHole`) before a
  `known` one, so the GW150914 card opens the merger, not its remnant alone (T25's
  `gw150914` scenario declares `knownHole: 'gw150914'`).
- The catalog sheet closing on a phone after Open is the shell's (T14 Rev 4), not the catalog's.
- Checks: `npm run check:task -- T18` PASS (7 files, 143 tests; one new).

## Decision log

- 2026-12-04. Notes are written by the plan that owns the physics and collected here, so the
  explanation and the code cannot drift apart under different owners.
- 2026-12-04. A panel's component renders the content only and the shell supplies the kit's
  `Panel` frame, because `PanelDef` already carries the frame's title, icon and dock.
- 2026-12-04. Pure view models (`cards.ts`, `measured.ts`, `sizes.ts`, `open.ts`,
  `scenario-list.ts`, `library.ts`, `markup.ts`) hold every decision and the components only
  draw them. The project has no DOM for tests, so the Node tests check the models, and a
  walk of the vnodes that the hook-free `NoteBody` and `Citations` return; the real page is
  checked in a browser.
- 2026-12-04. T09 has no formatter, so `formatMeasured` is here. It never changes a digit: it
  divides only by a power of ten that the words give back ("million", a power of ten), and
  pads a value with zeros to the decimals of its own uncertainty, as the paper prints it
  (32.70 +/- 0.82). Units are written in the words T09's notes use ("thousand parsecs").
- 2026-12-04. A missing value is shown in the data's own first clause ("Not measured", "Not
  recorded here"), not a fixed phrase: V404 Cygni's note says no measurement was read for
  this build, which is not the same as nobody having measured it.
- 2026-12-04. With no scenario for a hole, "Open" loads the hole alone: measured mass,
  measured spin held to `SPIN_MAX`, or no spin when none is measured, no disk, no companion.
  Nothing is assumed, and the caption says what was done about the spin. T10's scenarios
  take over by themselves when they exist (they choose 0.5 for an unmeasured spin and add a
  disk; the caption then only names the scenario).
- 2026-12-04. The size strip draws every hole as if it did not spin (4 G M / c^2 across),
  because most spins are unknown and mixing measured and unknown spins would compare unlike
  things. For a hole with a spin in the data, the sentence under the strip adds the width at
  that spin, and a lower limit on spin is called an upper limit on width. The horizon radius
  is T02's `horizonRadius` (`src/physics/kerr/radii.ts`), not a second copy.
- 2026-12-04. Familiar lengths are widths from the data and the unit contract (Earth, Sun,
  the orbits of Mercury and Neptune). The "city" the plan asks for has no source: it is a
  round 30 km, named `CITY_KM`, and the note `catalog-sizes` says it is not a measurement.
  Earth's orbit was left out: it falls on top of Mercury's on this scale.
- 2026-12-04. The marks of the stellar holes fall within about 15 px of each other, so marks
  are not buttons. A hole is chosen with a menu above the strip or by opening its card.
- 2026-12-04. A citation beside a value is a short form made from the bibliography's authors
  ("Miller-Jones et al. 2021"); a collaboration is cited by name unless the name is longer
  than 40 characters, when its first author is used ("Abbott et al. 2019" for LIGO and
  Virgo), as the field does. It links to the DOI. The full citation, with DOI and arXiv
  links, is behind the expander.
- 2026-12-04. "Every registered feature" on the "About the physics" page is the table in
  `src/ui/notes/features.ts`: the twelve feature names of the note contract, plus any other
  name a note uses. A first-version feature with no note is flagged "Undocumented". A
  build-out feature with no note says "Not in this version" until `AppServices.has` reports
  it (by its own id or the system ids in `presentWhen`: `merger`, `gw`, `waves`, `audio`,
  `tde`, `sph`, `probe`), and is flagged from then on. Those system ids are guesses from the
  plans' wording: a build-out plan that uses another id should add it there, or ship its note.
- 2026-12-04. In a note, an asterisk is emphasis only where it opens a word and a later one
  closes a word, so "Sagittarius A* and M87*" in one sentence is left alone.
- 2026-12-04. `openNote` is wired by a signal in `src/ui/notes/request.ts` and a request is
  taken once, so a panel that is closed and shown again does not jump back to an old note.
- 2026-12-04. Scrolling a card or note into view moves only the panel's body
  (`scrollWithin`). `scrollIntoView` was tried first and scrolled the clipped panel frame too,
  pushing its title bar out of sight (seen in Chromium).
- 2026-12-04. The view files are `CatalogView.tsx` and `NotesView.tsx`. `Notes.tsx` beside
  `notes.ts` failed the typecheck on Windows (TS1149: names differ only in case), and would
  resolve differently on Linux.
- 2026-12-04. The kit has no text field, so `SearchField` lives in `src/ui/catalog/` and the
  notes panel imports it. It belongs in the kit if a third panel needs one.
- 2026-12-04. Inside the notes panel the kit's disclosure button may grow taller than one
  control (never shorter), because note titles are sentences that wrap in a 320 px panel and
  the kit's button has a fixed height.
- 2026-12-05 (Rev 2). Card tests take every count, list and grouping from the data, because T09
  adds holes and a hardcoded table fails for the wrong reason.
- 2026-12-05 (Rev 2). A disruption's star is its own group titled "The star it tore at", not
  "torn apart": AT2018hyz's star was only partly disrupted. The polytropic index is not a row:
  it is a modelling choice with no source, and the description says what the star is.
- 2026-12-05 (Rev 2). The penetration factor's label is "How close it passed" and its meaning
  opens its note: the longer label wrapped to four lines at phone width (seen in a screenshot).
- 2026-12-05 (Rev 2). No event date is shown for a disruption: `DisruptionRecord` has no date
  field, and a year read from the name (ASASSN-14li) would be a number the card states on its
  own. If T09 adds one as a `Measured`, the test that every value is on the card fails until it
  is given a label here.
- 2026-12-05 (Rev 2). A name the data write as a phrase ("The black hole in Omega Centauri")
  is lower-cased inside a sentence; proper names are left alone.
- 2026-12-05 (Rev 3). A merger scenario wins over a known-hole scenario for the same hole: the catalogued events are mergers.

- 2026-12-05 (Rev 5). The size strip starts at the open scene's known hole and follows a newly opened one; the visitor's own choice stands until the scene changes.

## Rev 3 (2026-12-05, orchestrator)

A merger whose lighter body the source calls a likely neutron star (GW200105, GW200115) labels
its rows "the neutron star", not "the second hole".

## Rev 4 (2026-12-05): accessibility audit (Tab run, forced colours)

- **Tab run** (WCAG 2.4.1): a card's headline rows show their source as plain text; the links are
  inside "All values and sources" only. The catalog's Tab stops went from about 219 to 141 (67
  cards: Open and the disclosure each, the search, the menu, the shell's skip button). The shell's
  F6 and skip button (T14 Rev 7) cover the rest.
- **Forced colours**: the size strip's line, ticks, marks and stems are drawn in CanvasText and the
  chosen hole in Highlight, with `forced-color-adjust: none` (`catalog.css`); before, they vanished.
- `npm run check:task -- T18`: PASS (7 files, 152 tests).

Decision log of Rev 4:

- 2026-12-05 (Rev 4). Headline rows keep the citation's words, so a reader still sees where a number is from at a glance; only the link moved into the disclosure, where every source is listed anyway.

## Rev 5 (2026-12-05): the strip compares the open scene's hole (visitor QA 3)

- With TON 618 open on a first visit, the size strip compared Sagittarius A* (the table's first).
  `openKnownHole(holes, meta, massOf)` (sizes.ts) finds the heaviest hole of the snapshot whose id is
  a known hole's; `CatalogView` starts the strip there and moves it when a new revision shows another
  known hole open. Test in `tests/ui/catalog/sizes.test.ts`. In the app: TON 618 on a first visit,
  M87* when a link to M87* opened, TON 618 after opening it from the Jupiter scene.
