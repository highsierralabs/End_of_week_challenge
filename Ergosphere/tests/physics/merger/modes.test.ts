// The higher harmonics of an unequal pair (plan T24 Rev 4): the octupole and current-quadrupole
// strain against Blanchet's leading-order mode amplitudes, the merger model's (3,3), (2,1) and
// (4,4) modes against the same in the chirp and against Kamaretsos et al.'s ringdown fits, the
// ringing at each mode's own quasinormal frequency, and the energy books with all modes in them.
import { describe, expect, it } from 'vitest';
import { GW_STRIDE, strainAt, type GwHistory } from '../../../src/contracts/gw';
import { type Vec3 } from '../../../src/contracts/math';
import {
  currentQuadrupole2Into,
  higherStrain,
  inspiralModeRatios,
  MODE_STRAIN,
  mergerWaveform,
  octupole3Into,
  qnm,
  quadrupole2Into,
  ringdownModeRatios,
  spinWeightedHarmonic,
  SYM3_STRIDE,
  type MergerWaveform,
} from '../../../src/physics/merger';

type Strain = (theta: number, phi: number) => { plus: number; cross: number };

/** The wave of the three tensors, the quadrupole through the contract's own `strainAt`. */
function strainOf(q2: ArrayLike<number>, i3: ArrayLike<number>, j2: ArrayLike<number>): Strain {
  const history: GwHistory = { dt: 1, t0: 0, count: 1, q2: Float32Array.from(q2), origin: [0, 0, 0] };
  // A one-sample Float32 history would round the quadrupole; strainAt is linear, so scale it to
  // order one and back.
  const big = Math.max(...Array.from(q2, Math.abs), 1e-300);
  const scaled: GwHistory = { ...history, q2: Float32Array.from(q2, (x) => x / big) };
  return (theta, phi) => {
    const quad = strainAt(scaled, { distance: 1, inclination: theta, azimuth: phi }, 0);
    const high = higherStrain(i3, j2, theta, phi, 1);
    return { plus: big * quad.plus + high.plus, cross: big * quad.cross + high.cross };
  };
}

/** h_lm = the integral of (h+ - i hx) times the conjugate harmonic over the sphere (Blanchet's equation 186), as [re, im]. */
/** Gauss-Legendre nodes and weights on [-1, 1] (Newton's method on the Legendre polynomial). */
function gaussLegendre(n: number): { x: number[]; w: number[] } {
  const x: number[] = [];
  const w: number[] = [];
  for (let i = 0; i < n; i++) {
    let z = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5));
    let dp = 1;
    for (let it = 0; it < 100; it++) {
      let p0 = 1;
      let p1 = z;
      for (let k = 2; k <= n; k++) {
        const p2 = ((2 * k - 1) * z * p1 - (k - 1) * p0) / k;
        p0 = p1;
        p1 = p2;
      }
      dp = (n * (z * p1 - p0)) / (z * z - 1);
      const dz = p1 / dp;
      z -= dz;
      if (Math.abs(dz) < 1e-15) break;
    }
    x.push(z);
    w.push(2 / ((1 - z * z) * dp * dp));
  }
  return { x, w };
}
const GL = gaussLegendre(32);

function modeOf(strain: Strain, l: number, m: number): [number, number] {
  const nPhi = 32;
  let re = 0;
  let im = 0;
  for (let a = 0; a < GL.x.length; a++) {
    const theta = Math.acos(GL.x[a]!);
    const weight = GL.w[a]! * ((2 * Math.PI) / nPhi);
    for (let b = 0; b < nPhi; b++) {
      const phi = (b * 2 * Math.PI) / nPhi;
      const h = strain(theta, phi);
      const [yr, yi] = spinWeightedHarmonic(l, m, theta, phi);
      // (h+ - i hx) (yr - i yi).
      re += weight * (h.plus * yr - h.cross * yi);
      im += weight * (-h.cross * yr - h.plus * yi);
    }
  }
  return [re, im];
}

/** A circular Newtonian binary in the x-y plane, hole 1 at orbital phase `psi` from +x, turning about +z. Its three tensors about the centre of mass. */
function circularBinary(m1: number, m2: number, r: number, psi: number): { q2: number[]; i3: number[]; j2: number[]; x: number } {
  const total = m1 + m2;
  const omega = Math.sqrt(total / (r * r * r));
  const n: Vec3 = [Math.cos(psi), Math.sin(psi), 0];
  const t: Vec3 = [-Math.sin(psi), Math.cos(psi), 0];
  const f1 = m2 / total;
  const f2 = -m1 / total;
  const pos = [f1 * r * n[0], f1 * r * n[1], 0, f2 * r * n[0], f2 * r * n[1], 0];
  const vel = [f1 * r * omega * t[0], f1 * r * omega * t[1], 0, f2 * r * omega * t[0], f2 * r * omega * t[1], 0];
  // Circular motion: a = -Omega^2 x, jerk = -Omega^2 v.
  const acc = pos.map((x) => -omega * omega * x);
  const jerk = vel.map((v) => -omega * omega * v);
  const mass = [m1, m2];
  const q2 = quadrupole2Into([0, 0, 0, 0, 0, 0], 2, mass, pos, vel, acc) as number[];
  const i3 = octupole3Into(new Array<number>(SYM3_STRIDE).fill(0), 2, mass, pos, vel, acc, jerk) as number[];
  const j2 = currentQuadrupole2Into([0, 0, 0, 0, 0, 0], 2, mass, pos, vel, acc, jerk) as number[];
  return { q2, i3, j2, x: Math.pow(total * omega, 2 / 3) };
}

const cmul = (a: readonly [number, number], b: readonly [number, number]): [number, number] => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cdiv = (a: readonly [number, number], b: readonly [number, number]): [number, number] => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const cabs = (a: readonly [number, number]): number => Math.hypot(a[0], a[1]);

describe('the spin-weighted harmonics (Blanchet equation 184)', () => {
  it('match the closed forms of (2,2), (2,1), (3,3) and (4,4)', () => {
    // Closed forms worked out by hand from the general formula's single term (the same as the
    // tables of Kidder 2008, arXiv:0710.0614, as recalled; that paper was not re-read): -2Y22 = sqrt(5 / 64 pi) (1 + cos)^2 e^(2 i phi),
    // -2Y21 = sqrt(5 / 16 pi) sin (1 + cos) e^(i phi), -2Y33 = -sqrt(21 / 2 pi) / 8 sin (1 + cos)^2 e^(3 i phi),
    // -2Y44 = (3 / 16) sqrt(7 / pi) sin^2 (1 + cos)^2 e^(4 i phi).
    for (const theta of [0.3, 1.1, 2.4]) {
      const c = Math.cos(theta);
      const s = Math.sin(theta);
      expect(spinWeightedHarmonic(2, 2, theta, 0)[0]).toBeCloseTo(Math.sqrt(5 / (64 * Math.PI)) * (1 + c) ** 2, 12);
      expect(spinWeightedHarmonic(2, 1, theta, 0)[0]).toBeCloseTo(Math.sqrt(5 / (16 * Math.PI)) * s * (1 + c), 12);
      expect(spinWeightedHarmonic(3, 3, theta, 0)[0]).toBeCloseTo((-Math.sqrt(21 / (2 * Math.PI)) / 8) * s * (1 + c) ** 2, 12);
      expect(spinWeightedHarmonic(4, 4, theta, 0)[0]).toBeCloseTo((3 / 16) * Math.sqrt(7 / Math.PI) * s * s * (1 + c) ** 2, 12);
    }
  });
});

describe('the octupole and current quadrupole of a circular binary (Blanchet equations 178, 490 to 497)', () => {
  it('give the leading-order modes H_22 = 1, H_21 = (i/3) Delta x^(1/2) and H_33 = -(3/4) i sqrt(15/14) Delta x^(1/2)', () => {
    const m1 = 30.1;
    const m2 = 8.3;
    const total = m1 + m2;
    const delta = (m1 - m2) / total;
    const mu = (m1 * m2) / total;
    for (const psi of [0, 0.7, 2.9]) {
      const b = circularBinary(m1, m2, 20 * total, psi);
      const strain = strainOf(b.q2, b.i3, b.j2);
      // Equation 490: h_lm = (2 mu x / R) sqrt(16 pi / 5) H_lm e^(-i m psi), here at R = 1.
      const unit = 2 * mu * b.x * Math.sqrt((16 * Math.PI) / 5);
      const H = (l: number, m: number): [number, number] => {
        const h = modeOf(strain, l, m);
        return cmul([h[0] / unit, h[1] / unit], [Math.cos(m * psi), Math.sin(m * psi)]);
      };
      const h22 = H(2, 2);
      const h21 = H(2, 1);
      const h33 = H(3, 3);
      const root = Math.sqrt(b.x);
      console.log(`psi ${psi}: H22 ${h22.map((v) => v.toFixed(6))}, H21 ${h21.map((v) => v.toFixed(6))} (Blanchet: 0, ${(delta * root / 3).toFixed(6)}), H33 ${h33.map((v) => v.toFixed(6))} (Blanchet: 0, ${(-0.75 * Math.sqrt(15 / 14) * delta * root).toFixed(6)})`);
      // Every mode comes out as minus Blanchet's: his polarisation vector P points to the orbit's
      // ascending node (his footnote 90), which is the contract's q = e_phi up to sign, while the
      // contract's p is e_theta; that swap turns h+ - i hx into its negative. The same overall
      // sign is, as recalled and not re-read for this revision, Kidder's (arXiv:0710.0614),
      // h_22 = -8 sqrt(pi / 5) (mu x / R) e^(-2 i Phi), which uses e_theta and e_phi. The ratios between modes, which are what the physics fixes, agree.
      expect(h22[0]).toBeCloseTo(-1, 7);
      expect(h22[1]).toBeCloseTo(0, 7);
      expect(h21[0]).toBeCloseTo(0, 7);
      expect(h21[1]).toBeCloseTo(-(delta * root) / 3, 7);
      expect(h33[0]).toBeCloseTo(0, 7);
      expect(h33[1]).toBeCloseTo(0.75 * Math.sqrt(15 / 14) * delta * root, 7);
      const r21 = cdiv(h21, h22);
      const r33 = cdiv(h33, h22);
      expect(r21[1]).toBeCloseTo((delta * root) / 3, 7);
      expect(r33[1]).toBeCloseTo(-0.75 * Math.sqrt(15 / 14) * delta * root, 7);
      // The ratios as modes.ts gives them.
      const ratios = inspiralModeRatios(m1, m2, b.x);
      expect(cabs(h33) / cabs(h22)).toBeCloseTo(ratios.r33, 5);
      expect(cabs(h21) / cabs(h22)).toBeCloseTo(ratios.r21, 5);
    }
  });

  it('give nothing for equal masses, and turn sign when the holes swap', () => {
    const b = circularBinary(20, 20, 300, 0.4);
    expect(Math.max(...b.i3.map(Math.abs))).toBeLessThan(1e-12 * Math.max(...b.q2.map(Math.abs)));
    expect(Math.max(...b.j2.map(Math.abs))).toBeLessThan(1e-12 * Math.max(...b.q2.map(Math.abs)));
    const a = circularBinary(30, 10, 400, 0.4);
    // The same pair with the masses swapped is the first turned half a turn: the octupole turns sign.
    const s = circularBinary(10, 30, 400, 0.4);
    for (let c = 0; c < SYM3_STRIDE; c++) expect(s.i3[c]!).toBeCloseTo(-a.i3[c]!, 9);
  });
});

/** A pair handed over on a Newtonian circle at 12 M, hole 1 on +x, turning about +z. */
function handOver(m1: number, m2: number, chi1: Vec3 = [0, 0, 0], chi2: Vec3 = [0, 0, 0]): MergerWaveform {
  const total = m1 + m2;
  const r = 12 * total;
  return mergerWaveform({ m1, m2, chi1, chi2, pos: [r, 0, 0], vel: [0, Math.sqrt(total / r), 0] });
}

/** The model's wave at time t after hand-over, as a function of direction. */
function modelStrain(wave: MergerWaveform, t: number): Strain {
  const s = wave.sample(t);
  const h = wave.sampleHigher(t);
  return strainOf(s.q2, h.i3, h.j2);
}

describe('the merger model\'s higher modes (Rev 4)', () => {
  const m1 = 30.1;
  const m2 = 8.3;
  const total = m1 + m2;
  const wave = handOver(m1, m2);

  it('in the chirp: the octupole and current quadrupole of the circular binary the model describes', () => {
    expect(wave.attachTime).toBeGreaterThan(0);
    for (const t of [0, 0.3 * wave.attachTime, 0.9 * wave.attachTime]) {
      const omega = wave.omegaAt(t);
      const strain = modelStrain(wave, t);
      const h22 = modeOf(strain, 2, 2);
      const h33 = modeOf(strain, 3, 3);
      const h21 = modeOf(strain, 2, 1);
      const x = Math.pow(total * omega, 2 / 3);
      const want = inspiralModeRatios(m1, m2, x);
      // Amplitudes: Blanchet's ratios at the model's own frequency.
      expect(cabs(h33) / cabs(h22)).toBeCloseTo(want.r33, 4);
      expect(cabs(h21) / cabs(h22)).toBeCloseTo(want.r21, 4);
      // Phases: those of a circular binary at the model's orbital phase, H_33 / H_22 = -(3/4) i
      // sqrt(15/14) Delta x^(1/2) e^(-i psi) and H_21 / H_22 = (i/3) Delta x^(1/2) e^(i psi),
      // psi read off the model's own (2,2) mode.
      // h_22 = -|h_22| e^(-2 i psi) in the contract's polarisation basis (see the test above).
      const psi = -Math.atan2(-h22[1], -h22[0]) / 2;
      const r33 = cmul(cdiv(h33, h22), [Math.cos(psi), Math.sin(psi)]);
      const r21 = cmul(cdiv(h21, h22), [Math.cos(-psi), Math.sin(-psi)]);
      // psi from the (2,2) phase is known only up to pi; the (3,3) and (2,1) ratios then flip sign
      // together. Hole 1 (the heavier, Delta > 0) on +x at hand-over fixes it: at t = 0 psi = 0.
      const sign = t === 0 ? 1 : Math.sign(r21[1]);
      console.log(`chirp t=${t.toFixed(1)}: r33 ${r33.map((v) => v.toFixed(5))} want ${(-want.r33).toFixed(5)}, r21 ${r21.map((v) => v.toFixed(5))} want ${want.r21.toFixed(5)}`);
      expect(r33[0]).toBeCloseTo(0, 4);
      expect(r21[0]).toBeCloseTo(0, 4);
      expect(sign * r33[1]).toBeCloseTo(-want.r33, 4);
      expect(sign * r21[1]).toBeCloseTo(want.r21, 4);
    }
  });

  it('in the ringdown: Kamaretsos et al.\'s ratios, then each mode rings at its own frequency and damping time', () => {
    const rd = ringdownModeRatios(m1, m2);
    // Equations 32 to 34 at q = 30.1 / 8.3 = 3.627: 0.248, 0.211 and 0.063; their table II at
    // q = 3 and 4 (10 M after the peak): 0.247 and 0.267, 0.195 and 0.234, 0.052 and 0.069.
    console.log(`GW190412 masses: ringdown ratios (3,3) ${rd.r33.toFixed(4)}, (2,1) ${rd.r21.toFixed(4)}, (4,4) ${rd.r44.toFixed(4)}`);
    expect(rd.r33).toBeGreaterThan(0.247);
    expect(rd.r33).toBeLessThan(0.267);
    expect(rd.r21).toBeGreaterThan(0.195);
    expect(rd.r21).toBeLessThan(0.234);
    expect(rd.r44).toBeGreaterThan(0.052);
    expect(rd.r44).toBeLessThan(0.069);
    expect(rd.outsideCalibration).toBe(false);
    const t = wave.ringdownRatioTime;
    expect(t - wave.luminosityPeakTime).toBeCloseTo(10 * total, 9);
    const strain = modelStrain(wave, t);
    const h22 = modeOf(strain, 2, 2);
    expect(cabs(modeOf(strain, 3, 3)) / cabs(h22)).toBeCloseTo(rd.r33, 4);
    expect(cabs(modeOf(strain, 2, 1)) / cabs(h22)).toBeCloseTo(rd.r21, 4);
    const now = wave.modesAt(t);
    expect(now.map((m) => `${m.l}${m.m}`)).toEqual(['22', '33', '21', '44']);
    expect(now[0]!.amplitude).toBeCloseTo(cabs(h22), 6);
    expect(now[3]!.amplitude / now[0]!.amplitude).toBeCloseTo(rd.r44, 9);
    // Later: amplitude and frequency of each mode against Berti, Cardoso and Will's fits for the remnant.
    const rem = wave.remnant;
    for (const [k, l, m] of [[1, 3, 3], [2, 2, 1], [3, 4, 4]] as const) {
      const mode = qnm(rem.mass, rem.spin, l, m, 0);
      const t1 = t + 2 * mode.tau;
      const t2 = t1 + mode.tau;
      const a1 = wave.modesAt(t1)[k]!;
      const a2 = wave.modesAt(t2)[k]!;
      expect(Math.log(a1.amplitude / a2.amplitude)).toBeCloseTo(1, 6);
      expect(a1.omega / mode.omega - 1).toBeLessThan(0.02);
      expect(a1.omega / mode.omega - 1).toBeGreaterThan(-0.02);
      console.log(`(${l},${m}) at ${((t1 - wave.peakTime) / total).toFixed(1)} M after the peak: M omega ${(a1.omega * rem.mass).toFixed(4)} against the fit's ${mode.dimensionless.toFixed(4)}, damping ${(mode.tau / rem.mass).toFixed(2)} M_f`);
    }
    // The (3,3) tone against the (2,2) tone: 3/2 in the chirp, the ratio of the two quasinormal frequencies at the end.
    const early = wave.modesAt(0.5 * wave.attachTime);
    expect(early[1]!.omega / early[0]!.omega).toBeCloseTo(1.5, 12);
    const late = wave.modesAt(t + 3 * wave.ringdown.tau);
    console.log(`(3,3) / (2,2) pitch: ${(early[1]!.omega / early[0]!.omega).toFixed(4)} in the chirp, ${(late[1]!.omega / late[0]!.omega).toFixed(4)} in the ringdown`);
    expect(late[1]!.omega / late[0]!.omega).toBeGreaterThan(1.5);
  });

  it('closes the energy books with every mode in them', () => {
    const e = wave.energy;
    console.log(`GW190412 masses: target ${(e.target / total).toExponential(4)} M, model ${(e.model / total).toExponential(4)} M, of which higher modes ${(100 * e.higher / e.model).toFixed(2)} percent, scale ${e.scale.toFixed(4)}`);
    expect(e.matched).toBe(true);
    expect(e.model).toBeCloseTo(e.target, 8);
    expect(e.higher).toBeGreaterThan(0);
    // The power the books integrate: the sum over the model's grid of powerAt agrees with the total.
    const points = 40000;
    const dt = wave.duration / points;
    let sum = 0;
    for (let i = 0; i < points; i++) sum += wave.powerAt((i + 0.5) * dt) * dt;
    console.log(`integral of powerAt ${(sum / total).toExponential(4)} M against the books' ${(e.model / total).toExponential(4)} M`);
    expect(Math.abs(sum / e.model - 1)).toBeLessThan(0.01);
  });

  it('carries no odd modes for equal masses, and only (4,4) beside (2,2)', () => {
    const equal = handOver(30, 30);
    for (const t of [0, equal.attachTime, equal.peakTime, equal.ringdownRatioTime]) {
      const h = equal.sampleHigher(t);
      expect(h.i3.every((v) => v === 0)).toBe(true);
      expect(h.j2.every((v) => v === 0)).toBe(true);
    }
    const now = equal.modesAt(equal.ringdownRatioTime);
    expect(now[1]!.amplitude).toBe(0);
    expect(now[2]!.amplitude).toBe(0);
    expect(now[3]!.amplitude / now[0]!.amplitude).toBeCloseTo(0.024, 9);
    expect(equal.energy.higher / equal.energy.model).toBeLessThan(0.02);
  });

  it('has no NaN over mass ratios 1 to 100 and spins up to 0.998', () => {
    const spins: readonly Vec3[] = [[0, 0, 0], [0, 0, 0.998], [0, 0, -0.998], [0.9, 0, 0]];
    for (const q of [1, 1.2, 3.6, 10, 30, 100]) {
      for (const chi of spins) {
        const w = handOver(30, 30 / q, chi, [0, 0, 0]);
        for (let i = 0; i <= 50; i++) {
          const t = (i / 50) * w.duration * 1.01;
          const h = w.sampleHigher(t);
          expect(h.i3.every(Number.isFinite)).toBe(true);
          expect(h.j2.every(Number.isFinite)).toBe(true);
          expect(w.modesAt(t).every((m) => Number.isFinite(m.omega) && Number.isFinite(m.amplitude))).toBe(true);
          expect(Number.isFinite(w.powerAt(t))).toBe(true);
        }
        expect(Number.isFinite(w.energy.higher)).toBe(true);
      }
    }
  });

  it('keeps the tensors\' conversion constants (modes.ts) equal to their derivation', () => {
    expect(MODE_STRAIN.k33).toBeCloseTo((2 / 9) * Math.sqrt((16 * Math.PI) / 5) * Math.sqrt(15 / 14), 15);
    expect(GW_STRIDE).toBe(6);
  });
});
