// Tests for "Write this part" and "Vary this part" without the DOM (src/ui/compose/logic.ts).
// The composer is being deepened while these are written (plans/T09-composer.md, Revision 2), so
// no test asserts particular notes: they assert properties the composer guarantees (in key or on
// the sounding chord, registers per role, inside the clip) and the studio's own rules (one undo
// step, chords added only where none were, the clip length rule, repeatable seeds).
//
// Before changing it: the registers are the composer's own tests' (tests/composer/composer.test.ts)
// and its voicing limits; if the composer's guarantees change, change them here to match theirs.

import { afterEach, describe, expect, test } from 'vitest';
import {
  ARP_RATES, CHORDS, DRUM_LANES, SCALES, STEPS_PER_BAR, TICKS_PER_BAR, TICKS_PER_STEP, TRACK_ROLES, inScale,
  type ChordEvent, type Note, type ScaleId, type Song, type TrackRole,
} from '../../../src/contracts';
import { STYLES, type StyleId } from '../../../src/composer';
import { DEMOS } from '../../../src/demos';
import {
  addSection, addTrack, assignClip, createStorage, createStore, emptySong, findClip, findSection, repairSong,
  setBpm, setChords, setClipBars, setClipNotes, setKey, setSectionBars, setTrackKind, setTrackRole, type Selection, type Store,
} from '../../../src/state';
import {
  DEFAULT_ENERGY, ENERGIES, STYLE_IDS, chordName, chordNames, chordsForSpan, composerRole, defaultStyle, findTarget,
  ideaKey, ideaSeed, previewWrite, varyNotes, writeBars, writePart,
} from '../../../src/ui/compose/logic';

const ROLES = TRACK_ROLES;
const SCALE_IDS = Object.keys(SCALES) as ScaleId[];

/** Registers as the composer's tests and voicing define them; drums are lane indices. */
const REGISTER: Record<TrackRole, [number, number]> = {
  drums: [0, DRUM_LANES.length - 1],
  bass: [28, 52],
  chords: [52, 76],
  arp: [52, 76],
  lead: [60, 88],
  pad: [50, 83],
  keys: [52, 76],
  fx: [52, 76],
};

/**
 * A song with one track of every role (eight, the most a song holds), a 4-bar section "Verse"
 * with chords and a 4-bar section "Chorus" without, each clip played in Verse.
 */
function makeSong(seed: number, opts: { key?: Song['key']; bpm?: number } = {}): Song {
  let song = emptySong('Compose test');
  for (const role of ROLES.slice(2)) song = addTrack(song, role);
  song = { ...song, seed };
  if (opts.key) song = setKey(song, opts.key);
  if (opts.bpm) song = setBpm(song, opts.bpm);
  const verse = song.sections[0]!;
  song = { ...song, sections: [{ ...verse, name: 'Verse' }] };
  for (const t of song.tracks) song = assignClip(song, verse.id, t.id, t.clips[0]!.id);
  const k = song.key.root;
  const minor = SCALES[song.key.scale].includes(3 as never);
  song = setChords(song, verse.id, [
    { at: 0, len: 16, root: k, quality: minor ? 'min' : 'maj' },
    { at: 16, len: 16, root: (k + 7) % 12, quality: 'sus4' },
    { at: 32, len: 16, root: (k + 5) % 12, quality: 'sus2' },
    { at: 48, len: 16, root: k, quality: 'sus4' },
  ]);
  song = addSection(song);
  const chorus = song.sections[1]!;
  song = { ...song, sections: [song.sections[0]!, { ...chorus, name: 'Chorus' }] };
  return song;
}

function sel(song: Song, role: TrackRole, section = 0): Selection {
  const track = song.tracks.find((t) => t.role === role)!;
  return { trackId: track.id, sectionId: song.sections[section]!.id, clipId: track.clips[0]!.id };
}

function clipOf(song: Song, s: Selection) {
  return findClip(song, s.trackId, s.clipId)!;
}

function chordAtStep(chords: readonly ChordEvent[], step: number): ChordEvent | undefined {
  return chords.find((c) => c.at <= step && step < c.at + c.len);
}

/** In key, or a tone of the chord sounding then (the composer's own rule: borrowed chords keep their tones). */
function fits(n: Note, song: Song, chords: readonly ChordEvent[]): boolean {
  if (inScale(n.p, song.key.root, song.key.scale)) return true;
  const c = chordAtStep(chords, Math.floor(n.t / TICKS_PER_STEP));
  return !!c && CHORDS[c.quality].some((i) => (c.root + i) % 12 === n.p % 12);
}

function checkPart(song: Song, s: Selection, role: TrackRole) {
  const clip = clipOf(song, s);
  const section = findSection(song, s.sectionId)!;
  const chords = chordsForSpan(section.chords, clip.bars);
  expect(clip.notes.length).toBeGreaterThan(0);
  const [lo, hi] = REGISTER[role];
  let last = -1;
  for (const n of clip.notes) {
    expect(n.t).toBeGreaterThanOrEqual(last);
    last = n.t;
    expect(n.t + n.d).toBeLessThanOrEqual(clip.bars * TICKS_PER_BAR);
    expect(n.p, `${role} register`).toBeGreaterThanOrEqual(lo);
    expect(n.p, `${role} register`).toBeLessThanOrEqual(hi);
    if (role !== 'drums') expect(fits(n, song, chords), `${role} pitch ${n.p} at ${n.t}`).toBe(true);
  }
}

const stores: Store[] = [];
afterEach(() => {
  while (stores.length) stores.pop()!.dispose();
});
function storeWith(song: Song): Store {
  const store = createStore({ storage: createStorage(), initial: song });
  stores.push(store);
  return store;
}

describe('write, for every role and every style over 20 seeds', () => {
  for (const style of STYLE_IDS) {
    for (const role of ROLES) {
      test(`${style} ${role}`, () => {
        for (let seed = 0; seed < 20; seed++) {
          const key = { root: (seed * 5) % 12, scale: SCALE_IDS[seed % SCALE_IDS.length]! };
          const song = makeSong(1000 + seed, { key });
          const s = sel(song, role);
          const energy = ENERGIES[seed % 3]!.value;
          const out = writePart(song, s, { style, energy, counter: seed % 4 });
          expect(out.ok, out.message).toBe(true);
          checkPart(out.song, s, role);
          // The state layer would not change it: what is stored is already a repaired song.
          expect(repairSong(out.song)).toEqual(out.song);
          // Existing chords are never changed.
          expect(findSection(out.song, s.sectionId)!.chords).toBe(song.sections[0]!.chords);
          // The section without chords was left alone: it is not the one written against.
          expect(out.song.sections[1]!.chords).toEqual([]);
        }
      });
    }
  }
});

describe('one press is one undo step', () => {
  test('undo restores the song exactly, notes and chords and length and arpeggiator', () => {
    for (const role of ROLES) {
      const song = makeSong(7);
      const store = storeWith(song);
      // Write against the section without chords, on a 1-bar clip assigned there: three changes at once.
      const chorus = song.sections[1]!.id;
      const track = song.tracks.find((t) => t.role === role)!;
      store.edit('assign', (x) => assignClip(x, chorus, track.id, track.clips[0]!.id));
      const before = store.song.peek();
      const s = { trackId: track.id, sectionId: chorus, clipId: track.clips[0]!.id };
      const result: { ok?: boolean } = {};
      store.edit('Write this part', (x) => {
        const out = writePart(x, s, { style: 'outrun', energy: 0.6, counter: 0 });
        result.ok = out.ok;
        return out.song;
      });
      expect(result.ok).toBe(true);
      expect(store.song.peek()).not.toBe(before);
      store.undo();
      expect(store.song.peek()).toBe(before);
      store.undo();
      expect(store.song.peek()).toBe(song);
    }
  });

  test('vary is one undo step too', () => {
    const song = makeSong(8);
    const s = sel(song, 'lead');
    const written = writePart(song, s, { style: 'arcade', energy: 0.9, counter: 0 }).song;
    const store = storeWith(written);
    store.edit('Vary this part', (x) => varyNotes(x, s, { style: 'arcade', energy: 0.9, amount: 'lot', counter: 0 }).song);
    expect(store.song.peek()).not.toBe(written);
    store.undo();
    expect(store.song.peek()).toBe(written);
  });
});

describe('seeds', () => {
  test('the same state and counter give the same notes; the next counter gives different ones', () => {
    for (const role of ROLES) {
      for (const style of STYLE_IDS) {
        const song = makeSong(42);
        const s = sel(song, role);
        // Press after press, as a visitor would (PartActions keeps the earlier ideas and the counter).
        let state = song;
        let counter = 0;
        const ideas: string[] = [];
        let plainlySaid = 0;
        for (let press = 0; press < 5; press++) {
          const write = () => writePart(state, s, { style, energy: 0.6, counter, avoid: ideas });
          const out = write();
          expect(write().song).toEqual(out.song);
          expect(out.used).toBeGreaterThanOrEqual(counter);
          expect(out.message.startsWith(press === 0 ? 'Wrote a' : 'Wrote another ')).toBe(true);
          const now = clipOf(out.song, s).notes;
          expect(now, `${style} ${role} press ${press}`).not.toEqual(clipOf(state, s).notes);
          // An idea not written before (pitches, times, lengths, the arpeggiator), unless the message
          // says plainly that it is not one.
          const key = ideaKey(out.song, s);
          if (/earlier ideas again|much like the last/.test(out.message)) plainlySaid++;
          else expect(ideas, `${style} ${role} press ${press}`).not.toContain(key);
          ideas.push(key);
          state = out.song;
          counter = out.used + 1;
        }
        // Only a part with few voicings to choose from may run out of new ideas within five presses.
        if (!['chords', 'pad', 'arp', 'keys', 'fx'].includes(role)) expect(plainlySaid, `${style} ${role}`).toBeLessThanOrEqual(1);
      }
    }
  });

  test('ideaSeed depends on every input and is an unsigned 32-bit integer', () => {
    const a = ideaSeed(1, 'abc', 0, 'write');
    expect(Number.isInteger(a) && a >= 0 && a < 2 ** 32).toBe(true);
    expect(ideaSeed(1, 'abc', 0, 'write')).toBe(a);
    for (const other of [ideaSeed(2, 'abc', 0, 'write'), ideaSeed(1, 'abd', 0, 'write'), ideaSeed(1, 'abc', 1, 'write'), ideaSeed(1, 'abc', 0, 'vary')]) {
      expect(other).not.toBe(a);
    }
  });
});

describe('chords', () => {
  test('a section with no chords gets a progression that covers it exactly, and the part follows it', () => {
    for (let seed = 0; seed < 20; seed++) {
      for (const bars of [1, 2, 3, 4, 6, 8, 12, 16]) {
        let song = makeSong(seed, { key: { root: seed % 12, scale: SCALE_IDS[seed % SCALE_IDS.length]! } });
        const chorus = song.sections[1]!;
        song = setSectionBars(song, chorus.id, bars);
        const s = sel(song, 'chords', 1);
        song = assignClip(song, chorus.id, s.trackId, s.clipId);
        const out = writePart(song, s, { style: STYLE_IDS[seed % STYLE_IDS.length]!, energy: 0.6, counter: 0 });
        expect(out.ok).toBe(true);
        const chords = findSection(out.song, chorus.id)!.chords;
        let next = 0;
        for (const c of chords) {
          expect(c.at).toBe(next);
          next += c.len;
        }
        expect(next).toBe(bars * STEPS_PER_BAR);
        expect(out.message).toContain(`Chorus had no chords, so it now has`);
        for (const name of chordNames(chords)) expect(out.message).toContain(name);
        // The chord part sounds the chords: every note is a tone of the chord sounding then.
        const clip = clipOf(out.song, s);
        for (const n of clip.notes) {
          const c = chordAtStep(chords, n.t / TICKS_PER_STEP)!;
          expect(CHORDS[c.quality].some((i) => (c.root + i) % 12 === n.p % 12)).toBe(true);
        }
      }
    }
  });

  test('existing chords are never changed, and a second press keeps the chords the first one added', () => {
    const song = makeSong(3);
    const s = sel(song, 'bass', 1);
    const first = writePart(song, s, { style: 'nightdrive', energy: 0.6, counter: 0 });
    const added = first.song.sections[1]!.chords;
    const second = writePart(first.song, s, { style: 'darksynth', energy: 0.9, counter: 1 });
    expect(second.song.sections[1]!.chords).toBe(added);
    expect(second.message).not.toContain('had no chords');
    expect(second.song.sections[0]!.chords).toBe(song.sections[0]!.chords);
  });

  test('chordsForSpan runs from step 0 to the span end, cuts the last, fills gaps with the chord before', () => {
    const c = (at: number, len: number, root: number): ChordEvent => ({ at, len, root, quality: 'maj' });
    expect(chordsForSpan([], 4)).toEqual([]);
    expect(chordsForSpan([c(4, 8, 2), c(20, 30, 5), c(70, 4, 7)], 4))
      .toEqual([c(0, 20, 2), c(20, 44, 5)]);
    expect(chordsForSpan([c(16, 16, 5), c(0, 8, 0), c(0, 16, 9)], 2)).toEqual([c(0, 16, 9), c(16, 16, 5)]);
  });

  test('chord names use the contracts names, sharps only', () => {
    expect(chordName({ root: 9, quality: 'min' })).toBe('Am');
    expect(chordName({ root: 10, quality: 'maj7' })).toBe('A#maj7');
    expect(chordName({ root: 7, quality: 'dom7' })).toBe('G7');
    expect(chordNames([{ at: 0, len: 4, root: 9, quality: 'min' }, { at: 4, len: 4, root: 5, quality: 'maj' }, { at: 8, len: 4, root: 9, quality: 'min' }]))
      .toEqual(['Am', 'F']);
  });
});

describe('the clip length rule', () => {
  test('a clip-length section sets the clip to it; any other takes the longest clip length that fits', () => {
    const cases: [number, number][] = [[1, 1], [2, 2], [3, 2], [4, 4], [5, 4], [7, 4], [8, 8], [12, 8], [16, 8]];
    for (const [section, want] of cases) expect(writeBars(section)).toBe(want);
    for (const [bars, want] of cases) {
      let song = makeSong(5);
      song = setSectionBars(song, song.sections[0]!.id, bars);
      const s = sel(song, 'lead');
      song = setClipBars(song, s.trackId, s.clipId, 1);
      const out = writePart(song, s, { style: 'outrun', energy: 0.6, counter: 0 });
      expect(clipOf(out.song, s).bars).toBe(want);
      if (want === 1) expect(out.message).not.toContain('The clip is now');
      else if (want === bars) expect(out.message).toContain(`The clip is now ${want} bars long, like Verse.`);
      else expect(out.message).toContain(`The clip is now ${want} bars long, the most that fits Verse.`);
    }
  });

  test('a long full clip is shortened without losing the write; a full clip can be lengthened', () => {
    let song = makeSong(6);
    const s = sel(song, 'chords');
    song = setClipBars(song, s.trackId, s.clipId, 1);
    // 2,000 notes in one bar: lengthening by repetition would pass the cap.
    const full: Note[] = Array.from({ length: 2000 }, (_, i) => ({ t: i % 96, d: 1, p: 20 + Math.floor(i / 96), v: 90 }));
    song = setClipNotes(song, s.trackId, s.clipId, full);
    expect(clipOf(song, s).notes.length).toBe(2000);
    const out = writePart(song, s, { style: 'outrun', energy: 0.6, counter: 0 });
    expect(out.ok).toBe(true);
    expect(clipOf(out.song, s).bars).toBe(4);
    checkPart(out.song, s, 'chords');
  });
});

describe('roles and instruments', () => {
  test('a drum-machine track gets drum lanes whatever its role says', () => {
    for (const role of ROLES) {
      let song = makeSong(9);
      const s = sel(song, 'drums');
      song = setTrackRole(song, s.trackId, role);
      const out = writePart(song, s, { style: 'darksynth', energy: 0.9, counter: 0 });
      expect(out.ok).toBe(true);
      const notes = clipOf(out.song, s).notes;
      expect(notes.every((n) => n.p >= 0 && n.p < DRUM_LANES.length)).toBe(true);
      // A drum pattern: kicks on the downbeats.
      expect(notes.some((n) => n.t === 0 && DRUM_LANES[n.p] === 'kick')).toBe(true);
      expect(out.message).toContain('a drum part');
    }
  });

  test('a synth whose role says drums gets a bass line, not lane numbers', () => {
    let song = makeSong(10);
    const s = sel(song, 'keys');
    song = setTrackRole(song, s.trackId, 'drums');
    expect(composerRole({ role: 'drums', kind: 'sub' })).toBe('bass');
    const out = writePart(song, s, { style: 'outrun', energy: 0.6, counter: 0 });
    checkPart(out.song, s, 'bass');
  });

  test('a drum machine track is never asked for melodic notes', () => {
    let song = makeSong(10);
    const s = sel(song, 'pad');
    song = setTrackKind(song, s.trackId, 'drums');
    const out = writePart(song, s, { style: 'outrun', energy: 0.6, counter: 0 });
    checkPart(out.song, s, 'drums');
  });

  test('an arpeggio track gets its settings in the same edit', () => {
    for (const style of STYLE_IDS) {
      const song = makeSong(11);
      const s = sel(song, 'arp');
      expect(song.tracks.find((t) => t.id === s.trackId)!.arp.on).toBe(false);
      const out = writePart(song, s, { style, energy: 0.6, counter: 0 });
      const arp = out.song.tracks.find((t) => t.id === s.trackId)!.arp;
      // The composer chooses the settings (by style, and since its Revision 2 by seed too).
      expect(arp.on).toBe(true);
      expect(ARP_RATES.some((r) => r === arp.rate)).toBe(true);
      expect(arp.gate > 0 && arp.gate <= 1).toBe(true);
    }
  });

  test('every role except arp leaves the arpeggiator alone', () => {
    const song = makeSong(12);
    for (const role of ROLES.filter((r) => r !== 'arp')) {
      const s = sel(song, role);
      const out = writePart(song, s, { style: 'arcade', energy: 0.6, counter: 0 });
      const before = song.tracks.find((t) => t.id === s.trackId)!;
      expect(out.song.tracks.find((t) => t.id === s.trackId)!.arp).toBe(before.arp);
    }
  });
});

describe('the clip is shared', () => {
  test('writing a clip used in several sections writes against the selected one and says so', () => {
    let song = makeSong(13);
    const s = sel(song, 'bass', 1);
    song = assignClip(song, song.sections[1]!.id, s.trackId, s.clipId);
    // Selected Chorus: the chords are written there, and Verse is named as also changed.
    const out = writePart(song, s, { style: 'outrun', energy: 0.6, counter: 0 });
    expect(out.message).toContain('Chorus had no chords');
    expect(out.message).toContain('It also plays in Verse, so it changed there too.');
    // Selected Verse: its own chords are used, Chorus is left without.
    const v = { ...s, sectionId: song.sections[0]!.id };
    const out2 = writePart(song, v, { style: 'outrun', energy: 0.6, counter: 0 });
    expect(out2.song.sections[1]!.chords).toEqual([]);
    expect(out2.message).toContain('It also plays in Chorus, so it changed there too.');
  });

  test('a section with the same name as the one written against is "the other" one', () => {
    let song = makeSong(16);
    const s = sel(song, 'bass');
    song = { ...song, sections: [song.sections[0]!, { ...song.sections[1]!, name: 'Verse' }] };
    song = assignClip(song, song.sections[1]!.id, s.trackId, s.clipId);
    const out = writePart(song, s, { style: 'outrun', energy: 0.6, counter: 0 });
    expect(out.message).toContain('It also plays in the other Verse, so it changed there too.');
    expect(previewWrite(song, s)!.otherSections).toEqual(['the other Verse']);
  });

  test('a clip not played in the selected section is written against a section it plays in', () => {
    const song = makeSong(14);
    const s = sel(song, 'lead', 1);
    const target = findTarget(song, s)!;
    expect(target.section.name).toBe('Verse');
    const out = writePart(song, s, { style: 'outrun', energy: 0.6, counter: 0 });
    expect(out.song.sections[1]!.chords).toEqual([]);
    expect(out.message).not.toContain('also plays');
  });

  test('the preview says what a press will do', () => {
    const song = makeSong(15);
    const p = previewWrite(song, sel(song, 'lead'))!;
    expect(p).toMatchObject({ role: 'lead', sectionName: 'Verse', addsChords: false, bars: 4, changesLength: true, empty: true });
    expect(p.chords.length).toBeGreaterThan(0);
  });
});

describe('key and key lock', () => {
  test('parts are written in the song key, with key lock on or off', () => {
    for (const keyLock of [true, false]) {
      for (let root = 0; root < 12; root++) {
        let song = makeSong(root, { key: { root, scale: 'harmonicMinor' } });
        song = { ...song, keyLock };
        for (const role of ['bass', 'lead', 'pad'] as const) {
          const s = sel(song, role, 1);
          const out = writePart(song, s, { style: 'darksynth', energy: 0.9, counter: root });
          const chords = findSection(out.song, s.sectionId)!.chords;
          for (const n of clipOf(out.song, s).notes) expect(fits(n, song, chords)).toBe(true);
        }
      }
    }
  });
});

describe('vary', () => {
  test('an empty clip does nothing and says why', () => {
    const song = makeSong(20);
    const s = sel(song, 'lead');
    const out = varyNotes(song, s, { style: 'outrun', energy: 0.6, amount: 'little', counter: 0 });
    expect(out.ok).toBe(false);
    expect(out.song).toBe(song);
    expect(out.message).toBe('This clip has no notes to vary yet. Write a part first.');
  });

  test('keeps the note count within a factor of two, stays in key, changes something, repeatably', () => {
    for (const role of ROLES) {
      for (let seed = 0; seed < 20; seed++) {
        const song = makeSong(300 + seed, { key: { root: seed % 12, scale: SCALE_IDS[seed % SCALE_IDS.length]! } });
        const s = sel(song, role);
        const style = STYLE_IDS[seed % STYLE_IDS.length]!;
        const written = writePart(song, s, { style, energy: ENERGIES[seed % 3]!.value, counter: 0 }).song;
        const before = clipOf(written, s).notes;
        for (const amount of ['little', 'lot'] as const) {
          const out = varyNotes(written, s, { style, energy: DEFAULT_ENERGY, amount, counter: seed });
          expect(out.ok, `${role} ${seed} ${amount} ${before.length}: ${out.message}`).toBe(true);
          const after = clipOf(out.song, s).notes;
          expect(after).not.toEqual(before);
          expect(after.length).toBeGreaterThanOrEqual(before.length / 2);
          expect(after.length).toBeLessThanOrEqual(before.length * 2);
          expect(clipOf(out.song, s).bars).toBe(clipOf(written, s).bars);
          checkPart(out.song, s, role);
          expect(repairSong(out.song)).toEqual(out.song);
          expect(out.message).toMatch(/^Changed \d+ of the \d+ notes in the /);
          expect(varyNotes(written, s, { style, energy: DEFAULT_ENERGY, amount, counter: seed }).song).toEqual(out.song);
        }
      }
    }
  });

  test('"a little" leaves most notes as they were', () => {
    // Counted over every role and 20 seeds: the composer edits whole positions of a two-bar cell,
    // so a single variation can touch every note; "a little" picks among several the smallest.
    // A part whose notes all fall on one position of the cell (an effects hit every other bar)
    // can only change all at once, so only parts with two positions or more count.
    let parts = 0;
    let half = 0;
    for (const role of ROLES) {
      for (let seed = 0; seed < 20; seed++) {
        const song = makeSong(500 + seed);
        const s = sel(song, role);
        const written = writePart(song, s, { style: 'outrun', energy: 0.6, counter: 0 }).song;
        const before = clipOf(written, s).notes;
        if (new Set(before.map((n) => n.t % (2 * TICKS_PER_BAR))).size < 2) continue;
        const out = varyNotes(written, s, { style: 'outrun', energy: 0.6, amount: 'little', counter: 0 });
        const m = /^Changed (\d+) of the (\d+)/.exec(out.message)!;
        parts++;
        if (Number(m[1]) * 2 <= before.length) half++;
      }
    }
    console.log(`"a little" changed at most half the notes in ${half} of ${parts} parts`);
    expect(half / parts).toBeGreaterThanOrEqual(0.9);
  });

  test('vary works on the demo songs real clips and never touches chords or other clips', () => {
    for (const demo of DEMOS) {
      const song = demo.song;
      for (const track of song.tracks) {
        const clip = track.clips.find((c) => c.notes.length)!;
        const section = song.sections.find((x) => x.clips[track.id] === clip.id) ?? song.sections[0]!;
        const s = { trackId: track.id, sectionId: section.id, clipId: clip.id };
        const out = varyNotes(song, s, { style: demo.style, energy: 0.6, amount: 'little', counter: 0 });
        expect(out.ok, `${demo.title} ${track.role}: ${out.message}`).toBe(true);
        expect(out.song.sections).toBe(song.sections);
        const after = clipOf(out.song, s).notes;
        expect(after.length).toBe(clip.notes.length);
        for (const t of out.song.tracks) {
          for (const c of t.clips) if (c.id !== clip.id) expect(c).toBe(findClip(song, t.id, c.id));
        }
      }
    }
  });
});

describe('on the demo songs', () => {
  test('the default style for each demo tempo holds that tempo, or is the nearest', () => {
    for (const demo of DEMOS) {
      const id = defaultStyle(demo.song.bpm);
      const [lo, hi] = STYLES[id].bpm;
      const inside = STYLE_IDS.some((x) => STYLES[x].bpm[0] <= demo.song.bpm && demo.song.bpm <= STYLES[x].bpm[1]);
      if (inside) expect(lo <= demo.song.bpm && demo.song.bpm <= hi, `${demo.title} ${demo.song.bpm} ${id}`).toBe(true);
    }
    expect(defaultStyle(118)).toBe('outrun');
    expect(defaultStyle(86)).toBe('dreamwave');
    expect(defaultStyle(132)).toBe('arcade');
    expect(defaultStyle(60)).toBe('dreamwave');
    expect(defaultStyle(200)).toBe('arcade');
    // 104 lies in both darksynth (96..112) and nightdrive (96..110); the nearer centre wins.
    expect(defaultStyle(104)).toBe('darksynth');
  });

  test('writing every part of every demo fits its key and chords and keeps the other sections chords', () => {
    for (const demo of DEMOS) {
      const song = demo.song;
      const style: StyleId = defaultStyle(song.bpm);
      for (const track of song.tracks) {
        for (const section of song.sections) {
          const clipId = section.clips[track.id];
          if (!clipId) continue;
          const s = { trackId: track.id, sectionId: section.id, clipId };
          const out = writePart(song, s, { style, energy: 0.6, counter: 1 });
          expect(out.ok, out.message).toBe(true);
          expect(out.song.sections.map((x) => x.chords)).toEqual(song.sections.map((x) => x.chords));
          checkPart(out.song, s, composerRole(track));
        }
      }
    }
  });
});
