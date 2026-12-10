# The four fields

A surface point and a point in empty space both start as three numbers. For the first three families we repeatedly transform those numbers, recording how far the result travels and how quickly nearby starts can separate. The fourth family cuts tunnels directly. The shader returns a distance estimate and three colour cues. The cues never change where a ray lands.

## Mandelbulb

Try powers 5, 8 and 11 from the same viewpoint. The ribs change because both angular coordinates turn more times as you go once around the original point.

Let the sample be **p**, with **v** initially **p**. Use radius *r* = ‖**v**‖, polar angle *θ* measured down from +Y, and azimuth *φ* measured in the XZ plane from +X. For power *n* and twist *τ*, the next vector is

```text
v′ = p + rⁿ (sin(nθ) cos(nφ + τ), cos(nθ), sin(nθ) sin(nφ + τ))
D′ = 1 + n rⁿ⁻¹ D
```

At zero radius the powered term vanishes. Starting at **p** skips the initial zero-to-**p** update. White's [formula](https://www.skytopia.com/project/fractal/2mandelbulb.html) uses Z as the polar axis. Swapping Y and Z and leaving twist at zero gives the same construction. The preset uses *n* = 8. Twist adds a phase in radians on every update.

Start *D* at 1. Stop when *r* exceeds 4 or the requested update count has been reached. Estimate the exterior distance with *r* log(*r*) / (2*D*), using the final *r*. The angular map stretches different directions by different factors. The one-number derivative is a rendering approximation. In particular the sign at the last iteration does not classify every bounded orbit. The implementation protects the logarithm near zero and caps *D* at 10²⁵ to keep the next product in range.

## Mandelbox

Watch the gaps open as you change **Scale**. Here every axis folds at −1 and +1. For example, 1.25 reflects to 0.75, and −2.75 to 0.75. [Lowe’s construction](https://sites.google.com/site/mandelbox/what-is-a-mandelbox) then folds by radius. If **b** is the reflected point, *m* the minimum radius and *s* the scale, the next update is

```text
k  = s / clamp(‖b‖², m², 1)
v′ = k b + c
D′ = k D + 1
```

At the standard *s* = 2 and *m* = 0.5, the radial multiplier before scaling is 4 inside the half-radius ball, 1 / ‖**b**‖² in the shell and 1 outside the unit ball. The two seams are continuous.

To frame the box, use the axial two-cycle. Set *a* = 2(*s* + 1)/(*s* − 1). On the axis, at parameter *a*, the first fold-and-add sends *a* to −2 and the next sends −2 to *a*. Map *a* to 0.84 in the viewer by taking *U* = *a* / 0.84 and **c** = *U* **p**. Initialize **v** = **c**, *D* = 1. We stop at radius 64 or the iteration limit, cap *D* at 10³⁰, and use (‖**v**‖ − 8) / (*U D*). The offset of 8 defines a finite rendering threshold.

## Quaternion Julia set

Hold the real part fixed, then vary **Imaginary**. This changes the same constant for every sample. The other two escape families use the sample itself as their additive constant.

Use the quaternion **q** = (*a*, **v**) with scalar *a* and three-dimensional vector **v**. Start at (*x*, *y*, *z*, 0), the three-dimensional slice where the last coordinate is zero. The [quadratic map](https://www.cs.cmu.edu/~kmcrane/Projects/QuaternionJulia/QJuliaFragment.html) is

```text
q′ = (a² − v·v, 2a v) + (real, imaginary, 0.18, 0.14)
D′ = max(1, 2 ‖q‖ D)
```

Squaring removes the cross product because **v** × **v** = 0. The derivative recurrence follows the norm of Crane’s quaternion product, with a floor of one to avoid an unstable reciprocal near a critical point. Use the same radius cutoff, final logarithmic estimate and log guard as the bulb. The two fixed components and the visible controls specify a particular family of slices.

## Menger sponge

At one level, count the remaining cubes. Of the 27 possible children, remove the centre cube and the six face centres. The remaining 20 repeat the rule. At level *n* the classic construction retains 20ⁿ cubes and a volume fraction of (20/27)ⁿ. See [Dummit, pp. 7–8](https://dummit.cos.northeastern.edu/docs/dynamics_4_fractals.pdf#page=7).

The shader repeats the parent cell across space and tests the two smallest absolute local coordinates. If both fall in the middle third, at least two of the three base-three digits are 1, so the point belongs to a tunnel. Taking the largest of the cube field and the negated tunnel fields subtracts those tunnels at every level. A cube with half-side 0.84 sets the world scale.

The classic counts apply when **Twist** and **Bevel** are zero. Twist rotates the point about Y by the control value times height. We reduce the step by dividing by 1 + 1.3 |twist| to accommodate distortion. Bevel rounds the outside corners and each tunnel section, capped in each tunnel at three quarters of its half-width.

## What the picture can establish

[Hart’s theorem](https://3dvar.com/Hart1996Sphere.pdf#page=8) provides a safe step when a field bounds the distance to its zero set. Such a guarantee needs a bound throughout the relevant domain. The finite escape estimators here can miss thin features. More iterations can change a surface. A ray also stops after a finite number of steps and accepts a hit within a numerical tolerance. Brightness, star positions and colour are visual choices.

The GPU evaluates [fields.glsl](../src/fields.glsl). A [double-precision implementation](../src/probe.js) supports near-surface camera checks and acts as a reference. It uses explicit fold branches, a Hamilton product and three separate tunnel tests. Both implementations share the same design assumptions, so their agreement tests implementation consistency.

Run `node --test tests/fields.test.js` in the challenge folder for the algebraic checks, cell counts, finite values, regression rays and 80 generated compositions. Set `NEON_GPU_FIELDS=1` for an additional Chromium check. It reads all four channels at 600 sites, compares 330 selected stable distances and checks four 31 × 31 silhouettes with a common test marcher. This isolates the fields from lighting, sharpening and the production camera controls.

## Literature grounding

**correctness · 2026-12-10 UTC** · Public web search, Primary author pages, University notes, Manuscript and journal record. [Machine-readable record](sources.json).

The default maps implement a power-eight spherical bulb, the scale-two Mandelbox, a quadratic quaternion Julia slice and the 20-child Menger construction. Their finite fields support approximate ray marching.

Compared White’s two multiplied angles and eighth power after swapping Y and Z, Lowe’s ±1 planes and unit and half-radius folds with s = 2, Crane’s quaternion square and quadratic recurrence, and Dummit’s ternary exclusion rule. Checked Hart’s bound condition and the scalar recurrence in indexed Syntopia excerpts.

**Outcome — partial.** The four base constructions agree algebraically with the cited forms. The independent cell-centre checks require exact counts of 20, 400 and 8,000. The shader tests use an absolute tolerance of 0.0005 world units at selected sites and allow 20 differing rays out of 961 per default view.

**Remaining limits.** The Syntopia host could not be fetched directly. Finite iteration cutoffs, distance regularization, twist, bevel and chosen Julia constants are viewer decisions. No global distance bound for the escape estimators or precision at arbitrary magnifications was established.

### Sources

- [The Unravelling of the Real 3D Mandelbrot Fractal, part 2](https://www.skytopia.com/project/fractal/2mandelbulb.html) · Daniel White, 2009 · Skytopia, formula section
- [What is a Mandelbox](https://sites.google.com/site/mandelbox/what-is-a-mandelbox) · Tom Lowe, undated · Mandelbox, folding rules
- [Ray Tracing Quaternion Julia Sets on the GPU](https://www.cs.cmu.edu/~kmcrane/Projects/QuaternionJulia/QJuliaFragment.html) · Keenan Crane, 2004 · QJuliaFragment, quaternion square and intersection routines
- [Dynamics, Chaos, and Fractals, part 4](https://dummit.cos.northeastern.edu/docs/dynamics_4_fractals.pdf#page=7) · Evan Dummit, 2015 · Northeastern University, pp. 7–8
- [Sphere tracing, a geometric method for the antialiased ray tracing of implicit surfaces](https://3dvar.com/Hart1996Sphere.pdf#page=8) · John C. Hart, 1996 · The Visual Computer 12, 527–545, DOI 10.1007/s003710050084. Manuscript, definition 2 and theorem 1
- [Distance Estimated 3D Fractals V, The Mandelbulb & Different DE Approximations](https://blog.hvidtfeldts.net/index.php/2011/09/) · Mikael Hvidtfeldt Christensen, 2011 · Syntopia, indexed archive excerpts only
- [Distance Estimated 3D Fractals VI, The Mandelbox](https://blog.hvidtfeldts.net/index.php/2011/11/distance-estimated-3d-fractals-vi-the-mandelbox/) · Mikael Hvidtfeldt Christensen, 2011 · Syntopia, indexed excerpts only

### Search queries for the comparisons

- `site:blog.hvidtfeldts.net "dr" "Mandelbulb" "return 0.5" pow theta`
- `site:cs.cmu.edu kmcrane quaternion julia sets q squared distance equation logarithm`
- `site:skytopia.com Mandelbulb formula sin theta cos angle arccos Nylander`
- `site:blog.hvidtfeldts.net Mandelbox derivative distance conformal dr scale minRadius multiply`

Method · Grounding Against the Literature.

Additional discovery queries during design

- `Daniel White Mandelbulb triplex formula power 8 sin cos 3D Mandelbrot`
- `Tom Lowe Mandelbox formula ball fold box fold original Mandelbox`
- `Mikael Hvidtfeldt distance estimated 3D fractals Mandelbulb derivative distance estimator`
- `John Hart sphere tracing distance geometric method 1996 implicit surfaces`
- `site:blog.hvidtfeldts.net distance estimated fractals mandelbulb dr derivative logarithmic`
- `Menger sponge construction 20 cubes Menger sponge site:edu three dimensional`
- `site:paulbourke.net quaternion Julia set fractal 3D equation`
