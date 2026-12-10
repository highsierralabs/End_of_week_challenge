# Working on Neon Depths

Read architecture.md and the owning plan before changing a path. The first design unit sets out the plans. T00 freezes shared contracts before implementation of dependent plans. Each plan records owned paths, dependencies, checks, progress and decisions. Keep it current. Additional work needs a plan before code. An extension to an existing module goes through its owner. The main session alone updates the repository ledger, incident log and git history.

## Local tools

Observed at design time with `node --version`, `npm --version`, `git --version` and `ffmpeg -version` on the build machine. Node 24.14.1, npm 11.11.0, Git 2.56.0.windows.2, FFmpeg 9.0.2. See the lockfile for development dependencies once installed.

## Rules

One self-contained HTML. No runtime imports, fetches, telemetry or required storage. Do not copy other projects. Use only public sources, original work and properly licensed dependencies. Respect reduced motion and keep sound off until requested. Record any changes to assumptions in the math notes. Do not advertise infinite precision. Follow the parent governance, including the full gate and review of public contents.

## Gotchas

- Observed. The repository gate discovers npm scripts through the manifest. Before listing the challenge, run its own checks explicitly.
- Assumed until browser checks. GPU precision and fullscreen support vary across devices. Retain a way to reset the view and an immersive layout without native fullscreen.

From NeonDepths, `npm install --offline --no-fund --no-audit` used the populated local cache. `npm ls --depth=0` verified TypeScript 6.0.3, esbuild 0.28.2, ESLint 10.16.0, Playwright 1.64.1, axe-core 4.14.1 and Orbitron 5.3.0. `npm run check` checks JavaScript, lints and runs the Node tests. Observed. TypeScript 6 enables strict defaults, so the config explicitly requests non-strict JS checking with documented contracts.

From NeonDepths, `npm run build` writes the portable file, `npm run smoke` tests the built file and its nested URL, and `node scripts/inspect.mjs` captures six viewport sizes in the ignored shots folder. Observed. Use hardware Chromium for the interactive check. The dependency-free CPU checks also run without it.

Observed. `node scripts/audit.mjs` covers interaction states and selected axe-core scans. Wait for a settled frame before comparing results. Browser pixels can vary between frames with otherwise identical inputs.

Observed. `node scripts/quality.mjs` checks motion versus still sampling, callback timing and restoration of a lost WebGL context. Timing results depend on display, other loads and browser.

Observed. `node scripts/capture-check.mjs` decodes the four export formats, verifies framing, URL round trips, cross-tab removal and storage denial. Capturing a blob generates a browser request for a local object URL.

Observed. `node scripts/tour-check.mjs` exercises the tour and captures 20 poses. Playback is independent of the optional soundtrack. CPU probes test the camera path at finite intervals.

Observed. `node scripts/section-check.mjs` verifies changes in the XY section, the level-one ternary cut and unchanged main image. The cut uses the field's world axes even when the camera turns.

Observed. `node scripts/platforms.mjs` runs local-file probes with installed Firefox, WebKit and software Chromium, plus a WebGL-disabled diagnostic. `node scripts/deep-check.mjs` checks repeated dives, returns and a camera trapped by a geometry edit. Browser-engine runs are not physical device tests.

Observed. `node scripts/portable-check.mjs` checks offline re-export, marker exclusion and a byte-for-byte comparison after removing the view. Preserve the static shell and single classic script for this test.

Observed. `node scripts/controls-check.mjs` checks undo, zero seed handling and level control on desktop and emulated touch. A range selector without a container can target the audio control by mistake.

Observed. `npm ci --offline --no-fund --no-audit` works with the populated cache. `node scripts/capture.mjs` uses GPU Chromium and FFmpeg to create the three stills and gallery clip. It retries with a smaller frame if the first encoding exceeds the gallery size target.
