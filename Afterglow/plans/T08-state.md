---
id: T08
title: State: song edits, undo, store, storage, share links
status: done
owner: Astra
owns:
  - src/state/
  - tests/state/
depends: [T00]
updated: 2026-12-04
---

# T08 State: song edits, undo, store, storage, share links

## Goal

Everything between the views and the song (architecture §5): making songs and their parts,
editing them with pure functions, repairing untrusted ones, undo and redo, the signal store the
views read, saving in the browser, and the share-link codec. No DOM beyond `localStorage`,
`CompressionStream` and `location`, all behind guards so the whole layer runs under vitest in Node.

## Approach and interfaces

Files and exports (keep the names; add what you need):

- `ids.ts`: `newId(): string` (8 characters, base 36, from `crypto.getRandomValues` with a fallback).
- `factory.ts`:
  - `defaultMix(role: TrackRole): TrackMix` (sensible level, sends and pump per role: bass and pads pump, drums do not; leads get delay and a little reverb; values inside `MIX_PARAMS` ranges),
  - `defaultArp(): ArpSettings` (`on: false`, up, rate 6, 1 octave, gate 0.5),
  - `newClip(bars = 1, name?): Clip`, `newTrack(role, kind?, name?): Track` (kind defaults: drums -> `drums`, keys -> `fm`, everything else -> `sub`; one empty clip),
  - `newSection(name, bars = 4): Section`,
  - `emptySong(title = 'Untitled'): Song` (120 bpm, A minor, key lock on, a drum track and a bass track, one section using their clips, `seed` from the id).
- `validate.ts`: `repairSong(input: unknown): Song | null`. Returns a valid `Song` or null when
  nothing can be saved from the input. It never throws and never returns a song that breaks an
  invariant: version is `SONG_VERSION`; bpm, swing, key in range; at most `MAX_TRACKS` tracks and
  `MAX_SECTIONS` sections, at least one of each; unique ids (regenerate duplicates and fix the
  references); clip bars in `CLIP_BARS`; notes integer, in range, inside the clip
  (`t < bars * 96`, `d >= 1`, cut at the clip end), sorted by `t` then `p`, exact duplicates
  removed, at most 2048 per clip; drum pitches inside `DRUM_LANES`; params and fx finite numbers
  (others dropped; ranges are clamped later by the engine against each spec); section clip
  references point at clips of that track (others dropped); chords in range; strings trimmed and
  capped (title 80, names 40); unknown keys dropped. Also `isSong(x): x is Song` (cheap check).
- `ops.ts`: pure edits, each `(song: Song, ...args) => Song`, returning the same object when
  nothing changes, never mutating. At least:
  song: `setTitle`, `setBpm`, `setSwing`, `setKey`, `setKeyLock`, `setFx(id, value)`, `setViz`;
  tracks: `addTrack(role, kind?)`, `removeTrack(id)`, `renameTrack`, `moveTrack(id, toIndex)`,
  `setTrackRole`, `setTrackKind(id, kind)` (clears params), `setTrackParam(id, paramId, value)`,
  `setTrackParams(id, params, presetName)`, `setMix(id, patch: Partial<TrackMix>)`, `setArp(id, patch)`;
  clips: `addClip(trackId, bars?)`, `duplicateClip(trackId, clipId)`, `removeClip(trackId, clipId)`
  (unassigns it everywhere; a track keeps at least one clip), `renameClip`, `setClipBars`
  (doubling repeats the content, halving cuts), `setClipNotes(trackId, clipId, notes)`,
  `addNote`, `removeNotes(indices)`, `moveNotes(indices, dTicks, dPitch)`, `resizeNotes`,
  `setNoteVelocity`, `toggleStep(trackId, clipId, lane, step, velocity?)` for drum grids,
  `transposeClip`, `clearClip`;
  sections: `addSection(afterIndex?)`, `duplicateSection`, `removeSection` (a song keeps at least
  one), `moveSection`, `renameSection`, `setSectionBars`, `assignClip(sectionId, trackId, clipId | null)`, `setChords(sectionId, chords)`.
  With `song.keyLock`, `addNote` and `moveNotes` snap melodic pitches with `snapToScale`; drum tracks are never snapped.
  Selectors: `findTrack`, `findClip`, `findSection`, `clipFor(song, sectionId, trackId)`.
- `history.ts`: `createHistory(limit = 200)` with `push(song, label, coalesceKey?)`, `undo(current): Song | null`, `redo(current)`, `canUndo`, `canRedo`, `clear()`. Pushes with the same `coalesceKey` within 800 ms replace the top entry (one undo step per drag).
- `codec.ts`:
  - `packSong(song): unknown` / `unpackSong(packed): unknown`: the same data with short keys and
    notes as flat number arrays `[t, d, p, v, ...]`, defaults omitted;
  - `encodeShare(song): Promise<string>`: pack, `JSON.stringify`, deflate-raw with
    `CompressionStream`, base64url; `decodeShare(text): Promise<Song | null>`: the reverse through
    `repairSong`, null on any failure, refusing input over 200 kB before inflating and over 2 MB after;
  - `shareUrl(song, base: string): Promise<string>` (`base + '#s=' + encoded`), `readShareFromHash(hash): Promise<Song | null>`;
  - `songToFile(song): string` (pretty JSON with a `format: 'afterglow-song'` field) and `songFromFile(text): Song | null`.
- `storage.ts`: `createStorage(backend?: Storage)` with `saveCurrent(song)`, `loadCurrent(): Song | null`, a library (`list(): { id, title, savedAt }[]`, `save(song)`, `load(id)`, `remove(id)`), and UI preferences (`getPref(key, fallback)`, `setPref`). Keys prefixed `afterglow:`. Every read goes through `repairSong`. When storage is missing, full or denied it falls back to memory for the visit and reports `persistent: false`.
- `store.ts`: `createStore(opts: { storage, initial?: Song }): Store`, the one object the views share:
  - signals (from `@preact/signals`): `song`, `selection` (`{ trackId, sectionId, clipId }`, always kept valid when the song changes), `view` (`'song' | 'clip' | 'sound' | 'mix' | 'scene'`), `transport` (`{ playing, section, tick, songTick }`), `loopSection` (boolean), `canUndo`, `canRedo`, `dirty`, `audioState`;
  - `edit(label: string, fn: (song: Song) => Song, opts?: { coalesce?: string }): void`: apply, push history, schedule the save (500 ms debounce), hand the song to the host;
  - `undo()`, `redo()`, `load(song: Song, opts?: { keepHistory?: boolean })`, `select(patch)`;
  - `nudgeParam(target: string, id: string, value: number)`: the fast path while a control moves (calls `host.setParam` only, no history); the view calls `edit` once on release;
  - `attachHost(host: AudioHostApi)`: sends the current song, forwards later songs, and maps host frames to `transport`;
  - `play()`, `stop()`, `togglePlay()`, `toggleLoop()`, `audition(trackId, pitch, velocity)`/`release(trackId, pitch)` wrappers that call the host when attached and are no-ops before.

## Checks (tests under `tests/state/`)

- Factory output passes `repairSong` unchanged (deep equal).
- `repairSong`: a table of broken songs (wrong types, out-of-range numbers, dangling clip references, duplicate ids, 10 000 notes, NaN, a string, null, nested garbage, prototype-pollution keys such as `__proto__`) each gives null or a song that passes a strict invariant checker written in the test; never throws; is idempotent.
- Every op: does what it says, leaves its input deep-equal to a frozen copy (run the ops on `Object.freeze`d songs, recursively), returns the same reference for a no-op, and its result passes the invariant checker. A property-style test applies 500 random ops from a seeded generator and checks the invariants after each.
- Key lock snaps added and moved notes; drum tracks are untouched.
- History: undo and redo walk back and forward; coalescing; the limit; redo cleared by a new edit.
- Codec: `decodeShare(await encodeShare(song))` deep-equals the song for the factory song and for a dense 8-track, 16-section song; the dense song's link is printed with its length; corrupt, truncated, oversized and non-base64 inputs give null; `songFromFile(songToFile(song))` round-trips.
- Storage with a fake backend, with one that throws on every call, and with none.
- Store with a fake host: `edit` reaches the host, `nudgeParam` does not touch history, undo restores and reaches the host, selection stays valid after a removal, `transport` follows host frames.

`npm run check:task -- T08` passes.

## Progress

- [x] ids, factory
- [x] validate
- [x] ops and selectors
- [x] history
- [x] codec
- [x] storage
- [x] store
- [x] tests green

## Decision log

- Use instrument kind to distinguish drum lanes from MIDI pitches so changing a track's role leaves playback intact.
- Keep the first duplicate clip ID within a track and resolve section assignments against each original track's own clip IDs. Regenerate collisions across the entire song.
- Normalize notes on import and after edits. Keep the first 2048 distinct valid notes, then sort by time and pitch. Moving a selection preserves its durations and spacing at clip edges.
- Add blank sections and unassigned tracks so creating a part leaves the arrangement silent until the editor assigns a clip. Duplicating a section keeps its assignments.
- Keep the first pre-drag snapshot and renew its grouping window on each matching push. Undo, redo, a different gesture, or an idle gap starts a new group.
- Version 1 share fragments use raw DEFLATE and compact field names. Omitted fields take the version 1 defaults. Enforce decimal byte limits on the ASCII fragment and streaming UTF-8 output before parsing.
- Keep library songs under separate keys. On a quota error, store subsequent changes in memory and continue reading previously saved songs while the backend allows reads.
- Selecting a different cell follows its assigned clip, with the track's first clip available for silent cells. Explicit clip selection is independent of the assignment.
- Expose the same storage instance on the store for shell preferences and library actions. Reattaching a host removes the previous subscriptions. Disposing the store flushes a pending save.
- Verified on 2026-12-03 with `npm run check:task -- T08`. All 40 tests across five files passed, including 500 seeded edits. The eight-track, 16-section fixture contains 2048 notes and produced a 5858-character share URL.
- Revision 2 checks the file marker before repair. Unmarked legacy files need both arrangement arrays, and an explicit foreign marker remains grounds for rejection. Share links use their own packed discriminator.
- Revision 2 counts distinct normalized notes on replacement. Reading up to one note past the cap distinguishes a legal replacement containing duplicates from an edit that would discard music. Repetition checks its exact size before expanding the clip.
- Declined only the new-note-presence assertion in `shots/review-ui-a/editors.test.ts:28`. The fixture has 2,048 distinct notes at ticks 1–16. Including the proposed note at tick 0 requires 2,049 slots. Kept the review's length and last-note assertions and tested preservation of every value and the original song reference. The unchanged probe first failed at line 29 for losing the old note and now fails at line 28 for refusing the new one.
- A drum cell owns all onsets on its lane from its first tick up to the next cell. Clearing the cell preserves hits that started earlier and sustain into it.
- Match note selections by all four fields, which normalization makes unique within each clip. Values survive reordering. A changed value must be refreshed, and positional callers must resolve indices against the current clip.
- Place a duplicate immediately after its source, suffix its name with “ copy”, and clear solo to preserve the song grid's existing duplication convention. Claim every ID against the song and remap assignments, including silent sections. Immutable note arrays and sound settings can be shared.
- Revision 2 verified on 2026-12-03 with `npm run check:task -- T08`. Typecheck and lint passed, and all 46 ordinary state tests across six files passed.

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

1. **A7 and B8** `songFromFile` accepts any JSON object with a title and repairs it into an
   empty song, which then replaces the visitor's song: `{"title":"Reading list","books":[]}`
   opened as a song. Require the `format: 'afterglow-song'` marker the studio writes, or a
   recognisable song (tracks and sections present as arrays), before repairing; anything else
   is not a song.
2. **A1** The 2,048-note cap is applied by keeping the first 2,048 notes after sorting, so
   adding one note at the cap silently drops another. Export the cap and a predicate the
   editors can ask before committing, and make the note-adding edits return the song unchanged
   rather than drop a different note.

Also, reported by the builders of the views:

3. `toggleStep` matches only a note that starts exactly on the step, so it cannot clear one
   that starts between steps.
4. `moveNotes`, `resizeNotes` and `setNoteVelocity` take indices that the store's own re-sort
   invalidates after each edit; the editors therefore replace the whole note list. Either make
   them safe to use (identify notes by value) or say plainly in their comments that they are not.
5. There is no `duplicateTrack`; the song view composes one from other edits.

Progress:

- [x] A7 and B8 — reject unrelated files before repair and preserve the current song.
- [x] A1 — expose the cap and refuse the entire overflowing edit.
- [x] 3 — clear drum hits anywhere within the requested cell.
- [x] 4 — accept current note values as well as snapshot indices.
- [x] 5 — duplicate a track and its assignments in one edit.

## Revision 3 (2026-12-04): compact song files

- 2026-12-04. `songToFile` writes compact JSON (no indentation): the dense test song is 69,217
  characters compact against 260,387 indented. The marker (`format: 'afterglow-song'`, first key)
  and `SONG_VERSION` are unchanged: `songFromFile` parses with `JSON.parse`, which ignores
  whitespace, so older indented files open unchanged (tested with indented, CRLF and tab-indented
  copies of both test songs). `npm run check:task -- T08` PASS (46 tests).
