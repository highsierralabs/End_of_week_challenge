// Two holes that meet with little or no orbital angular momentum (plan T24, Rev 3): the remnant's
// spin in that limit, and when the merger peaks after a head-on hand-over.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { EQUAL_MASS_FINAL_SPIN, finalSpin, mergerWaveform, plungeTime, remnant } from '../../../src/physics/merger';

const NONE: Vec3 = [0, 0, 0];

describe('the remnant of a head-on collision', () => {
  it('does not spin when neither hole spins and there is no orbital angular momentum', () => {
    // Codex review repro: the first version gave 0.686, the quasi-circular value, because the
    // spin fit's orbital term is the angular momentum of the last stable orbit whatever the
    // pair really had. With S1 = S2 = 0 and L = 0 the spacetime is axisymmetric about the line
    // of collision (and symmetric under reflection through any plane containing it), so no
    // angular momentum can be radiated or end up in the hole: the remnant is a Schwarzschild
    // hole. Numerical head-on collisions find exactly that (the argument is by symmetry; no
    // paper was opened for this test).
    const rem = remnant(10, 10, NONE, NONE, { pos: [30, 0, 0], vel: [-0.1, 0, 0] });
    console.log(`head-on remnant spin: ${rem.spin}`);
    expect(rem.spin).toBe(0);
    expect(rem.chi).toEqual([0, 0, 0]);
    expect(Number.isFinite(rem.mass)).toBe(true);
    // Unequal masses too.
    expect(remnant(30, 7, NONE, NONE, { pos: [0, -40, 0], vel: [0, 0.2, 0] }).spin).toBe(0);
    // The ringdown is then that of a hole without spin.
    const wf = mergerWaveform({ m1: 10, m2: 10, pos: [30, 0, 0], vel: [-0.1, 0, 0] });
    expect(wf.remnant.spin).toBe(0);
    // The l = m = 2 mode of a hole without spin: M omega = 0.3737 (Berti, Cardoso and Will 2006,
    // Phys. Rev. D 73, 064030, table II), within the fit's largest error of 1.85 percent.
    expect(Math.abs((wf.ringdown.omega * wf.remnant.mass) / 0.3737 - 1)).toBeLessThan(0.0185);
  });

  it('keeps the spins of the holes in a head-on collision, and adds orbital angular momentum smoothly', () => {
    // With L = 0 the remnant has S1 + S2, over the final mass squared to the fit's order.
    const spun = remnant(10, 10, [0, 0, 0.5], NONE, { pos: [30, 0, 0], vel: [-0.1, 0, 0] });
    expect(spun.spin).toBeCloseTo((0.5 * 100) / 400, 12);
    // Growing L takes the spin smoothly from 0 to the quasi-circular fit, never above it.
    let last = 0;
    // Relative speed 0.25 from 20 M with impact parameter b M (M = 20): |r x v| / M = 0.25 b.
    // The fit's orbital term for equal masses is about 4 x 0.686 = 2.75, reached at b = 11.
    const spins: number[] = [];
    for (const b of [0, 0.01, 0.1, 1, 3, 6, 10, 10.9, 11.1, 12, 20]) {
      const s = remnant(10, 10, NONE, NONE, { pos: [400, 20 * b, 0], vel: [-0.25, 0, 0] }).spin;
      expect(s).toBeGreaterThanOrEqual(last);
      expect(s).toBeLessThanOrEqual(EQUAL_MASS_FINAL_SPIN + 1e-12);
      spins.push(s);
      last = s;
    }
    console.log(`spin against impact parameter: ${spins.map((s) => s.toFixed(4)).join(', ')}`);
    // Small L: the remnant spin is J / M^2 = (mu |r x v|) / M^2 = nu |r x v| / M, to first order.
    expect(spins[1]! / (0.25 * 0.25 * 0.01)).toBeCloseTo(1, 6);
    expect(spins[spins.length - 1]).toBeCloseTo(EQUAL_MASS_FINAL_SPIN, 5);
    // A quasi-circular pair at the hand-over separation is unchanged: the fit (0.68646).
    const r = 240;
    const v = Math.sqrt(20 / r);
    expect(remnant(10, 10, NONE, NONE, { pos: [r, 0, 0], vel: [0, v, 0] }).spin).toBeCloseTo(EQUAL_MASS_FINAL_SPIN, 5);
    expect(finalSpin(10, 10, NONE, NONE, [0, 0, 1])).toBeCloseTo(EQUAL_MASS_FINAL_SPIN, 5);
  });
});

describe('the peak of a head-on merger', () => {
  it('comes after the free-fall time from the hand-over, not 2.4e8 M later', () => {
    // T25's measurement: a head-on pair got peakTime = 2.372e8 M at any separation, because a
    // zero turn rate was held at 1e-3 of the ring frequency and fed Peters' rate.
    // Radial fall of the separation of a pair of total mass M = 20 from rest at r0 = 24 M:
    // r = (r0 / 2)(1 + cos eta), t = sqrt(r0^3 / (8 M)) (eta + sin eta), so the time to r = 0 is
    // pi sqrt(r0^3 / (8 M)) (Kepler's radial orbit; the same expression is the proper time of a
    // radial Schwarzschild geodesic from rest: Misner, Thorne and Wheeler 1973, eq 25.28, cited
    // from memory).
    const M = 20;
    const r0 = 24 * M;
    const expected = Math.PI * Math.sqrt((r0 * r0 * r0) / (8 * M));
    expect(plungeTime(M, [r0, 0, 0], [0, 0, 0])).toBeCloseTo(expected, 6);
    const wf = mergerWaveform({ m1: 10, m2: 10, pos: [r0, 0, 0], vel: [0, 0, 0] });
    console.log(`head-on from rest at 24 M: peak ${(wf.peakTime / M).toFixed(3)} M after hand-over (free fall ${(expected / M).toFixed(3)} M)`);
    expect(wf.peakTime / expected).toBeCloseTo(1, 3);
    expect(wf.duration).toBeGreaterThan(wf.peakTime);
    expect(Number.isFinite(wf.amplitudeAt(0.5 * wf.peakTime))).toBe(true);

    // Falling in at 0.289 c from 24 M (the hand-over speed): sooner, and the time depends on
    // the separation, as it must.
    const moving = mergerWaveform({ m1: 10, m2: 10, pos: [r0, 0, 0], vel: [-0.289, 0, 0] });
    expect(moving.peakTime).toBeLessThan(wf.peakTime);
    expect(moving.peakTime / plungeTime(M, [r0, 0, 0], [-0.289, 0, 0])).toBeCloseTo(1, 3);
    const closer = mergerWaveform({ m1: 10, m2: 10, pos: [12 * M, 0, 0], vel: [-0.289, 0, 0] });
    expect(closer.peakTime).toBeLessThan(moving.peakTime);
    for (const w of [wf, moving, closer]) for (let k = 0; k <= 50; k++) expect(Number.isFinite(w.sample((k / 50) * w.duration).q2[0])).toBe(true);
  });

  it('leaves a quasi-circular inspiral to the chirp', () => {
    // A circular pair at 12 M does not plunge (its periapsis is its radius): plungeTime says so
    // and the peak is the chirp's, hundreds of M away.
    const M = 20;
    const r = 12 * M;
    expect(plungeTime(M, [r, 0, 0], [0, Math.sqrt(M / r), 0])).toBe(Infinity);
    const wf = mergerWaveform({ m1: 10, m2: 10, pos: [r, 0, 0], vel: [0, Math.sqrt(M / r), 0] });
    expect(wf.peakTime / M).toBeGreaterThan(100);
  });
});
