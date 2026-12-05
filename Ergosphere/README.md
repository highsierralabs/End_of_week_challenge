# Ergosphere

**A black-hole sandbox in your browser, built on real physics. Start from a known black hole or build your own, change
its mass and spin, fly round it, and watch it bend light, eat stars, scatter planets and merge.**

![The camera comes down from above a glowing disk to its edge, and the far side of the disk rises into an arch over the black hole's shadow. Then a star is pulled into an orange stream that wraps round a hole while a bright ring lights up round its shadow](docs/screenshots/ergosphere.gif)

Live: **https://highsierralabs.github.io/End_of_week_challenge/ergosphere/**

Ergosphere is a sandbox for playing with simulated black holes. Open one of 27 real ones, from the hole at the centre
of the Milky Way to TON 618, or make your own, then change its mass and spin and fly round it, out to the planets or in
through the horizon. Drop it into the solar system, or let it pass close, and watch the planets' orbits come apart.
Throw a star at it, or several, and watch the gas tear, fall back and wind into a ring. Put two or more holes in orbit
and let them merge: the gravitational wave is drawn as a rippling grid, plotted as a detector would record it, and
played as sound.

Nothing on screen is painted on. For every pixel of the lens image (drawn at a lower resolution and scaled up
where the GPU needs it) the shader follows a ray of light backwards through the curved spacetime of the hole, so the shadow, the photon ring and the lopsided, Doppler-shifted disk come out of the
equations. The planets, stars and holes move under an integrator in double precision; a star that comes too close
becomes thousands of gas particles on the graphics card; a merger follows formulas fitted to supercomputer
simulations. Every number has a source, and every shortcut is listed, in the app's physics notes and below.

It runs on WebGL2 in current desktop browsers, with a reduced mode for phones and tablets. Nothing leaves the device:
a shared scene travels inside its link.

## What you can do

**Black holes and the picture**

- **Open a known hole.** 27 black holes with their measured values, each with its uncertainty and its source:
  Sagittarius A\*, M87\*, TON 618, Cygnus X-1, V404 Cygni, the three Gaia holes, the hole in Omega Centauri, two holes
  caught eating a star (ASASSN-14li, AT2018hyz), the pairs of seven gravitational-wave events and more. Where a spin
  has never been measured the scene says so and uses 0.5.
- **Build your own.** One hole with a thin disk: set its mass from about one to a hundred billion solar masses and its spin up to
  0.998, and the editor reads out the horizon, the ergosphere, the photon orbits, the innermost stable orbit and the
  Hawking temperature as you go.
- **Fly anywhere.** Orbit or fly freely by mouse, keyboard or touch, from parsecs away to inside the horizon, where the
  picture is computed exactly as outside.
- **See what a camera would see.** The black shadow and its thin photon ring; the far side of the disk lifted over the
  shadow; the side of the disk coming towards you brighter and bluer; the D-shaped shadow of a fast spinner. By default
  the disk's hottest gas is mapped to a display colour with every ratio kept; *true colour* shows the blue-white a real
  disk would be. The sky behind is 25,723 real stars, bent into arcs near the hole.
- **Overlays**, drawn as labelled diagrams, not lensed: horizon, ergosphere, photon orbit, innermost stable orbit,
  tidal radius, orbit paths, trails, spin axis.

**The sandbox**

- **The editor.** Every body is numbers with a unit menu: mass, position, velocity, or orbital elements around another
  body; quick buttons for a circular orbit, escape speed or a stop. Add, copy and delete bodies; set the disk's
  accretion rate. Every edit can be undone.
- **Throw things in.** Pick a star (11 types, from an M dwarf to Betelgeuse and Sirius B), a planet, a black hole, a gas
  cloud or a probe; press where it starts and drag its velocity while a predicted path follows. Snaps give a circular
  orbit, escape speed, a chosen closest approach or a head-on throw; *Shower* throws a cluster in one undo step.
- **Ride a ship.** A probe on a real geodesic, with your clock against the distant clock, the tidal stretch and squeeze
  on your body (on a scale from "person" to "steel"), engines with six locks, and autopilot helpers. Five ship scenes,
  among them a low orbit with tides, two clocks on a tight orbit, and falls into M87\* and into a small hole, where the
  distant clock is "no longer comparable".
- **Trace a ray.** Click any pixel and see its light ray in 3D, bent through the spacetime: where it came from (a star
  with its name, the disk, the horizon, a body), how close it passed, how far it bent and how many times it wound
  round. *Next sub-ring* finds the next, thinner image of the photon ring.
- **Orbit explorer.** For the selected body: its effective potential with energy, angular momentum and Carter
  constant, its turning points, a verdict (bound, circular, plunging, escaping) with the reason, its orbital
  frequencies and precession, and what-if handles that change the orbit only when you apply them.
- **Shape of space.** An embedding diagram: a funnel under each hole with its special radii and the bodies riding it,
  at true depth or deepened up to 10,000 times, and labelled as a diagram.
- **Time.** Pause, step, and a warp from a millionth of real time to a billion times faster, with the warp the
  simulation actually achieved and what is holding it back.

**Eating stars**

- A star that comes within a few tidal radii of a hole becomes gas: about 8,000 particles on a desktop GPU, pulled
  by the hole's exact curved-space gravity and by each other. It stretches into a stream, about half falls back and
  half leaves, and the returning gas swings round the hole and winds into a ring at about twice the closest distance.
- The disruption panel shows the mass budget (core, bound, leaving, eaten), the fallback rate against the t^-5/3 law,
  the light curve in Eddington units, and the outcome in words. A deep pass destroys the star, a grazing one leaves a
  core that becomes a star again, and a hole above the Hills mass (about 100 million suns for a Sun-like star) swallows
  it whole.
- Choose whether the gas radiates its heat (a thin ring forms) or keeps it (a hot, puffed-up cloud). The gas that
  crosses the horizon feeds the hole and lights its disk.
- Eight disruption scenes, among them a red giant losing its envelope, a white dwarf and a small hole, a star that
  survives, and three stars one after another. Up to eight stars can be gas at once.

**Planets and swarms**

- The eight planets and Pluto from JPL's elements, nine large moons, the S-stars round Sagittarius A\*, and three other
  planetary systems (TRAPPIST-1, WASP-12, Kepler-16). Make the Sun a black hole and nothing else changes; put a hole
  in Jupiter's place or send one through the system and watch what is left.
- A planet or moon that strays inside its Roche limit is torn into a stream of debris; one scene sends a hole past
  Jupiter.
- Four swarms of test particles that a passing hole visibly rakes: the asteroid belt, the Kuiper belt, Saturn's rings
  and the stars round Omega Centauri's hole.

**Mergers and waves**

- Eight binary scenes: GW150914, the first detection, merging in about 19 s of a visit; GW190412, the unequal pair
  whose higher harmonic was first seen; two giant holes; a ten-to-one pair; a superkick; precessing spins; a planet round a
  merging pair; and three holes. A *skip to the last N orbits* control spares you the long inspiral.
- The holes spiral in under the simulation's own equations. Close in, a published merger model takes over: the chirp,
  the peak and the ringdown of the new hole, which is lighter, spinning, and kicked by up to a few thousand km/s.
- See the wave as a lattice of grid lines rippling at the strain's retarded time, with the exaggeration printed
  beside it, and as a coloured slice through the orbit's plane.
- The waves panel plots the two polarisations and a spectrogram for an observer at a distance and inclination you
  choose, with the bands of ground, space and pulsar-timing detectors, and a remnant card that sets the published
  values beside the simulated ones. The trace exports as CSV, the spectrogram as PNG.
- Hear it. The sound is the computed strain itself, resampled: a stellar-mass merger at warp 1 plays at its true
  pitch, and anything outside hearing is moved by a stated power of two. An unequal pair adds its higher harmonics as voices a
  fifth above and an octave below. Every sound has a caption. A quiet ambient bed, marked as illustration, can be
  switched off on its own.

**The tour, missions and the daily challenge**

- **The tour**: 17 stops, from the horizon and the lopsided disk to a star eaten and a merger chirping, each in a live
  scene you can leave and explore from. Four *Go deeper* branches (spin, time, how we found them, eating) add 19 more
  stops and each ends with a mission.
- **19 missions**, scored by goals and bonus goals, set up with sliders: Rosette, Thread the needle, Steal Neptune,
  The Oberth slingshot, Slow clock, Closest shave, Tear a star apart, Just a taste, Swallowed whole, Spin it up, Stop
  the spin, Kick it out, Two at once, Hold the planets, The long fall, Hear it, Ring the bell, Make it wobble and
  Penrose.
- **A daily challenge** seeded by the date (ring a remnant at a pitch, kick one out, tip an orbit), with a share line
  for the clipboard.

**Pictures, links and phones**

- **Photo mode** hides the interface and renders a PNG in tiles at screen size, Full HD, 4K or 8K. **Clips** record
  3 to 30 s of WebM, with the sound if it is on, at screen, HD, square or tall sizes.
- **Share links** carry the whole scene, compressed, in the link's fragment; scenes also save and open as files.
- **Embed**: `?embed=1` shows a scene with almost no interface, for an iframe on another page (`?embed=play` keeps a
  play button); the photo panel writes the code.
- **Phone mode.** In a window under 900 px wide, or a phone held sideways, panels become sheets and the tabs a bar; a stick and pads
  fly the camera and the ship; one finger orbits, two pinch and pan. A lighter quality tier keeps the physics and
  lowers the resolution, the ray-march steps and the particle counts. It can be added to a home screen.
- Every control works by keyboard and has a name; `?` lists the keys.

![A hole spun up to 0.998: the side of the disk coming towards you is brighter and bluer, and the far side arches over the shadow and under it.](docs/screenshots/spin.jpg)

*A hole spun up to 0.998: the side of the disk coming towards you is brighter and bluer, and the far side arches over the shadow and under it.*

![A star on a tight orbit is pulled into a stream that wraps round the hole, while gas lights up round the shadow.](docs/screenshots/stream.jpg)

*A star on a tight orbit is pulled into a stream that wraps round the hole, while gas lights up round the shadow.*

![Three holes: the pair has just merged, the wave grid ripples, the strain panel shows the chirp, and the holes' looping paths stay on screen.](docs/screenshots/merger.jpg)

*Three holes: the pair has just merged, the wave grid ripples, the strain panel shows the chirp, and the holes' looping paths stay on screen.*

![GW150914's last orbits: orange and blue bands show space stretched and squeezed by the outgoing wave.](docs/screenshots/waves.jpg)

*GW150914's last orbits: orange and blue bands show space stretched and squeezed by the outgoing wave.*

![A hole crosses the asteroid belt and drags the Sun, so the inner planets' paths loop round.](docs/screenshots/belt.jpg)

*A hole crosses the asteroid belt and drags the Sun, so the inner planets' paths loop round.*

![Falling into M87*: your clock runs at about 90 percent of the distant clock, with 6.75 days to the horizon on your clock.](docs/screenshots/ship.jpg)

*Falling into M87*: your clock runs at about 90 percent of the distant clock, with 6.75 days to the horizon on your clock.*

![Trace a ray: light from the disk that went about twice round the hole before reaching the camera, in the photon ring's third sub-ring.](docs/screenshots/ray.jpg)

*Trace a ray: light from the disk that went about twice round the hole before reaching the camera, in the photon ring's third sub-ring.*

![On a phone: TON 618, the Waves sheet, a star torn apart, and the Ship sheet.](docs/screenshots/phone.jpg)

*On a phone: TON 618, the Waves sheet, a star torn apart, and the Ship sheet.*

## The physics

What is computed, and from where. The physics notes panel in the app says the same in a visitor's words, with every
source; the plans in [plans/](plans/) hold the equations, tables and pages used.

- **Spacetime.** Each hole is the Kerr solution in Kerr-Schild Cartesian coordinates (Kerr 1963; Kerr and Schild 1965;
  Visser 2007). They are regular on the horizon, so rays and probes cross it and the view from inside is computed like
  any other. Radii from Bardeen, Press and Teukolsky (1972); spin capped at 0.998 (Thorne 1974).
- **The picture.** For each pixel a photon is traced backwards from the camera through the metric by Runge-Kutta steps,
  as Luminet (1979) did for the disk picture and James, von Tunzelmann, Franklin and Thorne (2015) for Kerr and a moving
  camera. The redshift factor combines the Doppler shift, the gravitational shift and the camera's own motion, and a
  redshifted blackbody is drawn as a blackbody at the shifted temperature. Rays that pass far from every hole are bent
  by the weak-field angle to third order (Keeton and Petters 2005) instead of being marched. The shader's Kerr
  functions are checked on the GPU against the Float64 reference in TypeScript.
- **The disk.** A thin disk on circular geodesics from the innermost stable orbit outwards (Novikov and Thorne 1973),
  with the closed-form flux of Page and Thorne (1974); efficiency from the binding energy at the innermost orbit. Its
  streaks are illustration that keeps each ring's true average.
- **The sky.** The Hipparcos Catalogue (ESA 1997), every star to magnitude 7.5, coloured from its B-V index
  (Ballesteros 2012) and drawn as a point.
- **Motion.** Every body moves in one coordinate time under IAS15, the 15th-order adaptive integrator of Rein and
  Spiegel (2015), written from the paper, in double precision in a Web Worker. A body at least a thousand times lighter
  than a hole follows that hole's exact Kerr geodesics; pairs of comparable bodies feel post-Newtonian forces at 1PN,
  2PN, 2.5PN (radiation reaction) and 3.5PN with the leading tail term (Blanchet's Living Review, 2014, revised 2024),
  and spinning holes the spin-orbit and spin-spin forces with precessing spins (Kidder 1995). A body that crosses a
  horizon gives the hole its conserved energy and angular momentum, so a body with negative energy makes the hole
  lighter (the Penrose process).
- **Mergers.** At twelve gravitational radii a pair is handed over to a model: Peters' chirp for the last dozen orbits,
  then the "backwards one-body" merger and ringdown of McWilliams (2019), ringing at the frequencies and damping times
  of Berti, Cardoso and Will (2006). The remnant's mass from Barausse, Morozova and Rezzolla (2012), its spin from
  Hofmann, Barausse and Rezzolla (2016), its kick from the fits of Gonzalez et al. (2007), Campanelli et al. (2007) and
  Lousto and Zlochower (2011, 2013) as assembled by Gerosa and Kesden (2016). The (3,3), (2,1) and (4,4) harmonics of
  an unequal pair: leading post-Newtonian amplitudes before the merger (Blanchet), fits of Kamaretsos, Hannam, Husa and
  Sathyaprakash (2012) in the ringdown.
- **Waves.** The strain from every massive body by the quadrupole formula (Einstein 1918; Peters and Mathews 1963),
  with the mass octupole and current quadrupole carrying the merger model's overtones. One wave history feeds the grid,
  the slice, the panel and the sound.
- **Tidal disruption.** Tidal radius, Lane-Emden polytropes, the Hills mass (Hills 1975; with spin, Mummery 2024), the
  fallback rate (Rees 1988; Phinney 1989), partial disruptions (Guillochon and Ramirez-Ruiz 2013). The gas is
  smoothed-particle hydrodynamics in fragment shaders (Price 2012): all-pairs sums for pressure and self-gravity, each
  particle on its own power-of-two time step, and the hole's pull as the exact geodesic acceleration with Newtonian
  fluid forces added (Tejeda, Gafton, Rosswog and Miller 2017). By default shock heat is radiated at once, the
  efficient-cooling limit of Bonnerot, Rossi, Lodato and Price (2016); the other choice keeps it. Near the hole the gas
  is lensed: splats move to their first image (Beloborodov 2002), and above the phone tier an emission grid round the
  hole is sampled along the bent rays, so the stream shows its second image.
- **Roche limits** for planets and moons, rigid or fluid (Chandrasekhar 1963, as restated by Sumida et al. 2020), with
  the debris's spread of energy from Stone, Sari and Loeb (2013).
- **The ship** carries its proper time and reads the tidal tensor: the Riemann tensor of Kerr projected on its own
  frame (Marck 1983).
- **The orbit explorer** uses the radial potential and orbital frequencies of Kerr geodesics (Fujita and Hikida 2009;
  Motta et al. 2014); the shape of space is Flamm's (1916) embedding.
- **Sound.** The chirp is the strain for the chosen observer, resampled in an AudioWorklet; a pitch shift multiplies
  the wave's phase, found by the energy separation method of Maragos, Kaiser and Quatieri (1993).

### What is approximate

- **Several holes.** No exact metric of two black holes is known. The picture sums the holes' Kerr-Schild terms,
  frozen at each frame: good when they are far apart, only a picture in the last orbits, and not a valid metric at all
  between close holes (below about 8 M apart for equal masses), where the frame falls back to the heavier hole.
- **The picture is a frozen scene.** Each frame sees the scene as it is now: light travel time is left out, so fast
  bodies are drawn slightly out of place. Single rays in single precision, not ray bundles. For the first few seconds
  after the page opens the photon ring gets fewer rays, until the full lens program has been built.
- **The disk** is thin, steady and opaque, dark inside the innermost orbit, with no light falling back on itself. The
  default colours map the peak temperature to a display temperature.
- **Motion.** Post-Newtonian forces are applied pair by pair, without the three-body cross terms, and fade out between
  12 and 8 M, where the series fails anyway. The tail term is its circular-orbit form for every orbit. Some spin terms
  are left out (next-to-leading spin-orbit, spin-squared, spins in the radiation reaction), so the size of the
  "hang-up" of spinning pairs is only rough. Kerr-Schild and harmonic coordinates differ by about M.
- **Mergers** are a model, not a solution of Einstein's equations. The remnant and kick come from fits to simulations;
  the bridge from hand-over to the model is this build's own; the path of the two holes after hand-over is
  illustrative; the last orbits run about a fifth too quick (GW150914 takes 0.16 s from 35 Hz to its peak, against the
  0.2 s observed). A head-on collision gets the inspiral's radiated energy, too much. A save during a merger restarts
  the model on reload.
- **Waves.** The quadrupole formula, to lowest order in the sources' speed; overtones only from the merger model on,
  and in the sound and the strain panel, not in the grid and slice; no memory. The light-travel delay to the observer
  is left out of the trace and the sound.
- **The gas.** Newtonian pressure and self-gravity on the exact pull of the hole. About 8,000 particles on a desktop GPU
  (16,384 at most at the ultra tier, 2,048 on a phone), shared between all the stars being eaten, so the ring is a few
  particles thick. Cooling is all or nothing: heat radiated at once (default) or kept, nothing between, and radiated
  light pushes on nothing. Per-particle time steps keep momentum and energy only approximately, and the ring forms
  somewhat later in gas time than with one global step (cause not found). The gas emits but does not absorb, and in a
  scene with several holes it is drawn as soft points round its particles, not traced through the bent light. The
  rest of the scene feels the gas as one body at its centre of mass.
- **Swarms** pull on nothing and feel at most four holes and twelve other bodies.
- **Sound.** A wave outside hearing is moved by powers of two; the factor is shown. Two polarisations are panned, not
  mixed as one detector records them.

## How it was checked

- **Unit tests** (`npm run check`: typecheck, lint, the GLSL rules, the plans' ownership, then the tests): 2,868 tests
  in 264 files, in about 15 s, in Node in double precision. A physics test asserts a published number and cites where it
  is from. Long runs (a thousand orbits, a century of the solar system, a whole inspiral) are in `npm run test:slow`.
- **Published values the tests reproduce**, among them:
  - the shadow's critical impact parameter, 5.196152423 M against sqrt(27); the innermost stable and photon orbits of
    Bardeen, Press and Teukolsky (6 and 3 M without spin; 1.9372 and 8.8590 M at spin 0.95, where they print 1.94 and
    8.86); the shadow's edges at spin 0.998 against Gralla and Lupsasca (2020);
  - the disk's efficiency, 5.72 percent without spin and 32.10 percent at 0.998, and its flux peak at 9.5509 M, as
    Thorne (1974) tabulates;
  - the Carter constant and the other constants of motion kept to about 1e-10 over a thousand turns of a geodesic;
  - the photon sub-rings shrinking by 24.63, 23.22 and 23.15 per order, against e^pi = 23.14 (Johnson et al. 2020);
  - Mercury's perihelion advance, 42.9805 arcseconds per century (42.98); S2's precession round Sagittarius A\*,
    12.2 arcminutes per orbit; the Hulse-Taylor pulsar's period decay, -2.4023e-12 against the predicted -2.40263e-12;
    the planets against JPL's DE441 ephemeris, Jupiter within 12 km;
  - IAS15 holding the energy of an orbit of eccentricity 0.9 to 3e-15 over a thousand periods;
  - Lane-Emden radii 3.65375 and 6.89685; the Hills mass of the Sun, 1.14e8 solar masses; the most bound debris
    returning after 40.95 days;
  - two equal holes without spin leaving a remnant spinning at 0.686 after radiating 4.8 percent of their mass;
    GW150914's remnant, 63.0 solar masses spinning at 0.683, inside the published intervals; its ringdown at 249.9 Hz;
    its peak power, 3.32e56 erg/s against the published 3.6 +- 0.4 e56; the largest kicks of the fits;
  - a disrupted Sun-like star, half of it bound (0.5015), the fallback falling as t^-1.56 against -5/3; a ring settling at
    2.0 times the closest approach, as Bonnerot et al. (2016) find; a lone star holding its equilibrium for 20 dynamical
    times with energy drifting by 4e-6.
- **The smoke test** (`npm run smoke`) drives the production build, served from `/ergosphere/` as GitHub Pages serves
  it, in GPU Chromium at a desktop size, then at a phone size with touch, then on the software renderer. Sixteen groups
  of checks: the GPU self-tests against the Float64 code; the shadow measured in the rendered picture against
  2 sqrt(27) M (10.3627 M, 0.29 percent small); the approaching side of the disk the brighter; energy kept while the
  planets move; the editor; a share link; the controls; the frame time; touch flying; a merger; the ship's clock
  (38.2 percent of the far clock's rate on a circular orbit at 2.37 M round a hole of spin 0.9, against Bardeen, Press
  and Teukolsky's 0.3826); a throw; a star torn apart; the tour; the missions; a 4K photo and a clip. And on every
  page, no error and no request outside the folder. Its last run recorded in the plans passed all 143 checks.
- **Six independent Codex reviews** read the code without changing it. The first found four serious and seven
  medium defects (a horizon capture that could give a hole an absurd mass, a ringdown lost from the wave history in a
  large step, a probe with mass pulling on planets, and others); ten were fixed and one, a save during a merger, is
  documented as an approximation ([docs/reviews/](docs/reviews/)). It also checked the post-Newtonian coefficients and
  all 24 ringdown coefficients against the papers and found them right. The other five read the fluid, the missions,
  the later features and the last changes before release; their findings were fixed in the plans' revisions.
- **Three visitor QA passes** in the browser by agents that had built none of the views, acting only through visible
  controls, at desktop and phone sizes, and an **accessibility audit** (keyboard focus, regions, reflow at 400 percent
  zoom, forced colours, announcements), in Chromium and partly in Firefox. What each changed is in the plans.
- **Performance** was measured per pass and per tier on one desktop GPU ([docs/performance.md](docs/performance.md)).

Not verified:

- **No real phone or tablet.** Touch and the phone tier were checked in Chromium's emulation on a desktop GPU
  ([docs/phone-qa.md](docs/phone-qa.md)). Whether Android GPUs give the float targets the gas and the swarms need is
  not known.
- **No Safari**, and Firefox only in parts of the accessibility audit. Playwright's WebKit on Windows has no Web Audio
  and could not stand in for Safari.
- **Nobody listened to the sound.** Its pitch, loudness and overtones were measured, not heard.
- **No screen reader** was used.
- The physics was checked against published numbers and against its own conservation laws, not against numerical
  relativity or other fluid codes run side by side.

## Run it locally

Node 24 (`>=24.14.1 <25`). A browser with WebGL2 and renderable float targets (`EXT_color_buffer_float`); without them
the picture still draws, but the gas and the swarms are unavailable. `?tier=phone` (or `laptop`, `desktop`, `ultra`)
forces a quality tier.

```bash
npm ci
npm run dev          # http://127.0.0.1:5260/
npm run check        # typecheck, lint, GLSL rules, plan ownership, unit tests
npm run test:slow    # long integrations, one file at a time
npm run build        # dist/
npm run smoke        # the production build in GPU Chromium, from a subfolder, desktop, phone and software renderer
node scripts/perf.mjs    # GPU time per pass, every scene at every tier (build into shots/perf/dist first; about 7 minutes)
```

[`AGENTS.md`](AGENTS.md) says how to work on it: the installed versions, the rules for several agents in one tree,
and the gotchas found along the way.

## Credits and licence

The code is under the repository's MIT licence. The star data are not: `public/data/stars.bin` and
`stars-faint.bin.gz` are adapted from the Hipparcos Catalogue (ESA 1997, ESA SP-1200), licensed under CC BY-NC 3.0
IGO. Credit: ESA. They may be shared and adapted with credit, not for commercial purposes. See
[`data-src/stars/SOURCE.md`](data-src/stars/SOURCE.md) and the repository's
[THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).

Every other value is a cited fact: black holes from their discovery and measurement papers, planets from JPL's
"Approximate Positions of the Planets" and the Horizons system, star types from Mamajek's table, each with its source
in [`data-src/SOURCES.md`](data-src/SOURCES.md) and in the catalog.

## How it was built

Claude Fable 5.2 designed it: [`architecture.md`](architecture.md), the frozen contracts and one plan per task in
[`plans/`](plans/), each owning its own paths. Many Claude agents then built the plans in parallel in one tree, under
an orchestrator that routed defects, recorded contract changes and committed; Codex reviewed the code. The account's
limit for Claude Fable was reached partway through, and Claude Opus agents carried on.

## Build cost

What the build took, from Claude Code's own records of the session: its usage meter, and the transcripts of the main
session and of every subagent, summed by [`tools/build-cost.mjs`](../tools/build-cost.mjs). The run started on
4 December 2026 at 12:45 Pacific. These figures stop on 5 December at 04:22 Pacific, when this section was written; the
release commit, the gate, the tag, the push and the check of the live site came after it and are not counted.

| | |
|---|---|
| Elapsed, wall clock | 15 h 36 min |
| Model time, summed over all agents (many ran in parallel) | 39 h 51 min |
| Models | Claude Fable 5.2 (`claude-fable-5-2`) for the design and most building subagents until the account's Fable limit was reached on 4 December at 16:03 Pacific; Claude Opus 5.5 (`claude-opus-5-5`) for the main session throughout and for every subagent after that |
| API responses | 11,837 (Opus 9,564, Fable 2,266, and 7 synthetic entries with no tokens) |
| Output tokens | 14,801,001 (Opus 8,937,776, Fable 5,863,225) |
| Input tokens: uncached / written to cache / read from cache | 24,414 / 46,323,236 / 3,532,149,405 |
| Cost at API prices, as metered by Claude Code | $1,443.97 |
| The account's weekly meter (all models) during the run | from 0% (the week had just reset) to 81% |
| Allowance given | 100% of the week |

How to read these:

- **The dollar figure is an estimate, not a bill.** The run was on a subscription; $1,443.97 is what Claude Code's
  meter says the same calls would cost at API prices.
- **Almost all input is cache reads.** Every API call re-reads its agent's conversation so far, so 11,837 calls read
  3.5 billion tokens from cache while writing 46 million new ones.
- **Not counted:** the six Codex reviews (Codex runs on its own account and meter), the build machine's own work (the
  GPU, the test and smoke runs, the browsers), and the GitHub Actions run that deploys the site.
- **Why it stopped at 81% and not nearer 90%.** After the third visitor QA pass, six reviews and a release-candidate
  regression pass came back without a blocker, what was left was either a core rewrite (lensing the gas round several
  holes, a separate energy model for head-on mergers) or a check no agent here can do (a real phone, Safari, listening
  to the sound). Changing the core hours before release risked more than it would add.

The same hours by commit time (Pacific): the design at 13:25, the contracts at 13:38, the physics, data and graphics
foundations by 14:37, the simulation worker at 15:11, the wave panel at 16:35, missions at 17:41, cooling debris into a
ring at 18:49, photo and clip export at 20:45, the tour's branches at 21:49, the orbit explorer at 22:58, then reviews,
QA passes and fixes through the night to the last fix at 04:21. 125 commits in all.

<details>
<summary>Per agent and model: 117 rows (an agent that also logged an empty synthetic entry, or ran on two models, has two)</summary>

| Agent | Model | API responses | Input (uncached) | Output | Cache writes | Cache reads | Span |
|---|---|---:|---:|---:|---:|---:|---:|
| Main session | `claude-opus-5-5` | 571 | 1,388 | 415,332 | 1,090,910 | 301,591,203 | 936 min |
| Subagent: Build T18 catalog and notes | `claude-fable-5-2` | 73 | 146 | 164,038 | 362,859 | 19,588,649 | 28 min |
| Subagent: Build T28 sound (Opus) | `claude-opus-5-5` | 192 | 388 | 312,947 | 531,981 | 68,417,775 | 71 min |
| Subagent: Extract facts: render/kerr plans | `claude-opus-5-5` | 21 | 44 | 26,335 | 180,106 | 3,074,843 | 4 min |
| Subagent: Build T23 gas rendering (Opus) | `claude-opus-5-5` | 231 | 472 | 242,919 | 672,522 | 104,217,432 | 90 min |
| Subagent: Research supermassive hole values | `claude-opus-5-5` | 8 | 16 | 9,130 | 177,643 | 845,218 | 2 min |
| Subagent: QA fixes: clutter, throw, gas (Opus) | `claude-opus-5-5` | 177 | 360 | 142,290 | 454,341 | 52,478,073 | 55 min |
| Subagent: Build T25 merger wave systems | `claude-fable-5-2` | 99 | 202 | 273,250 | 535,075 | 35,054,633 | 72 min |
| Subagent: Build T25 merger wave systems | `<synthetic>` | 1 | 0 | 0 | 0 | 0 | 72 min |
| Subagent: Build T22 GPU SPH fluid | `claude-fable-5-2` | 88 | 178 | 244,459 | 472,328 | 29,206,919 | 51 min |
| Subagent: Build T22 GPU SPH fluid | `<synthetic>` | 1 | 0 | 0 | 0 | 0 | 51 min |
| Subagent: Build T10 scenarios | `claude-fable-5-2` | 103 | 210 | 207,052 | 816,732 | 32,143,002 | 77 min |
| Subagent: Build T29 guided tour (Opus) | `claude-opus-5-5` | 161 | 328 | 167,939 | 484,222 | 52,291,573 | 49 min |
| Subagent: Review 6 sim and gas fixes (Opus) | `claude-opus-5-5` | 83 | 170 | 75,009 | 244,266 | 15,833,959 | 19 min |
| Subagent: Verify Kerr frequency formulas | `claude-opus-5-5` | 12 | 24 | 7,447 | 53,012 | 739,285 | 1 min |
| Subagent: Fix Codex render findings (Opus) | `claude-opus-5-5` | 60 | 122 | 46,938 | 204,477 | 10,206,992 | 11 min |
| Subagent: Gas cooling and fed disk (Opus) | `claude-opus-5-5` | 209 | 428 | 182,948 | 560,085 | 80,810,669 | 54 min |
| Subagent: Star tint and grid clutter (Opus) | `claude-opus-5-5` | 161 | 326 | 112,387 | 354,728 | 39,824,024 | 40 min |
| Subagent: Light-ray tracing tool (Opus) | `claude-opus-5-5` | 130 | 266 | 141,329 | 420,253 | 37,298,446 | 33 min |
| Subagent: Gas vanishing in AT2018hyz (Opus) | `claude-opus-5-5` | 72 | 156 | 58,319 | 273,871 | 14,842,396 | 24 min |
| Subagent: Catalog rev for new holes (Opus) | `claude-opus-5-5` | 45 | 92 | 23,035 | 124,000 | 5,051,104 | 8 min |
| Subagent: T02 Rev 2 lens map fixes (Opus) | `claude-opus-5-5` | 73 | 150 | 128,967 | 274,367 | 16,510,088 | 23 min |
| Subagent: Higher wave modes and GW190412 (Opus) | `claude-opus-5-5` | 116 | 238 | 180,595 | 470,059 | 40,135,478 | 31 min |
| Subagent: Build T09 sourced data | `claude-fable-5-2` | 81 | 166 | 161,819 | 792,016 | 22,938,490 | 51 min |
| Subagent: More known black holes (Opus) | `claude-opus-5-5` | 89 | 182 | 118,583 | 394,774 | 25,979,070 | 25 min |
| Subagent: T04 Rev 2: disk look (Opus) | `claude-opus-5-5` | 97 | 196 | 71,132 | 242,105 | 17,877,473 | 19 min |
| Subagent: Fix Codex review 3 fluid items (Opus) | `claude-opus-5-5` | 129 | 262 | 133,151 | 372,467 | 37,217,129 | 35 min |
| Subagent: Build T24 merger physics | `claude-fable-5-2` | 109 | 222 | 260,838 | 1,199,506 | 46,381,472 | 76 min |
| Subagent: Find orbital-distribution parameters | `claude-opus-5-5` | 12 | 24 | 7,307 | 127,285 | 1,329,186 | 2 min |
| Subagent: Photo mode and clip export (Opus) | `claude-opus-5-5` | 107 | 224 | 116,019 | 335,750 | 26,937,056 | 21 min |
| Subagent: More missions and daily challenge (Opus) | `claude-opus-5-5` | 113 | 230 | 140,162 | 364,555 | 30,168,922 | 31 min |
| Subagent: QA fixes: visibility and camera (Opus) | `claude-opus-5-5` | 150 | 304 | 150,591 | 436,542 | 44,985,290 | 35 min |
| Subagent: Fix Codex physics findings (Opus) | `claude-opus-5-5` | 122 | 256 | 112,206 | 326,293 | 27,368,757 | 23 min |
| Subagent: Release-candidate regression QA (Opus) | `claude-opus-5-5` | 94 | 192 | 55,268 | 262,617 | 17,060,924 | 29 min |
| Subagent: Finish T17 smoke test (Opus) | `claude-opus-5-5` | 129 | 272 | 92,805 | 293,229 | 26,808,775 | 37 min |
| Subagent: Build T07 dynamics integrator | `claude-fable-5-2` | 155 | 320 | 424,850 | 1,366,845 | 81,550,149 | 119 min |
| Subagent: Research X-ray binary and IMBH values | `claude-opus-5-5` | 6 | 12 | 8,855 | 175,719 | 554,768 | 1 min |
| Subagent: Belts and star clusters swarm (Opus) | `claude-opus-5-5` | 116 | 236 | 158,187 | 428,307 | 34,731,223 | 30 min |
| Subagent: Tour depth branches (Opus) | `claude-opus-5-5` | 124 | 262 | 106,484 | 806,425 | 37,246,192 | 37 min |
| Subagent: Fix accessibility audit findings (Opus) | `claude-opus-5-5` | 141 | 286 | 102,855 | 349,304 | 36,596,051 | 35 min |
| Subagent: Planets torn at Roche limit (Opus) | `claude-opus-5-5` | 146 | 300 | 142,957 | 355,498 | 37,447,854 | 46 min |
| Subagent: T25 Rev 2 merger fixes (Opus) | `claude-opus-5-5` | 70 | 144 | 53,759 | 206,203 | 11,673,782 | 16 min |
| Subagent: Design Ergosphere black-hole sandbox | `claude-fable-5-2` | 52 | 106 | 260,046 | 493,969 | 13,054,294 | 45 min |
| Subagent: Strain trace shows harmonics (Opus) | `claude-opus-5-5` | 64 | 130 | 64,442 | 192,529 | 10,435,529 | 14 min |
| Subagent: Final QA fixes batch (Opus) | `claude-opus-5-5` | 179 | 360 | 148,717 | 493,114 | 58,169,030 | 50 min |
| Subagent: Cut the first-load compile time (Opus) | `claude-opus-5-5` | 150 | 304 | 116,109 | 398,403 | 42,633,542 | 53 min |
| Subagent: Retune kicks for spin physics (Opus) | `claude-opus-5-5` | 161 | 328 | 154,083 | 404,680 | 45,505,271 | 35 min |
| Subagent: Finish T19 ship (Opus) | `claude-opus-5-5` | 107 | 218 | 48,175 | 215,143 | 18,099,658 | 17 min |
| Subagent: Embedding diagram layer (Opus) | `claude-opus-5-5` | 134 | 274 | 146,844 | 406,002 | 39,555,650 | 31 min |
| Subagent: Build T14 app shell | `claude-fable-5-2` | 119 | 242 | 178,370 | 457,834 | 38,165,466 | 51 min |
| Subagent: Build T14 app shell | `<synthetic>` | 1 | 0 | 0 | 0 | 0 | 51 min |
| Subagent: Build T20 throw tool | `claude-fable-5-2` | 113 | 228 | 267,380 | 561,989 | 43,759,777 | 50 min |
| Subagent: Small items: aim text, TDE camera (Opus) | `claude-opus-5-5` | 126 | 264 | 86,954 | 280,987 | 26,670,843 | 32 min |
| Subagent: Extract facts: UI/tour/missions plans | `claude-opus-5-5` | 40 | 82 | 21,264 | 204,824 | 7,417,392 | 3 min |
| Subagent: Crisp sky at reduced lens scale (Opus) | `claude-opus-5-5` | 130 | 266 | 150,835 | 388,163 | 37,796,178 | 44 min |
| Subagent: Startup freeze investigation (Opus) | `claude-opus-5-5` | 138 | 282 | 141,872 | 363,793 | 37,729,305 | 52 min |
| Subagent: Build T12 UI kit | `claude-fable-5-2` | 73 | 154 | 211,798 | 662,235 | 18,597,658 | 67 min |
| Subagent: Fix Codex review 4 items (Opus) | `claude-opus-5-5` | 76 | 154 | 62,071 | 192,788 | 11,879,270 | 14 min |
| Subagent: Last visual polish batch (Opus) | `claude-opus-5-5` | 142 | 286 | 96,324 | 352,390 | 34,808,806 | 32 min |
| Subagent: Build T04 lens pass | `claude-fable-5-2` | 165 | 336 | 429,167 | 1,295,892 | 91,523,711 | 94 min |
| Subagent: Build T27 wave panel (Opus) | `claude-opus-5-5` | 122 | 254 | 134,865 | 328,264 | 27,766,621 | 31 min |
| Subagent: Accessibility and Firefox audit (Opus) | `claude-opus-5-5` | 84 | 170 | 67,036 | 235,631 | 14,405,423 | 26 min |
| Subagent: Phone shell and adaptive warp (Opus) | `claude-opus-5-5` | 109 | 218 | 110,326 | 369,767 | 29,346,906 | 29 min |
| Subagent: Build T05 star sky | `claude-fable-5-2` | 96 | 194 | 165,001 | 351,377 | 23,388,247 | 30 min |
| Subagent: Sound overtone voice (Opus) | `claude-opus-5-5` | 61 | 124 | 94,115 | 250,999 | 12,160,073 | 18 min |
| Subagent: Other planetary systems content (Opus) | `claude-opus-5-5` | 119 | 242 | 146,930 | 500,644 | 41,769,573 | 29 min |
| Subagent: SPH block time steps (Opus) | `claude-opus-5-5` | 226 | 464 | 304,191 | 636,621 | 102,735,902 | 93 min |
| Subagent: Visitor QA pass (Opus) | `claude-opus-5-5` | 90 | 182 | 56,205 | 261,451 | 15,558,806 | 42 min |
| Subagent: T16 Rev 2 redshift (Opus) | `claude-opus-5-5` | 111 | 224 | 125,179 | 388,072 | 27,617,114 | 24 min |
| Subagent: Fix audio and tour review items (Opus) | `claude-opus-5-5` | 45 | 92 | 39,540 | 158,031 | 5,994,362 | 10 min |
| Subagent: Spin PN terms and precession (Opus) | `claude-opus-5-5` | 65 | 138 | 95,659 | 269,287 | 13,519,675 | 22 min |
| Subagent: Final visitor QA pass (Opus) | `claude-opus-5-5` | 100 | 202 | 64,610 | 296,175 | 18,671,552 | 38 min |
| Subagent: QA fixes: phone, waves, tour (Opus) | `claude-opus-5-5` | 175 | 356 | 124,282 | 434,512 | 51,476,465 | 48 min |
| Subagent: Build T21 tidal physics | `claude-fable-5-2` | 56 | 112 | 207,137 | 589,136 | 25,508,305 | 37 min |
| Subagent: Build T08 simulation worker | `claude-fable-5-2` | 100 | 210 | 249,635 | 1,322,917 | 33,625,618 | 89 min |
| Subagent: Build T26 wave visuals (Opus) | `claude-opus-5-5` | 103 | 216 | 123,168 | 315,957 | 23,221,094 | 26 min |
| Subagent: Exposure with a star in view (Opus) | `claude-opus-5-5` | 102 | 206 | 81,966 | 265,707 | 20,123,034 | 26 min |
| Subagent: Build T30 missions (Opus) | `claude-opus-5-5` | 107 | 214 | 177,296 | 427,778 | 32,489,186 | 36 min |
| Subagent: Build T31 phone and touch (Opus) | `claude-opus-5-5` | 108 | 226 | 99,167 | 295,796 | 24,817,848 | 22 min |
| Subagent: Research wave events and TDE values | `claude-opus-5-5` | 7 | 14 | 11,124 | 200,478 | 867,820 | 2 min |
| Subagent: Build T06 render pipeline | `claude-fable-5-2` | 116 | 236 | 316,697 | 1,145,968 | 45,630,458 | 116 min |
| Subagent: Build T06 render pipeline | `<synthetic>` | 1 | 0 | 0 | 0 | 0 | 116 min |
| Subagent: Build T02 Kerr physics | `claude-fable-5-2` | 85 | 170 | 283,676 | 531,383 | 32,669,298 | 48 min |
| Subagent: Capture release pictures and clip (Opus) | `claude-opus-5-5` | 138 | 284 | 64,932 | 272,083 | 27,273,589 | 37 min |
| Subagent: RC findings: header, share, glow (Opus) | `claude-opus-5-5` | 92 | 186 | 60,585 | 232,896 | 15,733,429 | 16 min |
| Subagent: Disk look and shader compile (Opus) | `claude-opus-5-5` | 213 | 430 | 188,939 | 550,851 | 76,912,907 | 63 min |
| Subagent: Build T01 gfx kit | `claude-fable-5-2` | 64 | 130 | 169,656 | 379,325 | 14,204,051 | 28 min |
| Subagent: Merger picture fixes (Opus) | `claude-opus-5-5` | 189 | 382 | 172,913 | 501,115 | 68,535,962 | 66 min |
| Subagent: Build T16 bodies and overlays | `claude-fable-5-2` | 104 | 210 | 264,440 | 1,161,802 | 36,909,316 | 95 min |
| Subagent: Build T16 bodies and overlays | `<synthetic>` | 1 | 0 | 0 | 0 | 0 | 95 min |
| Subagent: QA2 small fixes batch (Opus) | `claude-opus-5-5` | 139 | 282 | 116,371 | 378,551 | 38,528,512 | 34 min |
| Subagent: Loading and code splitting (Opus) | `claude-opus-5-5` | 104 | 210 | 101,134 | 262,452 | 20,545,595 | 32 min |
| Subagent: Fix wobble goal cadence (finding 6) | `claude-opus-5-5` | 53 | 110 | 48,728 | 137,451 | 6,232,261 | 9 min |
| Subagent: Finish T14 Rev 2 shell (Opus) | `claude-opus-5-5` | 102 | 210 | 55,471 | 213,586 | 16,535,220 | 19 min |
| Subagent: Fix Roche eligibility (finding 5) | `claude-opus-5-5` | 12 | 28 | 8,266 | 66,235 | 875,387 | 2 min |
| Subagent: Lensed gas volume (Opus) | `claude-opus-5-5` | 147 | 296 | 177,940 | 479,458 | 49,126,352 | 57 min |
| Subagent: Gas visibility and swarm prepare (Opus) | `claude-opus-5-5` | 199 | 406 | 160,042 | 503,846 | 71,220,308 | 59 min |
| Subagent: Final review fixes batch (Opus) | `claude-opus-5-5` | 39 | 80 | 37,091 | 175,123 | 5,644,720 | 8 min |
| Subagent: Finish T22 GPU fluid (Opus) | `claude-opus-5-5` | 230 | 474 | 155,407 | 458,707 | 71,746,597 | 69 min |
| Subagent: Build T11 camera rigs | `claude-fable-5-2` | 68 | 136 | 229,243 | 535,036 | 19,531,882 | 43 min |
| Subagent: Draft the Ergosphere README (Opus) | `claude-opus-5-5` | 55 | 128 | 37,367 | 244,139 | 9,638,645 | 8 min |
| Subagent: Extract facts: dynamics/data plans | `claude-opus-5-5` | 22 | 46 | 23,273 | 158,408 | 3,101,459 | 3 min |
| Subagent: Build T17 smoke and capture | `claude-fable-5-2` | 36 | 74 | 52,066 | 194,733 | 5,637,368 | 10 min |
| Subagent: Build T17 smoke and capture | `<synthetic>` | 1 | 0 | 0 | 0 | 0 | 10 min |
| Subagent: Performance measurement script (Opus) | `claude-opus-5-5` | 96 | 202 | 91,548 | 726,924 | 17,187,101 | 40 min |
| Subagent: Fix Codex review 3 misc items (Opus) | `claude-opus-5-5` | 71 | 146 | 47,124 | 198,610 | 11,426,338 | 9 min |
| Subagent: Build T15 editor panel | `claude-fable-5-2` | 103 | 210 | 243,211 | 952,879 | 35,592,454 | 91 min |
| Subagent: Extract facts: fluid/merger/sound plans | `claude-opus-5-5` | 7 | 16 | 17,056 | 126,879 | 658,693 | 2 min |
| Subagent: Effective potential panel (Opus) | `claude-opus-5-5` | 105 | 216 | 167,100 | 372,588 | 29,171,879 | 32 min |
| Subagent: Second visitor QA pass (Opus) | `claude-opus-5-5` | 71 | 144 | 52,135 | 239,600 | 11,930,415 | 35 min |
| Subagent: Build T03 disk and colour | `claude-fable-5-2` | 82 | 164 | 169,948 | 393,017 | 24,033,154 | 29 min |
| Subagent: Build T13 state store | `claude-fable-5-2` | 47 | 98 | 154,060 | 553,380 | 10,295,641 | 139 min |
| Subagent: Polish batch: load leaks and gaps (Opus) | `claude-opus-5-5` | 121 | 246 | 80,137 | 296,448 | 25,471,602 | 24 min |
| Subagent: Integration and shell polish (Opus) | `claude-opus-5-5` | 196 | 402 | 125,414 | 433,623 | 54,435,423 | 32 min |
| Subagent: Build T19 gravity ship | `claude-fable-5-2` | 79 | 162 | 275,388 | 527,872 | 28,745,305 | 52 min |
| Subagent: Build T19 gravity ship | `<synthetic>` | 1 | 0 | 0 | 0 | 0 | 52 min |
| Subagent: Fix clip recorder leak (finding 7) | `claude-opus-5-5` | 15 | 34 | 11,267 | 61,656 | 1,088,756 | 2 min |

</details>
