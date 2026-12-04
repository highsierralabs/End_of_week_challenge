# Working on Night Clerk

Read architecture.md, your plan and the foundation contract before editing. Each plan owns the listed paths inside this folder plus its own plan file. Only the release owner edits the repository ledger, manifest, notices or generated gallery and runs writing git operations. The release owner also maintains this file and architecture.md.

## Environment

Observed at design time with `node --version` and `npm --version`: Node 24.14.1 and npm 11.11.0. The repository release tools run from the repository root. Record project commands here after exercising them.

## Conventions

The browser runs local JavaScript modules without a server API. All times are fictional station-local times. Keep answers hidden until all five calls are signed. Every suggested call needs sufficient visible evidence, and every measurement may be requested. A textual way to inspect traces is required. The application must remain playable with blocked storage and reduced motion.

## Plan files

Each task records status, owned paths, dependencies, acceptance checks, progress and decisions. Finish the foundation first. Build-out starts with a plan and concludes with evidence and a releasable local commit.

## Gotchas

- Observed in the repository: the shared gate only runs challenge-level scripts for manifest entries. Run this build's own checks independently before its entry is added.
- Assumed until tested: a visitor may return with an unfinished shift or use a browser that refuses persistent storage.

## Verified foundation commands

Run `npm install --prefer-offline --no-audit --no-fund` in this folder to install the pinned build tools. `npm run check` checks JavaScript types, lint and Node tests. `npm run build` copies local source into dist. The installed development versions are TypeScript 6.0.3, ESLint 10.16.0, Playwright 1.64.1 and axe-core 4.14.1.

## Module contract

- src/types.d.ts defines Slip, Reading, Channel and Shift. Channel samples are normalized 0 through 1. All traces cover the same duration starting at zero.
- cases.js exports makeNight(seed), returning five Slips in clock order. core.js exports ORDERS, blankShift, newSeed, nightCode, randomSource, readShift, writeShift and validShift.
- recorder.js exports mountRecorder(container, slip). It builds and manages the trace view inside the supplied element. Import recorder.css from the document.
- station.js exports mountStation(container, {dawn, time, seed}). It builds a decorative responsive station view with an accessible description. The desk supplies the only game title, location name and clock header. Import station.css from the document.
- Keep every new build dependency inside NightClerk. Do not read or ship files from a sibling project as assets.

Run `npm run smoke` after the production build. It launches Playwright Chromium against a local server at the Pages path, plays through a desktop and a mobile shift and exits after closing the browser and server.
- Observed: CSS text transforms affect Chromium's innerText. Use textContent for stored reading-count checks.
