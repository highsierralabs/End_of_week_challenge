// The merger waveform: joined to a simulated inspiral in value and rate, one peak, the ringing
// of the remnant at the end, the energy books, and no NaN anywhere in the range of mass ratios
// and spins a visitor can set (plan T24, Checks).
import { describe, expect, it } from 'vitest';
import { GW_STRIDE, strainAt, type GwHistory } from '../../../src/contracts/gw';
import { type Vec3 } from '../../../src/contracts/math';
import { SPIN_MAX } from '../../../src/contracts/physics';
import { PARSEC_M, SIM_LENGTH_M } from '../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { HANDOVER_SPEED, mergerWaveform, orbitalFrequency, qnm, radiatedPower, remnantIscoFrequency, skipTo, type HandOver, type MergerWaveform } from '../../../src/physics/merger';
import { petersDaDt } from '../../../src/physics/orbits';
import { inspiralToHandOver } from './helpers';

/** A hand-over state made by formula: a Newtonian circular orbit at the hand-over speed, drifting inwards at Peters' rate. */
function syntheticHandOver(m1: number, m2: number, chi1: Vec3 = [0, 0, 0], chi2: Vec3 = [0, 0, 0]): HandOver {
  const total = m1 + m2;
  const r = total / (HANDOVER_SPEED * HANDOVER_SPEED);
  return { m1, m2, chi1, chi2, pos: [r, 0, 0], vel: [petersDaDt(r, 0, m1, m2), HANDOVER_SPEED, 0] };
}

/** Energy radiated according to the samples themselves: (1/5) Q3:Q3 integrated, the third derivative by differences of the sampled second. */
function sampledEnergy(wf: MergerWaveform, steps = 40000): number {
  const dt = wf.duration / steps;
  let before = wf.sample(0).q2.slice();
  let energy = 0;
  const q3 = [0, 0, 0, 0, 0, 0];
  for (let i = 1; i <= steps; i++) {
    const now = wf.sample(Math.min(i * dt, wf.duration * (1 - 1e-15))).q2.slice();
    for (let c = 0; c < GW_STRIDE; c++) q3[c] = (now[c]! - before[c]!) / dt;
    energy += radiatedPower(q3) * dt;
    before = now;
  }
  return energy;
}

/** How many times the amplitude turns from rising to falling. */
function peaks(wf: MergerWaveform, steps = 6000): number {
  let count = 0;
  let rising = false;
  let last = wf.amplitudeAt(0);
  for (let i = 1; i <= steps; i++) {
    const a = wf.amplitudeAt((i * wf.duration * 0.999) / steps);
    if (a > last * (1 + 1e-12)) rising = true;
    else if (a < last * (1 - 1e-12)) {
      if (rising) count++;
      rising = false;
    }
    last = a;
  }
  return count;
}

describe('merger waveform joined to a simulated inspiral', () => {
  // Two holes of 30 solar masses each, started twelve orbits before hand-over and run with the
  // simulation's forces (plan T07, Rev 2: 1PN, 2PN, 2.5PN, 3.5PN and the tail).
  const m = 30;
  const start = skipTo({ m1: m, m2: m }, 12);
  const run = inspiralToHandOver(m, m, start);
  // As the worker would call it with nothing measured: the rate is then Peters'.
  const wf = mergerWaveform({ m1: m, m2: m, pos: run.pos, vel: run.vel });
  const total = 2 * m;

  it('starts at the frequency and the rate of the simulated orbit', () => {
    expect(run.reached).toBe(true);
    const omega = orbitalFrequency(run.pos, run.vel);
    console.log(`hand-over: separation ${(Math.hypot(...run.pos) / total).toFixed(2)} M, M Omega ${(omega * total).toFixed(4)}, M^2 dOmega/dt measured over eight orbits ${(run.omegaDot * total * total).toExponential(3)}, over the last sixth of an orbit ${(run.omegaDotLast * total * total).toExponential(3)}, model starts from ${(wf.omegaDot0 * total * total).toExponential(3)}`);
    console.log(`model: chirp to M Omega ${(wf.attachOmega * total).toFixed(4)} at ${(wf.attachTime / total).toFixed(1)} M after hand-over, peak at ${(wf.peakTime / total).toFixed(1)} M, strain peak at ${(wf.strainPeakTime / total).toFixed(1)} M, duration ${(wf.duration / total).toFixed(1)} M, ringdown M omega ${(wf.ringdown.omega * total).toFixed(4)}, tau ${(wf.ringdown.tau / total).toFixed(2)} M`);
    expect(wf.rateMatched).toBe(true);
    expect(wf.omega0).toBeCloseTo(omega, 15);
    expect(wf.omegaAt(0)).toBeCloseTo(omega, 14);
    // The rate the model starts from (Peters' at this frequency) is that of the simulated
    // orbit, averaged over its last eight orbits, to within 10 percent.
    expect(Math.abs(wf.omegaDot0 / run.omegaDot - 1)).toBeLessThan(0.1);
    // A measured rate handed in is used as it is.
    expect(mergerWaveform({ m1: m, m2: m, pos: run.pos, vel: run.vel, omegaDot: run.omegaDot }).omegaDot0).toBe(run.omegaDot);
    // The model's own slope at hand-over, by a difference, is the rate it says.
    const h = 1e-3 * total;
    expect(Math.abs((wf.omegaAt(h) - wf.omegaAt(0)) / h / wf.omegaDot0 - 1)).toBeLessThan(1e-3);
    // Frequency and rate are also continuous where the paper's model takes over from the chirp.
    const ta = wf.attachTime;
    expect(wf.omegaAt(ta - h)).toBeLessThan(wf.attachOmega);
    expect(wf.omegaAt(ta + h)).toBeGreaterThan(wf.attachOmega);
    const before = (wf.omegaAt(ta - h) - wf.omegaAt(ta - 2 * h)) / h;
    const after = (wf.omegaAt(ta + 2 * h) - wf.omegaAt(ta + h)) / h;
    expect(Math.abs(after / before - 1)).toBeLessThan(0.02);
    expect(Math.abs(wf.amplitudeAt(ta + h) / wf.amplitudeAt(ta - h) - 1)).toBeLessThan(1e-3);
    // The attachment is at the orbital frequency of the remnant's innermost stable orbit
    // (McWilliams 2019 attaches "5M after it reaches the ISCO frequency").
    expect(wf.attachOmega).toBeCloseTo(remnantIscoFrequency({ m1: m, m2: m, pos: run.pos, vel: run.vel }), 12);
    // What the notes say: hand-over at twelve gravitational radii of the total mass; the
    // paper's model takes over about 15 M before the peak for equal masses; the strain peaks
    // within a few M of that peak.
    expect(Math.hypot(...run.pos) / total).toBeGreaterThan(11.8);
    expect(Math.hypot(...run.pos) / total).toBeLessThanOrEqual(12);
    expect((wf.peakTime - wf.attachTime) / total).toBeGreaterThan(10);
    expect((wf.peakTime - wf.attachTime) / total).toBeLessThan(25);
    expect(Math.abs(wf.strainPeakTime - wf.peakTime) / total).toBeLessThan(15);
  });

  it('continues the wave history without a step', () => {
    // The six components at hand-over are those of the simulated pair itself:
    // mu (a_i x_j + 2 v_i v_j + x_i a_j) with Newton's acceleration.
    const mu = m / 2;
    const r = Math.hypot(...run.pos);
    const a = run.pos.map((x) => (-total * x) / r ** 3);
    const x = run.pos;
    const v = run.vel;
    const expected = [2 * mu * (a[0]! * x[0] + v[0] * v[0]), mu * (a[0]! * x[1] + a[1]! * x[0] + 2 * v[0] * v[1]), 0, 2 * mu * (a[1]! * x[1] + v[1] * v[1]), 0, 0];
    const first = wf.sample(0);
    for (let c = 0; c < GW_STRIDE; c++) expect(first.q2[c]).toBeCloseTo(expected[c]!, 12);
    expect(first.sep).toBeCloseTo(r, 10);
    expect(first.phase).toBe(0);
    // And a caller's own last sample is taken as it is.
    const given = [0.3, -0.2, 0.01, -0.25, 0.02, -0.05];
    const other = mergerWaveform({ m1: m, m2: m, pos: run.pos, vel: run.vel, q2: given }).sample(0);
    for (let c = 0; c < GW_STRIDE; c++) expect(other.q2[c]).toBeCloseTo(given[c]!, 12);
    // Along the chirp the amplitude is a power of the frequency: the quadrupole's 2/3, changed
    // by the energy scaling to 2/3 + ln(scale) / ln(OmegaA / Omega0).
    const h = 1e-2 * total;
    const slope = (wf.amplitudeAt(h) - wf.amplitudeAt(0)) / h / wf.amplitudeAt(0);
    const power = 2 / 3 + Math.log(wf.energy.scale) / Math.log(wf.attachOmega / wf.omega0);
    console.log(`amplitude along the chirp goes as the frequency to the power ${power.toFixed(3)} (2/3 for the bare quadrupole formula)`);
    expect(slope / (power * (wf.omegaDot0 / wf.omega0))).toBeCloseTo(1, 3);
    expect(Math.abs(power / (2 / 3) - 1)).toBeLessThan(0.25);
  });

  it('peaks once and ends in the remnant\'s fundamental mode', () => {
    expect(peaks(wf)).toBe(1);
    const mode = qnm(wf.remnant.mass, wf.remnant.spin);
    // Late: twice the model's orbital frequency is the mode's frequency, and the amplitude
    // falls by e every damping time (Berti, Cardoso and Will's fit for the remnant).
    const t1 = wf.peakTime + 6 * mode.tau;
    const t2 = wf.peakTime + 9 * mode.tau;
    expect((2 * wf.omegaAt(t2)) / mode.omega).toBeCloseTo(1, 6);
    expect(Math.log(wf.amplitudeAt(t1) / wf.amplitudeAt(t2)) / (t2 - t1)).toBeCloseTo(1 / mode.tau, 6);
    // The phase advances at that frequency: the wave's phase is twice the orbital one.
    expect((wf.sample(t2).phase - wf.sample(t1).phase) / (t2 - t1)).toBeCloseTo(mode.omega / 2, 6);
    // After the end there is nothing.
    expect(wf.sample(wf.duration).q2).toEqual([0, 0, 0, 0, 0, 0]);
    expect(wf.amplitudeAt(wf.duration * 2)).toBe(0);
  });

  it('has the phase of the model\'s closed form (McWilliams 2019, equation 10)', () => {
    // With x = tanh((t0 - tp) / tau): k from equation 8, kappa+^4 = Omega0^4 + k (1 - x), which
    // is Omega_QNM^4, and kappa-^4 = Omega0^4 - k (1 + x). The paper writes arctanh in all four
    // terms; where the argument is above one (the kappa- terms) its real part is meant, which is
    // the inverse hyperbolic cotangent.
    // The paper's t0 and Omega0 are here the attachment: the end of the chirp.
    const tau = wf.ringdown.tau;
    const omegaQ = wf.ringdown.omega / 2;
    const start = wf.attachOmega;
    const x = Math.tanh(-(wf.peakTime - wf.attachTime) / tau);
    const k = (omegaQ ** 4 - start ** 4) / (1 - x);
    const kp = Math.pow(start ** 4 + k * (1 - x), 0.25);
    const km4 = start ** 4 - k * (1 + x);
    expect(kp).toBeCloseTo(omegaQ, 14);
    expect(km4).toBeGreaterThan(0);
    const km = Math.pow(km4, 0.25);
    const acoth = (y: number): number => 0.5 * Math.log((y + 1) / (y - 1));
    const closed = (omega: number): number =>
      kp * tau * (Math.atan(omega / kp) - Math.atan(start / kp) + Math.atanh(omega / kp) - Math.atanh(start / kp)) - km * tau * (Math.atan(omega / km) - Math.atan(start / km) + acoth(omega / km) - acoth(start / km));
    const phaseAtAttach = wf.sample(wf.attachTime).phase;
    for (const f of [0.1, 0.5, 0.9, 1, 1.3, 3]) {
      const t = wf.attachTime + f * (wf.peakTime - wf.attachTime);
      expect(wf.sample(t).phase - phaseAtAttach).toBeCloseTo(closed(wf.omegaAt(t)), 6);
    }
    // And equation 7 itself, at the peak: Omega^4 = Omega0^4 - k x.
    expect(wf.omegaAt(wf.peakTime) ** 4).toBeCloseTo(start ** 4 - k * x, 14);
    // The chirp before it: Omega (1 - t / tc)^(3/8) is constant, and the phase is its integral.
    const tc = (0.375 * wf.omega0) / wf.omegaDot0;
    const half = 0.5 * wf.attachTime;
    expect(wf.omegaAt(half) * Math.pow(1 - half / tc, 0.375)).toBeCloseTo(wf.omega0, 14);
    const dt = 1e-3 * half;
    expect((wf.sample(half + dt).phase - wf.sample(half - dt).phase) / (2 * dt)).toBeCloseTo(wf.omegaAt(half), 8);
    expect(phaseAtAttach).toBeCloseTo(1.6 * wf.omega0 * tc * (1 - Math.pow(wf.omega0 / start, 5 / 3)), 9);
  });

  it('radiates what the final-mass fit says in total, after scaling', () => {
    const e = wf.energy;
    console.log(`energy (fractions of the total mass): fit total ${(e.total / total).toFixed(5)}, inspiral before hand-over ${(e.inspiral / total).toFixed(5)}, model asked for ${(e.target / total).toFixed(5)}, model unscaled ${(e.unscaled / total).toFixed(5)}, amplitude scale applied ${e.scale.toFixed(4)}`);
    expect(e.matched).toBe(true);
    // Barausse, Morozova and Rezzolla 2012: 4.827 percent for equal masses without spin.
    expect(e.total / total).toBeCloseTo(0.04827, 8);
    expect(e.inspiral + e.model).toBeCloseTo(e.total, 8);
    expect(e.model).toBeCloseTo(e.target, 8);
    // Independently: the energy the samples themselves carry by the quadrupole formula.
    const sampled = sampledEnergy(wf);
    console.log(`energy carried by the samples: ${(sampled / total).toFixed(5)} of the total mass (${((sampled / e.target - 1) * 100).toFixed(2)} percent from the target)`);
    expect(Math.abs(sampled / e.target - 1)).toBeLessThan(0.01);
    // What the notes say: without the scaling the model would radiate more than the fit allows.
    expect(e.unscaled / e.target).toBeGreaterThan(1.1);
    expect(e.unscaled / e.target).toBeLessThan(3);
    // "About a sixth lower than the quadrupole formula alone would give."
    expect(e.scale).toBeGreaterThan(0.78);
    expect(e.scale).toBeLessThan(0.89);
    // The remnant is lighter by the total.
    expect(wf.remnant.mass).toBeCloseTo(total - e.total, 10);
  });

  it('draws two holes that close in smoothly: illustrative only', () => {
    let last = Infinity;
    let lastPhase = -1;
    for (let i = 0; i <= 400; i++) {
      const t = (i * (wf.peakTime + 3 * wf.ringdown.tau)) / 400;
      const s = wf.sample(t);
      expect(s.sep).toBeLessThanOrEqual(last + 1e-12);
      expect(s.phase).toBeGreaterThan(lastPhase);
      last = s.sep;
      lastPhase = s.phase;
      const { pos1, pos2 } = wf.illustrativePositions(t);
      // Centre of mass at rest; the two a separation apart.
      for (let c = 0; c < 3; c++) expect(m * pos1[c]! + m * pos2[c]!).toBeCloseTo(0, 10);
      expect(Math.hypot(pos1[0] - pos2[0], pos1[1] - pos2[1], pos1[2] - pos2[2])).toBeCloseTo(s.sep, 9);
    }
    expect(wf.sample(wf.peakTime).sep).toBe(0);
    const modelled = wf.sample(wf.peakTime).phase / (2 * Math.PI);
    console.log(`orbits between hand-over and the peak in the model: ${modelled.toFixed(2)}`);
    // What the notes say: about twelve orbits for equal masses.
    expect(modelled).toBeGreaterThan(10.5);
    expect(modelled).toBeLessThan(13.5);
    // The first drawn position is where hole 1 was.
    const first = wf.illustrativePositions(0);
    expect(first.pos1[0] - first.pos2[0]).toBeCloseTo(run.pos[0], 9);
    expect(first.pos1[1] - first.pos2[1]).toBeCloseTo(run.pos[1], 9);
  });

  it('gives GW150914 a peak strain of order 1e-21 at its published distance', () => {
    // Abbott et al. 2016, abstract: "a peak gravitational-wave strain of 1.0e-21" (plan T09's
    // record), for a source about 440 Mpc away that was not seen face-on. Face-on, the
    // quadrupole model here gives about twice that.
    const event = KNOWN_HOLES.find((h) => h.id === 'gw150914')!;
    const merger = event.merger!;
    const gw = mergerWaveform(syntheticHandOver(merger.primary.mass.value, merger.secondary.mass.value));
    const distance = (event.distance!.value * 1e6 * PARSEC_M) / SIM_LENGTH_M;
    // Through the contract: a Float32 history of the model, read by strainAt.
    const count = 4096;
    const q2 = new Float32Array(GW_STRIDE * count);
    const history: GwHistory = { dt: gw.duration / (count - 1), t0: 0, count, q2, origin: [0, 0, 0] };
    for (let k = 0; k < count; k++) q2.set(gw.sample(k * history.dt).q2, GW_STRIDE * k);
    let peak = 0;
    for (let k = 0; k < count; k++) {
      const s = strainAt(history, { distance, inclination: 0, azimuth: 0 }, k * history.dt);
      peak = Math.max(peak, Math.hypot(s.plus, s.cross));
    }
    const atHandOver = (2 * gw.amplitudeAt(0)) / distance;
    console.log(`GW150914 at ${event.distance!.value} Mpc, face-on: strain ${atHandOver.toExponential(2)} at hand-over, ${peak.toExponential(2)} at the peak (published peak ${merger.peakStrain!.value.toExponential(1)})`);
    expect(peak).toBeCloseTo((2 * gw.strainPeakAmplitude) / distance, 23);
    expect(peak).toBeGreaterThan(0.5 * merger.peakStrain!.value);
    expect(peak).toBeLessThan(3 * merger.peakStrain!.value);
    expect(atHandOver).toBeGreaterThan(3e-22);
    expect(atHandOver).toBeLessThan(peak);
  });
});

describe('merger waveform over the whole range of pairs', () => {
  it('has no NaN, one peak and matched energy for mass ratios 1 to 100 and spins up to 0.998', () => {
    const s = SPIN_MAX;
    const spins: readonly (readonly [Vec3, Vec3])[] = [
      [[0, 0, 0], [0, 0, 0]],
      [[0, 0, s], [0, 0, s]],
      [[0, 0, -s], [0, 0, -s]],
      [[s, 0, 0], [-s, 0, 0]],
      [[0.6 * s, 0, 0.8 * s], [0, -s, 0]],
      [[0, 0, s], [0, 0, -s]],
    ];
    const rows: string[] = [];
    let unmatched = 0;
    for (const q of [1, 1.5, 3, 10, 30, 100]) {
      for (const [chi1, chi2] of spins) {
        const wf = mergerWaveform(syntheticHandOver(q, 1, chi1, chi2));
        const total = q + 1;
        const numbers = [wf.duration, wf.peakTime, wf.strainPeakTime, wf.strainPeakAmplitude, wf.omega0, wf.omegaDot0, wf.energy.model, wf.energy.scale, wf.energy.inspiral, wf.energy.target];
        expect(numbers.every(Number.isFinite)).toBe(true);
        expect(Math.min(wf.duration, wf.peakTime, wf.omega0, wf.omegaDot0, wf.strainPeakAmplitude)).toBeGreaterThan(0);
        for (let i = 0; i <= 500; i++) {
          const sample = wf.sample((i * wf.duration) / 500);
          expect(sample.q2.every(Number.isFinite)).toBe(true);
          expect(Number.isFinite(sample.sep + sample.phase)).toBe(true);
          const drawn = wf.illustrativePositions((i * wf.duration) / 500);
          expect([...drawn.pos1, ...drawn.pos2].every(Number.isFinite)).toBe(true);
        }
        const e = wf.energy;
        rows.push(`q=${q} chi1=[${chi1.map((x) => x.toFixed(1))}] chi2=[${chi2.map((x) => x.toFixed(1))}]: attach ${(wf.attachTime / total).toFixed(0)} M, peak ${(wf.peakTime / total).toFixed(0)} M, strain peak ${(wf.strainPeakTime / total).toFixed(0)} M, peaks ${peaks(wf)}, rate ${wf.rateMatched}, scale ${e.scale.toFixed(2)} ${e.matched ? 'matched' : 'HELD'}, insp/total ${(e.inspiral / e.total).toFixed(2)}, unscaled/target ${(e.unscaled / e.target).toFixed(2)}, spin ${wf.remnant.spin.toFixed(3)}, radiated ${(100 * wf.remnant.radiatedFraction).toFixed(2)}%`);
        expect(peaks(wf)).toBe(1);
        expect(wf.rateMatched).toBe(true);
        expect(wf.peakTime).toBeGreaterThan(wf.attachTime);
        if (e.matched) {
          expect(e.inspiral + e.model).toBeCloseTo(wf.remnant.radiated, 8);
        } else {
          // The books do not close: the scale is held at a limit, the result says so, and it
          // only happens outside the range the fits were made on.
          expect([0.5, 1.5]).toContain(Number(e.scale.toFixed(12)));
          expect(wf.remnant.outsideCalibration).toBe(true);
          unmatched++;
        }
        // Inside the calibrated range of mass ratios the energy always matches.
        if (q <= 3) expect(e.matched).toBe(true);
      }
    }
    console.log(rows.join('\n'));
    console.log(`energy not matched (scale held at a limit) in ${unmatched} of ${rows.length} cases, all at mass ratio 10 or more`);
  });

  it('survives a head-on meeting, a late hand-over and nonsense', () => {
    const cases: HandOver[] = [
      { m1: 10, m2: 10, pos: [35, 0, 0], vel: [-0.3, 0, 0] },
      { m1: 10, m2: 10, pos: [60, 0, 0], vel: [-0.05, 0.6, 0] },
      { m1: 10, m2: 10, pos: [0, 0, 0], vel: [0, 0, 0] },
      { m1: 10, m2: 0, pos: [50, 0, 0], vel: [0, 0.3, 0] },
      { m1: NaN, m2: 10, pos: [50, 0, 0], vel: [0, 0.3, 0] },
      { m1: 10, m2: 10, pos: [160, 0, 0], vel: [0, 0.35, 0], omegaDot: 1e3, q2: [NaN, 0, 0, 0, 0, 0] },
      { m1: 10, m2: 10, pos: [160, 0, 0], vel: [0, 0.35, 0], acc: [-20 / 160 ** 2, -1e-5, 0] },
    ];
    for (const h of cases) {
      const wf = mergerWaveform(h);
      expect(Number.isFinite(wf.duration)).toBe(true);
      for (let i = 0; i <= 200; i++) {
        const sample = wf.sample((i * wf.duration) / 200);
        expect(sample.q2.every(Number.isFinite)).toBe(true);
        expect(Number.isFinite(sample.sep + sample.phase)).toBe(true);
      }
      expect(wf.sample(-5).q2.every(Number.isFinite)).toBe(true);
      expect(wf.sample(NaN).q2.every(Number.isFinite)).toBe(true);
    }
    // A rate the model cannot start from is held at its limit and reported.
    expect(mergerWaveform(cases[5]!).rateMatched).toBe(false);
  });
});
