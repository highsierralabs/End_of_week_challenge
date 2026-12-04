// Regressions from the independent engine review (docs/reviews/engine-review-20261203.md): notes,
// holds, seeds, routing, the pump and the outbox. Each test is the reviewer's demonstration, moved
// here with the suite's helpers; the finding number is in its name. The assertions are the
// reviewer's, unchanged.

import { describe, expect, it } from 'vitest';
import { type InstrumentKind, type Note, type Song } from '../../../src/contracts';
import { Engine, renderSong } from '../../../src/dsp/engine';
import { REGISTRY } from '../../../src/dsp/registry';
import { repairSong } from '../../../src/state/validate';
import { ARP_OFF, clip, frames, mix, note, run, section, song, testKit, track } from './helpers';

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

describe('engine review: notes and holds', () => {
  it('finding 8: editing a later note preserves the unchanged sounding gate', () => {
    const s = part([note(0, 24, 60)]);
    const { e, inst } = setup(s);
    e.handle({ type: 'play' });
    run(e, 4096);
    e.handle({ type: 'song', song: part([note(0, 24, 60), note(60, 6, 62)]) });
    run(e, 24576);
    expect(inst.events.filter((x) => x.kind === 'off' && x.pitch === 60).map((x) => x.at)).toEqual([24000]);
  });

  it('finding 8: an edit that ends the sounding note releases it at once, without retriggering', () => {
    // Not the reviewer's: the other half of reconciling pitch by pitch. The playhead is at tick
    // 4.096; the note is shortened to end at tick 2, so it is released on the next block.
    const s = part([note(0, 24, 60), note(0, 24, 64)]);
    const { e, inst } = setup(s);
    e.handle({ type: 'play' });
    run(e, 4096);
    e.handle({ type: 'song', song: part([note(0, 2, 60), note(0, 24, 64)]) });
    run(e, 24576);
    const gates = inst.events.filter((x) => x.kind === 'on' || x.kind === 'off').map((x) => [x.kind, x.pitch, x.at]);
    expect(gates).toEqual([
      ['on', 60, 0],
      ['on', 64, 0],
      ['off', 60, 4096],
      ['off', 64, 24000],
    ]);
  });

  it('finding 9: a live key remains held past the sequenced release of its pitch', () => {
    const s = part([note(0, 6, 60)], 'fm');
    const { e, inst } = setup(s);
    e.handle({ type: 'play' });
    run(e, 3072);
    e.handle({ type: 'noteOn', trackId: 'lead', pitch: 60, velocity: 1 });
    run(e, 9216);
    e.handle({ type: 'noteOff', trackId: 'lead', pitch: 60 });
    const releases = inst.events.filter((x) => x.kind === 'off' && x.at > 3072).map((x) => x.at);
    expect(releases).toEqual([12288]);
  });

  it('finding 13: a 1 percent arpeggio gate lasts gate times rate', () => {
    const s = part([note(0, 96, 60)]);
    s.tracks[0]!.arp = { ...ARP_OFF, on: true, rate: 24, gate: 0.01 };
    const valid = repairSong(s)!;
    expect(valid.tracks[0]!.arp.gate).toBe(0.01);
    const { e, inst } = setup(valid);
    e.handle({ type: 'play' });
    run(e, 2048);
    expect(inst.events.find((x) => x.kind === 'off')?.at).toBe(240);
  });

  it('a swung arpeggio releases every pitch across wraps, mute and track removal (review check that passed)', () => {
    const s = part([note(3, 93, 60), note(3, 93, 64), note(6, 90, 67)]);
    s.swing = 0.5;
    s.bpm = 200;
    s.tracks[0]!.arp = { ...ARP_OFF, on: true, rate: 3, gate: 1, octaves: 2, mode: 'upDown' };
    const { e, inst } = setup(s);
    e.handle({ type: 'play' });
    run(e, 2048);
    e.handle({ type: 'param', target: 'lead', id: 'mix.mute', value: 1 });
    run(e, 2 * 57600);
    e.handle({ type: 'param', target: 'lead', id: 'mix.mute', value: 0 });
    run(e, 4096);
    e.handle({ type: 'song', song: { ...s, tracks: [] } });
    const held = new Set<number>();
    for (const ev of inst.events) {
      if (ev.kind === 'on') {
        expect(held.has(ev.pitch)).toBe(false);
        held.add(ev.pitch);
      }
      if (ev.kind === 'off') expect(held.delete(ev.pitch)).toBe(true);
    }
    expect(inst.ons().length).toBeGreaterThan(60);
    expect(held.size).toBe(0);
    expect(inst.events.at(-1)?.kind).toBe('allOff');
  });
});

describe('engine review: instruments, routing, pump, outbox', () => {
  it('finding 5: a different song with the same track ID uses the export seed', () => {
    const previous = { ...part([note(0, 1, 1)], 'drums'), bpm: 200 };
    const next = { ...previous, id: 'next', seed: 52 };
    const e = new Engine(sr, REGISTRY);
    e.handle({ type: 'song', song: previous });
    // No previous playback, note tails, phase advance, or transport history.
    e.handle({ type: 'song', song: next });
    e.handle({ type: 'play', once: true });
    const live = run(e, 4096).left;
    const exported = renderSong(next, REGISTRY, { sampleRate: sr, tail: 0 }).left;
    const fresh = new Engine(sr, REGISTRY);
    fresh.handle({ type: 'song', song: next });
    fresh.handle({ type: 'play', once: true });
    expect(run(fresh, 4096).left).toEqual(exported.slice(0, 4096));
    const diff = Math.max(...live.map((v, i) => Math.abs(v - exported[i]!)));
    expect(diff).toBe(0);
  });

  it('finding 14: a repaired track named fx accepts its mixer fast path', () => {
    const s = repairSong(song([track('fx', 'sub', [])], [section('verse', 1, {})]))!;
    expect(s.tracks[0]!.id).toBe('fx');
    const kit = testKit({ sub: 'dc' });
    const e = new Engine(sr, kit.registry);
    e.handle({ type: 'song', song: s });
    e.handle({ type: 'param', target: 'fx', id: 'mix.mute', value: 1 });
    expect(run(e, 4096).left.at(-1)).toBeLessThan(1e-6);
  });

  it('finding 14: with a track named fx, effects ids still reach the rack and the engine', () => {
    // Not the reviewer's: the routing must not take rack ids away from the rack.
    const kit = testKit({ sub: 'dc' });
    const e = new Engine(sr, kit.registry);
    e.handle({ type: 'song', song: song([track('fx', 'sub', [])], [section('verse', 1, {})]) });
    e.handle({ type: 'param', target: 'fx', id: 'reverb.size', value: 0.9 });
    e.handle({ type: 'param', target: 'fx', id: 'tone', value: 0.2 });
    expect(kit.racks[0]!.set.at(-1)).toEqual(['reverb.size', 0.9]);
    expect(kit.instruments[0]!.events.filter((x) => x.kind === 'param' && x.id === 'tone').at(-1)!.value).toBe(0.2);
  });

  it('finding 2: shortening pump release keeps the dry signal in range', () => {
    const kit = testKit({ sub: 'dc', drums: 'silent' });
    const e = new Engine(sr, kit.registry);
    const s = song(
      [track('d', 'drums', []), track('p', 'sub', [], { mix: mix({ pan: -1, duck: 1 }) })],
      [section('s', 1, {})],
      { bpm: 120, fx: { 'duck.release': 2, 'duck.depth': 1 } },
    );
    e.handle({ type: 'song', song: s });
    e.handle({ type: 'noteOn', trackId: 'd', pitch: 0, velocity: 1 });
    run(e, 32000);
    e.handle({ type: 'param', target: 'fx', id: 'duck.release', value: 0.25 });
    const out = run(e, 128).left;
    expect(Math.min(...out)).toBeGreaterThanOrEqual(0);
  });

  it('finding 2: a release change mid-rise continues the rise from where it was, with no jump', () => {
    // Not the reviewer's: bounded is not enough, the envelope must also stay continuous. The
    // duck reported in each frame is checked before and after the change at 32000 samples.
    const kit = testKit({ sub: 'dc', drums: 'silent' });
    const e = new Engine(sr, kit.registry);
    const s = song(
      [track('d', 'drums', []), track('p', 'sub', [], { mix: mix({ pan: -1, duck: 1 }) })],
      [section('s', 1, {})],
      { bpm: 120, fx: { 'duck.release': 2, 'duck.depth': 1 } },
    );
    e.handle({ type: 'song', song: s });
    e.handle({ type: 'noteOn', trackId: 'd', pitch: 0, velocity: 1 });
    const before = run(e, 32000).left;
    e.handle({ type: 'param', target: 'fx', id: 'duck.release', value: 0.25 });
    const after = run(e, 24000).left;
    // Left gain of a hard-left strip at 0 dB is 1, times the pump: the output is the envelope.
    const last = before[before.length - 1]!;
    expect(Math.abs(after[0]! - last)).toBeLessThan(0.01);
    for (let i = 1; i < after.length; i++) expect(after[i]!).toBeGreaterThanOrEqual(after[i - 1]! - 1e-6);
    expect(after[after.length - 1]!).toBeCloseTo(1, 6);
  });

  it('finding 23: empty worklet drains reuse a result', () => {
    const { e } = setup(part([]));
    const blockL = new Float32Array(128);
    const blockR = new Float32Array(128);
    const results = new Set();
    for (let i = 0; i < 375; i++) {
      e.process(blockL, blockR);
      results.add(e.drain());
    }
    expect(results.size).toBe(1);
  });

  it('finding 28: frame notes follow musical time across tracks', () => {
    const s = song(
      [track('a', 'sub', [clip('c', 1, [note(10, 1, 62)])]), track('b', 'sub', [clip('d', 1, [note(9, 1, 61)])])],
      [section('s', 1, { a: 'c', b: 'd' })],
    );
    const e = new Engine(8000, testKit().registry);
    s.bpm = 200;
    s.swing = 0.5;
    // Ticks 9 and 10 fall at samples 1050 and 1100 in the same block.
    e.handle({ type: 'song', song: s });
    e.handle({ type: 'play' });
    const pitches = frames(run(e, 1280).messages).flatMap((f) => f.noteOns.map((n) => n[1]));
    expect(pitches).toEqual([61, 62]);
  });
});
