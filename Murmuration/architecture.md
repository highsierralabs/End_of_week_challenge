# Murmuration: architecture

Design written by Claude Fable 5.2 (`claude-fable-5-2`) as the designer subagent of this build, 2026-12-11.
Slug `murmuration`, folder `Murmuration/`. Section numbers are cited as "architecture 4" and so on.

## 1. What it is

A flock of about four thousand starlings over a reed bed at dusk. The visitor flies a falcon through it with
the pointer or a finger and watches the flock split around the falcon, wheel, and close up again. Sliders
change the rules each bird follows. When the visitor leaves it alone for 4 seconds, the falcon hunts by
itself, so the scene is never still. One scene, no menus, no levels.

What it is not: a model of real starlings. It is the classic three-rule flocking model (Reynolds 1987) with
a fixed number of nearest neighbours, a flavour taken from field studies of starling flocks (Ballerini et
al. 2008, about seven neighbours). Words on the page say "a flocking model", not "how starlings fly".

## 2. The brief, and what it left open

The seven setup answers were given by the orchestrator from its own proposals, because the question tool
was disabled: Murmuration; one polished scene; desktop first but working by touch on a phone; painterly
dusk; the falcon chases the pointer, with an autopilot when idle; sound only if time remains; about 4000
birds, fewer on weak devices. Decisions the answers left open:

| Question | Decision | Reason |
|---|---|---|
| Renderer | Raw WebGL2, no runtime dependency | Two draw calls (sky, birds). three.js would add 150 kB and a notice entry for nothing it does better here. |
| 2D or 3D | 3D simulation in a wide shallow box, one fixed camera | Depth gives the dense and thin bands that make a murmuration read as one; the cost is one more coordinate. |
| Where the sim runs | CPU, main thread, typed arrays | 4000 birds with a spatial hash is well under a frame; it is testable in Node, which CI needs. |
| Neighbours | The 7 nearest within a radius | Keeps the flock coherent when it stretches; bounded work per bird. |
| UI | Plain DOM and CSS, no framework | Five sliders and two buttons. |
| Sound, presets, trails | Not in the first version | Listed in section 9, in the order to take them. |

## 3. Stack

Node 24.14.1 (`engines: >=24.14.1 <25`). TypeScript 6.0.3 (strict). Vite 8.3.5 with `base: './'`. vitest
5.1.0 for the simulation, in Node. eslint 10.16.0 with typescript-eslint 8.74.0. playwright 1.64.1 for the
smoke test only. No runtime dependencies, no assets, no fonts, no network requests: shaders are template
strings in `.ts` files and everything on screen is drawn by them. Exact pins, as the repository requires.

## 4. Layout and data flow

```
index.html            canvas, HUD markup, no-WebGL message
src/sim/              pure: no DOM, no clock, no Math.random (seeded generator). Runs in Node tests.
  types.ts  rng.ts  grid.ts  flock.ts  falcon.ts  index.ts
src/render/           gl.ts (context, programs)  sky.ts  birds.ts  camera.ts
src/ui/               hud.ts  style.css
src/app/              main.ts (loop)  input.ts (pointer, idle timer)  quality.ts (adaptive scale)
tests/sim/            vitest
scripts/              serve.mjs  smoke.mjs
```

One loop in `main.ts`: read input, advance the simulation in fixed steps of 1/60 s (at most 3 per frame;
frame time is clamped to 100 ms so a background tab does not cause a catch-up spiral), copy bird state
into one interleaved instance buffer, draw the sky, draw the birds. `src/sim` imports nothing from the other
folders; `render` and `ui` do not import each other; `app` wires them.

## 5. The simulation (`src/sim`), the contract between the plans

World: x right, y up, z toward the viewer, in metres. The flock lives around (0, 45, 0) within half
extents of about (150, 45, 70); `boundsX` shrinks on narrow screens. Starting values; the builder tunes them.

```ts
interface Params { separation: number; alignment: number; cohesion: number; // multipliers, 0..2, default 1
                   fearRadius: number;   // metres, 10..80, default 40
                   boundsX: number; }    // half width of the roost drift, set from the aspect ratio
interface Flock  { capacity: number; count: number;          // count <= capacity; only [0,count) is live
                   px, py, pz, vx, vy, vz: Float32Array;      // one entry per bird
                   phase: Float32Array;                       // wing-beat phase, radians
                   alarm: Float32Array; }                     // 0..1, see below
interface Falcon { x, y, z, vx, vy, vz: number; autopilot: boolean; }
createFlock(capacity: number, count: number, seed: number): Flock
resetFlock(flock: Flock, seed: number): void
setCount(flock: Flock, count: number): void                  // new birds spawn near the centroid
createFalcon(): Falcon
stepFalcon(falcon: Falcon, target: Vec3 | null, flock: Flock, dt: number): void   // null = autopilot
stepFlock(flock: Flock, params: Params, falcon: Falcon, dt: number): void
centroid(flock: Flock, out: Vec3): Vec3
```

- **Grid.** A uniform spatial hash with cell size equal to the perception radius (12 m), rebuilt every
  step by counting sort into two `Int32Array`s (cell start, bird index). No per-step allocation.
- **Neighbours.** Each bird scans its 27 cells and keeps the 7 nearest within the radius (insertion into a
  small fixed array). At most 64 candidates are examined, so a compressed flock cannot blow the budget.
- **Rules,** summed as accelerations and clamped: separation from neighbours closer than 3 m; alignment to
  the neighbours' mean velocity; cohesion to their mean position; a soft pull to a roost point that drifts
  slowly on a Lissajous path, so the flock wheels when undisturbed; soft walls, stronger in y, with a hard
  floor above the reeds; a small seeded wander. Speed is kept within 8 to 18 m/s.
- **Fear.** A bird inside `fearRadius` accelerates away from the falcon and away from the line of the
  falcon's flight, which is what splits the flock. Its `alarm` is set to 1.
- **Escape wave.** `alarm` spreads: each step a bird takes the larger of its own decayed value and 0.9
  times its neighbours' greatest value from the previous step (two buffers, so order does not matter).
  Alarmed birds fly faster and hold tighter. The renderer darkens and enlarges them slightly, so the wave
  shows as a dark band crossing the flock ahead of the falcon.
- **Falcon.** Faster than the birds (30 m/s, up to 45 in a stoop) and with limited turn acceleration, so
  it sweeps through. With a target it pursues it. Autopilot is a three-state cycle: climb to a point above
  and beside the flock, stoop through the centroid, pull out and carry on past; then again.

## 6. Rendering (`src/render`)

A full-window canvas, device pixel ratio capped at 2. A fixed perspective camera (eye near (0, 20, 260),
looking at (0, 45, 0)); the vertical field of view widens on portrait screens so the flock still fits.

1. **Sky,** one full-screen triangle: indigo at the top through mauve and rose to orange and pale gold at
   the horizon; a low sun with a wide glow; two or three soft cloud bands from 3-octave value noise, lit
   from below; distant hills as a darker noise ridge; reeds along the bottom edge as swaying blades from
   a hash of x; light grain and a vignette. Drawn every frame (the reeds move); cheap by construction.
2. **Birds,** one instanced draw of a 4-vertex quad. Per instance, 8 floats: position, velocity, phase,
   alarm. The vertex shader projects the position, turns the quad to the projected velocity and sizes it by
   depth. The fragment shader draws the silhouette analytically: a body ellipse and two wings whose angle
   follows the phase. Colour is a warm near-black that fades toward the horizon colour with distance. Alpha
   blending, no depth test and no sorting: the birds are all one dark colour, so order does not show.
   The falcon is the last instance, flagged: larger, swept wings, a thin warm rim so it can be found.

Without WebGL2 the page shows a short plain message over a CSS gradient instead of the canvas.

## 7. Input, HUD, quality, test hook

- **Input** (`pointer` events, `touch-action: none` on the canvas): the pointer's ray meets the plane
  z = the flock centroid's z; that point is the falcon's target. No pointer movement for 4 s, or no pointer
  at all: target `null`, autopilot. Pointer events on the HUD do not steer the falcon.
- **HUD:** a small translucent panel, collapsed to one button on narrow screens. Sliders: Separation,
  Alignment, Cohesion, Fear radius, Birds (500 to 8000). Buttons: Pause, Reset flock. A one-line hint that
  fades after the first input. Labelled native inputs, usable by keyboard. `prefers-reduced-motion`: the
  scene starts paused on a drawn frame, with the same button reading Play.
- **Quality** (`quality.ts`): starts at 4000 birds, or 1500 where `(pointer: coarse)` matches. A moving
  average of frame time above 22 ms for one second steps down: first the pixel ratio to 1, then the bird
  count by a quarter at a time to a floor of 600. It never steps up by itself; the Birds slider does that
  and resets the measurement. The slider shows the count in use.
- **Test hook:** `window.__murmuration = { frames, steps, birds, autopilot, paused, probe() }` (`frames` drawn,
  simulation `steps` taken). `probe()` draws
  one frame and reads a coarse grid of pixels with `readPixels` in the same task, returning
  `{ topLuma, horizonLuma, darkCells, cells }`. The smoke test uses it; nothing else does.

## 8. Checks

`npm run check`: typecheck, lint, vitest (simulation only; no GPU or browser). `npm run build`: `dist/`.
`npm run smoke`: `dist/` served from `/murmuration/` in headless Chromium on the GPU, desktop and a phone
viewport with touch: no page or console error, no request outside the folder, frames advancing, the sky
brighter at the horizon than at the top, birds present, the autopilot engaging, the sliders and buttons
working. Frame time is reported, and asserted only with a wide margin.

## 9. After the first version, in this order

Three presets (Tight ball, Loose river, Skittish); soft motion trails (previous frame fed back at low
alpha); wind and wing rustle by Web Audio after a tap, off by default. Each gets a plan file first.
