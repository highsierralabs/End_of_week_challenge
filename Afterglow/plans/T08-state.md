---
id: T08
title: State: song edits, undo, store, storage, share links
status: done
owner: Astra
owns:
  - src/state/
  - tests/state/
depends: [T00]
updated: 2026-12-03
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
