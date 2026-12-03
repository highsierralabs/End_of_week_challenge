# Disco Salvage

Fly a magnetic salvage ship through a neon asteroid belt. Shoot open a mirror ball, turn toward the glittering cores and let them snap into a train behind you. The pink dance floor keeps moving while you line up your delivery.

[![A salvage ship collects a train of green cores, banks a delivery and breaks panels off the laser-firing Mirror Moon](docs/screenshots/disco-salvage.gif)](https://highsierralabs.github.io/End_of_week_challenge/disco-salvage/)

**[Play Disco Salvage](https://highsierralabs.github.io/End_of_week_challenge/disco-salvage/)**

## Fly

| Action | Keyboard |
|---|---|
| Launch or continue | Enter |
| Rotate | Left and right arrows or A and D |
| Thrust | Up arrow or W |
| Fire continuously | Hold Space |
| Pause or resume | P or Escape |

Touch controls support thrust and fire together. Release thrust to coast and cross a screen edge to wrap around. The flight manual pauses a run while it is open. The sound switch and high score persist in local browser storage when available.

## Three sectors

| Sector | Flight objective | Music |
|---|---|---|
| Prism Belt | Deliver six cores across at least three hauls. Break larger asteroids into fragments to expose their cargo. | 106 BPM |
| Velvet Rift | Deliver nine cores across at least three hauls. A violet current pulls loose cargo sideways through a denser field. | 114 BPM |
| Mirror Moon | Destroy eight rotating armor panels with three hits apiece. A dashed line marks the path of the next beam. | 122 BPM, full mix |

Each cargo sector starts with a bass line. The first delivery adds drums, the second a chord progression and the third a lead synth. Music and effects are generated in Web Audio. A ship can score with its nose or its tail by bringing any part of the train to the floor.

One core pays 100 points. A train of `n` pays `100n + 25n(n − 1)`, so three cores in one haul are worth 450. Rocks can cut the train at the point of contact. Swing around and the loose tail can be collected again. You get three hulls for the whole trip.

## Implementation

The game advances in fixed steps of 1/60 second. The ship, projectiles and magnetic links share the same wrapping field. Cargo follows its immediate predecessor with a damped spring. The finale resolves each shot against the angle of impact in the moon’s rotating frame.

Canvas draws the reflected tile colors, magenta crystal facets, aurora filaments and distant planets. Small mirror-ball sprites are cached by radius and rotation phase. The art, music and levels were made for this game. The published game downloads static HTML, CSS and JavaScript and uses no runtime libraries.

## Run and verify

From this folder, with Node 24 installed:

```sh
npm ci
npm run check
npm run build
npx playwright install chromium
npm run smoke
```

Serve `dist/` with a static web server to play locally. For example, run `python -m http.server 8000 --directory dist` and open port 8000 in a browser.

Six model tests cover steering and wrapping, asteroid fracture, magnetic links and severing, music progression and payout, beam warnings and hull damage, and the victory and loss conditions.

The Chromium smoke test serves the production files under `/End_of_week_challenge/disco-salvage/`. It checks pickup through keyboard input, pause and resume, opening and closing the manual, audio output above silence, preference persistence and simultaneous emulated touch inputs. A second flight fixes the starting seed and clock, follows all three sectors through keyboard events and finishes with 10,800 points. Running `node scripts/smoke.mjs --capture` also captures the title, playfield, phone layout and frames from that flight in `shots/`.

The phone check used Chromium touch emulation. Physical phones and speaker playback were outside the test setup.

## Build cost

Codex recorded this run from 3 December 2026 at 18:34:41 UTC through the 18:58:24 UTC cutoff. The release commit, repository gate, tag, push, Pages deployment and live verification followed the cutoff.

| Measure | Recorded value |
|---|---|
| Start | 3 December 2026, 10:34:41 Pacific |
| Elapsed wall clock to cutoff | 24 minutes, rounded |
| Main model | GPT-6.2-Astra (`gpt-6.2-astra`), high reasoning effort |
| API responses | 53 |
| Output tokens, including reasoning | 34,168, of which 4,561 were reasoning |
| Input tokens, uncached / cached | 60,096 / 3,967,360 |
| Dollar cost | Not metered |
| Account weekly meter (prolite plan) | 1% at the start and 1% at the last reading before cutoff |
| Allowance selected | Remaining weekly allowance as needed |
| Reset | 10 December 2026, 06:31:14 Pacific |

| Agent | Model | Responses | Uncached input | Cached input | Output | First to last response |
|---|---|---:|---:|---:|---:|---|
| Main session, game design through release preparation | `gpt-6.2-astra` | 53 | 60,096 | 3,967,360 | 34,168 | 24 min |

### How to read these figures

- The weekly meter reports whole percentage points. A run can consume tokens while the displayed percentage stays the same. The account-wide change is an upper bound on the run's share when other sessions are active, subject to that rounding.
- The accounting tool includes approval-reviewer tokens whenever a reviewer participates. The records through this cutoff contained one main thread and no reviewer or subagent responses.
- Output includes reasoning tokens. The input columns count uncached and cached tokens separately.
- These figures exclude post-cutoff responses, machine work such as browser runs, rendering, builds and encoding, and the Pages deploy. Codex does not report model time or a metered dollar cost. No external model or media-generation service contributed assets.
