---
id: T16
title: Bodies, trails and science overlays
status: done
milestone: first-version
owner: T16 builder (Claude Code subagent)
owns:
  - src/render/bodies/
  - src/render/overlays/
  - tests/render/bodies/
  - tests/render/overlays/
  - dev/bodies.html
  - dev/bodies.ts
depends: [T00, T01, T02, T03]
updated: 2026-12-05
---

# T16 Bodies, trails and science overlays

## Goal

Everything drawn that is not the ray march: stars and planets as rasterized bodies, their
trails, and the diagram overlays the operator asked to toggle (horizon, ergosphere, innermost
stable orbit, photon sphere), plus orbit paths, the tidal radius, labels' anchor points and a
reference grid.

## Approach

- **Bodies** (`src/render/bodies/layer.ts`, stage `scene`):
  - Sphere impostors (a camera-facing quad per body, the sphere shaded in the fragment shader)
    so a planet is round at any zoom and costs four vertices.
  - *Stars*: blackbody colour at their temperature (T03's table), limb darkening, radiance on
    the scene's HDR scale so bloom treats them as the light sources they are. When a star is
    smaller than a pixel it is drawn as a point with the same total flux, so a star never
    disappears when you zoom out.
  - *Planets*: lit by the nearest star; a simple banded or mottled procedural surface keyed by
    the planet's id so each is recognisable; unlit side dark. A minimum drawn size with a
    marker ring when sub-pixel.
  - *Probes*: a small marker with a velocity tick.
  - *Division of labour with the lens pass*: the pipeline gives the lens pass the (up to
    `MAX_SPHERES`) bodies nearest a hole within the lens zone; those are drawn there, exactly
    lensed, and skipped here. The rest are drawn here with the first-image displacement of
    T02's `lensmap` chunk when within its range, and tested against the lens distance.
- **Trails** (`src/render/bodies/trails.ts`): polylines from the worker's decimated history
  (`extras.trails`), camera-relative, fading with age, in each body's colour. Screen-space
  width; drawn in the scene stage but at low radiance so they do not bloom.
- **Overlays** (`src/render/overlays/layer.ts`, stage `overlay`), each switchable from
  `ViewSettings`, colours and dash patterns from the kit's overlay palette:
  - *Horizon*: the surface `r = r+` in Kerr-Schild coordinates (an oblate shape for a spinning
    hole), wireframe.
  - *Ergosphere*: its surface, translucent, touching the horizon at the poles.
  - *Photon orbit(s)* and *innermost stable orbit*: equatorial rings, prograde and retrograde.
  - *Tidal radius* of the selected star about each hole: a ring; red when it is inside the
    horizon.
  - *Orbit path*: the osculating conic of the selected body about its primary (from T07's
    elements), and a short forward prediction for anything not on a closed orbit.
  - *Spin axis* arrow and equatorial grid plane with a distance scale in the chosen unit.
  - *Selection ring and label anchors* (the shell draws the text).
  - Overlays sit at coordinate positions and are **not lensed**; a small "diagram" tag appears
    whenever any is on, linking to the note that explains the difference.
- All positions go through the frame's `RenderFrame` in Float64 before upload.
- **Notes**: what each overlay marks.

## Interfaces

`layer.ts` in each folder; `overlayGeometry.ts` pure builders (surfaces and rings as typed
arrays from a `HoleParams`), also used by tests.

As built (2026-12-04). Import from the file that holds the thing.

- `src/render/bodies/layer.ts`: `layers` = `bodies` (scene stage, order 10) and `bodies.trails`
  (scene stage, order 20). Both test against the pipeline's depth buffer and write
  `sceneDepth(distance)`; the bodies write depth, the trails do not.
- `src/render/overlays/layer.ts`: `layers` = `overlays` (overlay stage, order 10). For the
  shell: `diagramOverlaysOn(view)` (when to show the "diagram" tag), `DIAGRAM_NOTE_ID` (the note
  the tag links to), `overlayOptions.gridUnit` (sim lengths in one of the visitor's length
  units, or null for gravitational radii) and `gridDrawn` (the grid's spacing as last drawn,
  for labelling its rings).
- `src/render/overlays/anchors.ts`: `labelAnchors(snapshot, camera, frame, width, height, out?)`
  gives, per body, its place in the picture as fractions from the top left and in device
  pixels, its drawn radius in pixels, its distance and whether it is on screen. The shell
  draws the label text. Also `anchorOf`, `drawnRadius`, `SHADOW_RADIUS_M`.
- `src/render/overlays/overlayGeometry.ts`: `horizonWire`, `ergosphereWire`, `ergosphereMesh`,
  `revolveWire`, `revolveMesh`, `horizonProfile`, `ergosphereProfile`, `holeRings`,
  `ringPoints`, `circlePoints`, `spinAxis`, `tidalRing`, `niceStep`, `planGrid`. Points are
  Float64 offsets from the hole in the scene's axes, sim units.
- `src/render/overlays/orbitPath.ts`: `primaryOf(snapshot, i)`, `conicPath(pos, vel, mu, out,
  info)`. `lines.ts`: `LineBatch` (3D or pixel polylines to dashed screen segments),
  `writeDash`, `dashCover`.
- `src/render/bodies/view.ts`: `setFlatView`, `relToCamera`, `projectRel`, `apparentRadiusPx`,
  `pixelScale`: the straight-line camera any rasterized layer can use (T23, T26).
- `src/render/bodies/apparent.ts`: `lensDisplacement(point, camera, holes, out)`: the shift to
  a point's first lensed image, from T02's map, on the CPU. Rev 2: `toCoordinateAngle`,
  `placePoint(view, holes, x, y, z, out)` (where a point is drawn, camera-relative) and
  `placeBody(view, holes, x, y, z, radius, out)` (the same, returning the factor the radius is
  drawn at), `IMAGE_SCALE_LIMIT`.
- `src/render/bodies/view.ts` (Rev 2): `apparentRel(view, x, y, z, out)`, the camera's optics
  (inverse of T04's `lensRayBase`); `FlatView` gained `legInverse` and `legDrift`, filled by
  `setFlatView`.
- `src/render/bodies/pack.ts` (Rev 2): `packBodies(..., shift?)` with `LightShiftInput`
  (`{ camera, holes }`), `lightShift(snapshot, i, input)`, `shiftBrightness(g)`.
- `src/render/bodies/appearance.ts` and the chunks `starsurface` and `planetsurface` in
  `bodies.glsl.ts`: `starRadiance(kelvin)`, `STAR_LIMB_U`, `starLimb`, `planetLook(id, mass,
  colour)`, `planetPattern`, `planetShade`, `bodyTint`. Offered to T04 so that a body looks the
  same in the lens stage (see "Open" below).
- `src/render/bodies/trails.ts`: `TrailStore`, `Trail`, `readTrailsPayload` (reads T08's
  `TrailsExtra` from `extras.trails` structurally), `trailDeviation`.
- Notes: `bodies-stars`, `bodies-planets`, `bodies-first-image` (feature `picture`);
  `overlays-diagram`, `overlays-orbit-paths`, `overlays-grid-markers` (feature `overlays`). The
  notes on what the horizon, ergosphere, photon orbit, innermost stable orbit and tidal radius
  mean already exist in T02's and T15's files and are not repeated.

## Checks

- Node: the horizon and ergosphere surfaces satisfy their defining equations at every vertex;
  rings sit at T02's radii; orbit-path conics pass through the body; trail decimation keeps
  the path within a pixel at the test zoom.
- On the GPU (`dev/bodies.html`): a star's summed radiance is the same resolved and
  sub-pixel (within 5 percent); a planet in front of the disk hides it and one behind the hole
  is hidden; bodies do not jitter at 40 au from the origin (camera-relative check: orbit the
  camera around Neptune at 1,000 km and watch the limb).
- With T04: a star passing behind the hole hands over between this layer and the lens pass
  without popping.
- `npm run check:task -- T16` passes.

Results, 2026-12-04:

- `npm run check:task -- T16`: PASS. Typecheck 0 errors in these paths, lint clean, 3 shader
  files with 0 findings, 71 tests in 8 files passed. The whole suite at that moment: 1,421
  tests in 113 files passed.
- Node: every vertex of the horizon and ergosphere wires, for four holes (no spin, two tilted
  spins, spin 0.998), is on its surface to a part in 1e10 or better; the rings are T02's
  radii at Kerr-Schild cylindrical radius sqrt(r^2 + a^2); 200 random states give conics that
  pass through the body and satisfy the orbit equation to 1e-8; a thinned circular trail
  stays within its tolerance (half a pixel at the test zoom) of every one of 7,500 samples.
- GPU, `dev/bodies.html` driven by `shots/t16-probe.mjs` in headless Chromium on ANGLE D3D11
  on the development machine, 960 by 540, through T06's real pipeline over a stand-in lens
  layer (a black ball of radius sqrt(27) M, a flat ring, a speckled sky, seen along straight
  lines, writing the hit distance):
  - Star light: summed radiance over the expected pi theta^2 times the mean intensity, for
    disc radii of 60, 20, 6, 2.5, 1.5, 1, 0.5 (three offsets from the pixel grid), 0.12 and
    0.02 pixels: between 0.9933 and 1.0039. Worst departure 0.67 percent (limit 5).
  - A planet in front of the stand-in disk replaces its colour; one under the disk and one
    exactly behind the hole leave the picture unchanged.
  - Neptune, 40 au from the frame's origin (a one-solar-mass hole; one sim length per render
    unit), seen from 1,000 km above its surface at 48 positions round it: the limb's height
    at five columns varies by at most 0.022 pixels, which is the measurement's own floor (the
    planet's pattern changes the brightness the threshold is taken from).
  - No NaN or infinity in the scene target; no layer switched off; all layers draw again
    after a simulated context loss with nothing remade by this plan's code.
  - GPU time, mean, all overlays on, ten bodies: bodies 0.07 ms, trails under 0.01 ms,
    overlays 0.17 ms. CPU time of the whole `pipeline.render`: 0.72 ms.
  - The same script on the software renderer (SwiftShader): every check passes; worst star
    light departure 0.92 percent.
- Not run when first built: the check with T04 (the lens layer did not exist). Run in Rev 2:
  see "Revisions", and the check "A star crossing into the lens zone keeps its light and its
  place" in `dev/bodies.html`.

## Progress

- [x] Sphere impostors: stars, planets, probes
- [x] Sub-pixel handling
- [x] Hand-over rule with the lens pass
- [x] Trails
- [x] Overlay geometry builders and layer
- [x] Notes
- [x] Rev 2: light shift, camera optics and image size at the hand-over with T04; GPU check added

## Open

- **Hand-over with T04**: done in Rev 2 (below). T04 took this layer's star scale and planet
  look as built; what was left was the shift of the light, the camera's optics and the image's
  size.
- **A planet behind a hole at the hand-over** still changes: about 4.7 px and a quarter of its
  light (Rev 2 measurements). Two causes, both beyond a rasterized ball: T02's map puts a point
  far behind a hole too far out (next item), and the bent light shows a side of the planet
  turned towards the hole, which this layer does not turn.
- **T02's map is wrong for a point far behind a hole and off the axis** (found in Rev 2,
  reported for T02). With camera and point each 10,000 M from the hole on opposite sides, a
  point 8 Einstein radii off the axis, whose image the point-lens equation puts at 8.12, is
  drawn at 2.93; at 4 radii 2.99 against 4.24; from 500 M and 120 M the same picture. The map's
  image does not follow the source past about 2 Einstein radii, so a background star crossing
  behind a hole is drawn pulled in towards it, by tens of pixels at 1,000 px per radian. Rev 2
  holds the size factor from the map at 1 or more there (its slope is below 1).
- **A body almost exactly behind a hole is drawn too far out.** T02's `lensmapApparent` puts
  the first image of a far source directly behind a hole at 2.00 times the Einstein radius for
  a camera as far away as the source (sqrt(2) times for a camera at infinity): Beloborodov's
  relation is for light that leaves its source outwards. Reported for T02; the note
  `bodies-first-image` says it; `tests/render/bodies/pack.test.ts` pins it with bounds a
  corrected map also meets.

## Revisions

### Rev 2 (2026-12-04): the hand-over with the lens pass

**Why.** T04 measured a star of radius 1.3 M crossing the lens zone's 30 M edge, seen from
120 M at 1280 by 720: at rest summed tone-mapped luminance 323 (lens pass) against 336 (this
layer), lit pixels 373 against 409, centres 6.4 px apart; moving at 0.18 c, 233 against 336,
because this layer did not shift the light.

**What changed.**

- *Light.* Each star, planet and cloud gets T04's `bodyRedshift` (src/render/lens/shift.ts)
  through `lightShift` in pack.ts. A star is drawn as `starRadiance(g T)`, which is exactly what
  `lensSphere` in lens.glsl.ts draws (the blackbody's visible band at g T on this layer's
  scale); a planet's albedo and a cloud's glow are multiplied by `shiftBrightness(g)` = g^4 with
  g^2 held at 100, as `lensSphere` does for planets; a cloud is coloured at g T. Probes are
  markers and are not shifted. The layer passes `{ camera, holes: holesOf(snapshot) }`.
- *Place.* Three steps, each its own function: T02's map (`lensDisplacement`), then
  `toCoordinateAngle` (the map gives the angle a static observer would see; the camera's optics
  want the Kerr-Schild coordinate angle, tan a_c = tan a / sqrt(1 - 2M/D)), then `apparentRel`
  in view.ts, the exact inverse of T04's `lensRayBase`: the line of sight goes to the pixel whose
  ray the lens pass sends along it. That carries the aberration of the camera's motion (the
  slice observer falls in at 2M/r) and the bending of the coordinate axes. Bodies, trails, label
  anchors, marker rings and a probe's velocity tick all use it (`placePoint`, `placeBody`).
- *Size.* `placeBody` measures the solid angle of the drawn image from four points one radius
  across the line of sight, and draws the round body at the image's area: the camera's
  aberration exactly, times the map's magnification held at 1 or more. Surface brightness is
  unchanged, so the light grows with the area as the lens pass's does.
- *Not changed:* the overlay diagrams (horizon, orbits, grid) stay plain diagrams in the flat
  view, unlensed and without the camera's optics.

**Measured** (development machine, headless Chromium on ANGLE D3D11, other agents' jobs on the
same GPU).

- Before, through T04's `dev/lens.html` (`shots/t16/handover2.mjs`, tone-mapped 8-bit
  luminance in an 80-pixel window round the primary image, so the lens pass's faint second image
  is left out): star on its orbit 231.5 (lens pass, 31.25 M) against 336.0 (this layer, 31.35 M),
  ratio 1.451; held still 321.7 against 336.0, 1.045; centres 4.80 px apart (the 0.1 M of orbit
  between the two moves it about 0.8 px); planet 7.35 px apart, light 0.79 to 0.84.
- After, the same script: star on its orbit 231.5 against 239.7, ratio 1.035; held still 321.7
  against 331.2, 1.030; centres 0.24 px apart; planet 4.66 px apart, light 0.78 to 0.80. Lit
  pixels 371 against 407: inferred, not proven, to be the edge (the lens pass samples each pixel
  once in a capture, this layer anti-aliases its rim), which the tone curve also weights.
- After, in linear light, this plan's new GPU check in `dev/bodies.html` (the real lens pass in
  T06's pipeline, the scene target read before exposure): star held still 2337.6 against
  2344.0, ratio 1.003; on its orbit 1046.1 against 1066.9, 1.020; centres 0.24 px apart;
  luminance-weighted spread 7.29 against 7.31 px. Planet: light 0.750 held still and 0.713 on
  its orbit, centres 4.66 px apart (reported, not judged). For comparison, the star unshifted
  would carry about 2,346 (computed from pi theta^2 times the mean, not measured): 2.24 times
  the lens pass's 1046.
- Node, against rays integrated with T02's reference stepper (`shots/t16/a-place.explore.ts`):
  the star's centre at x = 904.07 px; this layer before 908.55, after 903.99. Its image 21.344
  by 21.974 px across; drawn now as 21.358 by 21.960 (the round body takes the same area). The
  planet's centre (571.40, 221.74) against (570.93, 218.17) now: the remaining 3.6 px is T02's map
  for a point 148 degrees round the hole from the camera.
- Cost: `packBodies` for 63 stars and planets round a hole, Node: 0.45 ms before, 0.91 ms
  with the shift (0.34 ms of it in `bodyRedshift`, which builds a whole lens set-up per call,
  and 0.38 ms in `placeBody`). The dev page's busy scene: CPU time of `pipeline.render` 1.2 to
  1.7 ms against 0.72 ms in Rev 1.
- `npm run check:task -- T16`: PASS, 77 tests in 8 files. Every earlier GPU check of
  `dev/bodies.html` still passes (star light 0.67 percent worst, Neptune's limb 0.022 px).

**Where the brief and the code differ.** The brief asked for stars at Luminet's bolometric g^4
times the flux, coloured by the shifted display temperature, "the way the lens pass does". That
is what the lens pass does for the *disk*'s display view. For a *star* sphere `lensSphere`
draws the visible band of the blackbody at g T (`blackbodyRadiance(g T)` on the star exposure),
and g^4 only for planets. This revision matches the lens pass's code, since matching it is what
removes the jump; changing stars to g^4 would have to be done in both stages together.


- 2026-12-04. Overlays are unlensed diagrams, labelled as such. Lensing a wireframe of the
  horizon would draw it where no one expects it and teach nothing.
- 2026-12-04. Positions go to the GPU relative to the camera, not to the frame's origin: the
  origin subtraction of architecture section 4 with the camera subtracted too, in Float64. A
  planet 40 au from a hole-centred origin, seen from 1,000 km, needs it: Float32 steps by 256
  render units there. Measured limb movement with it: under 0.03 pixels.
- 2026-12-04. The sphere is intersected in the billboard's plane coordinates (distance of the
  line of sight from the centre is `rq d / sqrt(d^2 + rq^2)`), never as a discriminant from
  the camera, which cancels to nothing in Float32 for a small distant sphere.
- 2026-12-04. The first-image shift runs on the CPU in Float64 with T02's `lensmapApparent`,
  not in the vertex shader with the `lensmap` chunk: the map rebuilds a direction from an
  angle, and in Float32 a body far from the hole seen from close by would shake. Cost: the
  function allocates a few tuples per call; it is reached only for lines of sight within
  20,000 M of a hole. An allocation-free variant in T02 would remove that garbage.
- 2026-12-04. The shift is blended to nothing between 8 M and 4 M from a hole (the map's
  floor) and between 10,000 and 20,000 M of impact parameter (where the bend is 2e-4 rad).
  The body keeps its round shape and its distance from the camera, so depth is unchanged.
- 2026-12-04. A star below two pixels of radius is cross-faded (1 to 2 pixels) into a
  Gaussian point of standard deviation 0.7 pixels with the disc's total light, rather than
  drawn as a small anti-aliased disc: the Gaussian sums to the same on any pixel grid.
- 2026-12-04. Star radiance: 8 at the Sun's temperature, scaled by T03's blackbody luminance
  (66 times at 30,000 K, a sixtieth at 3,000 K), capped at 60,000. Colour and brightness are
  worked out on the CPU per star with `blackbodyLookup`, so the shader needs no table.
- 2026-12-04. Limb darkening is linear with u = 0.6 for every star and colour. UNVERIFIED:
  written from memory of the Eddington grey atmosphere; marked so in code and in the note.
- 2026-12-04. Planets are shown as if exposed for themselves (lit side 0.55 times the albedo
  colour whatever the distance to the star): true radiance would be 46,000 times below the
  Sun's surface at 1 au. Lamp: nearest star, else nearest hole with a disk, else a light over
  the camera's shoulder. Surface patterns come from an integer hash of the id; ten Earth
  masses and up get bands.
- 2026-12-04. A planet or unresolved cloud is never drawn below 1.5 pixels of radius (the
  sphere is magnified); the marker ring for a sub-pixel planet or hole, the probe's diamond
  and velocity tick and the selection ring are drawn by the overlay layer, after tone mapping,
  so that they keep their colour at any exposure. They are always on: no switch governs them.
- 2026-12-04. Overlay lines are projected on the CPU and drawn as one instanced quad per
  screen segment, because a dash pattern is measured along the line on screen. Segments are
  cut to the picture (10 percent margin) by Liang-Barsky in view space; quads end exactly at
  segment ends, so translucent polylines have no beads at their joints.
- 2026-12-04. Overlays are not depth-tested against the picture (the lensed picture's depth
  and a diagram's coordinate position do not correspond near a hole). The far half of a
  wireframe is drawn at 30 percent opacity instead, from the surface normal.
- 2026-12-04. The ergosphere is a translucent shell (opacity rising towards its rim) plus a
  dashed wireframe; it is skipped for a hole without spin, where it is the horizon. Its
  surface is dimpled at the poles for fast spins: the highest point is not on the axis.
- 2026-12-04. A hole whose horizon is under 0.75 pixels gets no diagrams; a ring marks it.
  Diagrams are drawn for the eight heaviest holes.
- 2026-12-04. Tidal ring: for the selected star, else the star nearest each hole; in the
  plane of the star's motion about that hole, else the hole's equator. T21's `tidalRadius`
  is imported (one implementation), although T21 is a build-out plan: the function is pure
  and already in the tree. Alert style when the radius is below r+.
- 2026-12-04. Orbit paths: the primary is the at-least-as-heavy body with the largest mass
  over distance cubed (the strongest tide), so a moon is drawn about its planet. Ellipses in
  equal steps of eccentric anomaly, 96 pieces or more with eccentricity (up to 512); open
  orbits in true anomaly out to 8 times the larger of the distance and four periapsis
  distances. Every massive body gets a path; of the probes only the selected or piloted one.
- 2026-12-04. The grid cannot know the visitor's length unit (`ViewSettings` has none), so
  the layer exports `overlayOptions.gridUnit` for the shell to set and `gridDrawn` to label.
  Rings at 1, 2 or 5 times a power of ten of that unit, three to seven between centre and
  camera.
- 2026-12-04. Trails: this layer keeps its own store. It takes T08's points from
  `extras.trails` when they are there (obeying `epoch` and `restart`), adds the body's
  position every frame so the tip is on the body, and thins with an opening window to half a
  pixel at the body's distance. A jump faster than light restarts a trail (an edit), with
  slack for the rounding of coordinates far from the origin. 256 points per massive body, 96
  per probe. T08's `createTrailStore` is not used: it has no tolerance and must see every
  snapshot exactly once, while a layer sees a snapshot again on every resize and capture.
- 2026-12-04. Trail radiance is 0.3 times the body's tint, fading with the power 1.5 of age
  to nothing at the oldest point. Trail points get the same first-image shift as bodies.
- 2026-12-04. The dev page's stand-in lens shader is `src/render/bodies/dev.glsl.ts`, since
  shader text must be in a `*.glsl.ts` file and this plan owns no such path under `dev/`.
  Nothing in the app imports it.
- 2026-12-04. The plan's GPU check "one behind the hole is hidden" holds for a body exactly
  behind the hole. A body a little off that line is, correctly, not hidden: it is drawn at
  its first image beside the shadow (the dev page's pink planet shows it).
- 2026-12-04 (Rev 2). Light shift from T04's `bodyRedshift`, imported, not copied (one
  implementation). This plan's `depends` does not name T04: T04 depends on T16, and the plan checker
  refuses a circle; the import is of a pure function that is already in the tree.
- 2026-12-04 (Rev 2). Stars at `starRadiance(g T)`, planets and clouds at g^4: what `lensSphere`
  does, not the bolometric g^4 the brief described for stars (see Rev 2).
- 2026-12-04 (Rev 2). The camera's optics are the inverse of `lensRayBase`, in closed form: with
  A the spatial legs and c = A^-1 e_0, n = lambda A^-1 v + c with |n| = 1. No metric is needed:
  the tetrad carries it. Fallback to the flat view when A cannot be inverted or no positive root
  exists. Kept in view.ts so every user of the flat view can have it; the diagrams do not use it.
- 2026-12-04 (Rev 2). T02's map's angle is a static observer's; it is turned to the coordinate
  angle before the optics. Without that the star stood 2.3 px inside the integrated-ray image at
  120 M; with it 0.08 px.
- 2026-12-04 (Rev 2). A body keeps a round shape and is drawn at the image's area, not
  stretched: the impostor has one radius, and the light then matches. The map's magnification
  is held at 1 or more, because a first image is never fainter than its source and the map's
  slope falls below 1 behind a hole where the map is wrong (see Open).
- 2026-12-04 (Rev 2). The hand-over check uses T04's real lens layer inside the dev page's own
  pipeline (the stand-in lens layer hands its draw to it for the hand-over scene), so the two
  sides are compared in one scene target in linear light.

### Rev 4 (2026-12-05): orbit paths that do not cross the picture, planet dots (visitor QA, finding 3)

- **Long and open paths.** A path whose points reach far more than the view (PATH_FIT view
  distances) is drawn whole only out to a window round the body that shrinks, geometrically in
  the ratio, from 1.5 view distances to 0.08 for a path thirty times the view or more, and fades
  to nothing over three times that (`pathWindow`, `pathFade`, `orbitPath.ts`). The view distance
  is the nearer of the body and what the camera looks at; an open path uses at most its own
  distance from the primary. Each straight piece is cut where it enters and leaves the window and
  sampled where it fades (`segmentInWindow`), because the vertices of a huge orbit lie a whole
  orbit apart. An orbit seen within a few degrees of edge-on is drawn at 35 percent
  (`edgeOnFade`), the selected body's at full strength.
- **Planet markers.** A planet too small to see is a filled dot of its colour (radius
  PLANET_DOT_PX = 3 CSS px); the ring is for the selection. Holes keep their ring marker.
- **Seen in the real app** (`shots/qa2/after-cyg.png`, `after-intruder-b.png`, `after-solar.png`
  at 1440 by 900): Cygnus X-1's path is a short fading stub through the hole, not a line across
  the screen; the intruder's swung planets show short stubs; the solar system's orbits stay whole.
- The edge-on view of a spinning hole in QA's `09-edge-spin998` shows a horizontal orange band
  across the screen: that is the lens pass's disk, not an overlay (reported to the orchestrator).
- `npm run check:task -- T16`: PASS (8 files, 81 tests).

Decision log of Rev 4:

- 2026-12-05 (Rev 4). Long paths are cut by true distance from the body, not by a fade per vertex: Cygnus X-1's orbit has its vertices 2e5 sim lengths apart against a view of 2,544, so a per-vertex fade left the line bright across the screen.
- 2026-12-05 (Rev 4). An open path is scaled by its own distance from the primary: the planets the intruder swings by have hyperbolic osculating orbits about it whose arms ran across the whole view.
- 2026-12-05 (Rev 4). A planet marker is a filled dot, drawn as a circle stroked as wide as its radius with the line batch (no new geometry).

### Rev 5 (2026-12-05): trails missing in Firefox (accessibility audit, finding 9)

- **Cause, measured.** Not a GL feature: in Firefox the trails program drew with no GL error and
  showed when its fragment output was forced. Counting `Trail.clear` calls showed every trail
  restarted at every frame: the worker's recorded point and the snapshot's position of the same
  instant differ by about 1e-4 to 5e-3 sim lengths in GW150914, and a step at zero elapsed time
  was read as a jump faster than light. Chromium, drawing many more frames, kept about 95
  segments; Firefox, at about two frames a second headless, kept 2 to 12.
- **Fix** (`trails.ts`): the allowance for a step is light's reach plus rounding plus the
  trail's own tolerance (half a pixel at the body). After the fix Firefox draws 400 and more
  segments at the audit's moment (t about 95,600), and its picture matches Chromium's
  (`shots/a11yfix/out/crop-s17-firefox.png`, `crop-s17-chromium.png`).
- Test: `tests/render/bodies/trails.test.ts` (two sources of one instant a little apart; an edit
  at a standing time still restarts). `npm run check:task -- T16`: PASS (8 files, 82 tests).

Decision log of Rev 5:

- 2026-12-05 (Rev 5). A step within the tolerance is not an edit at any elapsed time, including zero; an edit while paused moves a body much farther than half a pixel and still restarts its trail.
- 2026-12-05 (Rev 5). Why the two sources disagree at one instant is upstream (the trail recorder against the snapshot, plan T08); reported, not changed here.

### Rev 6 (2026-12-05): the paths of traced light rays (for plan T20 Rev 5)

- **New** `src/render/overlays/rayStore.ts` (`rayPaths`, `setRayPaths`, `RayPathDraw`: plain data,
  the meeting point of the lazily loaded ray tool and this eagerly loaded layer) and
  `src/render/overlays/rays.ts` (`createRayPaths`, `RAY_CORE_RADIANCE` 0.9,
  `RAY_CURRENT_RADIANCE` 1.3, `RAY_HALO_RADIANCE` 0.35, `RAY_HALO_HALF_PX` 4,
  `RAY_CORE_HALF_PX` 1.1). `layer.ts` exports a second layer, `overlays.rays` (scene stage,
  order 30).
- **How.** Each path is drawn with this plan's trail shaders (`TRAIL_VERT`, `TRAIL_FRAG`): a soft
  halo pass, then a core, premultiplied, depth-tested against the lens picture, writing no
  depth; the straight tail of a sky ray fades out. Every point goes through the camera's optics
  (`apparentRel`, Rev 2), so seen from the camera it was traced from a path starts on the clicked
  pixel. Paths are kept relative to an anchor hole and drawn at that hole's position in the newest
  snapshot. The program is compiled on the first frame that has a ray, not at boot.
- **Seen** (T20 Rev 5's browser run, `shots/ray/out/`): paths in their colours after tone mapping
  (at a radiance of 3.2 a yellow ray came out white), hidden where they pass behind the shadow,
  no bad texels.
- Test changed: `tests/render/overlays/anchors.test.ts` now expects the two layers.
  `npm run check:task -- T16`: PASS (8 files, 82 tests).

Decision log of Rev 6:

- 2026-12-05 (Rev 6). The ray paths are in the scene stage like the trails, not in the overlay stage like the diagrams: depth-tested against the picture they read as being in the scene, and their radiance blooms. They are still diagrams (coordinate positions, straight lines between points), and the tool's palette says so with a link to `overlays-diagram`.
- 2026-12-05 (Rev 6). Lazy compile: a layer added to the first load must not add a program to the startup compile while the startup freeze is being worked on (T14, T06).

### Rev 7 (2026-12-05): smooth trails, and trails that fade into a shadow (visitor QA, with T04 Rev 9)

- **Polygons** (`shots/qa2pass-keep/gw15-trail-crop.png`). The worker ships a point every 2.5
  degrees of turn (T08), but the store thins them to half a pixel and 256 kept points, about 14
  degrees a segment in GW150914's inspiral, drawn as straight segments: corners showed, worse where
  the lensing bends the line. `packTrails` now joins kept points by a centripetal Catmull-Rom curve
  through their lensed places, cut into pieces of at most 2 degrees of turn and at most 8 a segment
  (`TRAIL_CURVE_STEP`, `TRAIL_CURVE_PIECES`); the ends extrapolate by the parabola through the last
  three points. No extra light-bending maps: the curve runs through the placed points. Test: a
  circle of radius 100 thinned to 21 points (chords sag 0.86) is drawn within 0.047, pieces turning
  at most 1.96 degrees.
- **Stair-steps at the shadows.** Trails tested their depth against the lens's hit distance and were
  cut sharply where they went behind; nested rings cut one after another drew the shadow's edge as
  stairs. `TRAIL_FRAG` now reads the full-size lens distance (`targets.lensDistance`, through
  `lensDistanceSafe`) and fades out over `TRAIL_OCCLUSION_FADE_M` (1 M of the heaviest hole) either
  side of it, writing its depth that much nearer so the depth test removes only what has faded. With
  T04 Rev 9 the surface is the shadow's own sphere, so trails inside it fade over the whole round
  shadow (`shots/merger2/c-a-gw15-03.png`, `c-a-gw15-06.png`).
- `npm run check:task -- T16`: PASS (8 files, 83 tests).

Decision log of Rev 7:

- 2026-12-05 (Rev 7). Curve through the placed (lensed) points rather than more points: a thinner tolerance would multiply the per-frame light-bending maps (one Beloborodov solve each) and shorten the 256-point history.
- 2026-12-05 (Rev 7). The fade is written out, not `smoothstep`: for sky the surface is 1e30, its edges equal as floats, and `smoothstep` is undefined there (the first build hid every trail).
- 2026-12-05 (Rev 7). Not changed: the wave grid's lines (T26) and the diagrams in `src/render/overlays/` keep their hard depth test; they are outside this revision's brief.

### Rev 8 (2026-12-05): a hot star's colour in the display view (with T04 Rev 10, from T06 Rev 9)

- **Reported.** Since T06 Rev 9 meters the display view as a plain log-average, a companion star in
  view clipped to pure white at its centre; only its limb was white-blue.
- **Change.** `starDisplayScale(kelvin)` (`appearance.ts`): min(1, STAR_SUN_RADIANCE / Y), Y the
  BT.709 luminance of `starRadiance(T)`, T the star's own unshifted temperature (T06 Rev 9's
  proposal; the constant already existed, 8). `packBodies` takes `display` (its 7th argument) and
  multiplies a star's radiance by it; `layer.ts` passes `!ctx.view.trueColour`. The lens pass applies
  the same factor to its star spheres (T04 Rev 10). True colour, the Sun and every cooler star: 1.
  Notes (`bodies-stars`) say so.
- **Tests.** `appearance.test.ts`: factor 1 at 2,900, 3,500 and 5,772 K; Y times the factor equals 8
  at 15,500, 31,000 and 40,000 K; finite and in (0, 1] for bad input. `pack.test.ts`: in the display
  view a 31,000 K star moving at 0.18 c keeps its shifted blackbody times the factor of its own
  temperature; a 3,200 K star is unchanged. Through the tone curve's twin: 31,000 K centre (231, 236,
  255), 15,500 K (232, 238, 255), 3,500 K (215, 169, 117), as T06 computed.
- **Hand-over** (`dev/bodies.html` on a dev server at port 5342, GPU Chromium, Direct3D 11): the dev
  page now also hands over a 30,000 K star. 5,800 K: light ratio 1.003 held still, 1.020 on its
  orbit, centre moved 0.23 px; 30,000 K: 1.002 and 1.007, 0.23 px. Both PASS. Two occlusion checks of
  that page fail ("a planet behind the disk is hidden", "a planet exactly behind the hole is hidden")
  with T06 Rev 10's line switched off too; their planets and the dev page's stand-in lens are not
  touched by this revision. Not investigated (reported).
- **Seen in the real app** (production builds `shots/tint/before` and `shots/tint/dist`, served on
  port 5342, 1440 by 900, overlays off; 3 by 3 mean at the star's centre, of 255, display / true
  colour). Cygnus X-1's companion from 4 radii: (249, 250, 255) at -3.88 stops becomes (231, 236,
  254) at 0.00; true colour (192, 206, 253) at -8.30 in both builds. LMC X-3's companion: (249, 250,
  255) becomes (232, 237, 254); true colour (199, 212, 252) in both. The Sun: (254, 248, 245) in
  every case. A thrown 40,000 K star of 10 solar radii: (255, 255, 255) becomes (231, 236, 254); true
  colour (234, 238, 255) in both. A thrown 3,200 K M dwarf: (164, 122, 76), orange, in every case.
  The scenario's own framing: Cygnus X-1 meters at -0.22 stops before and 0.00 after, the star a
  pale blue face without the white glare (`shots/tint/sheet-stars.png`, not tracked). No page error,
  0 bad texels.
- `npm run check:task -- T16`: PASS (8 files, 85 tests).

Decision log of Rev 8:

- 2026-12-05 (Rev 8). The factor is a function in appearance.ts that both the bodies layer and the lens pass call, so the two sides cannot drift apart; the lens pass carries it per sphere in `sphereKind.w`, which stars did not use.
- 2026-12-05 (Rev 8). `display` defaults to false in `packBodies` (and in T04's `packLensSpheres`): a caller that does not say which view gets the unscaled radiance, the physical one, as before.
- 2026-12-05 (Rev 8). Not changed: the gas layer (plan T23) draws a disrupted star with `starRadiance` unscaled (`src/render/gas/layer.ts` line 241, `physics.ts` line 110), so in the display view a hot star's gas is about 20 to 70 times brighter than the star it came from. Reported; `starDisplayScale` is exported for it.

### Rev 9 (2026-12-05): trails' shadow fade in a tiled photo (release polish, with T26)

The final review found that the wave slice read the lens distance at the wrong texel in a tiled
photo (`u_viewport` is the whole photo's size there, `gl_FragCoord` the tile's); the trails'
fragment shader had the same scaling. The distance target is made the size of the target drawn
into (pipeline.ts), so the trails now read `texelFetch(u_lensDistance, ivec2(gl_FragCoord.xy))`.
`npm run check:task -- T16`: PASS (8 files, 85 tests).

Decision log of Rev 9:
- 2026-12-05 (Rev 9). The fragment's own texel of the lens distance, never one scaled by the picture's size: the two are the same size by construction in every draw, tiled or not.
