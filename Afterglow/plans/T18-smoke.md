---
id: T18
title: Smoke test and capture scripts
status: in-progress
owner: orchestrator (Claude Fable 5.2)
owns:
  - scripts/smoke.mjs
  - scripts/serve.mjs
  - scripts/shot.mjs
  - scripts/clip.mjs
depends: [T00, T14]
updated: 2026-12-03
---

# T18 Smoke test and capture scripts

## Goal

The check a visitor would make (architecture §10): the production build, served under
`/afterglow/` as GitHub Pages serves it, in GPU Chromium at a desktop and a phone size, driven
through the real controls and read through the small hook the app exposes. The repository's
gate runs it for every challenge. Also the scripts that take the README's pictures and clip.

The orchestrator writes this one itself: it is the test that judges what the builders built.

## Approach

- `scripts/serve.mjs`: a static server that mounts a build under `/afterglow/` and nothing at the
  root, so an absolute URL in the build fails here as it would on Pages.
- `scripts/smoke.mjs`: one ASCII line per check, then `smoke: PASS` or `smoke: FAIL`.
  - A visitor's path, at 1440x900 with a mouse and at 390x844 with touch: boot; no request
    outside the subfolder; no sound before the start button; the first demo opens and plays (the
    position advances, the analyser hears it); the scene is on screen, not blank, and moves; the
    space bar stops; a step toggled by keyboard and a knob turned by keyboard each change the
    song and undo in one step; nothing overflows; every control in the export dialog has a name
    the browser can compute; a reload keeps the song and waits for the gesture again; no page
    error.
  - On the desktop pass, every take-away is downloaded and read back: the copied link opened in
    a new page gives the same song; the WAV is 16-bit stereo at 48 kHz, as long as the song plus
    its 4 s tail, and not silent; a short video is a WebM or MP4 by its first bytes; the song
    file is an Afterglow song file.
  - Then the software renderer, as a stand-in for a device with no usable GPU: the studio must
    still start, play and be heard.
- Controls are found by role and accessible name, as a screen reader finds them. State is read
  through `window.afterglow` (`src/app/hook.ts`).

## Checks

- `npm run build && npm run smoke` prints `smoke: PASS` on the committed tree.
- A build of an export of `HEAD` is what is tested before a commit is called releasable, not
  the working tree, which other agents may be editing.

## Progress

- [x] `serve.mjs`
- [x] `smoke.mjs` written and run against a build of the committed tree
- [x] `smoke: PASS` on the first version: a build of an export of commit 5723835 (demos wired
  in), 2026-12-03 20:50, 36 s, every check in all three passes. On the same export
  `npm run check` passed as CI runs it: 59 files, 994 tests.
- [x] `shot.mjs` and `clip.mjs` for the README's pictures and lead clip (2026-12-04, from a build of
  the verified HEAD: eight pictures under 300 kB each, the clip 3.51 MB)

## Decision log

- 2026-12-03. The smoke test requires the demo songs (at least six, and the first must open and
  be heard). Before they were wired in, it played the empty default song and correctly reported
  silence; that was left as a failure, not excused with a flag.
- 2026-12-03. Things are found by accessible name. The first version found the scene canvas by
  guessed fragments of class names and missed the phone's (`ag-sv__canvas`); all three scene
  canvases carry `role="img"` and a name beginning "The scene:".
- 2026-12-03. The names in the test were taken from the running studio (a probe that listed the
  roles and names the page exposes), not from reading the components' source.
- 2026-12-03. The export dialog's controls are checked for names with the browser's own
  computation (`getByRole(role, { name })`), after a probe of the orchestrator's that read only
  `aria-label` and inner text wrongly suggested an unnamed text field.
- 2026-12-03. While other agents edit the working tree, the build under test is made from
  `git archive HEAD` in a scratch folder, with a junction to the installed `node_modules`.
- 2026-12-03. Since the engine's second revision each revision is tested as a candidate commit
  before it is committed: `HEAD` exported, that revision's files copied over it, then
  `npm run check`, the build and this smoke test. A unit's own gate had passed while a demo
  render test elsewhere had gone stale.
- 2026-12-03. The knob check presses one key, not three: three presses passed only while
  separate gestures were merged into one undo step, which a review found to be a defect.
- 2026-12-03. The space-bar rule is checked as a visitor meets it: after a click or a tap on the
  step grid Space plays and changes no step; with the grid reached by keyboard it toggles a
  step and does not play. The check undoes exactly the edits it made.
- 2026-12-04. The pictures and the clip are taken of the running studio with real audio, never
  composed by hand. The clip's frames are JPEG screenshots (PNG halved the rate at which frames
  could be taken), resampled to 10 per second; the scene's film grain made the GIF too large
  until a denoise ran before the palette (see the numbers in `clip.mjs`).
- 2026-12-04. The smoke test writes a part with "Write this part" at both sizes and undoes it.
