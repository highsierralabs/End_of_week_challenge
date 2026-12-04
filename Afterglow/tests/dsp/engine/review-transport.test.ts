// Regressions from the independent engine review (docs/reviews/engine-review-20261203.md): the
// transport. Each test is the reviewer's demonstration, moved here with the suite's helpers; the
// finding number is in its name. The assertions are the reviewer's, unchanged.

import { describe, expect, it } from 'vitest';
import { type InstrumentKind, type Note, type Song } from '../../../src/contracts';
import { Engine, renderSong } from '../../../src/dsp/engine';
import { clip, frames, note, run, section, song, testKit, track } from './helpers';

const sr = 48000;

function part(notes: Note[], kind: InstrumentKind = 'sub'): Song {
  return song([track('lead', kind, [clip('c', 1, notes)])], [section('verse', 1, { lead: 'c' })]);
}

function setup(s: Song) {
  const kit = testKit();
  const e = new Engine(sr, kit.registry);
  e.handle({ type: 'song', song: s });
  return { e, inst: kit.instruments[0]!, kit };
}

describe('engine review: transport', () => {
  it('finding 7: retiming swing does not repeat a played hit', () => {
    const s = part([note(6, 1, 1)], 'drums');
    const { e, inst } = setup(s);
    e.handle({ type: 'play' });
    run(e, 6400);
    e.handle({ type: 'song', song: { ...s, swing: 0.5 } });
    run(e, 4096);
    expect(inst.ons().map((x) => x.at)).toEqual([6000]);
  });

  it('finding 7: stop holds musical position through a tempo edit', () => {
    const s = part([]);
    const { e } = setup(s);
    e.handle({ type: 'play' });
    run(e, 32000);
    e.handle({ type: 'stop' });
    const before = frames(run(e, 128).messages)[0]!.pos.tick;
    e.handle({ type: 'song', song: { ...s, bpm: 60 } });
    e.handle({ type: 'noteOn', trackId: 'lead', pitch: 60, velocity: 1 });
    const after = frames(run(e, 1024).messages)[0]!.pos.tick;
    expect(after).toBe(before);
  });

  it('finding 7: a swing edit keeps the straight position, and later hits land on the new swing', () => {
    // Not the reviewer's. At sample 6400 the straight position is tick 6.4; under swing 0.5 that
    // is swung tick 9 + 0.4 / 2 = 9.2, and the transport goes on from there. The next frame,
    // 896 samples later, is at swung 10.096, straight 6 + 1.096 * 2 = 8.192. The off 16th of
    // the next pair (straight 18) is at swung 21: 11.8 ticks after the edit.
    const s = part([note(6, 1, 1), note(18, 1, 2)], 'drums');
    const { e, inst } = setup(s);
    e.handle({ type: 'play' });
    run(e, 6400);
    e.handle({ type: 'song', song: { ...s, swing: 0.5 } });
    expect(frames(run(e, 1024).messages)[0]!.pos.tick).toBeCloseTo(8.192, 9);
    run(e, 24000);
    expect(inst.ons().map((x) => [x.at, x.pitch])).toEqual([
      [6000, 1],
      [18200, 2],
    ]);
  });

  it('finding 10: once ends with a previously selected section loop', () => {
    const { e, inst } = setup(part([note(0, 1, 0)], 'drums'));
    e.handle({ type: 'loop', section: 0 });
    e.handle({ type: 'play', once: true });
    const ended = run(e, 192128).messages.filter((m) => m.type === 'ended').length;
    expect({ ended, hits: inst.ons().length }).toEqual({ ended: 1, hits: 1 });
  });

  it('finding 10: the loop still holds for ordinary playing, and a counted section export still repeats', () => {
    // Not the reviewer's: what the fix must keep.
    const s = song([track('d', 'drums', [clip('x', 1, [note(0, 1, 1)]), clip('y', 1, [note(0, 1, 2)])])], [section('a', 1, { d: 'x' }), section('b', 1, { d: 'y' })]);
    const { e, inst } = setup(s);
    e.handle({ type: 'loop', section: 1 });
    e.handle({ type: 'play', section: 1 });
    run(e, 96000 * 3 + 10);
    expect(inst.ons().map((x) => x.pitch)).toEqual([2, 2, 2, 2]);
    const kit = testKit();
    renderSong(s, kit.registry, { sampleRate: sr, section: 0, loops: 3, tail: 0 });
    expect(kit.instruments[0]!.ons().map((x) => [x.at, x.pitch])).toEqual([
      [0, 1],
      [96000, 1],
      [192000, 1],
    ]);
  });

  it('finding 11: a seek into a held chord sounds the remainder', () => {
    const { e, inst } = setup(part([note(0, 48, 60)]));
    e.handle({ type: 'play', tick: 24 });
    run(e, 25088);
    const gates = inst.events.filter((x) => x.kind === 'on' || x.kind === 'off').map((x) => [x.kind, x.at]);
    expect(gates).toEqual([
      ['on', 0],
      ['off', 24000],
    ]);
  });

  it('finding 11: a seek exactly to a note end does not chase it, and drum hits are not chased', () => {
    // Not the reviewer's: the edges of chasing.
    const { e, inst } = setup(part([note(0, 24, 60), note(0, 48, 64)]));
    e.handle({ type: 'play', tick: 24 });
    run(e, 25088);
    expect(inst.events.filter((x) => x.kind === 'on' || x.kind === 'off').map((x) => [x.kind, x.pitch, x.at])).toEqual([
      ['on', 64, 0],
      ['off', 64, 24000],
    ]);
    const d = setup(part([note(0, 1, 1), note(36, 1, 2)], 'drums'));
    d.e.handle({ type: 'play', tick: 12 });
    run(d.e, 25088);
    expect(d.inst.ons().map((x) => [x.pitch, x.at])).toEqual([[2, 24000]]);
  });

  it('finding 24: panic silences the next caller sample even after a short read', () => {
    const kit = testKit();
    const e = new Engine(sr, kit.registry);
    e.handle({ type: 'song', song: part([note(1, 1, 36)], 'sub') });
    e.handle({ type: 'play' });
    run(e, 980);
    e.handle({ type: 'panic' });
    const tail = run(e, 44).left;
    expect(tail.findIndex((v) => v !== 0)).toBe(-1);
  });

  it('finding 27: once reports ended after the exact last block', () => {
    const { e } = setup(part([]));
    e.handle({ type: 'play', once: true });
    const first = run(e, 96000).messages;
    const next = run(e, 128).messages;
    expect([first, next].map((batch) => batch.filter((m) => m.type === 'ended').length)).toEqual([1, 0]);
  });

  it('finding 27: a kick on a section start that falls on a block edge still pumps, on that sample', () => {
    // Not the reviewer's: the boundary is now handled in the block that ends on it, and a kick
    // at the top of the next section must not be lost with it. One bar at 120 bpm is 750 blocks.
    const s = song([track('d', 'drums', [clip('c', 1, [note(0, 1, 0)])])], [section('a', 1, { d: 'c' })], { fx: { 'duck.depth': 1 } });
    const { e, inst } = setup(s);
    e.handle({ type: 'play' });
    const f = frames(run(e, 96000 + 1024).messages);
    expect(inst.ons().map((x) => x.at)).toEqual([0, 96000]);
    // The first frame after the wrap (at 96000 + 1024) sees the pump down again.
    expect(f.at(-1)!.duck).toBeLessThan(0.99);
  });
});
