---
id: T16
title: Instrument, mixer and effects panels
status: done
owner: Opus
owns:
  - src/ui/panels/
  - tests/ui/panels/
  - dev/panels.html
  - dev/panels.tsx
depends: [T00, T08, T10, T12]
updated: 2026-12-04
---

# T16 Instrument, mixer and effects panels

## Goal

Where sound is shaped (architecture §7). Three components, each taking `{ app }` where `app` is
`{ store: Store; host: AudioHost }` (`src/app/app.ts`, written by T14 in parallel: import the
type only, and build your dev page with your own store and a fake host):

- `InstrumentPanel`: the selected track's instrument, drawn from its `ParamSpec` table.
- `MixerPanel`: a strip per track and the master.
- `FxPanel`: the effects rack.

## Approach

Everything is drawn from data: the instrument's table comes from
`REGISTRY.instruments[track.kind].params` (`src/dsp/registry.ts`), the rack's from
`REGISTRY.fx.params` plus `ENGINE_FX_PARAMS`, the strip's from `MIX_PARAMS`. Controls are the kit's
(`ParamGroup`, `Knob`, `Fader`, `Meter`, `Toggle`, `Segmented`, `Select`; read
`src/ui/kit/index.ts` and its gallery `dev/kit.tsx` for how they are used). While a control
moves call `store.nudgeParam(target, id, value)` (sound only); when it is released call
`store.edit(label, song => op(song, ...), { coalesce })` once, so a drag is one undo step.

### InstrumentPanel

- Header in the track's role colour: track name, instrument kind (`Segmented` or `Select`:
  drum machine, analog synth, FM synth; changing it asks first when parameters would be lost),
  and the **preset browser**: the current preset's name with previous and next buttons, and a
  list (a `Menu` or `Sheet`) of `presetsFor(track.kind, track.role)` grouped by role tag with
  each preset's blurb; picking one applies `setTrackParams(id, preset.params, preset.name)` (and
  the preset's `arp` when it has one) and auditions a note or a short phrase. A "changed" mark
  when parameters differ from the preset.
- Body: one `ParamGroup` per `group` of the table, in table order, wrapping responsively. The
  subtractive synth has about 45 parameters in 8 groups, the FM synth about 40 in 7, the drum
  machine about 60 in 14: on a phone and for the drum machine show groups as an accordion or
  tabs (for drums: one lane at a time, chosen by a row of lane pads that also audition the drum),
  so no panel is a wall of knobs. For the FM synth draw the chosen algorithm as a small diagram
  from `FM_ALGORITHMS` (`src/dsp/fm`), if that export exists.
- Small live displays where they explain the sound, drawn on a canvas from the parameter values
  alone (no audio needed): the envelope shapes (ADSR curves), the filter's response curve
  (cutoff and resonance), the oscillator waveform. Keep them cheap and optional per group.
- **Arpeggiator** group for non-drum tracks: on/off, mode, rate (names: 1/32, 1/16T, 1/16, 1/8T,
  1/8, 1/4), octaves, gate; edits `setArp`.
- An on-screen way to hear the sound: a one-octave-and-a-half keyboard strip (in key when key
  lock is on) or, for drums, the lane pads; pointer down auditions, up releases; computer keys
  A W S E D F T G Y H U J K play notes while the panel has focus.

### MixerPanel

- One vertical strip per track in the role colour: name, level `Fader` with a `Meter` beside it
  (peaks from `host.onFrame`, written to the meter without re-rendering the tree), pan `Knob`,
  mute and solo `Toggle`s, send knobs (chorus, delay, reverb), pump, low cut. A master strip:
  stereo meter, gain-reduction meter, `master.gain`.
- On a phone: strips scroll horizontally with faders tall enough to use, or a compact list with
  horizontal faders; choose what works at 390 px and say which in the Decision log.
- Double-click or double-tap a control to reset it.

### FxPanel

- `ParamGroup`s for chorus, delay, reverb, compressor, tape, master and pump, with a preset
  `Select` from `FX_PRESETS` (applies with `setFx` for each id in one edit).

### Presets before T12 lands

`src/presets/index.ts` may not exist when you start, or may be empty. Its interface is fixed in
`plans/T12-presets.md`. Import it; if it is missing, make no file there: tell the orchestrator,
and build against a local fake of the same shape in your dev page until it appears.

## Interfaces

`src/ui/panels/index.ts` exports `InstrumentPanel`, `MixerPanel`, `FxPanel`.

## Checks

- `tests/ui/panels/` (Node): pure helpers (grouping a table by `group`, envelope and filter curve geometry, preset "changed" detection, key-to-note mapping for the keyboard strip in and out of key lock).
- In Chromium by a script of your own in `shots/` (dev server on port 5246, page `dev/panels.html` with a store holding a song with all three instrument kinds and a fake host that records calls), at 1440x900 and at 390x844 with touch: every parameter of every instrument and of the rack has a working control; dragging one calls `nudgeParam` many times and `edit` once, and undo restores the value; choosing a preset changes the parameters and the name, and "changed" appears after a tweak; the kind switch asks first; mute and solo and faders change `store.song`; meters move with fake frames; the keyboard strip sends note on and off; no horizontal page overflow on the phone and no control smaller than 40 px to the touch; accessible names on everything; no console errors.
- Screenshots of the three panels for each instrument kind at both sizes, looked at and improved at least twice.

`npm run check:task -- T16` passes.

## Progress

- [x] helpers and tests
- [x] instrument panel, preset browser, arpeggiator, keyboard strip
- [x] live displays
- [x] mixer
- [x] effects
- [x] browser checks at both sizes; screenshots reviewed twice

## Decision log

- 2026-12-03. The panels take `{ app }` typed by their own `AppLike { store; host }` in
  `src/ui/panels/types.ts` (type-only imports), not the app's type, so they do not depend on
  `src/app/` (orchestrator's correction to this plan).
- 2026-12-03. Presets come through `src/ui/panels/presetSource.ts` only. It held local samples
  while `src/presets` was missing and now re-exports `presetsFor`, `findPreset`, `FX_PRESETS` and
  the two types from it; the panels never import `src/presets` directly.
- 2026-12-03. Groups are drawn by an own `Group` component, not the kit's `ParamGroup`: it needs a
  slot for a drawing and the FM diagram, and a knob grid whose column count comes from
  `balancedColumns(n, fit)`, so a phone never leaves one knob alone on a row. It reuses the kit's
  controls, `controlFor` and `controlName`.
- 2026-12-03. Enums of up to 4 options and 24 characters are a Segmented control (the kit's
  limit is 18), so the four oscillator waves sit side by side; longer ones stay a Select.
- 2026-12-03. Accessible names are "<group> <label>" except when the label already starts with
  the group ("Pump time" in group Pump), and FM operators are prefixed "Operator n".
- 2026-12-03. Drawings are chosen from the ids (`displayFor`): .a/.d/.s/.r envelope, filter.cutoff
  with filter.res, a "Shape" enum naming waves, else a ".decay" in seconds (drum lanes, reverb).
  "Sub shape" in the Mixer group gets none: it is not that group's sound.
- 2026-12-03. A value being dragged is drawn from `useLiveValues`, tagged with the stored value it
  started from; when the stored value changes (commit, undo) the live one is ignored, so a gesture
  that ends without a commit can never hide the song.
- 2026-12-03. Below 700 px of panel width the instrument (and below 640 px the rack) folds its
  groups into an accordion with one group open, measured on the panel with a ResizeObserver, not
  the window, so the shell can place the panel anywhere.
- 2026-12-03. Drum machine: one lane at a time behind twelve pads (6 by 2 on a phone); a pad plays
  on pointer down and also on a pointerless click (keyboard, assistive technology); pads flash by a
  Web Animation, also from the engine's frame note-ons, without re-rendering. Computer keys A W S E
  D F T G Y H U J play lanes 1 to 12.
- 2026-12-03. FM synth: the routing diagram's operators are buttons that choose the operator
  shown (with a 1-4 Segmented beside it); one operator is shown as pitch, level and envelope
  groups. The fixed-pitch knob is dimmed unless the ratio is "Fixed Hz", but stays usable.
- 2026-12-03. Keyboard strip: without key lock a piano of 1.5 octaves (C to F, one octave and a
  top C on a phone); with key lock only notes of the key from its root (11, or 8 on a phone), and
  the computer keys A S D F G H J K play successive notes of the key while W E T Y U are silent,
  so every key sounds in key. Z and X shift the octave. On a coarse pointer black keys are at
  least 40 px wide.
- 2026-12-03. Picking a preset applies its parameters and, for synths, its `arp` when it has one,
  in one edit, then auditions it (a drum groove, a chord for pad and chords roles, else root,
  fifth, octave in the song's key). "Changed" compares every parameter's effective value with the
  preset's. The list stays open while auditioning; "Undo my changes" re-applies the preset.
- 2026-12-03. Changing the instrument asks first when the track has its own parameter values, or
  when it moves to or from drums with notes in its clips (setTrackKind squeezes pitches into the
  lanes). It then applies the new kind's first preset for the track's role in the same edit.
- 2026-12-03. Mixer on a phone: a list of rows (name, mute, solo, a button that opens pan, low
  cut and the four sends, and a horizontal level fader with its meter under the thumb), not
  scrolling strips: the fader runs the full width and scrolling never fights a fader drag.
  Wide, strips stand side by side as one console sized to its strips.
- 2026-12-03. Master strip: stereo meter, gain reduction and pump bars (from `frame.reduction`
  over 12 dB and `1 - frame.duck`) written as transforms, and `master.gain` from the rack.
- 2026-12-03. A rack preset sets every rack id (its value or the default) in one edit; the pump
  (`duck.*`) only when the preset names it. The rack setting menu shows "Own settings" when the
  rack matches no preset.
- 2026-12-03. Verified: `npm run check:task -- T16` PASS (32 tests). `shots/t16-check.mjs` in
  Chromium on the dev page at 1440x900 and 390x844 with touch: 83 checks passed, covering every
  parameter of the three instruments and the rack, drag and undo, presets, the kind dialog, arp,
  keys, pads, mixer and meters, 40 px targets, names, overflow and console errors.
- 2026-12-04. The master strip sits outside the mixer's sideways scroller (`agp-mixer__desk` >
  `agp-mixer__scroll` > `agp-mixer__tracks`, then the master), because visitor QA found it cut off
  at the drawer's right edge at 1440x900 (six strips and the master are 828 px in a 790 px
  drawer). Only the track strips scroll; the desk is never wider than the panel. On a phone the
  list layout is unchanged. Checked in Chromium (`shots/fix-polish/probe.mjs`): master whole at
  1440x900 (1298 to 1430 in a drawer ending at 1431) and 1280x720, and the master row inside
  390 px on a phone.

## Revision 2 (2026-12-03): review findings

Two independent reviews of the view layer by the other model (Codex Astra) are in
`docs/reviews/ui-review-a-20261203.md` (findings A1 to A25) and
`docs/reviews/ui-review-b-20261203.md` (B1 to B22). Each finding has a file, a line, what is
wrong, a demonstration and a suggested smallest fix. The demonstrations are in
`shots/review-ui-a/` and `shots/review-ui-b/`; the orchestrator re-ran them (15 failing and 7
passing; 20 failing and 7 passing, as reported). Eight findings were made by both reviewers
independently.

For every finding listed below: fix it and move its demonstration into this plan's tests as a
regression test (keep the assertion as strict as the reviewer wrote it), or decline it here with
the reason and the evidence. A finding marked "by reading" has reproduction steps instead of a
test: fix it, write a test for the logic where one is possible, and check it in the browser.
A demonstration is never dropped because it fails.

In the orchestrator's order of what a visitor would notice:

1. **B14** A preset audition can leave a note held for good when the panel is left while its
   phrase plays: release what the phrase started when it is cancelled or the panel unmounts.
2. **B12** Two different controls released within 800 ms become one undo step, so the first
   value is skipped: a finished gesture is its own undo step in the instrument, mixer and
   effects panels (the kit already commits once per gesture; do not coalesce commits).
3. **B19** The arpeggiator's gate knob stops at 5% where the song allows 0: the knob covers 0 to
   100% (the contract's comment now says the gate is 0..1 with a 1 ms floor in the engine).
4. **B18** The locked bass key strip can start on the wrong degree at the bottom of the range.

Progress:

- [x] B14, B12
- [x] B19, B18
- [x] the first version's browser checks (`shots/t16-check.mjs`) still pass at both sizes

Decision log (revision 2):

- 2026-12-03. **B14 fixed.** The panel keeps the pitches its audition phrase has started and not
  yet released (`phraseNotes`, added by the note-on timer, removed by the note-off timer).
  `stopPhrase` clears the timers and releases those pitches; it runs when another preset is
  picked (`audition`), when the instrument changes (`changeKind`, now before the edit, so the
  note-offs reach the instrument that played them), and on unmount, which is also how a track
  change ends it (the instrument is keyed by track id). Drum hits are one-shots and are not
  tracked. Regression tests in `tests/ui/panels/handlers.test.ts`: the review's
  "unmounting a preset audition releases a note that has already started" (as written), "picking
  another preset releases the notes the first audition started", "cancelling the phrase by
  changing the instrument releases the notes it started", "choosing another track ends the panel
  of the first and releases its audition", "a preset audition left to finish releases each of its
  notes once".
- 2026-12-03. **B12 fixed.** No commit in the instrument, mixer or effects panels passes a
  coalescing key any more (instrument parameters, arpeggiator, strip controls, master gain, rack
  knobs): the kit commits once per finished gesture, so each commit is one undo step, and a drag
  stays one step because the kit commits only on release. Regression tests in
  `tests/ui/panels/handlers.test.ts`: the review's "two separately committed knob values can be
  undone separately" and "the mixer master fader and effects gain knob each keep their own undo"
  (both as written), "two instrument knobs released within 800 ms undo separately", "one drag of
  a knob is one undo step", "two mixer strip controls, and two gestures on one fader, undo
  separately", "two effects knobs released within 800 ms undo separately", "arpeggiator changes
  are each their own undo step". The kit's keyboard gesture ends on key up, so separate arrow
  presses are separate steps; a held arrow key is one.
- 2026-12-03. **B19 fixed.** `ARP_GATE_SPEC.min` is 0 (the song allows 0; the engine floors the
  gate at 1 ms). Regression tests in `tests/ui/panels/logic.test.ts`: the review's "the gate knob
  can represent and restore a valid zero gate" (as written), "the gate knob covers 0 to 100
  percent".
- 2026-12-03. **B18 fixed** (rule set by the orchestrator after a first fix that started every
  strip on the tonic above its base, which moved most strips up nearly an octave). `scaleRun`
  starts on the highest tonic at or below `base`, as the first version did (A minor: bass strip
  from A1, pitch 33; other roles from A3, pitch 57); only when that tonic would be below 0 it
  starts on the lowest tonic at or above `base` (A major pentatonic at base 0: pitch 9, where the
  first version started on pitch 1). Pitches above 127 are left out. An octave shift moves the
  strip by exactly 12, except at the bounds: at the bottom, where the tonic below would be under 0,
  the lower strip starts on the same tonic as the one above, so the shift does not move it (A
  major pentatonic at bases 12 and 0 both start on 9); at the top the strip has fewer notes, cut
  at 127. The first version's helper assertion (57) is unchanged. Regression tests in
  `tests/ui/panels/logic.test.ts`: the review's "a locked bass strip starts on the tonic in the
  requested lowest octave" (as written), "a locked strip starts on the highest tonic at or below
  its base, else the lowest above it", "an octave shift moves a locked strip by 12, except at the
  0 and 127 bounds", "a locked strip near the top of the range stops at pitch 127".
- 2026-12-03. `dev/panels.tsx` has an "Instrument" toggle (and `window.__panels.instrumentShown`)
  that unmounts the instrument panel, for the browser check of leaving the panel mid-audition.
- 2026-12-03. Verified in Chromium: `shots/t16-check.mjs` 83 of 83 at both sizes;
  `shots/t16r2-extra.mjs` 66 of 66 (each of the four audition exits on a bass and a pad track
  releases the sounding phrase notes at once and note-ons balance note-offs; two knobs, two
  faders, two rack knobs and one knob turned twice undo step by step; the gate reaches 0; the
  locked bass strip starts on A1, after the B18 rule above). Against the committed code the same script failed 30 checks.
  In the studio with real audio, after a preset pick and an immediate tab switch the analyser
  level fell under 0.01 in 981 ms (pad, release 1.3 s) and 841 ms (bass, release 0.16 s); one
  note of the same bass sound released by hand took 912 ms, so the bass's tail is the level
  measure's own, not a held note. With the committed panel the pad never fell silent in 10 s.
