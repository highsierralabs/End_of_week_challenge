# Working on The Observer’s Atlas

Read architecture.md and the relevant plans first. This folder is an independent browser build in End of week challenge. Follow ../docs/GOVERNANCE.md and ../docs/CHALLENGES.md. Keep source, assets, checks, captures and working notes here. Only the lead handles the shared ledger, notices, manifest, generated gallery, incidents and Git writes. Never borrow modules or data from sibling projects.

## Environment checked at design

From the repository root, `node --version` returned v24.14.1, `npm --version` returned 11.11.0, and `git --version` returned 2.56.0.windows.2. `git status --short --branch` checks for unrelated work. Record project commands below once exercised. Package versions belong in the lockfile.

## Plans

Each plans/ file names an owner by path, prerequisites, acceptance checks, progress and decisions. Finish 00 before parallel implementation. Add a plan before extending the instrument. Keep ownership unique and record changes to a shared contract in 00. Update progress when a check actually passes. Use separate ignored copies of built assets and separate ports for simultaneous browser work. Stop all servers, browsers and test processes before reporting. Send any run incident to the lead promptly.

## Gotchas

- Observed — the root gate iterates the manifest, so an unregistered folder needs its own checks.
- Observed — Pages installs with npm ci under Node 24.14.1 and deploys below a path prefix.
- Assumed — paper layers should stay responsive on a phone if expensive art and chart paths are cached. Verify before relying on it.
- Assumed — the orbit radii can be compressed without obscuring the message if we state how to read the two views. Never compute a sky angle from a drawing.
