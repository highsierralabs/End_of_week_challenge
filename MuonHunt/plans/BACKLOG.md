# Backlog: what would make Muon Hunt better

Taken most valuable first after the first version works. Each unit that is taken gets its own plan
file (T10 onwards) before it is built, and leaves the build releasable. Status words: todo,
doing, done, dropped (with the reason).

## Quality gates (done as units, repeated as the build changes)
- Q1 independent code review of the science core (Codex): done when its findings are fixed or
  answered. Status: doing.
- Q2 visitor QA in a real browser on a built copy, fresh profile, desktop and phone: a subagent plays
  the campaign as a first-time visitor and reports; fixes follow. Repeat after big changes.
- Q3 independent review of the interface and app code (Codex).
- Q4 cold-load time and frame time re-measured after every boot or shader change (an earlier build
  in this repository tripled its cold load by a late change that only a fresh-profile run caught).

## Depth
- B1 A guided tour: the first-minute story told in the 3D scene itself (cosmic ray, muon rain,
  stone, a hidden room, the radiograph forming), skippable, with captions.
- B2 The cone and the mine read less well in 3D than the pyramid (a smooth lump, a glass dome):
  give natural shapes visible rock, strata and a clear cut-away.
- B3 Sky page: what the model sky predicts for the observatory's 14 mm (2.74 cm^3) crystal against what its
  overflow channel counts, with every caveat; the page already shows the pressure fit.
- B4 A short illustrated history of muography on the Sky page (Alvarez's 1960s Khafre search,
  volcano muography, the 2017 find, reactor and cask imaging), each line sourced.
- B5 More campaign: a level that makes the visitor choose detector sizes against a budget; a level
  on the opposite sign (a dense body among voids); a second volcano question.
- B6 Lab: save and share more state; preset hidden rooms; a "challenge a friend" link that hides the
  truth and lets the friend dig.
- B7 Sound: listen-test is not possible here (no ears); keep levels conservative and say so.

## Finish
- F1 Phone and touch: real touch event run, bottom sheets, text size, 60 fps with quality low.
- F2 Accessibility: keyboard play, screen-reader text for results, reduced motion, contrast.
- F3 Wording pass over every briefing, hint and lesson: plain, short, correct, American spelling.
- F4 README with pictures, lead GIF, card image, notices, build cost.
- F5 Release: manifest entry, gate, tag; push held for the operator's review of the RHACO data.
