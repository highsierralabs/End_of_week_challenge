// The strain projection against the textbook pattern of a circular binary: the displays and the
// sound all read strain through this one function.
import { describe, expect, it } from 'vitest';
import { GW_STRIDE, sampleQ2, strainAt, type GwHistory } from '../../src/contracts/gw';

// Two equal masses m on a circle of diameter r in the xy plane have Q_xx = mu r^2 cos^2(w t)
// and so on, with mu = m / 2. The second derivative has amplitude A = 2 mu r^2 w^2 at twice the
// orbital frequency (Peters and Mathews 1963; Maggiore, Gravitational Waves vol. 1, section 3.3.1).
const mu = 15;
const r = 400;
const w = 2e-4;
const A = 2 * mu * r * r * w * w;
const dt = 5;
const count = 4096;

function binaryHistory(): GwHistory {
  const q2 = new Float32Array(count * GW_STRIDE);
  for (let k = 0; k < count; k++) {
    const ph = 2 * w * k * dt;
    q2[k * GW_STRIDE] = -A * Math.cos(ph); // xx
    q2[k * GW_STRIDE + 1] = -A * Math.sin(ph); // xy
    q2[k * GW_STRIDE + 3] = A * Math.cos(ph); // yy
  }
  return { dt, t0: 100, count, q2, origin: [0, 0, 0] };
}

const history = binaryHistory();
const D = 1e20;
// Times, inside the history, where cos(2 w t) = 1 and where sin(2 w t) = 1.
const tCos = 100 + (2 * Math.PI) / (2 * w);
const tSin = 100 + (2 * Math.PI + Math.PI / 2) / (2 * w);
const rel = (value: number, expected: number): number => Math.abs(value - expected) / Math.abs(expected);

describe('strainAt', () => {
  it('gives h+ = -(4 mu r^2 w^2 / D) (1 + cos^2 i) / 2 and hx = -(4 mu r^2 w^2 / D) cos i for a circular binary', () => {
    for (const inclination of [0, Math.PI / 3, Math.PI / 2, 2.2]) {
      const observer = { distance: D, inclination, azimuth: 0 };
      const plusAmp = ((2 * A) / D) * (1 + Math.cos(inclination) ** 2) / 2;
      const crossAmp = ((2 * A) / D) * Math.cos(inclination);
      expect(rel(strainAt(history, observer, tCos).plus, -plusAmp)).toBeLessThan(1e-4);
      expect(Math.abs(strainAt(history, observer, tCos).cross)).toBeLessThan(1e-4 * plusAmp);
      expect(Math.abs(strainAt(history, observer, tSin).plus)).toBeLessThan(1e-4 * plusAmp);
      if (Math.abs(crossAmp) > 1e-3 * plusAmp) expect(rel(strainAt(history, observer, tSin).cross, -crossAmp)).toBeLessThan(1e-4);
      else expect(Math.abs(strainAt(history, observer, tSin).cross)).toBeLessThan(1e-4 * plusAmp);
    }
  });

  it('is circularly polarised face-on and linear, at half the amplitude, edge-on', () => {
    const faceOn = { distance: D, inclination: 0, azimuth: 0 };
    const edgeOn = { distance: D, inclination: Math.PI / 2, azimuth: 0 };
    const facePlus = Math.abs(strainAt(history, faceOn, tCos).plus);
    const faceCross = Math.abs(strainAt(history, faceOn, tSin).cross);
    expect(rel(faceCross, facePlus)).toBeLessThan(1e-4);
    expect(rel(Math.abs(strainAt(history, edgeOn, tCos).plus), facePlus / 2)).toBeLessThan(1e-4);
  });

  it('turns the phase by twice the azimuth', () => {
    const observer = { distance: D, inclination: 0, azimuth: Math.PI / 4 };
    const s = strainAt(history, observer, tCos);
    expect(Math.abs(s.plus)).toBeLessThan(1e-4 * ((2 * A) / D));
    expect(rel(s.cross, (2 * A) / D)).toBeLessThan(1e-4);
  });

  it('falls as one over the distance', () => {
    const near = strainAt(history, { distance: D, inclination: 0.4, azimuth: 0.3 }, tCos).plus;
    const far = strainAt(history, { distance: 10 * D, inclination: 0.4, azimuth: 0.3 }, tCos).plus;
    expect(rel(far, near / 10)).toBeLessThan(1e-12);
  });

  it('is zero outside the history and for a distance that is not positive', () => {
    const observer = { distance: D, inclination: 0, azimuth: 0 };
    expect(strainAt(history, observer, 99)).toEqual({ plus: 0, cross: 0 });
    expect(strainAt(history, observer, 100 + count * dt)).toEqual({ plus: 0, cross: 0 });
    expect(strainAt(history, { ...observer, distance: 0 }, tCos)).toEqual({ plus: 0, cross: 0 });
    expect(strainAt({ ...history, count: 0 }, observer, tCos)).toEqual({ plus: 0, cross: 0 });
  });
});

describe('sampleQ2', () => {
  it('interpolates linearly between samples and reads the ends exactly', () => {
    const q2 = new Float32Array(3 * GW_STRIDE);
    q2[GW_STRIDE] = 2;
    q2[2 * GW_STRIDE] = 6;
    const h: GwHistory = { dt: 0.5, t0: 10, count: 3, q2, origin: [0, 0, 0] };
    const out = [0, 0, 0, 0, 0, 0];
    expect(sampleQ2(h, 10, out)).toBe(true);
    expect(out[0]).toBe(0);
    sampleQ2(h, 10.25, out);
    expect(out[0]).toBeCloseTo(1, 12);
    sampleQ2(h, 10.75, out);
    expect(out[0]).toBeCloseTo(4, 12);
    expect(sampleQ2(h, 11, out)).toBe(true);
    expect(out[0]).toBe(6);
    expect(sampleQ2(h, 11.01, out)).toBe(false);
    expect(out[0]).toBe(0);
  });
});

describe('sampleQ2 at the ends (CCR-9)', () => {
  it('samples the last value at exactly t0 + (count - 1) dt despite rounding', async () => {
    const { sampleQ2, GW_STRIDE } = await import('../../src/contracts/gw');
    const count = 1000;
    const dt = 0.1;
    const t0 = 12345.678;
    const q2 = new Float64Array(count * GW_STRIDE).fill(1);
    const out = new Float64Array(GW_STRIDE);
    const ok = sampleQ2({ t0, dt, count, q2 } as never, t0 + (count - 1) * dt, out);
    expect(ok).toBe(true);
    expect(out[0]).toBe(1);
  });
});
