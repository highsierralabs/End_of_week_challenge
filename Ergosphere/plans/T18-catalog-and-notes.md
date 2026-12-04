---
id: T18
title: Catalog browser and physics notes
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/ui/catalog/
  - src/ui/notes/
  - tests/ui/catalog/
  - tests/ui/notes/
depends: [T00, T09, T12, T13]
updated: 2026-12-04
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

- [ ] Catalog cards from the data, with sources
- [ ] Size strip
- [ ] Scenario list
- [ ] Notes panel and renderer
- [ ] "About the physics" page with the undocumented-feature flag
- [ ] General notes

## Decision log

- 2026-12-04. Notes are written by the plan that owns the physics and collected here, so the
  explanation and the code cannot drift apart under different owners.
