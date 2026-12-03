# Working on Low Water

Read architecture.md and your task's file in plans before editing. A plan owns the paths listed in its header and its own plan file. T00 freezes the public interfaces before consumers start. Record what you verified and update the decision log with each commit. The release owner alone runs Git writes. Keep all dependencies and assets local to this challenge. Use original writing, artwork and sound.

## Installed tools and verified commands

From the repository on this machine, `node --version` printed v24.14.1, `npm --version` printed 11.11.0, and `git --version` printed 2.56.0.windows.2. Running `ffmpeg -version` reported 9.0.2. The project uses Node 24 and a pinned browser test dependency. Add feature commands here after running them.

## Gotchas

- Observed. The repository gate discovers npm builds through the manifest. A pre-manifest build needs its own explicit check, production build and browser smoke at the first milestone.
- Observed. The repository's generated gallery reads the manifest and must be regenerated when the entry changes.
- Assumed. Browser touch emulation can check responsive geometry and input handling. Physical device rendering and audio need separate evidence.

From LowWater, run `npm run check` for syntax and model tests and `npm run build` to copy the static site into dist. Both commands ran on the foundation.

After building, run `npm run smoke` for the Chromium production journey. `npm run smoke -- --capture` also writes browser stills to the ignored shots folder. Both use the nested Pages path.
