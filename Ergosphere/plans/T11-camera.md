---
id: T11
title: Camera and input
status: done
milestone: first-version
owner: T11 builder (Claude Code subagent)
owns:
  - src/camera/
  - tests/camera/
depends: [T00, T02]
updated: 2026-12-05
---

# T11 Camera and input

## Goal

The free camera of the operator's answer: orbit, zoom and fly anywhere at any time warp,
untouched by gravity; by mouse, keyboard and touch. It produces the `CameraState` (position,
four-velocity, tetrad, field of view) the lens pass needs. The ship's view (T19) is another rig
behind the same interface.

## Approach

- **Input layer** (`input.ts`): pointer events only (no mouse or touch events), wheel, and
  keys, normalised into an `InputFrame` per animation frame: drag deltas by button or finger
  count, pinch scale, two-finger pan and twist, wheel steps, held keys. Pointer capture on the
  canvas; ignore input that started on a panel. Touch and pen are first-class here; T31 adds
  on-screen controls on top.
- **Orbit rig**: orbits a target (a body id, following it as it moves, or a free point) at a
  distance, in the target's frame. Drag to rotate, wheel or pinch to dolly (logarithmic in
  distance: the same gesture works at 10 M and at 10 au), right-drag or two-finger drag to pan.
  Minimum distance just outside whatever the target's surface or horizon is, unless the
  visitor turns on "go inside" for holes.
- **Fly rig**: six degrees of freedom; WASD and QE or a virtual stick; speed scales with
  distance to the nearest body so approach is always controllable; roll on a key pair.
- **Smoothing**: critically damped springs on position and orientation, off under
  `prefers-reduced-motion` for moves the visitor did not make.
- **Focus and transitions**: `focus(bodyId)`, `frame(bodies)` (fit a set in view),
  `goTo(pose, seconds)` for the tour; a transition interpolates distance in log space.
- **Observer.** The free camera's four-velocity and tetrad come from T02's `sliceObserver` at
  the camera's position for the holes in the snapshot; orientation maps the rig's axes onto the
  tetrad's spatial legs. Float64 throughout; converted to the `RenderFrame` by the pipeline.
- **Field of view and zoom**: vertical field of view from 0.01 to 100 degrees: the low end is a
  telescope, which is how one looks at M87* from far away. A zoom gesture changes the field of
  view when a modifier is held, distance otherwise.
- **Pose**: `CameraPose` JSON (target, distance, orientation, field of view, rig) for scenes,
  share links and the tour.
- **Picking ray**: `rayThrough(pixel)` in flat space for selection and the throw tool, and
  `project(simPosition)` for labels and overlays; both ignore lensing and say so in their doc
  comments.

## Interfaces

`src/camera/index.ts`: `createCameraController(canvas, services): CameraController` with
`update(dt, snapshot): CameraState`, `setRig(id)`, `focus`, `frame`, `goTo`, `pose`,
`applyPose`, `rayThrough`, `project`, `isMoving`. Rigs register as `CameraRigDef`s; T19 adds
`src/ship/`'s rig through the same interface.

## Checks (tests under `tests/camera/`)

- Rig mathematics in Node: orbit drag by a known delta gives the expected rotation; dolly is
  logarithmic; a followed target moving does not change the camera's offset; orientation stays
  orthonormal after 1e5 random updates.
- The produced tetrad is orthonormal in the metric at 1e6 M, at 3 M, inside the ergosphere of
  a spin-0.998 hole and inside the horizon.
- `goTo` reaches the pose exactly at the end time and never passes through a horizon on the way
  (it routes around).
- Input normalisation from recorded pointer-event sequences: one-finger drag, pinch,
  two-finger pan, pen, mouse with buttons.
- `project` and `rayThrough` are inverses.
- `npm run check:task -- T11` passes.

## As built (2026-12-04)

Files in `src/camera/`: `index.ts` (front door), `controller.ts` (the camera without a DOM),
`gestures.ts` (events to `InputFrame`, no DOM) and `input.ts` (the browser listeners),
`orbit.ts`, `fly.ts`, `rig.ts` (the registry entry: `orbit`, then `fly`), `freecam.ts` (what
the rigs share, the observer), `solids.ts` (bodies as keep-out shapes and speed scale),
`pose.ts`, `transition.ts`, `project.ts`, `quat.ts`, `spring.ts`, `notes.ts` (one note,
`camera-free`). Where this differs from the Approach above, this section is right.

- **`createCameraController(canvas, services?)`** returns the app's `CameraApi` plus
  `update(dt, snapshot)`, `applyPose(pose)`, `placeFor(scene)`, `isMoving()`, `rig` and
  `goInside` (signals), `rigList()`, `setGoInside(on)`, `setFov(fovY)`, `setTool(tool | null)`,
  `onTap(fn)`, `setStick([right, up, forward])`, `dispose()`. `services` is optional and takes
  `snapshot` (the store fits as it is), `reducedMotion` (overrides the browser's preference),
  `rigs`, `shortcuts`. `createCameraCore({ rigs, ... })` is the same thing with the input frame
  passed to `update`, for tests and anything without a canvas.
- **For the shell (T14).** Call `placeFor(scene)` from `store.onLoad` for every reason but undo
  and redo: it applies `scene.camera`, or makes a first view of the scene's focus (else its
  heaviest hole). Give `store.setCameraSource` `() => ({ camera: controller.pose(), focus })`.
  The controller is the only reader of pointer, wheel and key events on the canvas: hand the
  active pointer tool to `setTool` (it is offered every pointer event first, as
  `contracts/ui.ts` says) and take clicks from `onTap` (`double` marks a double click or tap).
  The input layer makes the canvas focusable (`tabindex="0"` if it has none), sets
  `touch-action: none` on it and focuses it on a press; give it an accessible name.
- **For scenarios (T10).** `poseLookingAt({ target, distance, azimuth, elevation, offset?,
  fovY?, rig? })` and `fitDistance(extent, fovY, aspect)` in `pose.ts` import only the
  contracts. Elevation 0 is edge-on to the scene's xy plane; pi/2 looks down +z.
- **For the touch controls (T31).** `setStick` is the virtual stick; `setFov` is the field of
  view (touch has no modifier for it); `CAMERA_KEYS` lists the keys for a shortcut sheet.
- **For the ship (T19).** A rig that is not one of these two gets no options; `project` and
  `rayThrough` then take flat axes from its tetrad (`axesFromState`).
- **Pose convention.** The point looked at is the target's position plus `offset`; the camera is
  `distance` behind it along its own back axis; `orientation` takes camera axes (x right, y up,
  z back) to scene axes. The same for both rigs, so changing rig does not move the picture.
- **Input mapping.** Main button or one finger: orbit (fly rig: look). Secondary or middle
  button, Shift with the main button, a pen's barrel button or eraser, two fingers: pan. Wheel
  or pinch: distance (with Alt: field of view). Two-finger twist: roll, past a dead zone of
  0.2 rad. Keys: `CAMERA_KEYS` in `freecam.ts`. V changes rig and I toggles "go inside" unless
  `shortcuts: false`.

Measured on the development machine, 2026-12-04:

- `npm run check:task -- T11`: PASS (typecheck 0 errors in these paths, lint clean, 83 tests
  in 5 files, 1.7 s).
- One `update` in a scene of 4 holes, 60 planets and 256 probes: 79 microseconds, either rig
  (20,000 updates in Node; a scratch test, not kept).
- In Chromium 156 through Playwright (scratch script and page in `shots/`, not tracked; dev
  server on port 5283, stopped afterwards): 45 checks passed. Mouse drag (azimuth -1.1400 rad
  for 190 px, as computed), wheel (glides, page does not scroll), Alt with the wheel, right,
  middle and Shift drags, click and double click, a drag that leaves the window; keys held and
  tapped, V and I, flying up to a horizon (stopped 1.649 M from the centre of a spin 0.9 hole
  of mass 1, which is where the keep-out at r = 1.02 r+ lies in that direction) and through it
  after I (stopped at 0.204 M, on the floor at r = 0.1 M);
  typing in a text field, Ctrl with a key and a window blur leave the camera alone; `goTo`
  (1,515 ms for 1.5 s in one run, exact pose) and `focus`; emulated touch at 412 by 915 (one finger,
  pinch, two-finger pan, twist, tap; the page did not zoom); an emulated pen (tip and barrel
  button); and `prefers-reduced-motion: reduce` (goTo and focus cut, a wheel notch jumps,
  flying stops with the key).
- Not done: a real phone, a real pen, Firefox, Safari. Lifting one finger of two could not be
  emulated (Chromium's `Input.dispatchTouchEvent` keeps both down); the Node test covers it.
  How it *feels* was judged from the numbers above and two screenshots, not by a person flying it.

## Progress

- [x] Input layer
- [x] Orbit rig
- [x] Fly rig
- [x] Observer and tetrad
- [x] Focus, framing, transitions, poses
- [x] Picking ray and projection

## Revisions

### Rev 2 (2026-12-05): visitor QA, a black view with no explanation

- [x] `notice.ts` (new): `viewNotice(state, solids, aspect, names, goInside)` says when the
  camera is inside a horizon, or when a hole's shadow covers the whole picture (shadow size of
  a hole without spin, `shadowAngle`, from Synge 1966, quoted from memory), with a way out by a
  key the camera already has (hold S or scroll out; I to come back out of a horizon). The ship's
  rig gets the sentence without a key.
- [x] `controller.ts`: `CameraCore.notice`, a signal that changes only after the view has been
  so for `NOTICE_HOLD_S` (0.6 s), looked at ten times a second, cleared when a scene is placed.
  The shell must caption it: the one-line change asked of T14 is in the report.
- [x] Tests: the shadow's size against the formula (3 sqrt 3 M / r far out, half the sky at
  3 M, all of it at the horizon), the three notices, and the hold.

Checked why Shift+W "went through": it did not. In the real app (TON 618, fly rig, Shift+W for
4 s) the camera stopped about 3.2 M from the centre, outside the keep-out at 1.02 horizon radii
(1.9 M at spin 0.5); there the shadow covers more than half the sky, so the picture is black for
a physical reason. The keep-out was not changed.

### Rev 3 (2026-12-05): the notice traces the corners of the picture (Codex review, finding 9)

- [x] `notice.ts`: the static observer's shadow (`shadowAngle`) is now only the reason to look
  (plus a 5 degree margin, `SHADOW_MARGIN`); `edgesInShadow(state, holes, aspect)` traces the
  rays through the four corners and the four edge middles with T02's `traceRay`, from the
  camera's own tetrad (rtol 1e-6, at most 4,000 steps; a ray cut short counts as sky). The
  notice says the shadow fills the view only when all eight are captured. `viewNotice` takes the
  lens pass's holes as a new last argument; `freecam.ts` exports `lensHoles(snapshot)`.
- [x] Diskless Schwarzschild, camera at 4 M facing the hole, 60 degrees high, 16:9: before, a
  66.72 degree static shadow against a 49.66 degree half-diagonal reported full coverage while
  the ray through (0.95, 0.95) escaped; after, no notice. At 2.5 M the notice still comes.
- [x] Cost, measured once in Node: 0.06 to 0.6 ms when a ray reaches the sky, 2.1 ms when all
  eight are captured (spin 0 at 2.5 M); it runs at most ten times a second and only near a hole.
- [x] Tests build the camera with `observerState` (the slice observer), not a flat frame.

### Rev 4 (2026-12-05): the rigs without the tools (polish unit)

- [x] `index.ts` finds the rigs with its own `import.meta.glob('../**/rig.ts', { eager: true })`
  and the registry's `collect`, exported as `registeredRigs`, instead of importing `rigs` from
  `src/registry/tools.ts`, which globs the pointer tools eagerly in the same module and so kept
  both tools' code in the first load. The build's warning that the tools are imported both
  statically and lazily is gone; the tools' chunk now loads on first use.
- [x] `tests/camera/registered.test.ts`: the camera's list and the registry's are the same ids
  in the same order.
- [x] `npm run check:task -- T11`: PASS.
### Rev 5 (2026-12-05): the notice stays up while the view stays black (visitor QA 2)

- [x] `controller.ts`: while the view stays black for the same reason, the notice is published
  again, as a fresh object with its distance brought up to date, every `NOTICE_REPEAT_S` (4 s).
  The shell captions each new value and its caption fades after 7 s (`CAPTION_MS`, src/app/boot.ts),
  so the line said once was gone while the screen was still black. No shell change was needed.
- [x] Test (`tests/camera/notice.test.ts`): twenty seconds facing a shadow publish the notice
  1 + floor((20 - 0.6) / 4) times, each a shadow notice; turned away, it clears and is not said again.
- [x] Seen in the app (production build, port 5336, `shots/qa2fix/fly-black*.png`, not tracked):
  flown into Sagittarius A* to about 1.9 M, the caption "The shadow of Sagittarius A* fills the
  view ..." was on the page at every two-second look for 24 s after the screen went black.
- [x] `npm run check:task -- T11`: PASS (92 tests in 7 files).

## Decision log

- 2026-12-05 (Rev 2). The camera tells the shell why the view is black instead of refusing to
  go near a hole: a black view close to a hole is the physics, and the visitor may want it.
- 2026-12-05 (Rev 2). The notice uses the non-spinning shadow for every hole and says "about":
  it decides only whether to show a line of text.
- 2026-12-04. The free camera is an observer on the time slices, not a body: the operator asked
  for a camera gravity does not touch, and this is the nearest physical thing to one.
- 2026-12-04. Pointer events from the start, so the phone mode is a matter of layout and
  on-screen controls, not a second input system.
- 2026-12-04. The orbit rig is a turntable about the scene's +z, read in the rolled frame after
  a twist, and stops 0.002 rad short of the axis when dragged. A free trackball follows the
  finger too but lets a disk drift off level with every circular drag; the scene's z is where
  scenarios put spin axes and orbital planes. A pose may still sit exactly on the axis.
- 2026-12-04. Dolly is logarithmic in the height above whatever solid body lies on the view
  axis, and in the distance to the pivot when none does. Logarithmic in distance alone would
  stop dead at a surface; in "distance to the nearest body" it made a pinch miss the finger
  ratio whenever some other planet happened to be near the camera (seen in the browser: 0.554
  against 0.524).
- 2026-12-04. Close above a star or planet a drag turns the globe under the finger (the rate is
  cut to keep pace, to a hundredth at most); beside a hole the cut stops at a tenth, because a
  horizon has no surface to follow and the visitor still wants to get round it.
- 2026-12-04. Fly speed is 0.8 of the distance to the nearest thing per second (3.2 with
  Shift), stepped in pieces of at most 8 percent of that distance. The same few seconds from a
  parsec or from 10 M, and no frame, however late, can step over a body.
- 2026-12-04. Keep-outs: 1.02 horizon radii (the lens pass is tested from 1.01), 1.02 radii of
  a star or planet; clouds, probes and a star resolved into gas can be flown through. A hole's
  keep-out is a surface of constant Kerr-Schild r, an ellipsoid, so the same rule keeps the
  camera off the ring's disc: with "go inside" on the floor is r = 0.1 M.
- 2026-12-04. "Go inside" is one switch on the controller (key I, `setGoInside`), not a
  gesture: crossing a horizon should never happen by pushing a little harder. A pose that sits
  inside a horizon turns it on, so a shared link from inside opens where it was made.
- 2026-12-04. The fly rig's position is kept relative to an anchor body: the one focused, or
  whichever the camera is within 10 radii of, let go beyond 20. Without it a planet approached
  at a high time warp runs away from under the camera. Its pose reports the anchor as `target`.
- 2026-12-04. Springs hold the difference between what is shown and the goal and are stepped by
  their closed form (critically damped; 32/s rotation, 20/s pivot, 14/s distance and field of
  view). Zero difference shows the goal bit for bit, which is how `goTo` lands exactly.
- 2026-12-04. Under reduced motion every spring is off as well as every transition: the camera
  is where the input put it, with no glide after a wheel notch and no coasting after a key.
  Stricter than "moves the visitor did not make", and simpler to promise.
- 2026-12-04. A transition is a spiral about the destination's look point in the destination
  target's frame (log distance, great-circle direction, slerp), eased by smootherstep. Going
  round the looked-at body is then automatic. Any other solid on the way is passed at 0.2 of
  its distance from the nearer end of the move, by a bump with no slope or curvature at its
  ends: the first version grazed a hole at 1.5 horizon radii in four frames, which would have
  flashed its whole lensed sky across the picture.
- 2026-12-04. Any input from the visitor ends a transition where it is; its promise resolves
  (it never rejects), so a tour step can simply await it.
- 2026-12-04. A drag starts after 3 px (mouse), 5 (pen) or 8 (touch) and the slop is dropped,
  so a click does not nudge the camera; a tap is a press and release inside the slop within
  half a second, a double tap two of them within 350 ms and 30 px.
- 2026-12-04. A key pressed and released between two frames is still shown to one frame. The
  contract gives rigs only "keys held now"; without this, a quick tap of V was lost (seen in
  the browser with Playwright's zero-length key press).
- 2026-12-04. The camera's four-velocity ignores how the visitor flies it: no aberration or
  Doppler shift from camera motion. Said in the `camera-free` note. The reference for the note
  (James et al. 2015) was checked against the arXiv record, 1502.03808.
- 2026-12-04. The observer is built for the heaviest `MAX_HOLES` holes of the snapshot, the
  ones `holesOf` lists first. If the lens pass ever chooses its four differently, the tetrad
  must follow.
- 2026-12-04. The pointer-event fixture (`tests/camera/recorded.ts`) is a recording from
  Chromium with emulated input, not hand-written rows; its header says how it was made.
- 2026-12-05 (Rev 3). Trace eight rays with the reference tracer rather than read the lens pass's coverage: the notice runs in the camera core, which has no GPU read-back, and the tracer is the lens pass's oracle.
- 2026-12-05 (Rev 4). The camera globs the rigs itself, with the registry's literal pattern and `collect`, rather than importing `rigs` from `src/registry/tools.ts`: that module also globs the tools eagerly, and the import kept both tools' code in the first load. A test holds the two lists equal. The cleaner fix, a `src/registry/rigs.ts` of its own, is T00's to make.
- 2026-12-05 (Rev 5). The camera repeats its notice rather than asking the shell for a caption that does not fade: the shell already captions each new value, so a repeat every 4 s keeps it up with no change outside src/camera. When the view clears, the last caption still fades in up to 7 s.
