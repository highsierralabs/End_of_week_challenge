---
id: T19
title: The composer in the studio
status: done
owner: Opus
owns:
  - src/ui/compose/
  - tests/ui/compose/
  - dev/compose.html
  - dev/compose.tsx
depends: [T00, T08, T09, T10, T15]
updated: 2026-12-04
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

- [x] logic and its tests
- [x] the two actions, popover and sheet
- [x] dev page; browser checks at both sizes
- [x] screenshots reviewed twice

## Decision log

- The section written against is the selected one when the clip plays there, else the first
  section the clip plays in, else (a clip no section uses) the selected one: a clip that does not
  play in the selected section would otherwise give that section chords it never needed.
- The composer gets the section's chords over the written span from step 0, each lasting to the
  next, the last cut at the span's end (`chordsForSpan`); a gap in hand-written chords keeps the
  chord before it. Only the composer's context is changed; the stored chords never are.
- A progression is written only for a section with no chords, over the whole section, in the same
  edit, from its own seed (`ideaSeed(song seed, section id, counter, 'chords')`).
- Clip length: before lengthening, the clip is emptied in the same edit, because `setClipBars`
  repeats the old notes and refuses when that passes the cap (2,048).
- Seeds: `ideaSeed` is FNV-1a over "song seed|clip id|counter|purpose" with a final mix. Counters
  are per clip for the visit, kept in the module so a remount of the editor's toolbar keeps them.
- A press must give a new idea. Write compares ideas by `ideaKey` (pitches, times and lengths,
  the clip length, and on an arpeggio track the arpeggiator settings; not velocity), skips ideas
  equal to the clip's or to the last eight written for that clip, tries up to 12 seeds, and when
  none is new says so plainly ("It is one of the earlier ideas again: these chords leave a chord
  part few choices."). Measured on the dev song over 30 seeds, 5 styles, 6 roles and 4 presses
  each: 141 of 3,600 presses ended there, all held parts (arp, dreamwave chords) but one bass.
- Vary: when a seed changes nothing, up to 24 seeds are tried. The composer (Revision 2) edits
  whole positions of a two-bar cell and always one "featured" position, so a part with few
  positions can change every note at 0.25; "a little" takes the first variation changing at most
  half the notes, else the one changing fewest. "A lot" takes the first change.
- A synth track whose role says drums gets a bass line (it cannot play drum lanes); a drum-machine
  track always gets drums, whatever its role says.
- Messages: Write's says what was written, in which style, the chords added (named with
  `NOTE_NAMES` and `CHORD_SUFFIX`, sharps only as the contracts print them), a changed length,
  the other sections it plays in ("the other Chorus" when names repeat), and what Undo does.
  Vary's says how many of the notes changed. "Another" from the second idea on.
- Wide screens (900 px and up, the studio's own breakpoint) get a non-modal popover in a portal
  that keeps the panel open for "Write another" and offers Undo while nothing else changed the
  song since. Phones get the kit's Sheet, which hides the editor behind its scrim, so a
  successful write closes it and says what happened in a toast; Undo is then the studio's.
- Space follows the studio's rule inside the panel too, because `src/app/shortcuts.ts` leaves
  every dialog's keys alone: Space plays unless the panel was reached by keyboard (the opening
  click had `detail` 0, or Tab or an arrow was used in it). Both halves of the key are stopped.
- Vary on an empty clip stays focusable (`aria-disabled`, a described reason) and says why when
  pressed, so the reason reaches touch and keyboard users too.
- Style default: the style whose tempo range holds the song's tempo (nearest range centre when
  several do), else the nearest range. Five of the six demo tempos fall inside a range; "Tin
  procession" (94) gets dreamwave although the demo was built as nightdrive (96 to 110).
- Browser checks ran first against a frozen build of `dev/compose.html` served on port 5250
  (`vite build` and `vite preview` with a scratch config in `shots/t19/`), because other builders'
  edits reloaded the dev page every few seconds; the final run was on the live dev server.
- 2026-12-04. The line under the style choice is `styleHint(role, style)` (logic.ts), not the
  composer's `blurb`, which describes a whole song ("Octave bass under a driving four-beat kick.")
  and read as bass-specific on Drums (QA, `shots/qa/d16-write-drums.png`). It is built from the
  same style fields the composer plays from (backbeat, bass, comp, arp, leadDensity), so it
  follows a style change without an edit here; tests check no role but bass mentions bass and
  none but drums the kick.
- 2026-12-04. Space in the panel goes through `playFromPanel` (play.ts), the shell's
  ensureSound rule: `host.start()` inside the key press when the host is neither running nor
  starting, then `store.togglePlay()`; a failed start says the host's error. Before, it called
  `store.togglePlay()` alone, which after an engine fault left the host 'failed' and nothing
  played (control run in Chromium: host stayed 'failed'). With the fix, a raised processorerror
  then Space in the panel gave host 'running' and the transport playing
  (`shots/fix-polish/probe.mjs`).
