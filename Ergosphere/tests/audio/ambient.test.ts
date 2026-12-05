// What drives the ambient bed (src/audio/ambient.ts), and the bed itself: silent for an empty
// scene, following a disk's luminosity and inner edge, gas falling in, and the ship.
import { describe, expect, it } from 'vitest';
import { AmbientTracker, SILENT, diskLuminosityWatts, foldOctave, innerEdgeHz } from '../../src/audio/ambient';
import { AmbientBed } from '../../src/audio/bed';
import { SIM_TIME_S } from '../../src/contracts/units';
import { snapshotOf } from './fakes';

describe('the bed’s targets', () => {
  it('are silent for an empty scene and for holes without disks', () => {
    const t = new AmbientTracker();
    expect(t.update(null)).toEqual(SILENT);
    const a = t.update(snapshotOf(0, [{ id: 'a', mass: 10 }]));
    expect([a.drone, a.roar, a.creak, a.wind]).toEqual([0, 0, 0, 0]);
  });

  it('put the disk inner edge in the right place: 6 M without spin', () => {
    // A circular orbit at 6 M round a hole of mass M turns at Omega = 1 / (6^(3/2) M) (Bardeen,
    // Press and Teukolsky 1972); for 10 solar masses that is about 220 Hz.
    const expected = 1 / (Math.pow(6, 1.5) * 10) / (2 * Math.PI) / SIM_TIME_S;
    expect(innerEdgeHz(10, 0)).toBeCloseTo(expected, 6);
    expect(expected).toBeGreaterThan(210);
    expect(expected).toBeLessThan(230);
  });

  it('fold a pitch into 45 to 90 Hz by whole octaves, keeping the octave while they can', () => {
    for (const f of [1e-6, 0.37, 45, 89.9, 220, 5e4]) {
      const r = foldOctave(f, null);
      expect(r.hz).toBeGreaterThanOrEqual(45);
      expect(r.hz).toBeLessThan(90);
      expect(Math.log2(r.hz / f) % 1).toBeCloseTo(0, 9);
    }
    const first = foldOctave(88, null);
    expect(foldOctave(95, first.octave).hz).toBe(95);
  });

  it('follow the brightest disk: louder and brighter for a brighter one', () => {
    const t = new AmbientTracker();
    const dim = t.update(snapshotOf(0, [{ id: 'a', mass: 10, disk: { mdot: 0.01, outer: 50, displayKelvin: null } }]));
    const bright = new AmbientTracker().update(snapshotOf(0, [{ id: 'a', mass: 4.3e6, disk: { mdot: 1, outer: 50, displayKelvin: null } }]));
    expect(diskLuminosityWatts(1, 1)).toBeGreaterThan(1e31);
    expect(dim.drone).toBeGreaterThan(0);
    expect(bright.drone).toBeGreaterThan(dim.drone);
    expect(bright.bright).toBeGreaterThan(dim.bright);
  });

  it('roar while gas falls in smoothly, not for a jump in mass', () => {
    const t = new AmbientTracker();
    const m = 10;
    t.update(snapshotOf(0, [{ id: 'a', mass: m }]));
    // 10 times the Eddington rate for a while.
    let roar = 0;
    for (let k = 1; k < 30; k++) roar = t.update(snapshotOf(k, [{ id: 'a', mass: m + k * 1e-9 }])).roar;
    expect(roar).toBeGreaterThan(0);
    const jump = new AmbientTracker();
    jump.update(snapshotOf(0, [{ id: 'a', mass: m }]));
    expect(jump.update(snapshotOf(1, [{ id: 'a', mass: m + 1 }])).roar).toBe(0);
  });

  it('creak with the ship’s stretch and blow with its speed', () => {
    const t = new AmbientTracker();
    const stretch = 50 * SIM_TIME_S * SIM_TIME_S;
    const a = t.update(snapshotOf(0, [{ id: 'a', mass: 10 }], { probe: { ship: { speed: 0.25, stretch }, lost: null } }));
    expect(a.creak).toBeGreaterThan(0.8);
    expect(a.wind).toBeCloseTo(0.5, 9);
  });
});

describe('the bed', () => {
  it('is silent with no targets, and bounded with all of them up', () => {
    const bed = new AmbientBed(48000, 3);
    const l = new Float32Array(128);
    const r = new Float32Array(128);
    bed.process(l, r, 128, 1);
    expect(l.every((v) => v === 0)).toBe(true);
    bed.setTargets(1, 60, 1, 1, 1, 1);
    let peak = 0;
    for (let b = 0; b < 2000; b++) {
      l.fill(0);
      r.fill(0);
      bed.process(l, r, 128, 1);
      for (let i = 0; i < 128; i++) peak = Math.max(peak, Math.abs(l[i]!), Math.abs(r[i]!));
      expect(l.every(Number.isFinite)).toBe(true);
    }
    console.log(`ambient bed, every voice full: peak ${peak.toFixed(3)}`);
    expect(peak).toBeGreaterThan(0.005);
    expect(peak).toBeLessThan(0.6);
  });
});
