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
- Observed — private 320, 360 and 390 CSS-pixel layouts were exercised with emulated touch in desktop browser engines. Physical handset performance is unmeasured.
- Observed — a straightedge on the ordinary wheel cannot reproduce a geocentric sight. The optional sighting rule uses one projected AU scale, and the star leaf also includes light travel time and aberration.
- Observed — WebKit can give a valid ISO date input with a non-finite numeric value. Read the validated ISO string as UTC. A range input and a date input have different behavior.
- Observed — closing a nested dialog after a pointer click can leave focus on its parent in WebKit. Restore the visible opener and keep focused controls below a sticky header.
- Observed — the persistent offline copy is scoped to the atlas. Do not install a worker automatically or delete other paths’ caches.

## Working on the finished edition

The pinned stack includes three.js 0.187.0 for the optional relief and axe-core 4.14.1 for browser checks. Runtime fonts and art are self-hosted. External catalogue tables remain attributed and have their own licence terms. `npm run format:check` verifies authored TypeScript, JavaScript and CSS under `src`. Keep raw fixtures and generated payloads outside broad formatting changes.

Run `node tools/field-checks.mjs --help` for the reading, science, print and offline browser groups. The single-module proofs can also be run directly. Each uses a production copy and a loopback port. Some publish captures in the ignored cache. The complete set requires Playwright browser binaries, standard-library Python, FFmpeg and the print utilities named in the print proofs. The project smoke itself is much smaller.

`node tools/loading-proof.mjs` measures the uncompressed opening and reproducible gzip estimates. `node tools/tables-proof.mjs` compares every member of the downloadable reference archive with the tracked source bytes. `node tools/portfolio.mjs` uses a private production copy and FFmpeg to capture the gallery. Do not copy images or modules from another challenge.

`node tools/reopen-proof.mjs --all` exercises immediate re-entry to seven sheets. `node tools/display-proof.mjs` covers simulated system colours. `node tools/paper-edition.mjs` regenerates both four-sheet PDFs using Chromium, Poppler and Python with pypdf. `node tools/publication-proof.mjs --deep` checks the assembled gallery, files, hashes and offline reopening. Supply `--url=<gallery URL>` to repeat the same read-only visit on a published deployment.
