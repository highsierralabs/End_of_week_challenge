# Working on The Observer’s Atlas

Read architecture.md and the relevant plans first. This folder is an independent browser build in End of week challenge. Follow ../docs/GOVERNANCE.md and ../docs/CHALLENGES.md. Keep source, assets, checks, captures and working notes here. Only the lead handles the shared ledger, notices, manifest, generated gallery, incidents and Git writes. Never borrow modules or data from sibling projects.

## Environment checked at design

From the repository root, `node --version` returned v24.14.1, `npm --version` returned 11.11.0, and `git --version` returned 2.56.0.windows.2. `git status --short --branch` checks for unrelated work. Record project commands below once exercised. Package versions belong in the lockfile.

From this folder, `npm install --no-audit --no-fund` installed the foundation. `npm list --depth=0` confirmed Astronomy Engine 2.1.19, three Fontsource packages at 5.3.1, Playwright 1.64.1, TypeScript 6.0.3 and Vite 8.4.1. `npm run check` runs the typecheck and Node test runner.

## Plans

Each plans/ file names an owner by path, prerequisites, acceptance checks, progress and decisions. Finish 00 before parallel implementation. Add a plan before extending the instrument. Keep ownership unique and record changes to a shared contract in 00. Update progress when a check actually passes. Use separate ignored copies of built assets and separate ports for simultaneous browser work. Stop all servers, browsers and test processes before reporting. Send any run incident to the lead promptly.

`npm run build` generates dist with relative URLs. `npm run smoke -- --pictures` opens a private production copy under the Pages prefix, exercises the instrument and writes screenshots to ignored shots/. `node tools/photograph.mjs` generates the cover and 72-frame gallery animation.

`node tools/tabletop-proof.mjs` checks eight rim arcs and narrow-screen playback. `node tools/verify-index.mjs` reproduces the staged build alone in an ignored private folder, installs its pinned packages, and runs check, build and smoke before deleting the copy. This keeps each committed edition independently releasable while other plans are still being written.

## Gotchas

- Observed — the root gate iterates the manifest, so an unregistered folder needs its own checks.
- Observed — Pages installs with npm ci under Node 24.14.1 and deploys below a path prefix.
- Assumed — paper layers should stay responsive on a phone if expensive art and chart paths are cached. Verify before relying on it.
- Assumed — the orbit radii can be compressed without obscuring the message if we state how to read the two views. Never compute a sky angle from a drawing.
