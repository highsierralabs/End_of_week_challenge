# Neon Depths

A visitor opens one HTML file and can immediately turn a luminous mathematical object. The first view is the power-eight bulb. Pointing at a ridge takes the visitor up to it. The ridge becomes the new centre of rotation. A return control restores the preceding composition. An optional tour moves through four constructions to a separately switchable original score.

## Design

The sculpture is the main control surface. Keep its silhouette clear of the instrument panel. The generator shows actual rendered examples, parameters appropriate to the current family, a repeatable seed and a palette. Use strong contrast, text alongside unfamiliar icons, native input controls, touch targets and keyboard focus. On a phone the instrument folds away. Fullscreen and hiding instruments are separate concerns. Manual input takes precedence over animation. No startup audio, remote resources or account.

## Program

Use ECMAScript modules with checked JSDoc and small pure functions for state. Bundle with esbuild into a classic inline script so local files work without an origin, server or import map. CSS and any font data are inline. Node provides the tests and build orchestration. Playwright runs the resulting file in a browser. No runtime framework. Raw WebGL 2 gives one full-screen triangle and control of the sampling rate, with GLSL ES 3.00 for the fields. Web Audio schedules the score without audio downloads.

A scene contains a family, parameters, colour selection and camera. A seed chooses bounded variations reproducibly. A camera has a target, azimuth, elevation and range. A screen ray shares its basis and field of view with the renderer. A hit sets a new target, with near-surface limits for finite precision. Wheel and pinch change scale, drag orbits, secondary drag pans. Store complete camera snapshots before dives. Reset and return stay available to escape an awkward view. A timed sequence uses authored cameras and interruptible interpolation. A music clock runs independently.

## Geometry and light

The bulb raises a radius to a power and multiplies its two angles. The Mandelbox reflects coordinates and inverts a spherical shell. The Julia view cuts a three-dimensional section through quaternion iteration. The sponge repeatedly removes the middle and six face cells. Track orbit features separately from the distance estimate, so changing colour leaves geometry intact. Source comparisons and limitations live in docs/math.md.

Intersect a finite bound, then advance cautiously along rays using local estimates. Hart's guarantee requires a valid distance bound. A finite escape iteration with a scalar derivative need not supply one. Thin filaments can vanish, especially during navigation. Scale tolerances with projected pixel size, estimate normals by finite differences, and use occlusion, highlights and coloured edge lighting to separate large masses and tiny ridges. Avoid treating the sky as geometry. During motion lower sampling cost, then settle to a finer picture and stop scheduling draws. Recreate resources after context restoration.

## Verification and release

Use numeric probes for orbit and construction invariants, GPU comparisons for shader wiring, input tests for camera and tour, and visual review of actual rendered scenes. Test local and nested URLs, small screens, keyboard and interruption. Keep optional features independent of the first paint. Capture the real viewer for the gallery. The only runtime artifact is index.html. Source, plans, license notices, checks and gallery media stay outside that file except for required embedded notices.
