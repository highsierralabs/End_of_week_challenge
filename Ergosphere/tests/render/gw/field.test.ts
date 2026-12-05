// The wave field of plan T26 on the CPU (src/render/gw/field.ts, the twin of the shaders'
// `gwfield` chunk): the quadrupole formula's transverse-traceless pattern, its retardation, its
// polarisations and its energy, checked against the formulas and against the contract's
// `strainAt` for a circular binary made by formula.
import { describe, expect, it } from 'vitest';
import { strainAt } from '../../../src/contracts/gw';
import { createGwTexture, gwField, gwFlux, gwPolarisations, gwSample, gwTT, packHistory, squareNorm6, strainFactor, traceFreeNorm } from '../../../src/render/gw/field';
import { circularBinaryHistory, orbitalOmega, type CircularBinary } from '../../../src/render/gw/synthetic';

// Two masses of 1 and 2 at separation 30, 64 samples an orbit (32 a wave cycle).
const B: CircularBinary = { m1: 1, m2: 2, a: 30, dt: (2 * Math.PI) / Math.sqrt(3 / 27000) / 64, count: 2000 };
const W = orbitalOmega(B);
const H = circularBinaryHistory(B);
const T = packHistory(createGwTexture(), H);
// One render unit is one sim length here: samples per unit of light travel.
const PER = 1 / B.dt;
const NOW = T.count - 1;

const h6: number[] = [0, 0, 0, 0, 0, 0];
const pol: number[] = [0, 0];

/** Field at a point whose retarded time falls exactly on sample `k`, at distance r along unit n. */
function fieldAt(nx: number, ny: number, nz: number, r: number, now = NOW): number[] {
  gwField(T, now, PER, nx * r, ny * r, nz * r, h6);
  return [...h6];
}

describe('the TT projection (Blanchet 2014, eqs. 2 and 3)', () => {
  it('is transverse and trace-free to 1e-12 for any direction', () => {
    let worst = 0;
    for (let i = 0; i < 40; i++) {
      const th = Math.acos(1 - (2 * (i + 0.5)) / 40);
      const ph = 2.399963 * i;
      const n = [Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th)] as const;
      const h = fieldAt(n[0], n[1], n[2], 700 + 13 * i);
      const size = Math.sqrt(squareNorm6(h));
      const hn = [h[0]! * n[0] + h[1]! * n[1] + h[2]! * n[2], h[1]! * n[0] + h[3]! * n[1] + h[4]! * n[2], h[2]! * n[0] + h[4]! * n[1] + h[5]! * n[2]];
      worst = Math.max(worst, Math.hypot(hn[0]!, hn[1]!, hn[2]!) / size, Math.abs(h[0]! + h[3]! + h[5]!) / size);
    }
    expect(worst).toBeLessThan(1e-12);
  });

  it('ignores the trace of the history, as the contract says every reader must', () => {
    const q = [0.3, -0.2, 0.1, -0.5, 0.4, 0.25];
    const qt = q.map((v, i) => (i === 0 || i === 3 || i === 5 ? v + 7 : v));
    const a: number[] = [0, 0, 0, 0, 0, 0];
    const b: number[] = [0, 0, 0, 0, 0, 0];
    const n = [0.48, -0.6, 0.64];
    gwTT(q, n[0]!, n[1]!, n[2]!, a);
    gwTT(qt, n[0]!, n[1]!, n[2]!, b);
    for (let c = 0; c < 6; c++) expect(Math.abs(a[c]! - b[c]!)).toBeLessThan(1e-12);
  });

  it('carries the energy of the quadrupole formula: the integral over directions of r^2 hdot.hdot / (32 pi) is (1/5) Qddd.Qddd', () => {
    // Blanchet 2014, eq. 109 (flux per solid angle, r hdot = 2 TT(Qddd) by eq. 2) integrated
    // over the sphere must give eq. 5. So the integral of TT(q):TT(q) is (8 pi / 5) q:q for a
    // trace-free q.
    const q = [0.7, 0.2, -0.3, -0.1, 0.5, 0];
    q[5] = -(q[0]! + q[3]!);
    const tt: number[] = [0, 0, 0, 0, 0, 0];
    const N = 240;
    let sum = 0;
    for (let i = 0; i < N; i++) {
      const th = (Math.PI * (i + 0.5)) / N;
      for (let j = 0; j < 2 * N; j++) {
        const ph = (Math.PI * (j + 0.5)) / N;
        gwTT(q, Math.sin(th) * Math.cos(ph), Math.sin(th) * Math.sin(ph), Math.cos(th), tt);
        sum += squareNorm6(tt) * Math.sin(th) * (Math.PI / N) * (Math.PI / N);
      }
    }
    expect(sum / ((8 * Math.PI) / 5) / squareNorm6(q)).toBeCloseTo(1, 4);
  });
});

describe('the field of a circular binary', () => {
  it('agrees with the contract strainAt at the retarded time, in both polarisations', () => {
    // strainAt implements h = (2/D) P Qdd with Blanchet's polarisations (eq. 183); our field
    // must be the same thing with the light-travel delay added.
    let worst = 0;
    for (const [inc, az] of [[0.3, 0.2], [1.1, 2.0], [Math.PI / 2, 0.7], [2.5, -1.2]] as const) {
      const n = [Math.sin(inc) * Math.cos(az), Math.sin(inc) * Math.sin(az), Math.cos(inc)] as const;
      const r = 911.3;
      gwField(T, NOW, PER, n[0] * r, n[1] * r, n[2] * r, h6);
      gwPolarisations(h6, n[0], n[1], n[2], 0, 0, 1, pol);
      const k = strainFactor(T, 1) / r;
      const tRet = H.t0 + NOW * H.dt - r;
      const want = strainAt(H, { distance: r, inclination: inc, azimuth: az }, tRet);
      const scale = Math.hypot(want.plus, want.cross);
      worst = Math.max(worst, Math.abs(pol[0]! * k - want.plus) / scale, Math.abs(pol[1]! * k - want.cross) / scale);
    }
    // The texture holds Float32 numbers; strainAt reads the same Float32 history in Float64.
    expect(worst).toBeLessThan(1e-6);
  });

  it('is circularly polarised on the axis and linearly polarised with half the amplitude in the plane', () => {
    // The (1 + cos^2 i)/2 and cos i pattern of the leading-order waveform (the contract's
    // strainAt comment; Blanchet 2014 eq. 183 applied to eq. 2 for a circular orbit).
    const r = 64 / PER; // the retarded time lands on whole samples
    let axisMin = Infinity;
    let axisMax = 0;
    let planePlus = 0;
    let planeCross = 0;
    for (let s = 0; s < 64; s++) {
      const now = NOW - s;
      gwField(T, now, PER, 0, 0, r, h6);
      gwPolarisations(h6, 0, 0, 1, 0, 0, 1, pol);
      const a = Math.hypot(pol[0]!, pol[1]!);
      axisMin = Math.min(axisMin, a);
      axisMax = Math.max(axisMax, a);
      gwField(T, now, PER, r, 0, 0, h6);
      gwPolarisations(h6, 1, 0, 0, 0, 0, 1, pol);
      planePlus = Math.max(planePlus, Math.abs(pol[0]!));
      planeCross = Math.max(planeCross, Math.abs(pol[1]!));
    }
    expect((axisMax - axisMin) / axisMax).toBeLessThan(1e-6);
    expect(planeCross / planePlus).toBeLessThan(1e-6);
    // Sampled at 32 points a wave cycle the peak is caught to cos(pi/32) at worst.
    expect(planePlus / axisMax).toBeGreaterThan(0.5 * Math.cos(Math.PI / 32) - 1e-6);
    expect(planePlus / axisMax).toBeLessThan(0.5 + 1e-6);
  });

  it('has the textbook amplitude 4 mu (M omega)^(2/3) / r face on', () => {
    // h0 = 4 G mu (G M omega)^(2/3) / (c^4 r) for a circular orbit: plan T25 checked the history
    // against the equivalent 4 Mc^(5/3) (pi f)^(2/3) / D through strainAt.
    const M = B.m1 + B.m2;
    const mu = (B.m1 * B.m2) / M;
    // A distance whose light-travel time is a whole number of samples, so no interpolation.
    const r = Math.round(5000 * PER) / PER;
    let peak = 0;
    for (let s = 0; s < 64; s++) {
      gwField(T, NOW - s, PER, 0, 0, r, h6);
      gwPolarisations(h6, 0, 0, 1, 0, 0, 1, pol);
      peak = Math.max(peak, (Math.hypot(pol[0]!, pol[1]!) * strainFactor(T, 1)) / r);
    }
    expect(peak / ((4 * mu * Math.cbrt(M * W) ** 2) / r)).toBeCloseTo(1, 5);
  });

  it('is a function of t - r only', () => {
    let worst = 0;
    const a: number[] = [0, 0, 0, 0, 0, 0];
    for (const d of [3.7, 41, 250.5]) {
      const n = [0.6, 0, 0.8];
      gwField(T, NOW - 300, PER, n[0]! * 800, n[1]! * 800, n[2]! * 800, h6);
      gwField(T, NOW - 300 + d * PER, PER, n[0]! * (800 + d), n[1]! * (800 + d), n[2]! * (800 + d), a);
      for (let c = 0; c < 6; c++) worst = Math.max(worst, Math.abs(h6[c]! - a[c]!));
    }
    expect(worst).toBeLessThan(1e-9);
  });

  it('turns at the orbital rate and has two arms in the orbit plane', () => {
    const r = 1500;
    const plusAt = (phi: number, now: number): number => {
      gwField(T, now, PER, r * Math.cos(phi), r * Math.sin(phi), 0, h6);
      return gwPolarisations(h6, Math.cos(phi), Math.sin(phi), 0, 0, 0, 1, pol)[0]!;
    };
    // Ten samples later the pattern is the same one turned by the orbit's angle in that time.
    let worst = 0;
    let scale = 0;
    for (let j = 0; j < 36; j++) {
      const phi = (2 * Math.PI * j) / 36;
      const later = plusAt(phi + W * 10 * B.dt, NOW - 200 + 10);
      const now = plusAt(phi, NOW - 200);
      worst = Math.max(worst, Math.abs(later - now));
      scale = Math.max(scale, Math.abs(now));
    }
    // Linear interpolation between samples (32 a wave cycle) changes values by up to 0.5 percent.
    expect(worst / scale).toBeLessThan(6e-3);
    // Two arms: going once round at fixed radius, the sign changes four times (cos 2 phi).
    let changes = 0;
    let prev = plusAt(0, NOW - 200);
    for (let j = 1; j <= 720; j++) {
      const v = plusAt((2 * Math.PI * j) / 720, NOW - 200);
      if (Math.sign(v) !== Math.sign(prev)) changes++;
      prev = v;
    }
    expect(changes).toBe(4);
  });

  it('is zero before the history began and fades in over its first samples', () => {
    const out: number[] = [0, 0, 0, 0, 0, 0];
    expect(gwSample(T, -1, out)).toBe(0);
    expect(gwSample(T, Number.NaN, out)).toBe(0);
    expect(out.every((v) => v === 0)).toBe(true);
    expect(gwSample(T, 4, out)).toBeCloseTo(0.5, 12);
    expect(gwSample(T, T.count + 10, out)).toBe(1);
  });

  it('gives a finite energy flux that is largest along the axis', () => {
    const r = 1200;
    let axis = 0;
    let plane = 0;
    for (let s = 0; s < 64; s++) {
      axis = Math.max(axis, gwFlux(T, NOW - s, PER, 0, 0, r));
      plane = Math.max(plane, gwFlux(T, NOW - s, PER, r, 0, 0));
    }
    expect(Number.isFinite(axis) && axis > 0).toBe(true);
    // Instantaneous peaks: on the axis |hdot|^2 is (2 Qddd)^2 constant, in the plane the peak of
    // a linear wave of half the amplitude: a quarter.
    expect(plane / axis).toBeCloseTo(0.25, 2);
  });

  it('normalises the history so its largest trace-free sample has size one', () => {
    let peak = 0;
    const s: number[] = [0, 0, 0, 0, 0, 0];
    for (let k = 0; k < T.count; k++) {
      gwSample(T, k, s);
      peak = Math.max(peak, traceFreeNorm(s[0]!, s[1]!, s[2]!, s[3]!, s[4]!, s[5]!));
    }
    expect(peak).toBeCloseTo(1, 6);
  });
});
