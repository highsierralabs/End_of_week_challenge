# Murmuration: how to work on this build

Read `architecture.md` first (what it is and why), then your plan in `plans/`. This file is the rules.

## Versions to install (exact pins; the same as the earlier builds in this repository)

Node 24.14.1 (`engines: >=24.14.1 <25`). devDependencies: typescript 6.0.3, vite 8.3.5, vitest 5.1.0,
eslint 10.16.0, typescript-eslint 8.74.0, playwright 1.64.1, @types/node 24.19.2. No runtime
dependencies. Do not add or change a dependency without asking the orchestrator. Commit `package-lock.json`.

## Commands (run from `Murmuration/`)

```
npm run dev      # Vite on http://127.0.0.1:5330 (strictPort)
npm run check    # typecheck + lint + vitest: what CI and the gate run; no GPU or browser
npm run build    # production site in dist/
npm run smoke    # dist/ served from /murmuration/ in GPU Chromium (plan T03; needs a build first)
npx vitest run tests/sim/flock.test.ts
```

## Plans

One file per task in `plans/`: front matter with `id`, `status` (todo, doing, done), `owns` (the only paths
that task writes) and `depends`; then Goal, Approach, Done when, Progress, Decision log. No path belongs to
two plans; with three plans this is checked by reading, there is no script for it. Keep your Progress and
Decision log current, and set `status: done` only when "Done when" holds. `README.md` and `docs/` belong
to the orchestrator.

## Rules

- **Write only inside your plan's `owns` paths** (and your own plan file). A defect elsewhere is reported
  in your final message, not fixed. Nothing outside `Murmuration/` is touched, ever.
- **Never run a git command that writes** (add, commit, stash, reset, restore, checkout, clean). Only the
  orchestrator commits.
- The simulation API in architecture 5 is the contract between T01 and T02. If it is wrong or short, say
  so to the orchestrator; T01 records the change in its Decision log.
- `src/sim/**` is pure: no DOM, no clocks, no `Math.random` (use the seeded generator). It runs in Node.
- Relative URLs only; `base: './'`. No `src="/..."` or `href="/..."`, no CDN, no web fonts, no downloads.
- Everything here is public: no machine paths, host names, addresses, serials or credentials anywhere.
- Words a visitor reads are plain, short and literal. It is a flocking model, not a study of starlings.
- Stop any server or browser you start before you finish. Scratch scripts and screenshots go in `shots/`
  (ignored by git).

## Gotchas (add what you learn; mark each observed or assumed)

- observed (repository contract): the site builder fails on an absolute `src="/..."` or `href="/..."` in
  a built page.
- observed (earlier build's notes): on this Windows machine the Bash tool halves backslashes in heredocs
  and `node -e` strings. Write scripts to files with the Write tool.
- observed: the repository's `.gitignore` already ignores `node_modules/`, `dist/`, `shots/`,
  `test-results/`; `.gitattributes` at the root pins LF.
- assumed (orchestrator's statement): Playwright's Chromium for 1.64.1 is already installed; do not run
  `playwright install`.
- assumed (from earlier builds): headless Chromium uses the GPU with
  `--use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist`; check the renderer string before trusting a
  frame time.
- assumed (GLSL ES 3.00 rule): `#version 300 es` must be the very first characters of the shader source;
  a template string that begins with a newline fails to compile.
- assumed: an instanced attribute needs `vertexAttribDivisor(loc, 1)`; without it one bird is drawn.
- assumed: `readPixels` returns the frame only in the same task as the draw (the drawing buffer is not
  preserved), which is why `probe()` draws first.
- assumed: `requestAnimationFrame` stops in a background tab; clamp the frame time (architecture 4).
- assumed: without `touch-action: none` on the canvas a finger drag scrolls the page instead of steering.
- assumed: `tsc` covers the whole project, so another plan's unfinished file can show errors in your run.
