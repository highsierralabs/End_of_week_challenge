# Working on Afterglow

Afterglow is a synth studio in the browser, built by several agents at once under one
orchestrator. Read `architecture.md` first (`§n` means its section n), then your plan in
`plans/`. This file says how to work here. Where it and your plan disagree, ask the orchestrator
in your report; do not pick one.

## Installed versions (observed 2026-12-03)

Node 24.14.1 · TypeScript 6.0.3 · Vite 8.3.5 · vitest 5.1.0 · eslint 10.16.0 with
typescript-eslint 8.74.0 · Playwright 1.64.1 (Chromium installed) · Preact 11.2.0 ·
@preact/signals 2.11.4. All pinned exactly in `package.json`. Do not add, remove or upgrade a
dependency: ask the orchestrator.

## Commands (each was run before it was written here)

Run them from the `Afterglow/` folder.

```sh
npm run check:task -- T04      # typecheck + lint + tests, reported only for plan T04's owned paths
npx vitest run tests/dsp/core  # one test folder or file
npm run check:task -- T04 --slow   # the same, plus T04's slow tests (speed, heap growth, long renders)
npm run check                  # the whole build: typecheck, lint, every ordinary test (CI runs this)
npm run test:slow              # every slow test, one file at a time (about a minute; not run in CI)
npm run plans:check            # every plan parses; no path is owned by two plans
npm run build                  # production build to dist/
AFTERGLOW_PORT=5247 npx vite   # a dev server on your own port (PowerShell: $env:AFTERGLOW_PORT='5247'; npx vite)
```

`npm run check:task -- <your plan id>` is your gate. The full `npm run check` can fail because
another agent is mid-edit; that is not yours to fix. `npm run smoke` arrives with T18.

## Ordinary tests and slow tests

A test file is one of two kinds, told apart by its name.

- **`name.test.ts`: what the code does.** Runs in `npm test`, in CI on every push and in every
  plan's check. Its result must not depend on the machine: no assertion on wall-clock time, none
  on heap growth, and no more than about ten seconds of rendered audio in the whole file.
- **`name.slow.test.ts`: how fast, how much memory, and long renders.** Runs in
  `npm run test:slow` and in `npm run check:task -- <id> --slow`, one file at a time, on the
  development machine: by you before you report, and by the orchestrator at the first version
  and before the release. Print what you measured; assert only with a wide margin.

A file that mixes the two is split. Moved under this rule on 2026-12-03, with no change to their
contents: `tests/dsp/core/speed`, `tests/dsp/drums/speed`, `tests/dsp/engine/perf` and
`tests/dsp/fx/perf` (each now `.slow.test.ts`). Split by its owner since:
`tests/dsp/fm/contract.test.ts` (its heap and timing tests are in `tests/dsp/fm/perf.slow.test.ts`).
Still to be split: `tests/dsp/sub/robust.test.ts` (one speed assertion).

## The rules of the shared tree

Several agents write in this one working tree at the same time.

1. **Write only inside the paths your plan owns** (`owns:` in its frontmatter). Tests live in
   `tests/<same path as src>` and belong to the plan that owns the source.
2. **Found a defect outside your paths? Report it, do not fix it.** Put it in your final report
   with the file, the line and what is wrong. The orchestrator routes it to the owner.
3. **`src/contracts/` is frozen.** If you need a change there, say exactly which and why in your
   report, and work around it meanwhile if you can.
4. **Never run a git command that writes**: no `add`, `commit`, `stash`, `reset`, `restore`,
   `checkout`, `clean`, `rm`. Only the orchestrator commits. `git status`, `git diff` and
   `git log` are fine.
5. **`package.json`, the lockfile, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`,
   `eslint.config.js`, `index.html` and `src/dsp/registry.ts` have one owner** (see the plans).
   Everyone else leaves them alone.
6. **Dev servers**: use the port your brief gives you, never 5230 to 5232. Stop any server or
   browser you started before you finish.
7. **Scratch files** (screenshots, probes, throwaway scripts) go in `shots/`, which is not
   tracked. Nothing goes in the repository root or outside `Afterglow/`.
8. **Everything committed is public.** No user-home paths, machine or host names, network
   addresses or credentials in any file, comment or test.
9. **Other challenge folders** (`../Endpaper`, `../Drumhead`, ...) may be read for how
   something was done. Never import from them or change them.

## Code rules

- TypeScript strict. No `enum` (use `as const`), no default exports except where a tool demands
  one, `import { type X }` for types. ESLint enforces these.
- **Pure layers** (`src/contracts`, `src/dsp`, `src/composer`) never touch the DOM, a clock or
  `Math.random`, and import only each other. Use the seeded generator in `src/dsp/core` (T01).
- **Audio code does not allocate in `process`**: no arrays, objects, closures or string
  building per block. Preallocate in the constructor.
- **No NaN or Infinity may ever leave an instrument or effect.** Clamp parameters on the way in
  (`clampParam`), guard divisions, and flush denormals in feedback paths (add and subtract 1e-18
  or zero below 1e-20).
- **Every source file starts with a comment block**: what the file is for, and the one thing a
  reader must know before changing it. Comments explain why, in complete sentences.
- **Songs are immutable.** Never mutate a `Song`, `Track`, `Clip` or `Note` you were handed.
- UI: Preact function components and signals. Colours, spacing and fonts come from the tokens
  in `src/ui/kit/theme.css` (T10), never literals. Every control has an accessible name, works
  by keyboard and by pointer (pointer events, not mouse or touch events), and is at least 40 CSS
  px to the touch on a phone.
- All text a visitor reads is plain, short and in sentence case. No brand or product names of
  real instruments anywhere, including preset names.
- All music is original (§6).

## Plan files

`plans/T<nn>-<name>.md`, one per task. Frontmatter: `id`, `title`, `status` (`planned`,
`in-progress`, `done`, `dropped`), `owner`, `owns` (path prefixes, forward slashes, a folder ends
with `/`), `depends`, `updated`. Body: Goal, Approach, Interfaces (what the task exports for
others), Checks (what proves it done), Progress, Decision log.

When you work a plan: set `status: in-progress`; tick Progress items as you finish them; write
every choice that someone later would otherwise have to rediscover in the Decision log, one line
each with the reason; set `status: done` and `updated` when the Checks pass. The plan file is
yours to edit while you hold the task, though it sits outside your `owns` paths.

## Your final report

End with a short report the orchestrator can act on: what exists now (files, exports), the exact
result of `npm run check:task -- <id>`, what you did not finish or are unsure of, defects found
outside your paths, and any contract change you need. Report only what you ran and saw.

## Gotchas

Mark each entry observed or assumed, with the date.

- *Observed 2026-12-03.* Shell heredocs on the development machine halve backslashes. Write
  files that contain backslashes (regexes, Windows paths) with a file-writing tool, not a heredoc.
- *Observed 2026-12-03.* JSX compiles for Preact from `tsconfig.json` alone (`jsx: react-jsx`,
  `jsxImportSource: preact`); no Vite plugin is installed or needed.
- *Observed 2026-12-03.* `vite.config.ts` serves every `dev/*.html` page in the dev server and
  builds only `index.html`, so a dev page can never reach the published site.
- *Observed 2026-12-03.* Inside the Codex workspace-write sandbox on Windows a Node child
  process cannot be given pipes (`spawn EPERM`). Plain `npx vitest run` fails there while loading
  its config; `npx vitest run --pool=threads --configLoader native <paths>` works, and so do
  `npx eslint` and `npx tsc`. `npm run check:task` was changed to run that way (child output
  goes through files in `shots/`). A sandboxed agent cannot start a dev server or a browser, so
  tasks that need one go to an agent outside the sandbox.
- *Observed 2026-12-03.* Instrument parameter ids must not start with `mix.`: the engine routes
  that prefix to the track's mixer strip.
- *Observed 2026-12-03.* When the dev server meets a package entry its dependency cache has not
  seen (the cache was built before any file imported `preact/hooks`), it re-bundles and force
  reloads the page: 3 runs of 3. In 1 of those 3 the page first threw
  `Cannot read properties of undefined (reading '__H')`. `vite.config.ts` now names every entry
  the studio imports in `optimizeDeps.include`; with that list the same test loaded once with
  no error, 4 runs of 4. If you import a package entry that is not in that list (another
  `preact/...` subpath, a new package), expect the reload once, and tell the orchestrator so the
  list grows. Do not wave a first-load error away as this: load the page again and see it clean.
- *Observed 2026-12-03.* JSX is compiled for Preact only in the folders `tsconfig.json`
  includes (`src/`, `tests/`, `dev/`). A `.tsx` file in `shots/` is compiled for React and fails
  with `Failed to resolve import "react/jsx-dev-runtime"`. Put a scratch page that needs JSX in
  `dev/` under a name your plan owns, or write it without JSX (`h(...)`).
- *Observed 2026-12-03.* A healthy page in the dev server was not reloaded when another process
  wrote a text file or an unimported `.ts` file in `shots/` (one test). A page that had failed
  to load was reloaded by every such write.
- *Observed 2026-12-03.* The TypeScript compiler reports no type errors for any file while one
  file has a syntax error. `npm run check:task` (1.2) then checks your files by themselves, and
  if it cannot it prints `typecheck: INCOMPLETE` and fails. That is not your defect: run it again
  when the other file is whole. Never read INCOMPLETE as a pass.
- *Assumed 2026-12-03.* An AudioWorklet module must be one self-contained script. Load it with
  `new URL('./worklet.ts', import.meta.url)` through Vite's worker bundling (`?worker&url`), as
  `../Drumhead` and `../Endpaper` do; check theirs before inventing another way.
- *Assumed 2026-12-03.* `AudioWorkletGlobalScope` has no `performance`, `setTimeout` or
  `TextDecoder` in every browser. The engine uses none of them.
- *Observed 2026-12-04.* Firefox and Chromium disagree on a box with `aspect-ratio` whose `max-height` clips it inside
  a column flex container: Firefox shrinks the auto width to keep the ratio (the scene dock drew at half its width),
  Chromium keeps the stretched width. Give such a box an explicit `width: 100%`.
- *Observed 2026-12-04.* Playwright's WebKit on Windows has no Web Audio (`Sound could not start: this browser has no
  Web Audio`), so it cannot stand in for Safari here. Playwright's Firefox starts, plays and draws the studio.
