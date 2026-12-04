---
id: T19
title: The composer in the studio
status: planned
owner: Opus
owns:
  - src/ui/compose/
  - tests/ui/compose/
  - dev/compose.html
  - dev/compose.tsx
depends: [T00, T08, T09, T10, T15]
updated: 2026-12-03
---

# T19 The composer in the studio

## Goal

The operator chose, in the second round of questions, a studio in which a visitor with no
training can ask the composer to write or vary any part. The architecture promises it (§6: the
studio uses the composer "for 'new song', for 'write this part again' and for 'vary'"). The
first version has the new-song dialog and nothing else: two independent reviewers flagged that
the clip editor offers neither action (finding A24). This task builds them.

One component, `PartActions({ app })`, which the orchestrator mounts in the clip editor's
toolbar slot (`ClipEditor`'s `toolbarExtra`). It acts on the clip selected in the store.

## Approach

`app` is `{ store: Store; host: AudioHost }`: declare the prop type in your own folder, as the
other views do. Everything musical comes from `src/composer` (read its index and its plan): you
build the context it needs from the song and call it. All edits go through `store.edit`, one
undo step per action.

### What a visitor gets

- **Write** (the kit's sparkle icon, label "Write this part"): opens a small popover on a wide
  screen and a sheet on a phone, with:
  - the style to write in (the composer's `STYLES`, by label and blurb). The song does not store
    a style, so the default is the style whose tempo range holds the song's tempo (the nearest
    when none does); the choice is remembered for that song for the visit (and in the storage
    preferences, keyed by the song's id);
  - how busy: calm, medium, busy (the composer's `energy`: 0.3, 0.6, 0.9);
  - one button that writes the part, replacing the clip's notes. Pressing it again gives another
    idea (a new seed each time, derived from the song's seed, the clip's id and a counter, so a
    visit is repeatable from the same state and never needs `Math.random`).
- **Vary** (label "Vary this part"): changes the notes that are there, a little or a lot (the
  composer's `amount`: 0.25, 0.6), keeping the part's character. Disabled, with a reason, when
  the clip is empty.
- After either, the part plays if the song is playing (nothing to do: the store sends the song),
  and a short message says what was done ("Wrote a bass part in the outrun style. Undo brings
  the old one back.").

### What it must get right

- **The part's role and instrument.** Compose by the track's role; on a drum-machine track
  always compose drums, whatever its role says. For an arpeggio track use `composeArp` and apply
  the arpeggiator settings it returns in the same edit.
- **Chords.** The composer writes against the section's chords (`section.chords`, in 16th steps
  from the section's start). When the section has none, write a progression first with
  `composeProgression` and store it on the section in the same edit, and say so, naming the
  chords. Never change chords that are already there: the other tracks' parts were written
  against them.
- **Length.** A clip loops inside its section, so a part written against the first bars' chords
  clashes later if the clip is shorter than the progression. Write for the whole section when
  its length is a clip length (1, 2, 4 or 8 bars) and set the clip to that length in the same
  edit; otherwise write for the longest clip length that fits, against the chords from the
  section's start. Say when the clip's length was changed.
- **The clip is shared.** A clip can be assigned in several sections. Writing it changes it
  everywhere it plays: say so when it is used in more than one section, and write against the
  section that is selected.
- **Key lock and key.** The composer writes in the song's key; nothing else to do, but test it.
- **The cap and the other rules.** The result goes through the state layer's edits like any
  other; a result the state layer refuses is reported, not swallowed.
- **Controls** are the kit's, found by role and name, usable by keyboard and by touch, at least
  40 px on a phone. Space follows the studio's rule (it plays unless focus came by keyboard).

### Structure

- `logic.ts` (pure, tested in Node): choose the default style from a tempo; build the composer's
  context from (song, section, track, clip, options); the seed for the n-th idea; the chords for
  a clip's span; the clip length to write; the edit as one `(song) => song` function for Write
  and one for Vary; the message for each outcome.
- `PartActions.tsx` and its CSS: the two buttons, the popover or sheet, the messages.
- `index.ts`: exports `PartActions` and the prop type.
- `dev/compose.html` + `dev/compose.tsx`: a real store with a song of several roles (drums,
  bass, chords, arp, lead, pad), one section with chords and one without, the clip editor from
  `src/ui/editors` with `PartActions` in its toolbar slot, and a text dump of the selected
  clip's notes as names per bar so a reader can see what was written.

## Interfaces

`src/ui/compose/index.ts` exports `PartActions` (`{ app }`) and `AppLike`.

## Checks

- `tests/ui/compose/` (Node), for every role and every style, over 20 seeds: Write gives notes
  inside the clip, sorted, in the song's key, in the role's register (as the composer's own
  tests define it), and the song still passes `repairSong` unchanged; it is one edit (one undo
  restores the song exactly); the same state and counter give the same notes and the next
  counter gives different ones; a section with no chords gets a progression that covers it
  exactly and the part follows it; existing chords are never changed; the clip length rule; a
  drum-machine track gets drum lanes whatever its role; an arpeggio track gets its settings;
  Vary with an empty clip does nothing and says why; Vary keeps the note count within a factor
  of two and stays in key; the default style for each demo song's tempo.
- In Chromium by a script of your own in `shots/` (dev server on port 5250, page
  `dev/compose.html`), at 1440x900 and at 390x844 with touch: Write on each role changes the
  clip and the piano roll or step grid shows it; Undo restores it in one step; pressing Write
  again gives a different part; Vary changes some notes and not all; the section without chords
  gets chords and the message names them; every control has an accessible name; nothing
  overflows on the phone; no console errors.
- Then in the assembled studio on the same server (`/`, with `--autoplay-policy=no-user-gesture-required`
  and the start button clicked): this needs the orchestrator's wiring, so do it through your dev
  page only, and say so. Read what was written for three roles as note names and say plainly
  whether it reads as music.
- Screenshots of the popover and the sheet at both sizes, looked at and improved at least twice.

`npm run check:task -- T19` passes.

## Progress

- [ ] logic and its tests
- [ ] the two actions, popover and sheet
- [ ] dev page; browser checks at both sizes
- [ ] screenshots reviewed twice

## Decision log
