---
id: T15
title: Editor panel
status: done
milestone: first-version
owner: T15 builder (Claude Code subagent)
owns:
  - src/ui/editor/
  - tests/ui/editor/
depends: [T00, T02, T03, T07, T09, T12, T13, T18]
updated: 2026-12-05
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

As built (2026-12-04). `src/ui/editor/panel.tsx` exports `panels`: one `PanelDef`, id
`editor`, title "Editor", dock right, order 20, icon `settings`. Its component is the panel's
content only (three tabs: Bodies, Overlays, Scene); the shell wraps it in the kit's `Panel`.
Nothing else here is meant to be imported by another plan. For whoever reads the folder:

- Pure, no page: `model.ts` (reading a snapshot, relative frames, the element form, quick
  actions, spin as size and axis, placing a new body, copying), `derived.ts` (read-outs),
  `actions.ts` (`createActions(app)`: one function per control, each one `app.edit`),
  `live.ts` (`derive`, `createEditPause`), `scene-io.ts`, `format.ts`, `notes.ts` (four notes).
- Views: `Editor.tsx` (`EditorView`), `Inspector.tsx`, `Motion.tsx`, `Overlays.tsx`,
  `SceneSection.tsx`, `fields.tsx`, `context.ts`, `editor.css`.
- What the shell (T14) should know: the panel takes `AppServices` and nothing more. If the
  object it is handed also carries the store's `loaded`, `renameScene`, `saveSceneFile`,
  `openSceneFile` and `shareLink` (as it does when the store is spread into the services), the
  Scene tab uses them; without them it saves, opens and shares through `exportScene`,
  `loadScene` and T13's pure functions, and shows the scene's name without letting it be changed.
  It calls `app.camera.focus`, `app.camera.state()` and `app.camera.pose().target` (for where a
  new body goes and for the shadow's size), `app.openNote`, `app.caption` and the kit's `toast`
  (so one `ToastHost` must be on the page).
- Until T14 is in, the panel is looked at on `tests/ui/editor/harness.html` (dev server only):
  the real store over a stand-in world that moves bodies on Kepler orbits.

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

- [x] Body list and add menu
- [x] Black-hole inspector with derived read-outs and disk
- [x] Star, planet, probe inspectors (and a plain one for a gas cloud)
- [x] Position and velocity forms, quick actions
- [x] Overlays and scene sections
- [x] Narrow layout
- [x] Checks: 126 tests in 6 files under `tests/ui/editor/`; `npm run check:task -- T15` passes
  (2026-12-04)
- [x] In Chromium on the harness page, 62 of 62 checks at 1440 px by keyboard and 412 px by
  touch (`shots/t15-check.mjs`): one edit per commit, one undo step per drag, a field being
  typed in keeps its text while its neighbour moves, every control named, every target at least
  40 px on the phone, nothing wider than the sheet
- [ ] Not done, and not possible before T14, T04 and T16: seeing the *shadow* change with spin
  and a *path in the picture* change with velocity. On the harness the read-outs follow the
  spin and a flat map shows the new path; the picture itself was not there to look at.

## Rev 2 (2026-12-04)

Asked for by the orchestrator after T20 found the first item.

- **Ids of ghosts.** A star resolved into gas is a ghost: `bodiesOf` leaves it out of what the
  visitor sees, but the worker still holds its id. `add` and `duplicate` minted the new id and
  name, and counted the scene's limits, over the visible bodies only, so the next star could
  be given a ghost's id and the add was refused or repaired. `model.ts` now has
  `heldBodiesOf` (every body of the snapshot, ghosts included) and the two actions work the
  id, the name, the limits and the place out over that. The place matters too: a new body is
  now kept clear of a resolved star, which is still there as gas and still pulls.
- **Tidal radius.** `derived.ts` no longer has its own `tidalRadius`; it imports T21's from
  `src/physics/tidal/tidal`. The tests check that "swallowed whole" here is T21's own verdict
  (`fate` for an orbit that plunges, and `hillsMass`). `depends` in the frontmatter was not
  given T21: the plan checker refuses a first-version plan that depends on a build-out one, so
  this import stands on the orchestrator's instruction and is recorded here instead.
- **Text field.** The editor's own text field is gone. A name is the kit's `TextField` (T12
  Rev 2) inside `NameField` (`fields.tsx`), which adds only what the kit's field does not
  have: the typed text is held until Enter or until the field is left, Escape puts the old
  text back, and the field reports focus for "pause while I edit". The share link shown for
  copying by hand stays a plain read-only input: the kit's field has no read-only form.
- Checks: 128 tests in 6 files; `npm run check:task -- T15` passes. In Chromium on the harness
  the 62 checks of the first version pass again, and nine more on the name field
  (`shots/t15-name.mjs`): typing sends nothing, leaving applies one edit, Escape reverts,
  Enter then leaving is one edit and not two, the field stops time and gives it back.
- Left as it was: the note `editor-tidal-radius` now says what T21's `tidal-radius` says at
  greater length. Links already go to T21's when the build has it.

## Rev 3 (2026-12-05)

Asked for by the orchestrator after a Codex review (with T07 Rev 5). A probe's mass now does
nothing in the motion (it pulls on nothing, and its engine sets its acceleration directly). The
field stays, so scenes that carry a probe mass still show it, but its hint says so plainly:
"Only a label: a probe pulls on nothing and its engine sets its acceleration directly, so this
mass changes nothing in the motion." (`Inspector.tsx`, `ProbeForm`.)

## Rev 4 (2026-12-05): visitor QA, input feedback and a hole that swallows the camera

- [x] `actions.setMass`: a mass above `MASS_MAX` is held there with a sentence ("1 x 10^15 solar
  masses is more than this simulation can hold: the mass is set to the largest it allows, ...")
  instead of a refusal; zero, negative and non-numbers are still refused. `setSpinSize`'s notice
  names the spin typed ("A spin of 1 is more than this simulation allows: it is set to 0.998,
  ...").
- [x] The hole's Mass and Spin fields no longer pass `max` to the kit, so the action's sentence is
  what the visitor reads; `min` stays, and T12's Rev 4 kit refuses negatives and text that is
  not a number with a marked field and a message (seen working in the app). The hole's mass
  is shown in solar masses unless the visitor picks a unit (the automatic unit turned a tiny
  hole into kilograms without a word), with a hint giving the range.
- [x] A hole whose new mass puts the camera within `REFIT_WITHIN_M` (10) of its gravitational
  radii takes the camera back to 40 M, or three disk radii with a disk, over 0.8 s, and the
  notice says so. `ActionServices.camera` may now carry `goTo`.
- [x] Tests for the held mass, the spin sentence and the refit (it moves only when the hole grew
  round the camera; disk framing).

Seen in the real app on 2026-12-05 (production build, `shots/qa1/massA`): "-5" and "abc" marked
in red with their reason and given back; spin 1 set to 0.998 with the sentence; mass 1e15 set to
1e12 with the sentence, and the camera backed away to 1.2e14 (120 M) with the disk in view.

## Rev 5 (2026-12-05): every field with its range (polish unit)

- The hole's mass now has `max={MASS_MAX}` and the spin `max={SPIN_MAX}`, like every other
  number field, so the kit (T12 Rev 4-5, `checkQuantityText`) refuses a negative number, zero
  and text the same way everywhere and holds a value past either end with its note. Every other
  field already had its `min` (masses `MASS_MIN` or the kind's own floor, radii one kilometre,
  orbit sizes `ORBIT_SIZE_MIN`, temperatures, rates and the disk's edge) and its `max` where the
  model has one; distances have no upper limit in the model. Wrapped angles keep none.
- `tests/ui/editor/ranges.test.ts`: reads `Inspector.tsx` and `Motion.tsx` and names any
  `<Quantity>` without a `min` (wrapped angles excepted), and checks the mass, spin and
  eccentricity maxima.
- `npm run check:task -- T15`: PASS.
## Decision log

- 2026-12-05 (Rev 4). Above the largest mass the action holds and says, rather than refusing:
  the visitor asked for "very big", and the largest is the closest the scene can give.
- 2026-12-05 (Rev 4). The refit lives in the editor's action, not the camera: the edit is what
  knows the hole grew, and the camera's snapshot still has the old mass when it is made.
- 2026-12-04. Derived radii shown beside the mass and spin controls: the visitor learns what
  spin does by dragging it and watching the innermost orbit move in.
- 2026-12-04. Three tabs (Bodies, Overlays, Scene), not one long scroll: the inspector alone
  fills the panel's height, and the overlay switches are wanted while a body stays selected.
- 2026-12-04. A control never builds an edit: it calls one of `createActions`' functions, each
  of which calls `app.edit` once or not at all with a fixed label per kind of change. That is
  what makes "one edit per commit" true by construction and a drag one undo step (the store
  joins edits of one body under one label within 800 ms).
- 2026-12-04. The inspector redraws from a body's steady values only (mass, spin, radius,
  disk); position, velocity and the orbit fields each get their own `Readable` made with
  `derive`, which is silent while its content is unchanged. `derive` takes the contract's
  `Readable`, not a signal, so it works with whatever the shell passes.
- 2026-12-04. The orbit functions are imported from `src/physics/orbits` directly. The plan
  said "through services", but `AppServices` has no such functions and they are pure.
- 2026-12-04. An orbit field is applied to the body's elements at the moment of the edit, not
  to what the other five fields showed when typing began: on a moving body the phase has moved
  on, and a stale one would throw the body back along its orbit.
- 2026-12-04. The size of an orbit is its semi-major axis while it is closed and its closest
  approach once it is open (an open orbit has no semi-major axis). Changing the eccentricity
  keeps the semi-major axis across closed orbits and the closest approach otherwise.
- 2026-12-04. "Add" puts the body on a circular orbit about the camera's target (else the
  heaviest body), in that body's equatorial plane, at a quarter of the camera's distance and on
  the camera's right, never closer than 1.5 times the innermost stable orbit or 3 horizon
  radii (about another body: twice the two radii). The place is moved round the orbit by the
  golden angle and then outward until it is 3 sizes clear of every other body; as a last resort
  it goes out past everything. A test over 300 seeded scenes found the first version of that
  last resort could land inside a far larger neighbour's horizon; it now cannot.
- 2026-12-04. A light body within 1000 gravitational radii of a hole is given the hole's own
  (Kerr) circular orbit from T02, the same range in which the simulation moves it on geodesics;
  anything else gets the Kepler orbit of the pair. Circularize does the same when the body is
  in a spinning hole's equatorial plane, and Newton's speed elsewhere (exact without spin).
- 2026-12-04. A new body that is not light is given the pair's relative orbital speed and its
  centre is left alone, so the pair drifts. One edit per add was worth more than no drift.
- 2026-12-04. A body's "primary" (what its orbit and quick actions are about by default) is the
  heavier body that pulls hardest on it. Without "heavier" the panel offered to circularize
  Sagittarius A* about the star circling it.
- 2026-12-04. A hole's first spin is about +z, not the kit's default direction for a vector of
  no length (+x): found in the browser, where typing a spin gave a hole lying on its side. The
  axis of a hole with no spin is remembered by the panel for the session.
- 2026-12-04. Units are the visitor's, not a field's: every field of a dimension shows the
  app's unit preference and picking another in any field's menu changes the preference.
  Exceptions: a body's radius and an orbit about something that is not a hole are never offered
  in gravitational radii, and a disk's outer edge keeps its own unit, measured against its hole.
- 2026-12-04. Read-outs use the kit's `formatQuantity` with the app's preferences, not
  `app.format`, so a read-out and the field beside it are written alike; a hole's radii are
  shown in a physical length and, separately, in that hole's own gravitational radii.
- 2026-12-04. Hawking temperature is read out now, though the backlog (B12) had it for a
  revision: the brief for this build asked for it. No hole here evaporates; the note says so.
- 2026-12-04. The tidal radius is one line repeated in `derived.ts`, not imported from T21's
  `src/physics/tidal`: T21 is a build-out plan and a first-version plan may not depend on one.
  A test compares the two whenever T21's file is in the tree. The note link goes to T21's
  fuller note `tidal-radius` when the build has it, else to `editor-tidal-radius`.
- 2026-12-04. Choosing a star type sets mass, radius and temperature in one edit; the menu
  shows the type whose three numbers the star still has, and "Custom" once one was changed.
  `BodyPatch` has no `type` or `polytrope`, so those two stay as they were (see the report).
- 2026-12-04. "Pause while I edit" is on by default and lives for the session, not in storage
  (the store's saved preferences are T13's). Time is given back a quarter of a second after the
  last control is left, so moving from field to field does not start and stop it.
- 2026-12-04. Resetting and starting a blank scene ask first, because a load clears undo;
  deleting a body does not, because undo brings it back. The blank scene is opened by T18's
  `openOwn` (T10's "Build your own" scenario when the build has it, else T18's plain scene), so
  "New blank scene" here and "Build your own" in the catalog are one thing.
- 2026-12-04. On a narrow screen the list and the inspector are two steps, switched by a
  `data-step` attribute and CSS at the kit's 900 px. The step moves only when the visitor acts
  in the panel, never when the selection changes elsewhere.
- 2026-12-04. `depends` gained T03 (the disk's luminosity and hottest ring are its functions)
  and T18 (its `openOwn`); both are first-version plans and neither depends on this one.
- 2026-12-04. The harness page lives in `tests/ui/editor/` (this plan's path), not `dev/`
  (T12's): the dev server serves any page under the root, and no build includes it.
- 2026-12-05. Rev 3: the probe mass field is kept and labelled as cosmetic rather than removed, so a scene's stored value stays visible and editable.
- 2026-12-05 (Rev 5). Every number field carries the range of what it edits, the hole's mass and the spin included (orchestrator, polish unit): the kit then refuses a sign, zero or text and holds a value past either end with its own note, as in every other field. This replaces Rev 4's choice to leave those two to the action's sentence; the action still holds and says for edits that do not come through a field. Wrapped angles (turn about z, node, periapsis angle, phase) keep no range: any number of degrees is put on the circle.

## Rev 6 (2026-12-05): Build your own opens on the hole's inspector (visitor QA)

- `src/ui/editor/request.ts` (new): `inspectorRequest` signal and `requestInspector(id)`, which the
  shell (T14 Rev 9) calls when "Build your own" opens. `BodiesView` moves to the inspector step once the
  body asked for is the selected one, and clears the request. Without it, on a phone the sheet showed
  the list with the hole highlighted and the mass one more press away.
- Checked in the built app at 412 by 915 and 915 by 412: the Editor sheet opens on "Black hole" with
  Name, Mass and Spin showing. `npm run check:task -- T15`: PASS (7 files, 132 tests).

Decision log of Rev 6:

- 2026-12-05 (Rev 6). The one exception to "the step moves only because of a press here": the visitor pressed "Build your own", whose purpose is to change that hole. The request is a signal in its own file so the shell does not import the panel (T14 Rev 5's first-load rule).
