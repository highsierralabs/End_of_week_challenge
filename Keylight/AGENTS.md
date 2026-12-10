# Working on Keylight

Read architecture.md and the plan for your area before editing. This is a static browser instrument. Keep all project paths under this folder. The main session alone changes the shared gallery, notices, ledger and incident log and runs git writes. Report any run incident to that session immediately. Skip hardware APIs. All visitor music remains on the device.

## Verified tools

From the repository root, `node --version` returned v24.14.1, `npm --version` returned 11.11.0, `git --version` returned 2.56.0.windows.2 and `ffmpeg -version` reported 9.0.2. In Keylight, `npm ci --offline --no-fund --no-audit` succeeded with a warm cache. `npm ls --depth=0` showed three 0.187.0, Orbitron 5.3.0, TypeScript 6.0.3, ESLint 10.16.0, typescript-eslint 8.74.0, Playwright 1.64.1, axe-core 4.14.1 and esbuild 0.28.2. `npm run check` runs strict type checking, lint and Node tests. Import local modules with .ts extensions and use erasable TS syntax. Each agent runs only its own tests until integration.

## Plans

Each file in plans records the status, owned paths, prerequisites, goal, method, checks, progress and decisions of one task. Each task owns its own plan implicitly. T00 owns all shared contracts. Complete it before work that consumes them. Keep plans current with observed results. The backlog orders further work and gives no write ownership. Create a plan before starting each addition. Transfer ownership explicitly if the same file needs a later change.

## Gotchas

- Observed. The site is published below two directory levels. Use relative asset URLs.
- Observed. The repository gate requires a clean tree and no open incidents.
- Assumed. Some browsers will lack canvas video recording or WebGL2. Provide capability checks and test the fallback separately.
- Assumed. A phone may suspend audio and animation together in the background. Recheck transport on visibility changes.

## Integration

From Keylight, `npm run build` creates dist with the relative page, fonts, script and CSS. `npm run smoke` serves it below the Pages prefix on loopback and exercises Chromium at desktop and phone dimensions. The server closes when the tests finish. Observed. The installed Windows WebKit lacks Web Audio and MediaRecorder. Keep silent playback and project downloads available there.

After a production build, run `node scripts/verify.mjs` for the extended checks with all three Playwright browsers, FFmpeg and FFprobe. Run `node scripts/gallery.mjs` to refresh the stills and GIF in Chromium. Check the resulting size and inspect the images before committing.

- Observed. Windows WebKit lost the visible WebGL layer after a resize despite correct canvas readback. The bridge in stage/index.ts presents those pixels through a 2D surface on that port. Rehearsal samples browser screenshots after exiting presentation.
- Observed. The order of the full keyboard identifies painted keys in saved shows. Keep all 104 positions stable across layouts.
- Observed. Reusing an audio destination could leave old samples in a subsequent muted recording. Keep one fresh target per take and verify the decoded audio after a source change.
- Observed. Physical key codes and printed legends differ. Include the printed label in each accessible button name.
