# Working on Low Water

Read architecture.md and your task's file in plans before editing. A plan owns the paths listed in its header and its own plan file. T00 freezes the public interfaces before consumers start. Record what you verified and update the decision log with each commit. The release owner alone runs Git writes. Keep all dependencies and assets local to this challenge. Use original writing, artwork and sound.

## Installed tools and verified commands

From the repository on this machine, `node --version` printed v24.14.1, `npm --version` printed 11.11.0, and `git --version` printed 2.56.0.windows.2. Running `ffmpeg -version` reported 9.0.2. The project uses Node 24 and a pinned browser test dependency. Add feature commands here after running them.

## Gotchas

- Observed. The repository gate discovers npm builds through the manifest. A pre-manifest build needs its own explicit check, production build and browser smoke at the first milestone.
- Observed. The repository's generated gallery reads the manifest and must be regenerated when the entry changes.
- Assumed. Browser touch emulation can check responsive geometry and input handling. Physical device rendering and audio need separate evidence.

From LowWater, `npm ci` installs the lockfile. `npm run check` runs TypeScript 6.0.3 over the JavaScript sources, ESLint 10.16.0 and the Node tests. `npm run build` writes the flat browser assets into dist and removes stale files. These commands ran on the release candidate. The tests use Playwright 1.64.1 and axe-core 4.14.1. All packages are development dependencies.

For deeper checks, run `node scripts/visitor-audit.mjs` for three browser engines, `node scripts/accessibility.mjs` for keyboard, focus and axe rules, and `node scripts/compact-audit.mjs` for landscape phones. `node scripts/long-walk.mjs` takes five real minutes. Each ran against the production build.

Observed. A pointer-only audio unlock after reload could swallow the first click on the sound switch. Both keyboard and pointer activation are covered in the visitor audit. An isolated touchstart default on the rubbing canvas also prevented Chromium from discarding the first tap after a stroke.

Observed. The Windows WebKit test binary did not expose Web Audio. Its narrow-screen checks exercise the visible silent fallback. Use a physical device for device-specific conclusions.

After building, run `npm run smoke` for the Chromium production journey. `npm run smoke -- --capture` also writes browser stills to the ignored shots folder. Both use the nested Pages path.
