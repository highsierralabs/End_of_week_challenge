// The gated room: it lengthens and widens what is sent to it, its gate shuts abruptly, its open
// setting is a plain room, and the kick never reaches it.
// Before changing anything here, know that the room alone is measured as the difference of two
// renders (same seed, send on and send off): with kit.drive at 0 and levels under full scale the
// output stage is the identity, so the difference is exactly what the room added.

import { describe, expect, it } from 'vitest';
import {
  type Stereo,
  db,
  firstDifference,
  hit,
  lane,
  lengthS,
  machine,
  mid,
  peakAbs,
  play,
  rmsBetween,
} from './helpers';

function side(s: Stereo): Float64Array {
  const out = new Float64Array(s.l.length);
  for (let i = 0; i < out.length; i++) out[i] = 0.5 * (s.l[i]! - s.r[i]!);
  return out;
}

function diff(a: Stereo, b: Stereo): Stereo {
  const l = new Float32Array(a.l.length);
  const r = new Float32Array(a.r.length);
  for (let i = 0; i < l.length; i++) {
    l[i] = a.l[i]! - b.l[i]!;
    r[i] = a.r[i]! - b.r[i]!;
  }
  return { l, r };
}

const SNARE = lane('snare');

describe('gated room', () => {
  it('makes the snare tail longer and wider', () => {
    const dry = hit(SNARE, { 'room.level': 0, 'room.snare': 0 }, 1.5);
    const wet = hit(SNARE, { 'room.level': 0, 'room.snare': 0.6 }, 1.5);
    expect(lengthS(mid(wet), 40)).toBeGreaterThan(lengthS(mid(dry), 40) * 1.3);
    // The dry snare is centred: no side signal at all. The room is wide.
    expect(peakAbs(side(dry))).toBe(0);
    const w = rmsBetween(side(wet), 0, 0.4) / rmsBetween(mid(wet), 0, 0.4);
    expect(w).toBeGreaterThan(0.1);
  });

  it('ends abruptly when the gate shuts: more than 30 dB down within 30 ms', () => {
    const gateMs = 150;
    const base = { 'room.level': 0, 'room.gate': gateMs };
    const room = diff(hit(SNARE, { ...base, 'room.snare': 0.8 }, 0.6), hit(SNARE, { ...base, 'room.snare': 0 }, 0.6));
    const m = mid(room);
    // The hit (and the gate) start after the 1 ms pre-roll.
    const close = 0.001 + gateMs / 1000;
    const before = rmsBetween(m, close - 0.03, close - 0.005);
    const after = rmsBetween(m, close + 0.025, close + 0.03);
    expect(before).toBeGreaterThan(1e-3);
    expect(db(after) - db(before)).toBeLessThan(-30);
    // While it was open the room was really there.
    expect(rmsBetween(m, 0.02, close - 0.005)).toBeGreaterThan(1e-3);
  });

  it('at the top of the gate range is a plain room that rings on and then idles', () => {
    const tail = (gate: number): number => {
      const base = { 'room.level': 0, 'room.gate': gate, 'room.size': 1 };
      const room = diff(hit(SNARE, { ...base, 'room.snare': 0.8 }, 1.2), hit(SNARE, { ...base, 'room.snare': 0 }, 1.2));
      return rmsBetween(mid(room), 1.0, 1.2);
    };
    // A 900 ms gate has shut by 1 s; the open room is still ringing there.
    expect(tail(900)).toBe(0);
    expect(tail(1000)).toBeGreaterThan(1e-4);
    const open = machine({ 'room.level': 0, 'room.gate': 1000, 'room.snare': 0.8 });
    play(open, 10, [{ at: 0, lane: SNARE }]);
    expect(open.idle).toBe(true);
  });

  it('is fed by the clap and the toms', () => {
    for (const [name, id] of [['clap', 'room.clap'], ['tomMid', 'room.toms']] as const) {
      const k = lane(name);
      const room = diff(hit(k, { 'room.level': 0, [id]: 0.8 }, 0.5), hit(k, { 'room.level': 0, [id]: 0 }, 0.5));
      expect(rmsBetween(mid(room), 0, 0.3)).toBeGreaterThan(1e-3);
    }
  });

  it('never hears the kick', () => {
    const k = lane('kick');
    const all = { 'room.level': 6, 'room.snare': 1, 'room.clap': 1, 'room.toms': 1, 'room.gate': 1000, 'room.size': 1 };
    const withRoom = hit(k, all, 1.2);
    const without = hit(k, { 'room.level': -60 }, 1.2);
    expect(firstDifference(withRoom.l, without.l)).toBe(-1);
    expect(firstDifference(withRoom.r, without.r)).toBe(-1);
  });

  it('is off at the bottom of its level range', () => {
    const a = hit(SNARE, { 'room.level': -60, 'room.snare': 1 }, 0.6);
    const b = hit(SNARE, { 'room.level': 0, 'room.snare': 0 }, 0.6);
    expect(firstDifference(a.l, b.l)).toBe(-1);
  });

  it('a bigger room rings longer', () => {
    const base = { 'room.level': 0, 'room.gate': 1000 };
    const len = (size: number): number => {
      const room = diff(hit(SNARE, { ...base, 'room.size': size, 'room.snare': 0.8 }, 4), hit(SNARE, { ...base, 'room.size': size, 'room.snare': 0 }, 4));
      return lengthS(mid(room), 40);
    };
    expect(len(1)).toBeGreaterThan(len(0.2) * 1.5);
  });
});
