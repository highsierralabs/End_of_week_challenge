---
id: T11
title: Challenge a friend
status: todo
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

## Decision log
