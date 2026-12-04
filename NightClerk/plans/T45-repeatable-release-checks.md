# T45 · Make the browser evidence reproducible from a clean checkout

Status: verified locally

Owns: scripts/verify-release.mjs, package.json verification entries and plans/T45-repeatable-release-checks.md

Depends on: T37, T38, T39, T40, T41

## Goal

Give the next maintainer one reliable command for the release checks scattered across the QA scripts.

## Approach

Read every QA entry point and its inputs. Provide deterministic groups for browser behavior and opt-in slower diagnostics and document external binaries only where really required. Detect missing dependencies, propagate errors, avoid rerunning production builds or concurrent writes to shared outputs.

## Acceptance

Actually exercise each documented group, including a focused failure or invalid option. Show run times and identify any protocol that remains manual.

## Progress

The entry point discovers top-level QA programs in stable filename order. The browser group also includes the production smoke shift and downloaded commissioning bench. It runs the ordinary return visit without a judgement file. The diagnostics group adds cross-engine compatibility, offline restarts, responsive image and trace audits, cold-load measurements and sustained play. The combined command runs the source gate and build once, then executes the programs serially.

On Windows with Node 24.14.1 and npm 11.11.0, the combined T42–T44 candidate passed 108 Node tests and 27 QA programs in 224.4 seconds after installing 84 locked packages in a fresh source copy. Only one production build ran. Its browsers were Chromium 156.0.8078.4, Firefox 157.0 and WebKit 27.2. The final trace audit took 24.9 seconds on this host. An earlier browser-only pass took 89.8 seconds for 20 QA programs, and a separate diagnostics-only pass took 113.3 seconds for five programs. History and the final trace audit joined the combined run after those two earlier snapshots.

The direct CLI returned 2 for an unknown option. Missing npm dependencies and a missing browser each returned 1 before building. An isolated source-check fixture returned 17 through the verifier, stopped the run and preserved that exit code. Timings include prerequisites and build time, and depend on the host. The manual assessments below were excluded from these counts.

## Reproduce the checks

From NightClerk, run `npm ci` with Node 24.14.1 or a later Node 24 release. For the default group install Chromium with `npx playwright install chromium`. For diagnostics or the combined run, install all pinned engines with `npx playwright install`. On Linux, Playwright also provides `--with-deps` for hosts missing system libraries.

| Command | Coverage |
| --- | --- |
| `npm run verify:release` | Type-check, lint, unit tests, one production build and the automated Chromium behavior checks. |
| `npm run verify:release -- diagnostics` | Same source/build checks plus the cross-engine, transfer-timing and long-play diagnostics. |
| `npm run verify:release -- all` | Both groups, sharing one checked build. |
| `npm run verify:release -- --list` | Show the programs present in this checkout and the separate reviewer protocols. |

All automated programs use local station assets, Playwright's installed browsers and Node dependencies. Browser print uses Chromium's PDF support. Visual inspection of printed pages can use a separate PDF viewer. Media regeneration under `scripts/media` writes project illustrations and uses FFmpeg, outside the verification command.

The ordinary-incident and extended-duty assessments require a reviewer to record calls before seeing the answer. Start `node scripts/qa/incident-audit.mjs blind RUN` or `node scripts/qa/return-visit.mjs blind RUN` with a fresh run name. Fill in the generated judgements, including prior exposure, then run the same script with `compare RUN`. The release verifier does not generate judgements.

## Decisions

Follow the shared foundation contract. Record changes of direction here.

Top-level scripts in `scripts/qa` are runnable checks. When adding a slower or multi-engine check, list its filename in the verifier's diagnostics set. Keep protocols that need a reviewer or publish assets outside the automatic groups. The verifier gives each program the project working directory, streams its output and stops on its first nonzero exit.
