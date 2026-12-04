// The arpeggiator, against the rule written on ArpSettings in src/contracts/song.ts.

import { describe, expect, it } from 'vitest';
import { type ArpMode, type Note, type Song } from '../../../src/contracts';
import { compileSection, Engine } from '../../../src/dsp/engine';
import { clip, note, run, section, song, testKit, track } from './helpers';

function arpSong(notes: Note[], mode: ArpMode, octaves: number, opts: { rate?: number; gate?: number; seed?: number; bars?: number } = {}): Song {
  const bars = opts.bars ?? 1;
  return song(
    [track('arp', 'sub', [clip('c', bars, notes)], { arp: { on: true, mode, rate: opts.rate ?? 6, octaves, gate: opts.gate ?? 0.5 } })],
    [section('a', bars, { arp: 'c' })],
    { seed: opts.seed ?? 1 },
  );
}

/** [tick, pitch] of each note-on. */
function ons(s: Song): [number, number][] {
  const ct = compileSection(s, 0).tracks[0]!;
  const out: [number, number][] = [];
  for (let i = 0; i < ct.count; i++) if (ct.on[i]) out.push([ct.tick[i]!, ct.pitch[i]!]);
  return out;
}

const A_MINOR = [note(0, 96, 57), note(0, 96, 60), note(0, 96, 64)];

describe('engine: arpeggiator', () => {
  it('up, rate 6, two octaves over a held A minor triad: 57 60 64 69 72 76 57 ...', () => {
    const run = ons(arpSong(A_MINOR, 'up', 2));
    expect(run.length).toBe(16);
    expect(run.map((e) => e[0])).toEqual(Array.from({ length: 16 }, (_, i) => i * 6));
    expect(run.map((e) => e[1]).slice(0, 13)).toEqual([57, 60, 64, 69, 72, 76, 57, 60, 64, 69, 72, 76, 57]);
  });

  it('down plays the same run from the top', () => {
    expect(ons(arpSong(A_MINOR, 'down', 2)).map((e) => e[1]).slice(0, 7)).toEqual([76, 72, 69, 64, 60, 57, 76]);
  });

  it('upDown turns at the ends without repeating them', () => {
    expect(ons(arpSong(A_MINOR, 'upDown', 2)).map((e) => e[1]).slice(0, 12)).toEqual([57, 60, 64, 69, 72, 76, 72, 69, 64, 60, 57, 60]);
    expect(ons(arpSong(A_MINOR, 'upDown', 1)).map((e) => e[1]).slice(0, 6)).toEqual([57, 60, 64, 60, 57, 60]);
  });

  it('asPlayed keeps the order the notes began in, counting from the earliest', () => {
    const notes = [note(0, 96, 64), note(1, 95, 57), note(2, 94, 60)];
    // At tick 0 only 64 sounds (entry 0); from tick 6 all three, in start order 64 57 60.
    expect(ons(arpSong(notes, 'asPlayed', 1)).map((e) => e[1]).slice(0, 7)).toEqual([64, 57, 60, 64, 57, 60, 64]);
  });

  it('a new chord restarts the run, on or off the grid', () => {
    const notes = [...A_MINOR, note(96, 96, 55), note(96, 96, 59), note(96, 96, 62)];
    const r = ons(arpSong(notes, 'up', 1, { bars: 2 }));
    expect(r.filter((e) => e[0] >= 96).map((e) => e[1]).slice(0, 4)).toEqual([55, 59, 62, 55]);
    // The second chord begins at tick 99, between steps: the step at 102 is its first entry.
    const late = [note(0, 99, 57), note(0, 99, 60), note(0, 99, 64), note(99, 93, 55), note(99, 93, 59), note(99, 93, 62)];
    const r2 = ons(arpSong(late, 'up', 1, { bars: 2 }));
    // At 96 the first chord still sounds, 16 steps in: entry 16 % 3 = 1, which is 60.
    expect(r2.find((e) => e[0] === 96)![1]).toBe(60);
    // At 102 only the new chord sounds, begun at 99: no grid step lies in [99, 102), so entry 0.
    expect(r2.filter((e) => e[0] >= 102).map((e) => e[1]).slice(0, 4)).toEqual([55, 59, 62, 55]);
  });

  it('gate sets the length of each arpeggio note', () => {
    for (const gate of [0.25, 0.5, 1]) {
      const ct = compileSection(arpSong(A_MINOR, 'up', 1, { gate, rate: 12 }), 0).tracks[0]!;
      for (let i = 0; i < ct.count; i++) {
        if (!ct.on[i]) continue;
        let j = i + 1;
        while (ct.on[j] || ct.pitch[j] !== ct.pitch[i]) j++;
        expect(ct.tick[j]! - ct.tick[i]!).toBeCloseTo(gate * 12, 9);
      }
    }
  });

  it('random mode is the same on two renders and changes with the seed', () => {
    const a = ons(arpSong(A_MINOR, 'random', 2, { bars: 1, rate: 3 }));
    const b = ons(arpSong(A_MINOR, 'random', 2, { bars: 1, rate: 3 }));
    const c = ons(arpSong(A_MINOR, 'random', 2, { bars: 1, rate: 3, seed: 2 }));
    expect(a).toEqual(b);
    expect(a.map((e) => e[1])).not.toEqual(c.map((e) => e[1]));
    const pitches = new Set(a.map((e) => e[1]));
    for (const p of pitches) expect([57, 60, 64, 69, 72, 76]).toContain(p);
    expect(pitches.size).toBeGreaterThan(3);
    // And through the engine: two renders give the same note-ons.
    const heard = () => {
      const kit = testKit();
      const e = new Engine(48000, kit.registry);
      e.handle({ type: 'song', song: arpSong(A_MINOR, 'random', 2, { rate: 3 }) });
      e.handle({ type: 'play', once: true });
      run(e, 48000 * 2);
      return kit.instruments[0]!.ons().map((x) => [x.at, x.pitch]);
    };
    expect(heard()).toEqual(heard());
  });

  it('swing applies to the arpeggio, after it is made', () => {
    const s = arpSong(A_MINOR, 'up', 1);
    const swung = ons({ ...s, swing: 1 / 3 });
    expect(swung.map((e) => e[1])).toEqual(ons(s).map((e) => e[1]));
    expect(swung[1]![0]).toBeCloseTo(8, 9);
    expect(swung[2]![0]).toBeCloseTo(12, 9);
  });

  it('plays nothing where no clip note is held', () => {
    expect(ons(arpSong([note(48, 24, 60)], 'up', 1)).map((e) => e[0])).toEqual([48, 54, 60, 66]);
  });
});
