// The compile cache (review finding 3): a song message compiles only the tracks-in-sections whose
// musical inputs changed, decided by content because the message is a structured clone. What it
// costs in time is in compile.slow.test.ts; this file checks what is compiled and that reuse never
// changes a single event.

import { describe, expect, it } from 'vitest';
import { type Song } from '../../../src/contracts';
import { compileSection, type CompiledTrack, Engine } from '../../../src/dsp/engine';
import { CompileCache } from '../../../src/dsp/engine/compile';
import { busySong, clip, note, section, song, testKit, track } from './helpers';

function engineWith(s: Song): Engine {
  const e = new Engine(48000, testKit().registry);
  e.handle({ type: 'song', song: structuredClone(s) });
  return e;
}

function tracksOf(e: Engine, sections: number): CompiledTrack[][] {
  return Array.from({ length: sections }, (_, i) => [...e.compiled(i)!.tracks]);
}

function sameTrack(a: CompiledTrack, b: CompiledTrack): boolean {
  if (a.trackId !== b.trackId || a.drums !== b.drums || a.count !== b.count) return false;
  for (let i = 0; i < a.count; i++) {
    if (!Object.is(a.tick[i], b.tick[i]) || a.on[i] !== b.on[i] || a.pitch[i] !== b.pitch[i] || !Object.is(a.velocity[i], b.velocity[i])) return false;
  }
  return true;
}

describe('engine: compile cache', () => {
  const s = busySong();

  it('compiles nothing for a title, knob, mixer or effects edit, and keeps every compiled track', () => {
    const e = engineWith(s);
    expect(e.lastCompileCount).toBe(2 * s.tracks.length); // two distinct section lengths
    const before = tracksOf(e, s.sections.length);
    const edits: Song[] = [
      { ...s, title: 'Edited' },
      { ...s, tracks: s.tracks.map((t, i) => (i === 1 ? { ...t, params: { ...t.params, tone: 0.9 } } : t)) },
      { ...s, tracks: s.tracks.map((t, i) => (i === 2 ? { ...t, mix: { ...t.mix, gain: -3, mute: true } } : t)) },
      { ...s, fx: { 'reverb.size': 0.2, 'duck.depth': 0.5 } },
      { ...s, viz: { scene: 'other', palette: 3 }, key: { root: 2, scale: 'major' } },
    ];
    for (const edit of edits) {
      e.handle({ type: 'song', song: structuredClone(edit) });
      expect(e.lastCompileCount).toBe(0);
      const after = tracksOf(e, s.sections.length);
      after.forEach((row, i) => row.forEach((t, j) => expect(t).toBe(before[i]![j])));
    }
  });

  it('a tempo edit compiles nothing while no note is near the 1 ms minimum', () => {
    const e = engineWith(s);
    for (const bpm of [60, 133, 200]) {
      e.handle({ type: 'song', song: structuredClone({ ...s, bpm }) });
      expect(e.lastCompileCount).toBe(0);
    }
    // A note of zero length is held at the minimum, which depends on the tempo: it is compiled again.
    const z = song([track('l', 'sub', [clip('c', 1, [note(0, 0, 60)])])], [section('a', 1, { l: 'c' })]);
    const ez = engineWith(z);
    ez.handle({ type: 'song', song: structuredClone({ ...z, bpm: 90 }) });
    expect(ez.lastCompileCount).toBe(1);
    expect(sameTrack(ez.compiled(0)!.tracks[0]!, compileSection({ ...z, bpm: 90 }, 0).tracks[0]!)).toBe(true);
  });

  it('one note added to one clip compiles that track once per distinct section length', () => {
    const e = engineWith(s);
    const before = tracksOf(e, s.sections.length);
    const edited: Song = {
      ...s,
      tracks: s.tracks.map((t, i) => (i !== 4 ? t : { ...t, clips: t.clips.map((c) => ({ ...c, notes: [...c.notes, note(180, 6, 79, 90)] })) })),
    };
    e.handle({ type: 'song', song: structuredClone(edited) });
    expect(e.lastCompileCount).toBe(2);
    const after = tracksOf(e, s.sections.length);
    after.forEach((row, i) =>
      row.forEach((t, j) => {
        if (j === 4) expect(t).not.toBe(before[i]![j]);
        else expect(t).toBe(before[i]![j]);
        expect(sameTrack(t, compileSection(edited, i).tracks[j]!)).toBe(true);
      }),
    );
  });

  it('swing, seed (random arpeggio), arpeggiator, clip assignment and bars all recompile what they touch', () => {
    const random: Song = { ...s, tracks: s.tracks.map((t, i) => (i === 3 ? { ...t, arp: { ...t.arp, mode: 'random' } } : t)) };
    const cases: [string, Song, (c: CompileCache) => void][] = [
      ['swing', { ...random, swing: 0.4 }, (c) => expect(c.lastCompiled).toBeGreaterThan(8)],
      ['seed', { ...random, seed: 99 }, (c) => expect(c.lastCompiled).toBe(2)],
      ['arp gate', { ...random, tracks: random.tracks.map((t, i) => (i === 3 ? { ...t, arp: { ...t.arp, gate: 0.3 } } : t)) }, (c) => expect(c.lastCompiled).toBe(2)],
      ['clip assignment', { ...random, sections: random.sections.map((x, i) => (i === 0 ? { ...x, clips: { ...x.clips, 't-keys': 'none' } } : x)) }, (c) => expect(c.lastCompiled).toBe(1)],
      ['bars', { ...random, sections: random.sections.map((x, i) => (i === 3 ? { ...x, bars: 3 } : x)) }, (c) => expect(c.lastCompiled).toBe(8)],
    ];
    for (const [, edited, check] of cases) {
      const cache = new CompileCache();
      cache.compileSong(structuredClone(random));
      const got = cache.compileSong(structuredClone(edited));
      check(cache);
      got.forEach((sec, i) => sec.tracks.forEach((t, j) => expect(sameTrack(t, compileSection(edited, i).tracks[j]!)).toBe(true)));
    }
  });

  it('a seed change with no random arpeggio compiles nothing', () => {
    const cache = new CompileCache();
    cache.compileSong(structuredClone(s));
    cache.compileSong(structuredClone({ ...s, seed: 1234 }));
    expect(cache.lastCompiled).toBe(0);
  });

  it('track reorders and repeated sections reuse by content, with the events of a fresh compile', () => {
    const cache = new CompileCache();
    cache.compileSong(structuredClone(s));
    const reordered: Song = { ...s, tracks: [...s.tracks].reverse(), sections: [...s.sections, ...s.sections] };
    const got = cache.compileSong(structuredClone(reordered));
    // Only the arpeggio track would differ by position, and only in random mode; upDown does not.
    expect(cache.lastCompiled).toBe(0);
    got.forEach((sec, i) => sec.tracks.forEach((t, j) => expect(sameTrack(t, compileSection(reordered, i).tracks[j]!)).toBe(true)));
  });

  it('the arpeggiator gives a pitch held twice one entry, with the velocity of the note that began first', () => {
    const notes = [note(6, 90, 60, 50), note(0, 96, 64, 127), note(0, 96, 60, 100), note(3, 93, 60, 20)];
    const s2 = song(
      [track('a', 'sub', [clip('c', 1, notes)], { arp: { on: true, mode: 'up', rate: 12, octaves: 1, gate: 0.5 } })],
      [section('x', 1, { a: 'c' })],
    );
    const ct = compileSection(s2, 0).tracks[0]!;
    const ons: [number, number, number][] = [];
    for (let i = 0; i < ct.count; i++) if (ct.on[i]) ons.push([ct.tick[i]!, ct.pitch[i]!, Math.round(ct.velocity[i]! * 127)]);
    expect(ons.slice(0, 4)).toEqual([
      [0, 60, 100],
      [12, 64, 127],
      [24, 60, 100],
      [36, 64, 127],
    ]);
  });
});
