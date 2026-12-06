---
id: T11
title: Challenge a friend
status: done
owns:
  - src/challenge/
  - tests/challenge/
depends: [T05, T07]
---
## Goal
Turn the lab into a way to make puzzles: hide a room, press "Make a challenge", send the link; the
friend opens it, sees the site and the goal ("someone hid a room in this pyramid: find it"), places
telescopes, counts, marks and digs, and is told how close they got. Replay and sharing for a
published game; no server, no account: everything is in the link.

## Approach
- `src/challenge/` holds the pure part: encode/decode/validate of the challenge payload (site id,
  up to 3 hidden bodies with shape, size, position and material, a short title of at most 40
  characters, version), size limits (a link under about 2 KB), hostile-input hardening in the style
  of the existing share link validator (src/game/share.ts), and the synthetic `LevelDef` a
  challenge plays as (answer `locate` on the first body, sign from its material, tolerances from its
  size, all pads allowed, up to 4 telescopes, no par: stars are by precision only, no weather, no
  live meter, hints that say what a challenge can say).
- Co-edits while the owners of src/game, src/ui and src/app are idle (log them in plans T05, T07):
  the lab gets "Make a challenge" (title field, a preview of what the friend sees, copy link with
  the same fallbacks as the share link), the router gets `#challenge=<data>`, the store gets
  `openChallenge(hash)` through the existing `openShareLink` path or a sibling, the result card says
  "Challenge solved / missed" and keeps the friend's distance and detector-days. A challenge never
  writes stars to the saved campaign progress and never reveals the secrets in the page text before
  the dig.
- Words: plain. The friend is told it is a challenge made by someone, never who.

## Done when
- Round trip in a real browser: make a challenge in the lab, open the link in a fresh context,
  solve it, and a wrong claim is judged; hostile payloads (huge, NaN, wrong site, extra bodies,
  unknown materials, `__proto__`) are rejected or clamped without a blank page; the smoke test
  gains a challenge check; `npm run check:task -- T11`.

## Progress
- **Done (2026-12-05).** `src/challenge/` (pure): `payload.ts` (the link, its hardening, the title
  cleaner), `level.ts` (the synthetic level, the computed hints, the judging call), `index.ts`. In
  the lab, "Challenge a friend" (name of up to 40 characters with a counter, a preview of what the
  friend sees built from the same `challengeLevel`, warnings, "Make the challenge link", the same
  copy box and fallback as the share link). `#challenge=<data>` in the router (Back goes to the
  title). The friend gets a level with no par, no stars, no weather, no live meter, no reveal switch,
  four telescopes on any pad; the result card says "Challenge solved" or "Missed" with the marker's
  distance from the middle and the detector-days, and offers Look around, Try again and Make your
  own. Nothing is saved: no stars, no wrong-claim count, no daily progress.
- **Tests.** `tests/challenge/` (payload: round trip, canonical form, size, 36 hostile links;
  level: words, hints, tolerances, judging; store: open, solve, miss, nothing saved, retry, link
  from the lab; ui: the maker, the friend's screen at desktop and phone layouts, the result card),
  router cases in `tests/app/router.test.ts`.
- **Smoke.** A `challenge` section in `scripts/smoke.mjs`: the lab makes the link by the page's own
  buttons, a fresh browser context opens it, misses, tries again and solves it from the secret in
  the decoded link, nothing is saved, six kinds of tampered link land on the title with the line
  of words and a clean address. `MUONHUNT_DIST` tests another build than `dist/`.
- **Checked in the production build** (a private copy, `vite build --outDir`), at 1920 x 1080 and
  390 x 844: the maker with its preview and link, the friend's level, the marker, "Challenge solved",
  "Missed", and a tampered link on the title with its toast.
- **Co-edits** (logged in plans T05 and T07): `src/game/store.ts` (`openChallenge`, `challengeLink`,
  no `record()` for a challenge, `startLevel` follows a challenge id), `src/ui/*` (LabEditor, ResultCard,
  LevelScreen, CountDock, App, names), `src/app/router.ts` and its test fakes, `scripts/smoke.mjs`.

## Decision log
- **The challenge is a level, not a screen.** It plays as an ordinary `screen === 'level'` with a
  synthetic `LevelDef` whose id is `challenge-` plus the link's data. The id carries the link, so
  the router derives the address from what is on screen, a retry replays the same sky (the seed is
  the id's hash), and nothing needs a new store field. The store never writes progress for it.
- **Words and hints are made from the site and the kinds, never from the positions.** Tested: the
  level's text is identical wherever the same kinds are hidden. The thin-rock hint is the least
  rock along any pad's own axis (the geometry's `opacityAlong`); the others teach the colors, two
  viewpoints, and the search box of the site.
- **The answer travels in the link.** A friend who decodes it can read the secret (the smoke test
  does, as a test). The maker is told so, in one line; this is a game between friends, not a lock.
- **Tolerances.** Right within 0.75 of the target's mean half-size of its surface (never under a
  voxel and a half, never over 6 m); precise within its mean half-size of its middle. With no par,
  a right and precise answer shows as two stars in the judging call; the card does not show stars.
- **Later bodies cover earlier ones** (the contract's rule): a first body buried under a later one
  is not hidden, so such a link is not made and not opened. The same rule now applies to the lab's
  judging (`src/game/effective.ts`).
- **The link's limits.** Version 1, at most 1500 bytes of JSON and 2000 characters, 1 to 3 bodies,
  numbers finite, sizes positive, then clamped into the site by the same `sanitizeSecrets` as the
  share link; an unknown site, shape, kind or version rejects the whole link. Titles are NFKC,
  letters, digits, spaces and `.,!?':;()-` only.
- **Revision (2026-12-06, plan T05 revision 4).** `challengeProblem` joins "buried" as a reason a challenge is not offered or opened: the first
  body must leave a trace in the counts (different in density from the site where it lies) and lie in the field of a pad's
  telescope above its horizon. `buildChallenge` now returns `{ challenge, dropped, problem }` (null only when nothing can be
  hidden or the site is unknown); the maker shows `problem` and disables the link. Tests in `tests/challenge/payload.test.ts`.
