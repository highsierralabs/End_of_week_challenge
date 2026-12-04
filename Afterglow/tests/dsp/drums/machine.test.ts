// The machine as an Instrument: choke, retrigger, pan, headroom, determinism, robustness under
// fuzzing, the from/to contract and independence from the block size.
// Before changing anything here, know that `play` (helpers.ts) splits blocks at hits as the engine
// does, so block-size tests compare exact samples, not tolerances.

import { describe, expect, it } from 'vitest';
import { DRUM_LANES } from '../../../src/contracts';
import { Rng } from '../../../src/dsp/core';
import { DRUMS_DEF, DRUM_PARAMS } from '../../../src/dsp/drums';
import { type Hit, SR, busyPattern, db, firstDifference, hit, lane, machine, mid, peakAbs, peakDb, play, rmsBetween, ROOM_OFF } from './helpers';

describe('drum machine', () => {
  it('is registered as a drums instrument with its table', () => {
    expect(DRUMS_DEF.kind).toBe('drums');
    expect(DRUMS_DEF.params).toBe(DRUM_PARAMS);
    const inst = DRUMS_DEF.create(SR, 3);
    const l = new Float32Array(128);
    const r = new Float32Array(128);
    inst.noteOn(0, 1);
    inst.process(l, r, 0, 128);
    expect(peakAbs(l)).toBeGreaterThan(0);
  });

  it('one full-velocity kick at the defaults peaks near -4 dBFS', () => {
    const pk = peakDb(play(machine(), 1, [{ at: 0, lane: 0 }]));
    expect(pk).toBeGreaterThan(-5.5);
    expect(pk).toBeLessThan(-3);
  });

  it('the closed hat chokes a ringing open hat within 20 ms', () => {
    const open = lane('hatOpen');
    const closed = lane('hatClosed');
    const chokeAt = Math.round(0.1 * SR);
    // The closed hat itself is silenced (level at the bottom), so only the open hat is heard.
    const params = { ...ROOM_OFF, 'hatClosed.level': -60 };
    const choked = mid(play(machine(params), 0.4, [{ at: 0, lane: open }, { at: chokeAt, lane: closed }]));
    const free = mid(play(machine(params), 0.4, [{ at: 0, lane: open }]));
    const ringing = rmsBetween(free, 0.12, 0.2);
    expect(ringing).toBeGreaterThan(1e-3);
    expect(peakAbs(choked, chokeAt + Math.round(0.02 * SR))).toBeLessThan(peakAbs(free, chokeAt) * 1e-3);
    // Up to the choke the two are the same sound.
    expect(firstDifference(choked.subarray(0, chokeAt), free.subarray(0, chokeAt))).toBe(-1);
  });

  it('retriggers without clicks: 32 kicks 60 ms apart never jump more than 0.7 between samples', () => {
    const hits: Hit[] = [];
    for (let k = 0; k < 32; k++) hits.push({ at: Math.round(k * 0.06 * SR), lane: 0, velocity: 1 });
    const s = play(machine(), 2.5, hits);
    let worst = 0;
    for (const ch of [s.l, s.r]) for (let i = 1; i < ch.length; i++) worst = Math.max(worst, Math.abs(ch[i]! - ch[i - 1]!));
    expect(worst).toBeLessThan(0.7);
    // ...and every one of them is heard: the output is loud in each 60 ms slot.
    const m = mid(s);
    for (let k = 0; k < 32; k++) expect(rmsBetween(m, k * 0.06 + 0.002, k * 0.06 + 0.05)).toBeGreaterThan(0.05);
  });

  it('retriggers every lane without a click', () => {
    for (let k = 0; k < DRUM_LANES.length; k++) {
      const hits: Hit[] = [];
      for (let n = 0; n < 12; n++) hits.push({ at: Math.round(n * 0.037 * SR), lane: k, velocity: 1 });
      const s = play(machine(ROOM_OFF), 0.6, hits);
      let worst = 0;
      for (let i = 1; i < s.l.length; i++) worst = Math.max(worst, Math.abs(s.l[i]! - s.l[i - 1]!));
      expect(worst, DRUM_LANES[k]).toBeLessThan(0.7);
    }
  });

  it('kick.pan at -1 puts the kick on the left', () => {
    const s = hit(0, { 'kick.pan': -1 });
    expect(peakAbs(s.l)).toBeGreaterThan(0.3);
    expect(peakAbs(s.r)).toBe(0);
    const c = hit(0, { 'kick.pan': 0 });
    expect(firstDifference(c.l, c.r)).toBe(-1);
  });

  it('a full bar of everything, all accented, with the room, stays under 1.5', () => {
    const step = Math.round((60 / 120 / 4) * SR);
    const hits: Hit[] = [];
    for (let s = 0; s < 32; s++) for (let k = 0; k < DRUM_LANES.length; k++) hits.push({ at: s * step, lane: k, velocity: 1 });
    const out = play(machine({ 'room.level': 6, 'room.snare': 1, 'room.clap': 1, 'room.toms': 1, 'kit.gain': 6 }), 5, hits);
    expect(Math.max(peakAbs(out.l), peakAbs(out.r))).toBeLessThanOrEqual(1.5);
    // The busy pattern at the defaults is loud but not clipped hard.
    const busy = play(machine(), 4, busyPattern(2));
    expect(Math.max(peakAbs(busy.l), peakAbs(busy.r))).toBeLessThan(1.5);
  });

  it('is deterministic: same seed, same samples; another seed, other noise', () => {
    const a = play(machine({}, 7), 4, busyPattern(2));
    const b = play(machine({}, 7), 4, busyPattern(2));
    expect(firstDifference(a.l, b.l)).toBe(-1);
    expect(firstDifference(a.r, b.r)).toBe(-1);
    const c = play(machine({}, 8), 0.5, [{ at: 0, lane: lane('snare') }]);
    const d = play(machine({}, 7), 0.5, [{ at: 0, lane: lane('snare') }]);
    expect(firstDifference(c.l, d.l)).not.toBe(-1);
  });

  it('gives the same samples for any block size', () => {
    const ref = play(machine({ 'room.gate': 1000, 'room.size': 0.8 }), 4, busyPattern(2), 128);
    for (const block of [1, 7, 64, 100]) {
      const s = play(machine({ 'room.gate': 1000, 'room.size': 0.8 }), 4, busyPattern(2), block);
      expect(firstDifference(s.l, ref.l), `block ${block}`).toBe(-1);
      expect(firstDifference(s.r, ref.r), `block ${block}`).toBe(-1);
    }
    // And with the gated room at its defaults.
    const g1 = play(machine(), 3, busyPattern(1), 128);
    const g2 = play(machine(), 3, busyPattern(1), 33);
    expect(firstDifference(g2.l, g1.l)).toBe(-1);
  });

  it('writes only frames [from, to)', () => {
    const d = machine();
    d.noteOn(0, 1);
    d.noteOn(lane('crash'), 1);
    const l = new Float32Array(256).fill(7);
    const r = new Float32Array(256).fill(7);
    d.process(l, r, 10, 138);
    for (let i = 0; i < 256; i++) {
      const inside = i >= 10 && i < 138;
      expect(l[i] === 7, `l[${i}]`).toBe(!inside);
      expect(r[i] === 7, `r[${i}]`).toBe(!inside);
    }
    // A span longer than one block is handled too.
    const big = new Float32Array(1000).fill(7);
    d.process(big, new Float32Array(1000), 0, 1000);
    expect(big.every((x) => x !== 7)).toBe(true);
  });

  it('ignores unknown ids, noteOff, bad lanes and bad velocities; reset silences at once', () => {
    const d = machine();
    d.setParam('nope', 3);
    d.setParam('mix.gain', 3);
    d.noteOn(-1, 1);
    d.noteOn(12, 1);
    d.noteOn(Number.NaN, 1);
    d.noteOn(0, Number.NaN);
    d.noteOn(0, 0);
    d.noteOff(0);
    d.allNotesOff();
    expect(d.idle).toBe(true);
    d.noteOn(lane('crash'), 1);
    play(d, 0.1, []);
    expect(d.idle).toBe(false);
    d.reset();
    expect(d.idle).toBe(true);
    const s = play(d, 0.05, []);
    expect(peakAbs(s.l)).toBe(0);
  });

  it('allNotesOff lets tails ring out', () => {
    const d = machine(ROOM_OFF);
    d.noteOn(lane('ride'), 1);
    play(d, 0.1, []);
    d.allNotesOff();
    const s = play(d, 0.2, []);
    expect(rmsBetween(mid(s), 0.1, 0.2)).toBeGreaterThan(1e-3);
  });

  it('survives a fuzz: 20 000 random parameter changes and hits, never NaN, never beyond 4', () => {
    const rng = new Rng(2024);
    const d = machine({}, 5);
    const l = new Float32Array(128);
    const r = new Float32Array(128);
    const odd = [Number.NaN, Infinity, -Infinity, 1e9, -1e9, 0, -0.5];
    let worst = 0;
    let bad = 0;
    for (let n = 0; n < 20000; n++) {
      const spec = DRUM_PARAMS[rng.int(DRUM_PARAMS.length)]!;
      const span = spec.max - spec.min;
      const v = rng.next() < 0.05 ? odd[rng.int(odd.length)]! : spec.min - 0.2 * span + rng.next() * 1.4 * span;
      d.setParam(spec.id, v);
      if (rng.next() < 0.3) d.noteOn(rng.int(16) - 2, rng.next() < 0.05 ? odd[rng.int(odd.length)]! : rng.next() * 1.2);
      if (n % 4 === 0) {
        const from = rng.int(64);
        const to = from + 1 + rng.int(64);
        d.process(l, r, from, to);
        for (let i = from; i < to; i++) {
          const a = l[i]!;
          const b = r[i]!;
          if (!Number.isFinite(a) || !Number.isFinite(b)) bad++;
          worst = Math.max(worst, Math.abs(a), Math.abs(b));
        }
      }
    }
    expect(bad).toBe(0);
    expect(worst).toBeLessThanOrEqual(4);
    expect(worst).toBeGreaterThan(0);
  });

  it('kit.gain scales the kit and kit.drive saturates it', () => {
    const base = mid(hit(0));
    const quiet = mid(hit(0, { 'kit.gain': -12 }));
    expect(db(peakAbs(base)) - db(peakAbs(quiet))).toBeCloseTo(12, 1);
    const driven = mid(hit(0, { 'kit.drive': 1 }));
    expect(firstDifference(driven, base)).not.toBe(-1);
    // Drive rounds the top over: the peak rises less than the quiet parts do.
    const ratioPeak = peakAbs(driven) / peakAbs(base);
    const ratioTail = rmsBetween(driven, 0.4, 0.5) / rmsBetween(base, 0.4, 0.5);
    expect(ratioTail).toBeGreaterThan(ratioPeak);
  });

  it('works at 44.1 kHz too', () => {
    const d = machine(ROOM_OFF, 1, 44100);
    const s = play(d, 1, [{ at: 0, lane: 0 }], 128, 44100);
    expect(db(peakAbs(s.l))).toBeGreaterThan(-6);
    expect(db(peakAbs(s.l))).toBeLessThan(-2);
  });
});
