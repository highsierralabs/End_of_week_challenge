---
id: T15
title: Editor panel
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/ui/editor/
  - tests/ui/editor/
depends: [T00, T02, T07, T09, T12, T13]
updated: 2026-12-04
---

# T15 Editor panel

## Goal

The operator's editor: place and tune every body numerically (mass, spin, position, velocity,
disk accretion rate) with units of the visitor's choice. Also the view switches for the science
overlays.

## Approach

`src/ui/editor/panel.tsx` exports a `PanelDef` (dock right). Built only from the kit (T12) and
`AppServices` (T13); it never talks to the worker directly.

- **Body list**: every body with an icon for its kind, its name and its mass; select, rename,
  duplicate, delete, focus the camera. Add menu: black hole, star (from T09's types), planet,
  probe; a new body appears in front of the camera on a circular orbit around the focused body,
  so "add" never drops something at the origin on top of the hole.
- **Inspector** for the selected body, values live from the snapshot:
  - *Black hole*: mass (log slider from 1 to 1e11 solar masses, and a field); spin magnitude 0
    to 0.998 and the spin axis as two angles or "align with the orbit of [body]"; derived
    read-outs that update as you drag: horizon, ergosphere, photon orbit, innermost stable
    orbit, in the chosen length unit and in gravitational radii, plus the horizon's light
    crossing time and the shadow's angular size from the camera. Disk: on or off, accretion
    rate in Eddington units (log slider 1e-4 to 1), outer radius, display temperature or true
    colour, with luminosity and peak temperature read out.
  - *Star*: type menu (fills mass, radius, temperature), then each editable; read-outs of its
    tidal radius against the selected hole and whether it would be swallowed whole.
  - *Planet*, *probe*: mass and radius.
  - *All*: position and velocity as vectors in the scene frame, or relative to another body
    ("relative to" menu), or as orbital elements around a chosen body (semi-major axis,
    eccentricity, inclination, node, argument of periapsis, phase; from T07's functions through
    services). Quick actions: "circularize around", "set escape speed", "stop".
- **Editing while time runs** is allowed and immediate; the panel offers "pause while I edit"
  as a preference, on by default.
- **Overlays section**: switches for horizon, ergosphere, photon orbit, innermost stable orbit,
  tidal radius, orbit paths, trails, labels, grid plane; each with the palette swatch and a
  one-line meaning, linking to its note.
- **Scene section**: name, save to file, open file, share link, reset, new blank scene.
- Narrow screens: the list and the inspector are two steps of one sheet.

## Interfaces

`panel.tsx` only.

## Checks (tests under `tests/ui/editor/`)

- Pure logic: element form to vectors and back through the services' functions; "add" places a
  body on a circular orbit with the right speed and never inside a horizon; derived read-outs
  equal T02's functions; relative-frame edits compose correctly.
- With a fake store: each control issues exactly one `edit` per commit and one coalesced entry
  per drag; live values do not fight a field the visitor is typing in.
- In the browser (through T14 when in, or a dev harness under `dev/` owned by T12 until then):
  change Sagittarius A*'s spin from 0 to 0.998 and see the shadow change; change a planet's
  velocity and see its path change; every control named and keyboard operable.
- `npm run check:task -- T15` passes.

## Progress

- [ ] Body list and add menu
- [ ] Black-hole inspector with derived read-outs and disk
- [ ] Star, planet, probe inspectors
- [ ] Position and velocity forms, quick actions
- [ ] Overlays and scene sections
- [ ] Narrow layout

## Decision log

- 2026-12-04. Derived radii shown beside the mass and spin controls: the visitor learns what
  spin does by dragging it and watching the innermost orbit move in.
