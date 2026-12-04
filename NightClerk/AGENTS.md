# Working on Night Clerk

Read architecture.md, your plan and the foundation contract before editing. Each plan owns the listed paths inside this folder plus its own plan file. Only the release owner edits the repository ledger, manifest, notices or generated gallery and runs writing git operations. The release owner also maintains this file and architecture.md.

## Environment

Observed at design time with `node --version` and `npm --version`: Node 24.14.1 and npm 11.11.0. The repository release tools run from the repository root. Use the pinned project dependencies for this challenge.

## Conventions

The browser runs local JavaScript modules without a server API. All times are fictional station-local times. Keep answers hidden until all five calls are signed. Every suggested call needs sufficient visible evidence, and every measurement may be requested. A textual way to inspect traces is required. The application must remain playable with blocked storage and reduced motion.

## Plan files

Each task records status, owned paths, dependencies, acceptance checks, progress and decisions. Finish the foundation first. Build-out starts with a plan and concludes with evidence and a releasable local commit.

## Gotchas

- Observed in the repository: the shared gate only runs challenge-level scripts for manifest entries. Run this build's own checks independently before its entry is added.
- Observed in Chromium, Firefox and WebKit: an installed station can reopen after the original browser process exits and the HTTP server stops serving files. Installation is opt-in and requires a service worker on a supported secure origin.
- Observed in forced-color browser emulation: system foreground ink can lose contrast on an authored dark plot. Exercise both colors together, then compare rendered pixels and the keyboard-accessible numerical evidence.
- Observed under blocked persistent storage: a tab can continue through dawn. Downloads and duty links have different contents. Preserve the distinction between a seed-only link, a signed five-call receipt, a shift transfer with notes, and a standalone dawn handover.

## Verified foundation commands

Run `npm install --prefer-offline --no-audit --no-fund` in this folder to install the pinned build tools. `npm run check` checks JavaScript types, lint and Node tests. `npm run build` assembles dist, bundles JS and CSS with esbuild 0.28.2 and fingerprints the offline files. The installed development versions are TypeScript 6.0.3, ESLint 10.16.0, Playwright 1.64.1 and axe-core 4.14.1. `npm ci` installs their lockfile versions. `npm run preview` serves dist at the actual Pages prefix.

## Module contract

- src/types.d.ts defines Slip, Reading, Channel and Shift. Channel samples are normalized 0 through 1. All traces cover the same duration starting at zero.
- cases.js exports makeNight(seed), returning five Slips in clock order. core.js exports ORDERS, blankShift, newSeed, nightCode, randomSource, readShift, writeShift and validShift.
- roster/dispatch.js draws the five slips for an edition and dispatches crew replies. An edition plus its 32-bit seed identifies a night everywhere, including the shelf, logbook receipt, exported file and URL. Keep established generators byte-stable when introducing a new edition.
- recorder.js exports mountRecorder(container, slip, nightCode). It builds and manages the trace view inside the supplied element. Import recorder.css from the document.
- station.js exports mountStation(container, {dawn, time, seed}). It builds a decorative responsive station view with an accessible description. The desk supplies the only game title, location name and clock header. Import station.css from the document.
- Keep every new build dependency inside NightClerk. Do not read or ship files from a sibling project as assets.

Run `npm run smoke` after the production build. It launches Playwright Chromium against a local server at the Pages path, plays through a desktop and a mobile shift and exits after closing the browser and server.
- Observed: CSS text transforms affect Chromium's innerText. Use textContent for stored reading-count checks.

## Release checks

`npm run verify:release -- --list` lists the browser and diagnostic programs in this checkout. `npm run verify:release -- all` checks source, builds once and runs both groups sequentially. It requires all three pinned Playwright browsers. `npx playwright install chromium firefox webkit` supplies the browser binaries. The masked incident review is a separate protocol that requires a reader to commit to each decision before revealing the answer. The regular verifier emulates phone profiles. The separate optional Android run uses the guest OS, Chrome, its native keyboard and system document picker. Run `pwsh -NoProfile -File scripts/platform/android-visit.ps1 -Mode talkback` for the TalkBack focus and disposition check described in `plans/T84-android-screen-reader.md`.

The local server and tests use temporary browser profiles. Keep test saves, PDFs, screenshots outside the gallery, and draft review sheets under ignored paths. The published gallery captures are regenerated from dist with `node scripts/media/capture.mjs`.
### Finding the right case source

- The original duty collection combines a trace family in `src/library/traces.js` with one of three evidence sets in `src/library/ledger.js`. The same-looking trace can justify a different call. `src/cases.js` issues the four papers.
- The extended duty families live in `src/extra-duty/`. The numerical issuers live in `src/comparison/` and `src/relief/`. For a linked crew narrative see `src/changeover/`. Use `src/roster/dispatch.js` to play back an established edition.
- Before changing an issued record, check the desk, dawn sheet, packet and blank second-reader worksheet. The worksheet must work from the printed papers alone. Run a masked sample before adjusting an ambiguous decision, then compare the untouched input observations and record the wording change.
- `plans/T51-readings.json`, `plans/T55-readings.json` and `docs/reviews/independent-worksheet-reader.md` give examples of bounded reader checks. Their model-reader results cover the reported samples.

Observed during release work: after a shared JavaScript fetch fails, WebKit can retain the failure through an ordinary reload. The retry action revalidates the entry and preloaded dependencies before reopening the current URL. A clock rollover can also happen while a roster is open. Each displayed public date therefore carries its already-computed night identity.
After building, run `node scripts/platform/published-visit.mjs <gallery-url>` against the assembled gallery or published Pages directory, including the trailing slash. It compares every delivered station file and the two gallery images with this checkout’s build. Disposable desktop and phone browser contexts enter through the gallery, sign five calls, download the handover and compare a separate reader’s receipt. The phone context also checks an installed offline return.
The optional Android reader visit uses the same isolated launcher with `-Mode reader`. It begins at the public worksheet, with TalkBack enabled, and checks the native event link, evidence selection, five independent orders and receipt on a fresh local origin. The independent desktop review can be repeated with `node scripts/qa/public-reader-access.mjs --keyboard-engines`.
