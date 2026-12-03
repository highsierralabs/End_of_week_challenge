# Junction

**Set four traffic lights. Run a fictional city for three minutes. Find a timing plan that lets cars, buses, cyclists and people move together.**

![The four-signal grid during a run, with vehicles accumulating at crossings while the east-west, north-south and all-walk phases take turns](docs/screenshots/junction.gif)

Live: **https://highsierralabs.github.io/End_of_week_challenge/junction/**

Junction is a small strategy game about competing claims on street time. Every challenge generates a repeatable stream of travelers. Change the east-west, north-south and all-walk durations, and shift the start time at any of four intersections. Then watch queues form and clear. The final score combines weighted vehicle delay, pedestrian waiting, travelers still in the grid and a penalty if the walk phase is too short to clear the crossing.

## Play

1. Choose one of five challenges: a commute, a school crossing, a market, a stadium surge or a mixed night pulse.
2. Set the three phase lengths. The two vehicle greens are separated by fixed three-second amber intervals.
3. Select an intersection on the map or with the four numbered buttons. Shift its start offset by two seconds at a time. Coordinating neighboring lights can make a green wave.
4. Run the city. Switch between 3×, 8× and 20× playback, or pause. Read the score and queue history at the end. Reset, change a setting and try the same demand again.

**Try a plan** loads one target-clearing timing plan for the current challenge. It is a way to see what a working answer looks like; it is not the only answer. Personal best scores are saved in the browser.

![The desktop game with the grid, timing controls and score readout](docs/screenshots/desktop.png)

## How the model works

The map has four controlled junctions and eight straight lanes. Arrivals are sampled once from a seeded sequence for each challenge, with different demand on the four corridors and fixed proportions of cars, buses and bicycles. A run uses the same arrivals for every timing plan. Vehicles advance along a lane, keep spacing behind the vehicle in front and wait at each junction for the protected green. Buses are weighted fourfold and bicycles twofold in the delay term. Pedestrians wait for an all-walk phase with at least 13 seconds left to cross. A short walk phase never starts a crossing.

The score is a **game score** on a 0–100 scale. It is calculated as `100 − 0.45 × weighted vehicle delay − 0.4 × pedestrian wait − 0.14 × remaining vehicles − short-walk penalty`, rounded and clamped. The short-walk penalty is four points per second below the modeled 13-second crossing time. The model has no turns, lane changes, collisions, real street geometry, measured traffic demand, actual signal hardware or empirical injury model. No score here estimates real-world safety or suggests a deployable signal plan.

The page uses Canvas 2D and native HTML controls. It has no runtime dependencies or external requests. The art, scenarios, code and recorded media were made for this challenge.

## Run and verify locally

Serve the `site/` directory from a subfolder using any static server. For example, from `Junction/`:

```sh
python -m http.server 8000
```

Then open `http://localhost:8000/site/`. Run the model checks with `node --test tests/sim.test.mjs`.

In Chromium, the production files were served under `/junction/` and checked at 1440 × 900 and 390 × 844. Both layouts loaded with no page errors, failed requests or horizontal overflow. The school-crossing scenario loaded a sample plan, finished a run, scored 76 and reported its target cleared at both sizes. Live playback reached the three-minute mark. The five model tests checked phase boundaries, repeatability, short-walk scoring, reachable targets and step limits. The screenshots and GIF were captured from that browser run.

Not verified: Safari, Firefox, a physical phone, screen-reader use, or whether these simplified traffic dynamics resemble a particular real city. The map can be selected through numbered buttons, but the canvas animation itself has only a text label.

MIT licence: see [LICENSE](../LICENSE). Third-party notices: [THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).

## Build cost

The run started on 3 December 2026 at 06:42:08 Pacific. This section was cut off at 07:45:58 Pacific, after 1 h 03 min 50 s of wall time. At that cutoff the game, model checks, desktop and phone browser checks, media, documentation, manifest and generated gallery were complete. The release commit, full gate, tag, push, Pages deployment and live-site check remained.

| Measure | Recorded value |
|---|---|
| Codex seven-day account meter at start | 0% used |
| Codex seven-day account meter at cutoff | 0% used |
| Allowance for this run | Up to 50% of the weekly window |
| Weekly reset | 10 December 2026, 06:31 Pacific |
| Model names | Not available in the Codex usage record |
| Response and token counts | Not metered |
| Dollar cost | Not available |

The weekly meter covers the whole account, including other sessions; its unchanged displayed percentage does not establish that this run used no tokens. Machine work, browser tests and deployment are outside model usage. No per-agent accounting is available.
