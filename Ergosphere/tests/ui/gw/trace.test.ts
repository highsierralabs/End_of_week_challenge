// The strain trace (plan T27): the panel's fast read of the wave history agrees with the
// contract's `strainAt` at every sample, and a circular binary gives the textbook amplitudes.
//
// The one thing to know before changing anything: the circular-binary history here is written
// from the quadrupole formula by hand: Q_ij = mu x_i x_j for the relative orbit, whose second
// derivative has amplitude 2 mu a^2 Omega^2 at twice the orbital frequency. Its strain is
// h+ = (4 mu a^2 Omega^2 / D) (1 + cos^2 i) / 2 and hx = (4 mu a^2 Omega^2 / D) cos i (Maggiore
// 2008, Gravitational Waves vol. 1, eqs. 3.13 and 3.14 with r = a, omega_s = Omega).
import { describe, expect, it } from 'vitest';
import { GW_STRIDE, GW_STRIDE3, type GwHistory, strainAt } from '../../../src/contracts/gw';
import { createTraceBuffers, sampleTime, strainCoefficients, traceCsv, traceInto } from '../../../src/ui/gw/trace';

function circularHistory(m1: number, m2: number, a: number, count: number, perOrbit: number): GwHistory {
  const mu = (m1 * m2) / (m1 + m2);
  const omega = Math.sqrt((m1 + m2) / (a * a * a));
  const dt = (2 * Math.PI) / omega / perOrbit;
  const q2 = new Float32Array(count * GW_STRIDE);
  const amp = 2 * mu * a * a * omega * omega;
  for (let k = 0; k < count; k++) {
    const ph = 2 * omega * (k * dt);
    q2[k * GW_STRIDE] = -amp * Math.cos(ph); // xx
    q2[k * GW_STRIDE + 1] = -amp * Math.sin(ph); // xy
    q2[k * GW_STRIDE + 3] = amp * Math.cos(ph); // yy
  }
  return { dt, t0: 10, count, q2, origin: [0, 0, 0] };
}

describe('the strain trace', () => {
  const m1 = 35.6;
  const m2 = 30.6;
  const a = 20 * (m1 + m2);
  const history = circularHistory(m1, m2, a, 1024, 64);
  const mu = (m1 * m2) / (m1 + m2);
  const omega = Math.sqrt((m1 + m2) / (a * a * a));
  const D = 1e22;
  const h0 = (4 * mu * a * a * omega * omega) / D;

  it('agrees with strainAt at every sample, for many observers', () => {
    const buf = createTraceBuffers(4096);
    for (const inclination of [0, 0.4, Math.PI / 2, 2.2, Math.PI]) {
      for (const azimuth of [0, 1, 4]) {
        const observer = { distance: D, inclination, azimuth };
        traceInto(history, strainCoefficients(observer), buf);
        expect(buf.count).toBe(history.count);
        for (let i = 0; i < buf.count; i += 37) {
          const want = strainAt(history, observer, sampleTime(history, buf, i));
          expect(Math.abs(buf.plus[i]! - want.plus)).toBeLessThanOrEqual(1e-12 * h0);
          expect(Math.abs(buf.cross[i]! - want.cross)).toBeLessThanOrEqual(1e-12 * h0);
        }
      }
    }
  });

  it('gives the textbook amplitude and inclination pattern of a circular binary', () => {
    const buf = createTraceBuffers(4096);
    for (const inclination of [0, Math.PI / 3, Math.PI / 2]) {
      traceInto(history, strainCoefficients({ distance: D, inclination, azimuth: 0.7 }), buf);
      const ci = Math.cos(inclination);
      // At 32 samples a wave cycle the largest sample lies within pi/32 of the crest, so it is
      // between cos(pi/32) = 0.9952 and 1 of the amplitude (and single precision adds 1e-6).
      const rp = buf.peakPlus / (h0 * (1 + ci * ci) / 2);
      expect(rp).toBeGreaterThan(Math.cos(Math.PI / 32));
      expect(rp).toBeLessThan(1 + 1e-6);
      if (ci > 1e-9) {
        const rx = buf.peakCross / (h0 * ci);
        expect(rx).toBeGreaterThan(Math.cos(Math.PI / 32));
        expect(rx).toBeLessThan(1 + 1e-6);
      } else expect(buf.peakCross).toBeLessThan(1e-6 * h0);
    }
  });

  it('keeps the newest samples when the history is longer than the buffers, and never leaks a NaN', () => {
    const small = createTraceBuffers(100);
    traceInto(history, strainCoefficients({ distance: D, inclination: 0, azimuth: 0 }), small);
    expect(small.count).toBe(100);
    expect(sampleTime(history, small, 99)).toBeCloseTo(history.t0 + 1023 * history.dt, 9);
    const bad: GwHistory = { ...history, q2: Float32Array.from(history.q2, (x, i) => (i === 6 ? Number.NaN : x)) };
    const buf = createTraceBuffers(4096);
    traceInto(bad, strainCoefficients({ distance: D, inclination: 0, azimuth: 0 }), buf);
    expect(Array.from(buf.plus.subarray(0, buf.count)).every(Number.isFinite)).toBe(true);
    // An observer at no distance sees nothing rather than infinity (strainAt's own guard).
    traceInto(history, strainCoefficients({ distance: 0, inclination: 0, azimuth: 0 }), buf);
    expect(buf.peakPlus).toBe(0);
  });

  it('adds the octupole and current-quadrupole strain exactly as strainAt does (Rev 6, CCR-11)', () => {
    // Arbitrary series from a seeded generator: the identity is algebraic (both sides are the
    // contract's formula), so any numbers will do.
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648) * 2 - 1;
    const n = 300;
    const i3 = Float32Array.from({ length: n * GW_STRIDE3 }, () => 0.3 * h0 * D * rnd());
    const j2 = Float32Array.from({ length: n * GW_STRIDE }, () => 0.3 * h0 * D * rnd());
    const base: GwHistory = { ...history, count: n, q2: history.q2.subarray(0, n * GW_STRIDE) };
    const both: GwHistory = { ...base, i3, j2 };
    const buf = createTraceBuffers(4096);
    const quad = createTraceBuffers(4096);
    let largestHigher = 0;
    for (const inclination of [0, 0.4, Math.PI / 3, Math.PI / 2, 2.2]) {
      for (const azimuth of [0, 1, 4]) {
        const observer = { distance: D, inclination, azimuth };
        const k = strainCoefficients(observer);
        traceInto(both, k, buf);
        traceInto(base, k, quad);
        for (let i = 0; i < n; i++) {
          const want = strainAt(both, observer, sampleTime(both, buf, i));
          expect(Math.abs(buf.plus[i]! - want.plus)).toBeLessThanOrEqual(1e-12 * h0);
          expect(Math.abs(buf.cross[i]! - want.cross)).toBeLessThanOrEqual(1e-12 * h0);
          largestHigher = Math.max(largestHigher, Math.abs(buf.plus[i]! - quad.plus[i]!));
        }
      }
    }
    // The harmonics really were added (not a vacuous pass), and only with both series present.
    expect(largestHigher).toBeGreaterThan(0.01 * h0);
    traceInto({ ...base, i3 }, strainCoefficients({ distance: D, inclination: 1, azimuth: 0 }), buf);
    traceInto(base, strainCoefficients({ distance: D, inclination: 1, azimuth: 0 }), quad);
    expect(Array.from(buf.plus.subarray(0, n))).toEqual(Array.from(quad.plus.subarray(0, n)));
  });

  it('exports the trace as CSV with times before the newest sample', () => {
    const buf = createTraceBuffers(4096);
    traceInto(history, strainCoefficients({ distance: D, inclination: 0, azimuth: 0 }), buf);
    const csv = traceCsv(history, buf, 1e-3, 'test\nheader');
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe('# test header');
    expect(lines[1]).toBe('time_s,h_plus,h_cross');
    expect(lines).toHaveLength(2 + history.count);
    const last = lines[lines.length - 1]!.split(',');
    expect(Number(last[0])).toBe(0);
    const first = lines[2]!.split(',');
    expect(Number(first[0]) / (-1023 * history.dt * 1e-3)).toBeCloseTo(1, 8);
    expect(Number(first[1]) / buf.plus[0]!).toBeCloseTo(1, 6);
  });
});
