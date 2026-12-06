# Muon Hunt: how to work on this build

Read `architecture.md` first (what it is and why), then your plan in `plans/`, then the contracts
in `src/contracts/` that your plan names. This file is the rules.

## Versions installed (observed 2026-12-05)

Node 24.14.1; typescript 6.0.3; vite 8.3.5; vitest 5.1.0; eslint 10.16.0; typescript-eslint
8.74.0; playwright 1.64.1 (Chromium builds already in `%LOCALAPPDATA%\ms-playwright`);
three 0.187.0 with @types/three 0.187.0; preact 11.2.0; @preact/signals 2.11.4;
@types/node 24.19.2. Versions are pinned exactly; do not add or change a dependency (ask the
orchestrator).

## Commands (run from `MuonHunt/`)

```
npm run dev               # Vite on http://127.0.0.1:5270 ; MUONHUNT_PORT changes the port
npm run check             # typecheck + lint + plans:check + vitest: what CI and the gate run
npm run check:task -- T01 # the same, reported for plan T01's own paths only: use this
npm run plans:check       # every plan parses; no path owned by two plans
npm run build             # production site in dist/ (index, validation, sky pages)
npm run smoke             # the built site in GPU Chromium (plan T09; not there until T09 is done)
npx vitest run tests/geometry
```

## Plans

One file per task in `plans/`, with `id`, `status`, `owns` (the paths only that task writes),
`depends`, then Goal, Approach, Done when, Progress, Decision log. Keep your plan's Progress and
Decision log up to date and set `status: done` only when its "Done when" holds. No path belongs to
two plans.

## Rules the build depends on

- **Write only inside your plan's `owns` paths** (plus your own plan file). A defect or a missing
  thing elsewhere is reported in your final message, not fixed.
- **Never run a git command that writes** (add, commit, stash, reset, restore, checkout, clean).
  Only the orchestrator commits.
- `src/contracts/**` is frozen. If a contract is wrong or short, say so; do not edit it. Work
  around it within your own paths if you can.
- Import shared types and constants from `src/contracts` (relative path).
- Pure layers (`physics`, `geometry`, `analysis`, `sites`, `data`): no DOM, no `Math.random`, no
  clocks; randomness comes from a seeded generator passed in or created from a seed.
- Radiograph layout, detector axes and units are defined in `src/contracts/detector.ts` and
  `analysis.ts`. Metres, g/cm^3, g/cm^2, GeV, hPa, days.
- Everything committed here is public: no machine paths, host names, addresses, serials or
  credentials, in code, tests, comments or docs.
- No runtime downloads, no CDN, no web fonts, no assets from elsewhere. The site must work from a
  subfolder (`base: './'`).
- Claims in code comments, UI text and pages are literal and supported: what is simplified or not
  modelled is said. Physics constants carry their source.
- Words a visitor reads: plain, short, concrete. American spelling.
- Leave other folders of the repository alone.
- **Stop any server or test process you start** before you finish, and check none is left.
- Do not use the clipboard or open dialogs. Use headless Playwright for browser checks; put
  screenshots and scratch scripts in `shots/` (ignored by git), not in `src/` or `tests/`.

## Machine notes (observed)

- Windows 10; the Bash tool halves backslashes in heredocs and `node -e` strings: write scripts to
  files with the Write tool instead.
- GPU: RTX 4070 SUPER. Headless Chromium uses it with
  `--use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist` (assumed from the other builds; check
  the renderer string).
- Git converts nothing here (`.gitattributes` pins LF at the repository root).

## Gotchas

(Add what you learn; mark each observed or assumed.)

- observed: `tsc` runs over the whole project, so another task's unfinished file can show errors.
  `check:task` reports only your paths.
- observed: ESLint restricts imports between layers (eslint.config.js); a rule that blocks you is
  a design question for the orchestrator, not a reason to disable it.
