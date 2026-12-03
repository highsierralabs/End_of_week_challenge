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

What the build took, from Codex's own records of the session: the token usage and the weekly meter it logs with each
API response, summed by [`tools/build-cost-codex.mjs`](../tools/build-cost-codex.mjs). The run started on 3 December
2026 at 06:41 Pacific. The figures run to the session's last response at 07:59, four minutes after the release was
tagged and pushed at 07:55, so the release steps are in them. They were added after the release: the first version of
this section, written at 07:46, had only the meter, because the skill did not yet point to these records.

| | |
|---|---|
| Elapsed, wall clock | 1 h 18 min |
| Model time | not recorded by Codex |
| Models | GPT-6-Sol (`gpt-6-sol`, reasoning effort high, then xhigh) for the main session; Codex's approval reviewer (`codex-auto-review`, effort low) for the commands it was asked to approve |
| API responses | 166 |
| Output tokens (of them reasoning) | 51,166 (12,869) |
| Input tokens: uncached / cached | 225,777 / 15,562,752 |
| Cost | not metered: Codex does not meter one |
| The account's Codex weekly meter (plan `prolite`) during the run | from 0% to 1% |
| Allowance for this run | up to 50% of the week |
| Weekly reset | 10 December 2026, 06:31 Pacific |

| Agent | Model | API responses | Input, uncached | Input, cached | Output (of it reasoning) | First to last response |
|---|---|---:|---:|---:|---:|---:|
| Main session (design, the game, checks, captures, documentation, release) | `gpt-6-sol` | 112 | 101,675 | 12,045,184 | 46,789 (11,652) | 78 min |
| Approval reviewer | `codex-auto-review` | 54 | 124,102 | 3,517,568 | 4,377 (1,217) | 29 min |

How to read these:

- **The meter moves in whole points.** Codex records the weekly meter as a whole percentage, so this run's use is
  bounded, not measured: the meter read 0% at the start and at the 07:46 cutoff, and 1% at the last response. The token
  counts are the precise measure.
- **The meter is the account's.** It counts every Codex session on the account, so it is an upper bound if others ran.
- **The approval reviewer is counted.** It is a separate model that Codex ran to approve commands during the run, so its
  tokens are part of what the run used.
- **Output tokens include the reasoning tokens.** The figure in brackets is the part of them that was reasoning.
- **Not counted:** the machine's own work (the browser checks, the gate's builds), the Pages deploy, and model time,
  which Codex's records do not give.
