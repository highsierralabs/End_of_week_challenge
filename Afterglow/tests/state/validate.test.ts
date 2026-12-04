/** Exercises factories and the untrusted-input boundary. Repaired songs must survive a second import unchanged. */
import { afterEach, expect, it, vi } from 'vitest';
import { MIX_PARAMS, type TrackMix, TRACK_ROLES } from '../../src/contracts';
import { defaultArp, defaultMix, emptySong, newClip, newSection, newTrack } from '../../src/state/factory';
import { newId } from '../../src/state/ids';
import { isSong, repairSong } from '../../src/state/validate';
import { assertSong, freeze } from './invariants';

afterEach(() => vi.unstubAllGlobals());

it('constructs a playable default arrangement with role-specific mixer settings', () => {
  const song = emptySong('  New song  ');
  assertSong(song);
  expect(repairSong(freeze(song))).toStrictEqual(song);
  expect(isSong(song)).toBe(true);
  expect(song).toMatchObject({ title: 'New song', bpm: 120, key: { root: 9, scale: 'minor' }, keyLock: true });
  expect(song.seed).toBe(parseInt(song.id, 36) >>> 0);
  expect(song.tracks.map(t => t.role)).toEqual(['drums', 'bass']);
  for (const t of song.tracks) expect(song.sections[0]!.clips[t.id]).toBe(t.clips[0]!.id);
  for (const role of TRACK_ROLES) {
    const track = newTrack(role);
    expect(track.kind).toBe(role === 'keys' ? 'fm' : role === 'drums' ? 'drums' : 'sub');
    const mix = defaultMix(role);
    for (const spec of MIX_PARAMS) {
      const value = Number(mix[spec.id.slice(4) as keyof TrackMix]);
      expect(value).toBeGreaterThanOrEqual(spec.min);
      expect(value).toBeLessThanOrEqual(spec.max);
    }
  }
  expect(defaultMix('drums').duck).toBe(0);
  expect(defaultMix('bass').duck).toBeGreaterThan(0);
  expect(defaultMix('pad').duck).toBeGreaterThan(0);
  expect(defaultMix('lead').delay).toBeGreaterThan(0);
  expect(defaultMix('lead').reverb).toBeGreaterThan(0);
  expect(defaultArp()).toEqual({ on: false, mode: 'up', rate: 6, octaves: 1, gate: 0.5 });
  expect(newClip(8, ' Test ')).toMatchObject({ bars: 8, name: 'Test', notes: [] });
  expect(newSection(' Bridge ', 8)).toMatchObject({ name: 'Bridge', bars: 8, clips: {}, chords: [] });
  expect(newTrack('keys', 'sub', ' Glass ')).toMatchObject({ kind: 'sub', name: 'Glass' });
});

it('generates eight base-36 characters with crypto and its fallback', () => {
  const getRandomValues = vi.fn((words: Uint32Array) => words.fill(1234));
  vi.stubGlobal('crypto', { getRandomValues });
  expect(newId()).toMatch(/^[0-9a-z]{8}$/);
  expect(getRandomValues).toHaveBeenCalledOnce();
  assertSong(emptySong());
  vi.stubGlobal('crypto', undefined);
  expect(newId()).toMatch(/^[0-9a-z]{8}$/);
});

const poisoned = JSON.parse('{"__proto__":41,"constructor":2,"prototype":1,"ok":5}');
const broken: [string, unknown][] = [
  ['wrong types', { v: 99, title: [], tracks: [false, { name: 3, clips: [{ notes: [false, 'x', null] }] }], sections: [0] }],
  ['bounds', { title: '  ' + 'x'.repeat(100), bpm: 999, swing: -8, key: { root: 44, scale: 'no' },
    tracks: [{ role: 'drums', name: 'x'.repeat(50), mix: { pan: 80, gain: -99 }, arp: { octaves: -2, rate: -1 },
      clips: [{ bars: 40, notes: [{ t: 9999, p: 22.4, d: 999, v: 0 }] }] }],
    sections: [{ bars: -2, chords: [{ at: 500, root: 20, len: -2, quality: '__proto__' }] }] }],
  ['dangling', { tracks: [{ id: 't1', clips: [{ id: 'c1' }] }], sections: [{ clips: { t1: 'c2', t2: 'c1' } }] }],
  ['nan', { title: 'Song', bpm: NaN, swing: Infinity, seed: -Infinity, fx: { a: NaN }, tracks: [{ params: { x: Infinity } }] }],
  ['deep garbage', { tracks: [[[{}]], { clips: [null, { notes: [{ t: {}, p: [] }] }] }], sections: [null, { clips: [[[]]] }] }],
  ['prototype keys', { id: '__proto__', fx: poisoned, tracks: [{ id: 'constructor', params: poisoned, clips: [{ id: 'prototype' }] }] }],
  ['limits', { tracks: Array(15).fill({ id: 'same' }), sections: Array(40).fill({ id: 'same' }) }],
  ['missing lists', { title: 'Salvage me' }], ['empty lists', { tracks: [], sections: [] }],
  ['null', null], ['string', 'song'], ['wrong object', { nested: { tracks: [] } }],
  ['throwing accessor', { get tracks() { throw new Error('unreadable'); } }],
];
it.each(broken)('repairs or rejects %s without throwing', (_, input) => {
  const repaired = repairSong(input);
  if (repaired) {
    assertSong(repaired);
    expect(repairSong(freeze(repaired))).toStrictEqual(repaired);
  } else expect(isSong(input)).toBe(false);
});

it('recovers ambiguous IDs by track and drops dangling assignments and unsafe parameter keys', () => {
  const fixed = repairSong({
    id: 'song', tracks: [
      { id: 't', clips: [{ id: 'a' }, { id: 'a' }], params: poisoned },
      { id: 't', clips: [{ id: 'b' }] },
      { id: 'other', clips: [{ id: 'a' }] },
    ], sections: [{ id: 'song', clips: { t: 'a', other: 'a' } }, { clips: { t: 'b', other: 'missing' } }],
    fx: poisoned, unrelated: 20,
  })!;
  assertSong(fixed);
  const [a, b, c] = fixed.tracks;
  expect(fixed.sections[0]!.clips).toEqual({ [a!.id]: a!.clips[0]!.id, [c!.id]: c!.clips[0]!.id });
  expect(fixed.sections[1]!.clips).toEqual({ [b!.id]: b!.clips[0]!.id });
  expect(fixed.fx).toEqual({ ok: 5 });
  expect(a!.params).toEqual({ ok: 5 });
  expect(repairSong(fixed)).toStrictEqual(fixed);
});

it('limits a 10,000-note clip, trims duration, deduplicates by all four fields and sorts', () => {
  const dense = Array.from({ length: 10_000 }, (_, i) => ({ t: 95 - i % 96, p: 60, d: 12, v: 1 + Math.floor(i / 96) }));
  const song = repairSong({ tracks: [{ clips: [{ notes: [...dense.slice(0, 2), ...dense] }] }] })!;
  assertSong(song);
  const notes = song.tracks[0]!.clips[0]!.notes;
  expect(notes).toHaveLength(2048);
  expect(notes).toContainEqual({ t: 95, p: 60, d: 1, v: 1 });
  expect(repairSong(song)).toStrictEqual(song);
});
