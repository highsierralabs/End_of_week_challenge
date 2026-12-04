---
id: T11
title: Camera and input
status: planned
milestone: first-version
owner: unassigned
owns:
  - src/camera/
  - tests/camera/
depends: [T00, T02]
updated: 2026-12-04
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

## Progress

- [ ] Input layer
- [ ] Orbit rig
- [ ] Fly rig
- [ ] Observer and tetrad
- [ ] Focus, framing, transitions, poses
- [ ] Picking ray and projection

## Decision log

- 2026-12-04. The free camera is an observer on the time slices, not a body: the operator asked
  for a camera gravity does not touch, and this is the nearest physical thing to one.
- 2026-12-04. Pointer events from the start, so the phone mode is a matter of layout and
  on-screen controls, not a second input system.
