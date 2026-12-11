# Murmuration

A flock of thousands of starlings over a reed bed at dusk. Fly a falcon through it with the mouse or a finger and
watch the flock split around it, wheel, and close up again. Leave it alone for a few seconds and the falcon hunts by
itself.

**Live:** https://highsierralabs.github.io/End_of_week_challenge/murmuration/

![CLIP_PLACEHOLDER](docs/screenshots/flock.gif)

## What you can do

- **Fly the falcon.** It chases the pointer (or your finger on a phone). Birds inside its fear radius flee away from
  it and away from its line of flight, and the alarm spreads from bird to bird faster than the falcon flies: you can
  see it as a dark band crossing the flock ahead of the falcon.
- **Change the rules.** Separation, Alignment, Cohesion and Fear radius are the rules every bird follows. Turn
  cohesion down and the flock frays into ribbons; turn alignment down and it boils; widen the fear radius and the
  flock tears in two at every pass.
- **Change the flock.** The Birds slider runs from 500 to 8000. Reset flock scatters a new one. Pause holds the frame.

## What it is, and what it is not

It is a flocking model, not a model of how real starlings fly. Each bird follows the three classic rules from Craig
Reynolds' boids (1987): keep apart, match heading, stay together. It looks only at its seven nearest neighbours rather
than at everyone within a fixed distance, an idea taken from field measurements of real starling flocks (Ballerini and
colleagues, 2008). Both references are cited from memory and were not checked against the sources during the run.
A slowly drifting roost point makes the flock wheel when nothing disturbs it.

## How it is built

TypeScript, Vite and raw WebGL2, with no runtime dependencies, no images and no fonts: everything on screen is drawn by
two shader programs. The sky (gradient, sun glow, cloud bands, hills and swaying reeds) is one full-screen triangle. The
birds are one instanced draw, each silhouette drawn analytically in the fragment shader with wings that follow its
wing-beat phase. The simulation runs on the CPU in typed arrays with a spatial hash grid, in fixed 1/60 s steps, and is
pure and seeded so it is unit-tested in Node. If frames get slow, the page lowers the pixel ratio and then the bird
count by itself.

See [architecture.md](architecture.md) for the design, [AGENTS.md](AGENTS.md) for how to work on it and
[plans/](plans/) for the task plans it was built from.

```bash
npm ci
npm run dev       # local dev server
npm run check     # typecheck, lint, unit tests (no GPU needed)
npm run build     # static site in dist/
npm run smoke     # the built site, served from /murmuration/, in headless Chromium on the GPU
```

VERIFIED_PLACEHOLDER

## How it was made

This was the shortest run of the series: it started at 06:35 Pacific on Friday 11 December 2026 with the weekly meter at
94% and 1 h 24 min left before the reset. Claude Opus 5.5 orchestrated. A Claude Fable 5.2 subagent wrote the design,
and three Fable builders worked in parallel on the simulation, the scene and the smoke test.

INCIDENTS_PLACEHOLDER

BUILD_COST_PLACEHOLDER
