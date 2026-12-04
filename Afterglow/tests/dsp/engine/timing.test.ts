// Timing to the sample: note starts, swing, clip looping and cutting, and live notes.

import { describe, expect, it } from 'vitest';
import { compileSection, Engine } from '../../../src/dsp/engine';
import { clip, hits, mix, note, run, section, song, testKit, track } from './helpers';

const STEPS = [0, 1, 3, 7, 15, 16, 21, 33, 47, 50, 63];

describe('engine: timing', () => {
  for (const sr of [44100, 48000]) {
    it(`starts a note at step n on sample round(n * 6 * sr * 60 / 120 / 24) at ${sr} Hz`, () => {
      const kit = testKit();
      const s = song(
        [track('lead', 'sub', [clip('c', 4, STEPS.map((n) => note(n * 6, 3, 60 + (n % 12))))])],
        [section('a', 4, { lead: 'c' })],
      );
      const engine = new Engine(sr, kit.registry);
      engine.handle({ type: 'song', song: s });
      engine.handle({ type: 'play', once: true });
      const { left } = run(engine, Math.ceil(sr * 8) + 1000);
      const expected = STEPS.map((n) => Math.round((n * 6 * sr * 60) / 120 / 24));
      const ons = kit.instruments[0]!.ons().map((e) => e.at);
      expect(ons.length).toBe(STEPS.length);
      ons.forEach((at, i) => expect(Math.abs(at - expected[i]!)).toBeLessThanOrEqual(1));
      // The impulses reach the output on those samples, through the strip (centre pan: -3 dB).
      const out = hits(left, 0.5);
      expect(out.length).toBe(STEPS.length);
      out.forEach((at, i) => expect(Math.abs(at - expected[i]!)).toBeLessThanOrEqual(1));
      expect(left[out[0]!]).toBeCloseTo(Math.SQRT1_2, 5);
    });
  }

  it('stays within one sample at an awkward tempo', () => {
    const sr = 44100;
    const bpm = 133;
    const kit = testKit();
    const s = song([track('d', 'drums', [clip('c', 2, STEPS.map((n) => note(n * 6, 1, 1)))])], [section('a', 2, { d: 'c' })], { bpm });
    const engine = new Engine(sr, kit.registry);
    engine.handle({ type: 'song', song: s });
    engine.handle({ type: 'play' });
    run(engine, sr * 4);
    const ons = kit.instruments[0]!.ons().map((e) => e.at);
    const steps = STEPS.filter((n) => n < 32);
    steps.forEach((n, i) => expect(Math.abs(ons[i]! - (n * 6 * sr * 60) / bpm / 24)).toBeLessThanOrEqual(1));
  });

  it('swing 1/3 moves the off 16ths to the triplet position and leaves the on 16ths alone', () => {
    const s = song([track('d', 'drums', [clip('c', 1, [0, 1, 2, 3, 4, 5, 6, 7].map((n) => note(n * 6, 1, 4)))])], [section('a', 1, { d: 'c' })], { swing: 1 / 3 });
    const ticks = Array.from(compileSection(s, 0).tracks[0]!.tick);
    ticks.forEach((t, n) => expect(t).toBeCloseTo(n % 2 === 0 ? n * 6 : n * 6 + 2, 9));
    // And on the sample: at 48 kHz and 120 bpm a tick is 1000 samples.
    const kit = testKit();
    const engine = new Engine(48000, kit.registry);
    engine.handle({ type: 'song', song: s });
    engine.handle({ type: 'play' });
    run(engine, 48000);
    const ons = kit.instruments[0]!.ons().map((e) => e.at);
    expect(ons).toEqual([0, 8000, 12000, 20000, 24000, 32000, 36000, 44000]);
  });

  it('applies swing to note ends as well as starts', () => {
    const s = song([track('l', 'sub', [clip('c', 1, [note(0, 6, 60), note(6, 6, 62)])])], [section('a', 1, { l: 'c' })], { swing: 1 / 3 });
    const ct = compileSection(s, 0).tracks[0]!;
    const events = Array.from(ct.tick).map((t, i) => [t, ct.on[i], ct.pitch[i]]);
    expect(events[0]).toEqual([0, 1, 60]);
    expect(events[1]![0]).toBeCloseTo(8, 9); // the first note ends where the swung second begins
    expect(events[3]![0]).toBeCloseTo(12, 9);
  });

  it('plays a one-bar clip four times in a four-bar section', () => {
    const s = song([track('d', 'drums', [clip('c', 1, [note(0, 1, 0), note(30, 1, 1)])])], [section('a', 4, { d: 'c' })]);
    const ct = compileSection(s, 0).tracks[0]!;
    expect(Array.from(ct.tick)).toEqual([0, 30, 96, 126, 192, 222, 288, 318]);
  });

  it('cuts a four-bar clip in a two-bar section and releases its sounding note at the boundary', () => {
    const s = song(
      [track('l', 'sub', [clip('c', 4, [note(0, 24, 60), note(180, 24, 64), note(200, 12, 67)])])],
      [section('a', 2, { l: 'c' }), section('b', 1, {})],
    );
    const ct = compileSection(s, 0).tracks[0]!;
    expect(ct.count).toBe(4);
    expect(ct.tick[3]).toBe(192);
    expect(ct.on[3]).toBe(0);
    expect(ct.pitch[3]).toBe(64);
    const kit = testKit();
    const engine = new Engine(48000, kit.registry);
    engine.handle({ type: 'song', song: s });
    engine.handle({ type: 'play', once: true });
    run(engine, 48000 * 7);
    const ev = kit.instruments[0]!.events.filter((e) => e.kind === 'on' || e.kind === 'off');
    expect(ev.map((e) => [e.kind, e.pitch, e.at])).toEqual([
      ['on', 60, 0],
      ['off', 60, 24000],
      ['on', 64, 180000],
      ['off', 64, 192000],
    ]);
  });

  it('gives every note at least 1 ms and releases a retriggered pitch first', () => {
    const s = song([track('l', 'sub', [clip('c', 1, [note(0, 0, 60), note(12, 24, 62), note(18, 6, 62)])])], [section('a', 1, { l: 'c' })]);
    const ct = compileSection(s, 0).tracks[0]!;
    const ev = Array.from(ct.tick).map((t, i) => [t, ct.on[i], ct.pitch[i]] as const);
    // 1 ms at 120 bpm is 0.048 ticks.
    expect(ev[1]![1]).toBe(0);
    expect(ev[1]![0]).toBeCloseTo(0.048, 9);
    // 62 at 12 is cut at 18, where 62 starts again: the off comes before the on.
    expect(ev.slice(2)).toEqual([
      [12, 1, 62],
      [18, 0, 62],
      [18, 1, 62],
      [24, 0, 62],
    ]);
  });

  it('plays a live note with the transport stopped, at the start of the next block', () => {
    const kit = testKit();
    const s = song([track('l', 'sub', [], { mix: mix() })], [section('a', 1, {})]);
    const engine = new Engine(48000, kit.registry);
    engine.handle({ type: 'song', song: s });
    run(engine, 256);
    engine.handle({ type: 'noteOn', trackId: 'l', pitch: 69, velocity: 0.8 });
    const { left, messages } = run(engine, 2048);
    expect(hits(left, 0.5)).toEqual([0]);
    const on = kit.instruments[0]!.ons();
    expect(on).toEqual([{ at: 256, kind: 'on', pitch: 69, value: 0.8 }]);
    const notes = messages.flatMap((m) => (m.type === 'frame' ? m.noteOns : []));
    expect(notes).toEqual([[0, 69, 0.8]]);
    engine.handle({ type: 'noteOff', trackId: 'l', pitch: 69 });
    run(engine, 128);
    expect(kit.instruments[0]!.events.at(-1)).toMatchObject({ kind: 'off', pitch: 69, at: 2304 });
  });
});
