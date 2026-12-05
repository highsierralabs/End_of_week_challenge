# Working on Ergosphere

Ergosphere is a black-hole physics sandbox in the browser, built by several agents at once under
one orchestrator. Read `architecture.md` first (`§n` means its section n), then your plan in
`plans/`. This file says how to work here. Where it and your plan disagree, say so in your
report; do not pick one.

## Installed versions (observed 2026-12-04, from `package-lock.json` after `npm install`)

Node 24.14.1 · TypeScript 6.0.3 · Vite 8.3.5 · vitest 5.1.0 · eslint 10.16.0 with
typescript-eslint 8.74.0 · Playwright 1.64.1 (its Chromium was already installed on the
development machine; the smoke test ran) · Preact 11.2.0 · @preact/signals 2.11.4 ·
@types/node 24.19.2. All pinned exactly in `package.json`. Do not add, remove or upgrade a
dependency: ask the orchestrator. `engines` is `>=24.14.1 <25`; CI installs with `npm ci`.

## Commands (each was run on 2026-12-04 before it was written here)

Run them from the `Ergosphere/` folder.

```sh
npm run check:task -- T04          # typecheck + lint + GLSL rules + tests, reported only for plan T04's owned paths
npm run check:task -- T04 --slow   # the same, plus T04's *.slow.test.ts files
npx vitest run tests/contracts     # one test folder or file
npm run check                      # the whole build: typecheck, lint, GLSL rules, plan ownership, every ordinary test (CI runs this)
npm run test:slow                  # every slow test, one file at a time (not run in CI)
npm run plans:check                # every plan parses; no path is owned by two plans; no dependency circle
node scripts/check-task.mjs --order   # the plans in waves: what can run in parallel, what waits for what
npm run lint:glsl                  # the GLSL rules alone, over every *.glsl.ts
npm run build                      # production build to dist/
npm run smoke                      # the built site under /ergosphere/ in GPU Chromium (build first)
node scripts/serve.mjs 5264        # serve dist/ under /ergosphere/ on a port of your own
ERGOSPHERE_PORT=5263 npx vite      # a dev server on your own port (PowerShell: $env:ERGOSPHERE_PORT='5263'; npx vite)
```

What they did on 2026-12-04, with the contracts and registry in: `check` passed (53 tests in 7 files); `build` wrote
`dist/` with no absolute URL; `smoke` passed its ten boot checks at a desktop and a phone size;
`plans:check` reported 32 plans, 19 in the first version; the dev server and `serve.mjs`
answered on the ports above and were stopped afterwards.

`npm run check:task -- <your plan id>` is your gate. The full `npm run check` can fail because
another agent is mid-edit; that is not yours to fix. **The smoke test today checks only that the
page boots** (version 0.1 in its header): plan T17 owns the real one.

## Ordinary tests and slow tests

- **`name.test.ts`: what the code computes.** Runs in `npm test`, in CI and in every plan's
  check. Its result must not depend on the machine: no assertion on wall-clock time or heap
  growth, and the whole file finishes in a few seconds.
- **`name.slow.test.ts`: long integrations, speed, memory.** A thousand orbits, a century of
  the solar system, a whole inspiral, a 2,000-particle star for 20 dynamical times. Runs in
  `npm run test:slow` and `npm run check:task -- <id> --slow`, one file at a time, on the
  development machine: by you before you report, and by the orchestrator at the first version
  and before release. Print what you measured; assert timings only with a wide margin.

A physics test asserts a number from the literature and cites where the number is from, in a
comment beside the assertion: the paper, the equation or table. "Looks right" is not a test.

## The rules of the shared tree

Several agents write in this one working tree at the same time.

1. **Write only inside the paths your plan owns** (`owns:` in its frontmatter). Tests live in
   `tests/<same path as under src>` and belong to the plan that owns the source.
2. **Found a defect outside your paths? Report it, do not fix it.** Put it in your final report
   with the file, the line and what is wrong. The orchestrator routes it to the owner.
3. **`src/contracts/` is frozen once T00 is done.** If you need a change there, say exactly
   which and why in your report, and work around it meanwhile if you can. The orchestrator
   records every change in `plans/T00-foundation.md` under "Contract change requests".
4. **Never run a git command that writes**: no `add`, `commit`, `stash`, `reset`, `restore`,
   `checkout`, `clean`, `rm`. Only the orchestrator commits, and commit subjects (ASCII,
   `EOWC-<TYPE>-<date>-<seq>`) are its job. `git status`, `git diff` and `git log` are fine.
5. **`package.json`, the lockfile, `tsconfig.json`, `vite.config.ts`, the vitest configs,
   `eslint.config.js` and `src/registry/` belong to T00; `index.html` to T14.** Everyone else
   leaves them alone. You do not need to edit a list to plug a feature in: see "Plugging in".
6. **Dev servers**: use the port your brief gives you, never 5260 to 5262 (the default dev
   server, preview and the smoke test). Stop any server or browser you started before you
   finish, and stop only your own: find it by its port.
7. **Scratch files** (screenshots, probes, throwaway scripts) go in `shots/`, which is not
   tracked. Nothing goes in the repository root or outside `Ergosphere/`.
8. **Everything committed is public.** No user-home paths, machine or host names, network
   addresses, device serials or credentials in any file, comment, test or data file. No
   absolute paths at all: paths are relative to `Ergosphere/`, URLs in the app are relative
   (`./data/stars.bin`), because the site is served from a subfolder.
9. **Other challenge folders** (`../Afterglow`, `../Lightbox`, `../Cascade`, ...) may be read
   for how something was done. Never import from them or change them.
10. **Licences.** Nothing under the GPL or a share-alike licence is read for porting or
    shipped. Algorithms come from papers; data comes with its terms recorded
    (`data-src/`). If a source's terms are unclear, stop and report.

## Plugging in

`src/registry/` (T00) finds features by file name with `import.meta.glob`. Add a file your plan
owns, exporting a list under the given name; nobody edits a shared list.

| File pattern | Exports |
|---|---|
| `src/render/*/layer.ts` | `layers: RenderLayerDef[]` |
| `src/sim/systems/*/system.ts` | `systems: SimSystemDef[]` (worker side: no DOM imports reachable) |
| `src/**/panel.tsx` | `panels: PanelDef[]` |
| `src/interact/*/tool.ts` | `tools: ToolDef[]` |
| `src/**/rig.ts` | `rigs: CameraRigDef[]` |
| `src/**/scenarios.ts` | `scenarios: ScenarioDef[]` |
| `src/**/notes.ts` | `notes: PhysicsNote[]` |

A file that matches a pattern is loaded into everyone's build the moment it exists, and one that
lacks its export or repeats an id makes the registry throw, naming the file. Keep a half-written
one under another name (`layer.wip.ts`) until it typechecks and runs. Do not name any other
file `layer.ts`, `system.ts`, `panel.tsx`, `tool.ts`, `rig.ts`, `scenarios.ts` or `notes.ts`
where a pattern would find it.

**Lazy loading (since 2026-12-05, T00 Rev 2, T14 Rev 5).** A Vite plugin in `vite.config.ts`
scans the same patterns at build time and writes a manifest of ids, titles and order
(`virtual:ergosphere-registry`; `src/registry/manifest.ts`, `scan.ts`, `lazy.ts`). The shell answers
`has(id)`, shows panel tabs and tool buttons from the manifest, and loads a panel's or tool's code
on first use, after the first picture. You need do nothing to take part: add your file as before.
Keep a plug-in file's top-level exports plain literals for ids, titles and order so the scan can
read them, and do not import a plug-in module from code that runs before the first picture (it
drags that module into the first load: check `npm run build` output).

## Contracts in brief

Import from the file, not from a barrel: `src/contracts/units.ts` (sim units, display units),
`math.ts` (`Vec3`, `basisFromAxis`, quaternions, `createRng`), `physics.ts` (limits,
`HoleParams`, `DiskSpec`, `lawWeights`), `scene.ts` (`Scene`, `Body`, `validateScene`),
`sim.ts` (`SimCommand`, `SimSnapshot` and its offsets, `World`, `SimSystemDef`), `render.ts`
(`FrameContext`, `RenderLayerDef`, `TIER_BUDGET`, `toRender`, `GfxCore`), `camera.ts`
(`InputFrame`, `CameraRigDef`, `CameraApi`), `gw.ts` (`GwHistory`, `strainAt`), `sph.ts`,
`ui.ts` (`AppServices`, `PanelDef`, `ToolDef`), `notes.ts`, `scenario.ts`, `hook.ts`.

- Contracts may not import Preact or `src/gfx`. So a component is typed as a plain function, a
  signal as `Readable<T>`, and the graphics kit as `GfxCore`. T01's `Gfx` extends `GfxCore` and
  its target type extends `TargetCore`; a layer writes `create(gfx: Gfx)` with T01's type, which
  the contract's method signature accepts.
- `SimSnapshot.state` is absolute Float64 scene coordinates. Read it with `vecOf`, `numOf` and
  `holesOf`; convert with `toRender(frame, pos)` before anything becomes Float32.
- `lawWeights(massI, kindI, massJ, kindJ, distance)` is called once per ordered pair. Its `pn`
  weight is already zero where either body of the pair is on the other's geodesics.
- `strainAt(history, observer, tSource)` takes the source's time: it leaves out the light-travel
  delay to the observer.

## Physics rules

- **Sources.** Take every formula and coefficient from the paper named in your plan (arXiv is
  fine), not from memory and not from another program's source. Put the reference, equation
  and table number in a comment beside it. If you cannot reach the paper, say so in your
  report and mark the value unverified in code and in the notes; do not guess quietly.
- **Tests against published values** come before the feature is called done (see above).
- **Units.** Everything stored or passed between modules is in sim units (`G = c = 1`, solar
  masses; `src/contracts/units.ts`). SI and display units appear only at the interface,
  through the unit table. A function that takes SI says so in its name (`temperatureKelvin`).
  Angles in radians. Spin is a dimensionless vector, magnitude at most `SPIN_MAX`.
- **Float64 on the CPU, always**, for anything physical. Never store a position in a
  `Float32Array` except as the last step before upload, after subtracting the frame origin.
- **Determinism.** Pure layers take a seeded generator; no `Math.random`, no clock.
- **One implementation.** If you need a formula another plan owns, import it. If it is
  missing, report it; do not write a second copy.
- **Say what is approximate.** Every physics module ships `notes.ts` with what it computes,
  what it approximates and its sources, in a visitor's words. An approximation that is not in
  the notes is a defect.
- **No NaN may leave a function or a shader.** Clamp inputs at the boundary, guard divisions
  and square roots, floor radii near the ring singularity.

## GLSL rules

`scripts/check-glsl.mjs` enforces the first four; the rest are yours.

- Shader source lives only in files named `*.glsl.ts`, as template strings.
- `#version 300 es`. `precision highp float; precision highp int;` and `highp` samplers.
  **Never `mediump` or `lowp`.**
- No GLSL ES 1.00 idioms: `out` variables not `gl_FragColor`, `texture()` not `texture2D`,
  `in`/`out` not `attribute`/`varying`. No tab characters.
- Shared code is a named chunk, included with `#include <name>` (T01 expands it). The Kerr
  functions exist once, in the `kerr` chunk (T02); do not paste them.
- **No absolute simulation coordinate reaches a shader.** Positions are relative to the
  frame's origin and in render units (architecture §4), subtracted in Float64 on the CPU.
- Loops have a constant upper bound and `break`; uniform arrays have fixed sizes
  (`MAX_HOLES`, `MAX_SPHERES`). No dynamic indexing of sampler arrays.
- Float targets need `EXT_color_buffer_float`; do not assume linear filtering of 32F textures;
  ask the kit (`gfx.caps`), do not probe extensions yourself.
- Guard every `pow`, `sqrt`, `log`, `inversesqrt`, `acos` and division against arguments
  outside their domain: on some drivers the result is NaN and a NaN texel spreads through
  bloom to the whole screen.
- A GPGPU pass never uses `discard` (the texel would keep stale data) and writes every output.
- Keep any single draw call under about 50 ms on the development GPU: tile long passes with
  the kit's `drawTiled`.
- A GLSL function that mirrors a TypeScript one has the same name, and a self-test shader
  beside it compares the two on the GPU (architecture §10).

## Code rules

- TypeScript strict. No `enum` (use `as const`), no default exports except where a tool
  demands one, `import { type X }` for types. ESLint enforces these and the layer boundaries.
- **Pure layers** (`src/contracts`, `src/physics`, `src/data`) never touch the DOM or a clock
  and import only each other. `src/sim` has no DOM.
- **Hot loops do not allocate**: the integrator's step, the force loops, the frame loop, an
  audio `process`. Preallocate typed arrays.
- **Every source file starts with a comment block**: what the file is for, and the one thing
  a reader must know before changing it. Comments explain why, in complete sentences.
- **Scenes are immutable JSON.** The worker owns live state; the interface edits through
  `AppServices.edit` and reads snapshots.
- Interface: Preact function components and signals. Colours, spacing and fonts come from the
  tokens in `src/ui/kit/theme.css`, never literals. Every control has an accessible name,
  works by keyboard and by pointer (pointer events, not mouse or touch events), and is at
  least 40 CSS px to the touch on a coarse pointer. No `innerHTML` with text that came from
  data or a link.
- All text a visitor reads is plain, short and in sentence case, and says "about" where the
  number is approximate.

## Plan files

`plans/T<nn>-<name>.md`, one per task, written before the task is implemented. Frontmatter:

| Key | Meaning |
|---|---|
| `id`, `title` | `T04`; the file name starts with the id |
| `status` | `planned`, `in-progress`, `done`, `dropped` |
| `milestone` | `first-version` (T00 to T18) or `build-out`. A first-version plan may not depend on a build-out plan; the checker refuses it |
| `owner` | who holds the task now |
| `owns` | path prefixes, relative, forward slashes; a folder ends with `/`. No path may be owned by two plans |
| `depends` | plan ids that must be done first |
| `updated` | date of the last change to the plan |

Body: Goal, Approach, Interfaces (what the task exports for others), Checks (what proves it
done), Progress, optional Revisions, Decision log.

When you work a plan: set `status: in-progress` and `owner`; tick Progress items as you finish
them; write every choice that someone later would otherwise have to rediscover in the Decision
log, one line each with the date and the reason; set `status: done` and `updated` when the
Checks pass. The plan file is yours to edit while you hold the task, though it sits outside
your `owns` paths. Later work on the same paths is a **revision**: a dated section in the same
plan (`Rev 2`), never a second plan owning the same path. `plans/BACKLOG.md` (the
orchestrator's) orders what comes next.

## Your final report

End with a short report the orchestrator can act on: what exists now (files, exports), the
exact result of `npm run check:task -- <id>`, what you measured (print the numbers), what you
did not finish or are unsure of, values you could not verify against their source, defects
found outside your paths, and any contract change you need. Report only what you ran and saw;
say "not run" for anything you did not.

## Gotchas

Mark each entry observed, reported or assumed, with the date. Add yours.

- *Observed 2026-12-04.* `npm run check:task -- <id>` prints PASS for a plan none of whose
  paths exist yet ("nothing to lint yet", "tests: none owned yet"). PASS means your files are
  clean, not that your plan is done: the plan's Checks section decides that.
- *Observed 2026-12-04 (read in `../tools/gate.mjs`).* The repository's public-safety scan
  treats the word "desktop" followed by a hyphen and six or more letters or digits as a host
  name, in any tracked text file. Write "desktop tier" or "on a desktop GPU", not a hyphenated
  compound. It also flags any Windows or macOS user-home path.
- *Observed 2026-12-04.* The plan checker reports a dependency circle only when every other
  plan check passes; fix the other findings first.
- *Observed 2026-12-04.* `npm run test:slow` exits 0 when there are no slow tests
  (`passWithNoTests`).
- *Reported 2026-12-04 by the orchestrator, seen in earlier builds here.* Shell heredocs on
  the development machine halve backslashes and break on quotes. Write files that contain
  either (regexes, GLSL, JSON) with a file-writing tool, not a heredoc.
- *Reported 2026-12-04 (earlier build, same toolchain).* When the dev server meets a package
  entry its dependency cache has not seen, it re-bundles and force-reloads the page once, and
  the first load can throw. `vite.config.ts` names the Preact entries in
  `optimizeDeps.include`; if you import another package entry, tell the orchestrator. Do not
  wave a first-load error away as this: load the page again and see it clean.
- *Reported 2026-12-04 (earlier build).* The TypeScript compiler reports no type errors for
  any file while one file has a syntax error. `check:task` then checks your files by
  themselves, and if it cannot it prints `typecheck: INCOMPLETE` and fails. That is not your
  defect: run it again when the other file is whole. Never read INCOMPLETE as a pass.
- *Reported 2026-12-04 (earlier build).* JSX is compiled for Preact only in the folders
  `tsconfig.json` includes (`src/`, `tests/`, `dev/`). A `.tsx` file in `shots/` fails to
  resolve its JSX runtime. Put a scratch page that needs JSX in `dev/` under a name your plan
  owns.
- *Reported 2026-12-04 (earlier builds: Cascade, Drumhead, Afterglow).* A worker is created
  with `new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })` and an
  AudioWorklet module must be one self-contained script; read how `../Afterglow/src/audio`
  loads its worklet before inventing another way.
- *Reported 2026-12-04 (earlier builds).* The GPU smoke runs use Chromium with
  `--use-angle=d3d11 --enable-gpu --ignore-gpu-blocklist`; a software run uses
  `--use-angle=swiftshader --enable-unsafe-swiftshader`. Playwright's WebKit on Windows has no
  Web Audio and cannot stand in for Safari.
- *Observed 2026-12-04.* `import.meta.glob`, with an array of patterns and a `!` exclusion,
  works under vitest in Node (`tests/registry/registry.test.ts` finds fixture files with it, also
  through `check:task`, which runs vitest with `--configLoader native`) and in a production
  build (tried once with the registry imported from the entry; the scaffold's entry does not
  import it). A pattern must be a literal string.
- *Observed 2026-12-04.* With the `DOM` lib and no `WebWorker` lib, the type
  `DedicatedWorkerGlobalScope` does not exist (`error TS2304`). In a worker file
  `self.onmessage = (ev: MessageEvent<T>) => ...` and
  `(self as unknown as Worker).postMessage(msg, [buffer])` both typecheck; use those. Whether
  they run was not tested here: T08 runs the first worker.
- *Observed 2026-12-04.* `src/registry/scenarios.ts` and `notes.ts` would match their own
  patterns; the patterns exclude `src/registry/` and `src/contracts/`.
- *Assumed 2026-12-04.* A fragment shader with an all-pairs loop of 16,384 texel fetches per
  fragment compiles in reasonable time and runs within the frame on ANGLE's D3D11 back end
  when tiled. Nobody has measured it in this build; T22's first act is to measure, and
  `BACKLOG.md` B3 is the answer if it does not hold.
- *Observed 2026-12-04 (T05).* The Yale Bright Star Catalogue may NOT be redistributed: NASA
  HEASARC says it is provided for research only and that Yale or the authors may hold the
  copyright. The sky ships the Hipparcos catalogue instead, under CC BY-NC 3.0 IGO with
  "Credit: ESA", as a data carve-out recorded in the repository's THIRD-PARTY-NOTICES.
- *Assumed 2026-12-04.* RGBA32F render targets are available on the operator's Android
  devices. If not, the fluid is unavailable there and the star stays a point (T22, T31).
- *Observed 2026-12-04 (T09).* vitest hides `console.log` from passing tests. To see what a
  test measured, run it with `--silent=false` (for example
  `npx vitest run tests/data --silent=false`).
- *Observed 2026-12-04 (T13).* `localStorage` is undefined in Node 24 under vitest here; stub it.
  Importing one test file from another registers its tests twice: put shared helpers in a
  file not named `*.test.ts`.
- *Observed 2026-12-04 (T12).* Two files in one folder whose names differ only in case
  (`Quantity.tsx`, `quantity.ts`) fail `tsc` on Windows (TS1149). Python heredocs halve
  backslashes too, as shell heredocs do.
- *Observed 2026-12-04 (T03).* A formula such as `2 a*/x^3` inside a `/* */` comment closes the
  comment and breaks everyone's typecheck. Use `//` comments for formulas.
- *Observed 2026-12-04 (T01).* Reading back an RGBA16F or R32F target as RGBA/FLOAT stalls on
  ANGLE's Vulkan back end; the kit reads the native format and converts on the CPU. Headless
  Firefox reports a 911x512 screen behind a 1280x900 window, and logs console warnings for a
  failed shader and a lost context.
- *Observed 2026-12-04 (T02).* GPU `asin`, `acos` and `sin` were good to only about 1e-4 on both
  D3D11 and SwiftShader. Keep trigonometry out of precision-critical shader paths.
- *Observed 2026-12-04 (T02).* The superposed Kerr-Schild metric stops being Lorentzian between
  close holes (equal masses, midpoint, below about 8 M separation). `metricIsLorentzian`
  detects it; observer frames there fall back to the dominant hole.
- *Observed 2026-12-04 (T09).* JPL's "Approximate Positions of the Planets" no longer lists
  Pluto (its row comes from the archived 2018 file), and the element rows of the outer planets
  track the system barycentre, not the planet about the Sun.
