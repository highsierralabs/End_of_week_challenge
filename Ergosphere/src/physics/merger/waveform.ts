// The last moments of a merger, which the post-Newtonian simulation cannot reach: the wave from
// hand-over through the peak to the ringing of the remnant, as a function of time, joined to
// the simulated inspiral (architecture.md section 5.6). The merger and ringdown are the
// "backwards one-body" model of McWilliams (2019, Phys. Rev. Lett. 122, 191102;
// arXiv:1810.00040); equation numbers below are that paper's.
//
// The one thing to know before changing anything: the paper attaches its model to an inspiral
// just after the orbital frequency of the remnant's innermost stable orbit, about 20 M before
// the peak, and shows it accurate from there. The simulation hands a pair over much earlier
// (handover.ts), and the model started that early has its strain peak tens of M too soon (tried
// and measured while this was written). So there are two stages here:
//   1. a chirp from hand-over to that frequency: the frequency rises by the lowest-order law
//      dOmega/dt ~ Omega^(11/3) (Peters), with the constant taken from the simulated orbit so
//      that frequency and rate are continuous, and the amplitude is the quadrupole amplitude of
//      a circular orbit at that frequency;
//   2. the paper's model from there, attached as the paper prescribes: frequency, rate and
//      amplitude continuous.
// Three things are this build's own and are marked "our choice": the chirp stage; a gradual
// scaling of the amplitude so that the energy radiated in total equals the final-mass fit's
// (remnant.ts), held between 0.5 and 1.5 and reported; and the separation of the two holes,
// which is a drawing aid with the word "illustrative" in its name, not a prediction.
import { cross, dot, norm, normalize, scale, smoothstep, sub, type Vec3, ZERO3 } from '../../contracts/math';
import { GW_STRIDE } from '../../contracts/gw';
import { kerrHole } from '../kerr/field';
import { circularOmega, iscoRadius, marginallyBoundRadius } from '../kerr/radii';
import { pairEnergy1pn } from '../nbody/pn';
import { petersDaDt } from '../orbits/peters';
import { qnm, type Qnm } from './qnm';
import { contract6 } from './quadrupole';
import { remnant, type Remnant } from './remnant';

/** The pair at the moment the merger model takes it over. Positions and velocities are of hole 1 relative to hole 2. */
export interface HandOver {
  readonly m1: number;
  readonly m2: number;
  readonly chi1?: Vec3;
  readonly chi2?: Vec3;
  readonly pos: Vec3;
  readonly vel: Vec3;
  /** The relative acceleration from the integrator, if the caller has it. Left out, Newton's is used. */
  readonly acc?: Vec3;
  /**
   * The rate of change of the orbital frequency measured in the simulation, averaged over at
   * least one orbit (an instantaneous value swings with the least eccentricity). Left out,
   * Peters' lowest-order rate at the hand-over frequency is used.
   */
  readonly omegaDot?: number;
  /**
   * Energy the pair had radiated before hand-over, if the caller kept count. Left out, it is the
   * pair's binding energy at hand-over with the Newtonian and first post-Newtonian terms.
   */
  readonly radiated?: number;
  /**
   * The last value of the second derivative of the pair's quadrupole about its own centre of
   * mass, six components in the scene's axes, as the wave history holds it. Left out, it is
   * computed from the state. The model starts from exactly this value.
   */
  readonly q2?: ArrayLike<number>;
}

export interface MergerSample {
  /** Second time derivative of the pair's mass quadrupole about its centre of mass: xx, xy, xz, yy, yz, zz in the scene's axes. */
  readonly q2: number[];
  /** Illustrative separation of the two holes; zero from the peak on. */
  sep: number;
  /** Orbital phase since hand-over, radians: half the wave's phase. */
  phase: number;
}

export interface MergerEnergy {
  /** The final-mass fit's total: everything radiated from far apart to the quiet remnant. */
  readonly total: number;
  /** Already radiated when the model took over: the pair's binding energy at hand-over as the dynamics count it (Newtonian and 1PN terms). */
  readonly inspiral: number;
  /** What the model is asked to radiate: the difference of the two. */
  readonly target: number;
  /** What the model radiates with no scaling: amplitudes matched by continuity alone. */
  readonly unscaled: number;
  /** What it radiates after scaling. Equal to `target` when `matched`. */
  readonly model: number;
  /** The factor the amplitude is brought to by the end of the chirp, between 0.5 and 1.5. */
  readonly scale: number;
  /** False when the factor needed was outside that range and was held at the limit: the books then do not close, by `model - target`. */
  readonly matched: boolean;
}

export interface MergerWaveform {
  /** Which model made the merger and ringdown. */
  readonly model: 'backwards-one-body';
  /** How long the model runs after hand-over; the wave is zero afterwards. Sim time. */
  readonly duration: number;
  /** Time after hand-over at which the chirp ends and the paper's model begins (zero when there is no chirp stage). */
  readonly attachTime: number;
  /** Time after hand-over of the peak of the model's curvature amplitude (the paper's t_p): the moment the picture shows one hole. */
  readonly peakTime: number;
  /** Time after hand-over at which the strain amplitude is largest, and that amplitude. */
  readonly strainPeakTime: number;
  readonly strainPeakAmplitude: number;
  readonly remnant: Remnant;
  /** The remnant's fundamental l = 2 mode (m = 2, or m = -2 for a remnant spinning against the orbit): the wave ends at this frequency and decay time. */
  readonly ringdown: Qnm;
  /** Orbital frequency and its rate at hand-over as the model starts from them. */
  readonly omega0: number;
  readonly omegaDot0: number;
  /** Orbital frequency at which the paper's model is attached. */
  readonly attachOmega: number;
  /** False when a rate was outside what the paper's model can start from and was held at a limit: the frequency is then continuous but its rate is not. */
  readonly rateMatched: boolean;
  readonly energy: MergerEnergy;
  /** Unit vectors: from hole 2 to hole 1 at hand-over, the direction of motion, and the orbit's axis. */
  readonly basis: readonly [Vec3, Vec3, Vec3];
  /** Everything at time `t` after hand-over. Reuses `out` when given. */
  sample(t: number, out?: MergerSample): MergerSample;
  /** Orbital frequency of the model, radians per sim time: half the wave's. */
  omegaAt(t: number): number;
  /** Amplitude A of the rotating quadrupole: the strain face-on at distance D is 2 A / D. */
  amplitudeAt(t: number): number;
  /**
   * Illustrative positions of the two holes relative to their centre of mass, for the picture
   * only: the phase is the model's, the separation follows Kepler's relation to the model's
   * frequency during the chirp and is then brought smoothly to zero at the peak.
   */
  illustrativePositions(t: number): { readonly pos1: Vec3; readonly pos2: Vec3 };
}

/** The paper's model starts at most this many damping times before its peak, and at least `LATEST`. Outside, the rate of the frequency cannot be matched. */
const EARLIEST = 12;
const LATEST = 0.25;
/** Our choice: the chirp ends early enough that the paper's model has at least this many damping times before its peak. */
const ATTACH_LATEST = 0.75;
/** The model runs this many damping times past the peak: the amplitude is then below a millionth of its peak. */
const RINGDOWN_TIMES = 14;
/** Grid points per damping time for the phase integral and the energy of the second stage, and points along the chirp. */
const GRID_PER_TAU = 64;
const CHIRP_POINTS = 512;
const SCALE_MIN = 0.5;
const SCALE_MAX = 1.5;

/**
 * Time from now until a pair of total mass `total`, hole 1 at `pos` and `vel` relative to hole 2,
 * reaches its closest approach, when that approach is a plunge; Infinity when it is not (Rev 3,
 * our choice). The pair plunges when the periapsis of its Newtonian relative orbit is inside the
 * radius where a test body's orbit about the total mass ends: the innermost stable orbit (6 M)
 * for a bound pair, the marginally bound one (4 M) for an unbound one (Bardeen, Press and
 * Teukolsky 1972, ApJ 178, 347, eqs 2.21 and 2.19, through plan T02's functions; the rule plan
 * T08 uses to decide when a heavy pair has met). An unbound pair moving apart never plunges.
 *
 * The time is Kepler's, from the eccentric (or hyperbolic) anomaly, to the next periapsis; for a
 * head-on pair (L = 0) the periapsis is the collision, and from rest at r0 the time is
 * pi sqrt(r0^3 / (8 M)), which is also the proper time of a radial geodesic falling from rest in
 * Schwarzschild's geometry (Misner, Thorne and Wheeler 1973, section 25.5, cited from memory).
 * Newtonian for comparable masses and close in: an estimate of when the merger peaks, not a
 * prediction to better than some tens of percent.
 */
export function plungeTime(total: number, pos: Vec3, vel: Vec3): number {
  const r = norm(pos);
  if (!(total > 0) || !(r > 0) || !Number.isFinite(r) || !Number.isFinite(norm(vel))) return Infinity;
  const v2 = dot(vel, vel);
  const rv = dot(pos, vel);
  const l2 = dot(cross(pos, vel), cross(pos, vel));
  const energy = 0.5 * v2 - total / r;
  // Eccentricity and periapsis of the relative orbit: e^2 = 1 + 2 E L^2 / M^2, r_p = (L^2 / M) / (1 + e).
  const e = Math.sqrt(Math.max(0, 1 + (2 * energy * l2) / (total * total)));
  const periapsis = l2 / total / (1 + e);
  const bound = energy < 0;
  const pair = kerrHole(total, 0);
  const reach = bound ? iscoRadius(pair, 1) : marginallyBoundRadius(pair, 1);
  if (!(periapsis < reach)) return Infinity;
  if (!bound && rv > 0) return Infinity;
  if (e === 0) return 0;
  if (bound) {
    const a = -total / (2 * energy);
    const n = Math.sqrt(total / (a * a * a));
    // r = a (1 - e cos E) and r rdot = e sqrt(M a) sin E.
    const cosE = Math.min(1, Math.max(-1, (1 - r / a) / e));
    const sinE = rv / (e * Math.sqrt(total * a));
    const E = Math.atan2(sinE, cosE);
    // Mean anomaly E - e sin E, by its series where E is small (no cancellation near periapsis).
    const meanAnomaly = Math.abs(E) < 1e-2 ? (1 - e) * E + e * ((E * E * E) / 6 - (E * E * E * E * E) / 120) : E - e * Math.sin(E);
    return (meanAnomaly <= 0 ? -meanAnomaly : 2 * Math.PI - meanAnomaly) / n;
  }
  // Unbound and closing (a parabolic pair is taken as barely unbound): r = a (e cosh F - 1),
  // r rdot = e sqrt(M a) sinh F, mean anomaly e sinh F - F, with F < 0 before periapsis.
  const a = total / (2 * Math.max(energy, 1e-15 * (total / r)));
  const n = Math.sqrt(total / (a * a * a));
  const F = Math.asinh(rv / (e * Math.sqrt(total * a)));
  const meanAnomaly = Math.abs(F) < 1e-2 ? (e - 1) * F + e * ((F * F * F) / 6 + (F * F * F * F * F) / 120) : e * Math.sinh(F) - F;
  return Math.max(0, -meanAnomaly / n);
}

/** The model for one hand-over. Everything is fixed here; `sample` only evaluates. */
export function mergerWaveform(h: HandOver): MergerWaveform {
  const chi1 = h.chi1 ?? ZERO3;
  const chi2 = h.chi2 ?? ZERO3;
  const rem = remnant(h.m1, h.m2, chi1, chi2, h);
  const m1 = h.m1 > 0 && Number.isFinite(h.m1) ? h.m1 : 0;
  const m2 = h.m2 > 0 && Number.isFinite(h.m2) ? h.m2 : 0;
  const total = Math.max(m1 + m2, 1e-300);
  const mu = (m1 * m2) / total;
  const nu = mu / total;
  const remMass = Math.max(rem.mass, 1e-300);
  // The wave's last frequency and decay: the remnant's fundamental mode, the counter-rotating
  // one if the remnant spins against the orbit (a light hole that fell the wrong way into a fast
  // spinner). The paper's Omega_QNM is the mode frequency over |m| = 2, and its tau the mode's
  // damping time.
  const ringdown = qnm(remMass, rem.spin, 2, dot(rem.chi, rem.orbitAxis) < 0 ? -2 : 2, 0);
  const omegaQ = ringdown.omega / 2;
  const tau = ringdown.tau;

  // The orbit's frame at hand-over.
  const r0 = Math.max(norm(h.pos), 1e-300);
  const e3 = rem.orbitAxis;
  const radial = sub(h.pos, scale(e3, dot(h.pos, e3)));
  const e1 = normalize(radial, normalize(cross(Math.abs(e3[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0], e3)));
  const e2 = cross(e3, e1);
  const rdot = dot(h.pos, h.vel) / r0;
  const v2 = dot(h.vel, h.vel);

  // Frequency at hand-over, held inside what the model can start from.
  const omegaState = norm(cross(h.pos, h.vel)) / (r0 * r0);
  const omega0 = Math.min(Math.max(Number.isFinite(omegaState) ? omegaState : 0, 1e-3 * omegaQ), 0.9 * omegaQ);
  // Its rate: the caller's, averaged over an orbit, or Peters' lowest-order rate at this
  // frequency. The rate is not read off the state at one instant: a little eccentricity makes
  // the instantaneous rate of a simulated pair swing by a factor of two within one orbit,
  // while Peters' rate is within 4 percent of the rate of the simulated pair at 12 M averaged
  // over eight orbits (tests/physics/merger/handover.test.ts).
  let rate0 = h.omegaDot ?? NaN;
  if (!(rate0 > 0) || !Number.isFinite(rate0)) {
    const a = Math.cbrt(total / (omega0 * omega0));
    rate0 = (-1.5 * omega0 * petersDaDt(a, 0, m1, m2)) / a;
  }
  if (!(rate0 > 0) || !Number.isFinite(rate0)) rate0 = (omega0 * omega0) / 1000;

  /** The paper's equation 9 rearranged: with x = tanh((t0 - tp) / tau), 1 + x = 4 tau Omega^3 OmegaDot / (OmegaQNM^4 - Omega^4). */
  const startOf = (omega: number, rate: number): number => (4 * tau * omega ** 3 * rate) / (omegaQ ** 4 - omega ** 4);
  const uMin = 1 + Math.tanh(-EARLIEST);
  const uMax = 1 + Math.tanh(-LATEST);
  const uAttach = 1 + Math.tanh(-ATTACH_LATEST);
  // The frequency of the innermost stable orbit of the remnant, where the paper attaches.
  const remHole = kerrHole(remMass, dot(rem.chi, e3));
  const omegaIsco = Math.abs(circularOmega(iscoRadius(remHole, 1), remHole, 1));

  /**
   * Stages 1 and 2 timed from a starting rate of the frequency. Stage 1, the chirp: Peters'
   * decay da/dt ~ a^-3 with Kepler's law gives dOmega/dt ~ Omega^(11/3), so
   * Omega(t) = Omega0 (1 - t / tc)^(-3/8) with tc = (3/8) Omega0 / OmegaDot0, and the phase is
   * (8/5) Omega0 tc [1 - (1 - t / tc)^(5/8)]. Stage 2, the paper's model from the attachment
   * (equations 7 to 9).
   */
  const scheduleFor = (rate: number) => {
    const chirpRateOf = (omega: number): number => rate * Math.pow(omega / omega0, 11 / 3);
    let omegaAt = Math.min(Number.isFinite(omegaIsco) ? omegaIsco : omega0, 0.9 * omegaQ);
    let chirp = omegaAt > omega0 * (1 + 1e-9) && startOf(omega0, rate) < uAttach;
    if (chirp && startOf(omegaAt, chirpRateOf(omegaAt)) > uAttach) {
      // The chirp would be too fast there for the model to start from: attach earlier.
      let lo = omega0;
      let hi = omegaAt;
      for (let it = 0; it < 60; it++) {
        const mid = 0.5 * (lo + hi);
        if (startOf(mid, chirpRateOf(mid)) > uAttach) hi = mid;
        else lo = mid;
      }
      omegaAt = lo;
      chirp = omegaAt > omega0 * (1 + 1e-9);
    }
    if (!chirp) omegaAt = omega0;
    const tcOf = (0.375 * omega0) / rate;
    const attachAt = chirp ? tcOf * (1 - Math.pow(omega0 / omegaAt, 8 / 3)) : 0;
    const uWant = startOf(omegaAt, chirp ? chirpRateOf(omegaAt) : rate);
    const uUsed = Math.min(Math.max(uWant, uMin), uMax);
    const sAt = 0.5 * Math.log(uUsed / (2 - uUsed));
    return { chirp, omegaAt, tcOf, attachAt, uWant, uUsed, sAt, peak: attachAt - sAt * tau };
  };

  // Rev 3 (our choice): a pair that will plunge before it could complete another orbit (a
  // head-on or nearly head-on meeting, `plungeTime`) has no chirp to speak of, and its peak is
  // set by the fall, not by Peters' rate at a frequency held at 1e-3 of the ring's (which put
  // a head-on peak 2.4e8 M away). The starting rate is then chosen so that the peak lands at
  // the time the pair's Newtonian relative orbit takes to reach its closest approach. The
  // shape of the frequency and amplitude in between stays the model's, which is only a
  // stand-in for a head-on wave: the timing of the peak is what this fixes.
  const tPlunge = plungeTime(total, h.pos, h.vel);
  let plunge = false;
  if (Number.isFinite(tPlunge) && tPlunge > 0) {
    plunge = true;
    // The peak time falls as the rate rises; bisect on the rate's logarithm.
    let lo = Math.log(1e-30 * omegaQ * omegaQ);
    let hi = Math.log(1e3 * omegaQ * omegaQ);
    if (scheduleFor(Math.exp(hi)).peak >= tPlunge) lo = hi;
    else if (scheduleFor(Math.exp(lo)).peak <= tPlunge) hi = lo;
    else {
      for (let it = 0; it < 200 && hi - lo > 1e-13; it++) {
        const mid = 0.5 * (lo + hi);
        if (scheduleFor(Math.exp(mid)).peak > tPlunge) lo = mid;
        else hi = mid;
      }
    }
    rate0 = Math.exp(0.5 * (lo + hi));
  }

  const plan = scheduleFor(rate0);
  const chirpRate = (omega: number): number => rate0 * Math.pow(omega / omega0, 11 / 3);
  const hasChirp = plan.chirp;
  const omegaA = plan.omegaAt;
  const tc = plan.tcOf;
  const attachTime = plan.attachAt;
  const attachPhase = hasChirp ? 1.6 * omega0 * tc * (1 - Math.pow(omega0 / omegaA, 5 / 3)) : 0;
  const d4 = omegaQ ** 4 - omegaA ** 4;
  const u = plan.uUsed;
  // A plunge's rate is chosen, not measured, so there is nothing for it to match.
  const rateMatched = plunge || (plan.uWant >= uMin && plan.uWant <= uMax);
  const sA = plan.sAt;
  const coshA = Math.cosh(sA);
  /** Equation 8. */
  const k = d4 / (2 - u);
  const peakTime = plan.peak;
  const duration = peakTime + RINGDOWN_TIMES * tau;
  const omegaDot0 = hasChirp ? rate0 : (d4 * u) / (4 * tau * omegaA ** 3);
  /** Equation 7, with the difference of the two hyperbolic tangents written so that it does not cancel. */
  const omegaOfS = (s: number): number => Math.pow(omegaA ** 4 + (k * Math.sinh(s - sA)) / (Math.cosh(s) * coshA), 0.25);
  const omegaPeak = omegaOfS(0);
  const clampT = (t: number): number => (t > 0 ? Math.min(t, duration) : 0);
  const omegaOfT = (t: number): number => (t < attachTime ? omega0 * Math.pow(Math.max(1 - t / tc, 1e-300), -0.375) : omegaOfS(sA + (t - attachTime) / tau));

  // The wave at hand-over: the rotating part of the quadrupole's second derivative fixes the
  // amplitude and the phase offset, and whatever is left over is faded out.
  const p1: number[] = [e1[0] * e1[0] - e2[0] * e2[0], e1[0] * e1[1] - e2[0] * e2[1], e1[0] * e1[2] - e2[0] * e2[2], e1[1] * e1[1] - e2[1] * e2[1], e1[1] * e1[2] - e2[1] * e2[2], e1[2] * e1[2] - e2[2] * e2[2]];
  const p2: number[] = [2 * e1[0] * e2[0], e1[0] * e2[1] + e1[1] * e2[0], e1[0] * e2[2] + e1[2] * e2[0], 2 * e1[1] * e2[1], e1[1] * e2[2] + e1[2] * e2[1], 2 * e1[2] * e2[2]];
  const q0: number[] = [0, 0, 0, 0, 0, 0];
  if (h.q2 && h.q2.length >= GW_STRIDE) {
    for (let c = 0; c < GW_STRIDE; c++) q0[c] = Number.isFinite(h.q2[c]!) ? h.q2[c]! : 0;
  } else {
    // mu (a_i x_j + 2 v_i v_j + x_i a_j) for the relative orbit, which is the pair's quadrupole about its centre of mass.
    const a: Vec3 = h.acc ?? scale(h.pos, -total / (r0 * r0 * r0));
    const x = h.pos;
    const v = h.vel;
    q0[0] = 2 * mu * (a[0] * x[0] + v[0] * v[0]);
    q0[1] = mu * (a[0] * x[1] + a[1] * x[0] + 2 * v[0] * v[1]);
    q0[2] = mu * (a[0] * x[2] + a[2] * x[0] + 2 * v[0] * v[2]);
    q0[3] = 2 * mu * (a[1] * x[1] + v[1] * v[1]);
    q0[4] = mu * (a[1] * x[2] + a[2] * x[1] + 2 * v[1] * v[2]);
    q0[5] = 2 * mu * (a[2] * x[2] + v[2] * v[2]);
    for (let c = 0; c < GW_STRIDE; c++) if (!Number.isFinite(q0[c]!)) q0[c] = 0;
  }
  const c1 = contract6(q0, p1) / 2;
  const c2 = contract6(q0, p2) / 2;
  let amp0 = Math.hypot(c1, c2);
  let delta0 = Math.atan2(-c2, -c1);
  const circular = 2 * mu * Math.pow(total * omega0, 2 / 3);
  if (!(amp0 > 1e-9 * circular)) {
    // No rotating part to speak of (a head-on meeting): start from the circular value.
    amp0 = Math.max(circular, 1e-300);
    delta0 = 0;
  }
  const residual = q0.map((value, c) => value + amp0 * (Math.cos(delta0) * p1[c]! + Math.sin(delta0) * p2[c]!));

  // Amplitude before scaling, continuous throughout. Chirp: the quadrupole amplitude of a
  // circular orbit, 2 mu (M Omega)^(2/3), as a ratio to its value at hand-over. Second stage:
  // the paper's |psi4| / omega^2 with |psi4| = Ap sech((t - tp) / tau) (equation 5 and the line
  // after it), with Ap set by continuity at the attachment.
  const ampA = amp0 * Math.pow(omegaA / omega0, 2 / 3);
  const lnBaseChirp = (omega: number): number => Math.log(amp0) + (2 / 3) * Math.log(omega / omega0);
  const lnBaseModel = (s: number, omega: number): number => Math.log(ampA) + Math.log(coshA / Math.cosh(s)) + 2 * Math.log(omegaA / omega);
  // The scaling (our choice): the amplitude is multiplied by scale^W, W rising from 0 at
  // hand-over to 1 in step with the logarithm of the frequency, up to the attachment frequency
  // (or the frequency at the peak when there is no chirp). Along the chirp that makes the
  // amplitude a plain power of the frequency, the quadrupole's 2/3 changed by
  // ln(scale) / ln(OmegaA / Omega0), so it cannot rise and fall and rise again; from the
  // attachment on it is the paper's amplitude times the scale.
  const lnSpan = Math.log((hasChirp ? omegaA : omegaPeak) / omega0);
  const weight = (omega: number): number => (lnSpan > 0 ? Math.min(Math.max(Math.log(omega / omega0) / lnSpan, 0), 1) : 1);

  // Grids for the energy: the chirp in equal steps of ln Omega, the second stage in equal steps
  // of time, where the phase is also integrated by Simpson's rule (equation 10 is that integral
  // in closed form; the tests compare the two).
  const chirpN = hasChirp ? CHIRP_POINTS : 0;
  const chirpStep = hasChirp ? Math.log(omegaA / omega0) / chirpN : 0;
  const chirpOmega = new Float64Array(chirpN + 1);
  const chirpBase = new Float64Array(chirpN + 1);
  const chirpW = new Float64Array(chirpN + 1);
  const chirpAmp = new Float64Array(chirpN + 1);
  for (let i = 0; i <= chirpN; i++) {
    chirpOmega[i] = omega0 * Math.exp(i * chirpStep);
    chirpBase[i] = lnBaseChirp(chirpOmega[i]!);
    chirpW[i] = weight(chirpOmega[i]!);
  }
  const span = duration - attachTime;
  const n = Math.max(8, Math.ceil((span / tau) * GRID_PER_TAU));
  const step = span / n;
  const om = new Float64Array(n + 1);
  const phi = new Float64Array(n + 1);
  const base = new Float64Array(n + 1);
  const w = new Float64Array(n + 1);
  const amp = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const s = sA + (i * step) / tau;
    om[i] = omegaOfS(s);
    base[i] = lnBaseModel(s, om[i]!);
    w[i] = weight(om[i]!);
    if (i > 0) phi[i] = phi[i - 1]! + (step / 6) * (om[i - 1]! + 4 * omegaOfS(s - (0.5 * step) / tau) + om[i]!);
  }
  /**
   * Energy radiated for a given ln(scale): the integral of (8/5) Omega^2 A^2 + (2/5) (dA/dt)^2,
   * which is (1/5) Q3:Q3 for a quadrupole of amplitude A turning at Omega. Along the chirp
   * dt = dOmega / OmegaDot.
   */
  const energyFor = (lnScale: number): number => {
    let chirpSum = 0;
    for (let i = 0; i <= chirpN; i++) chirpAmp[i] = Math.exp(chirpBase[i]! + chirpW[i]! * lnScale);
    for (let i = 0; chirpN > 0 && i <= chirpN; i++) {
      const o = chirpOmega[i]!;
      const rate = chirpRate(o);
      const dAdLn = i === 0 ? (chirpAmp[1]! - chirpAmp[0]!) / chirpStep : i === chirpN ? (chirpAmp[chirpN]! - chirpAmp[chirpN - 1]!) / chirpStep : (chirpAmp[i + 1]! - chirpAmp[i - 1]!) / (2 * chirpStep);
      const slope = (dAdLn * rate) / o;
      const power = 1.6 * o * o * chirpAmp[i]! * chirpAmp[i]! + 0.4 * slope * slope;
      chirpSum += ((i === 0 || i === chirpN ? 0.5 : 1) * power * o) / rate;
    }
    for (let i = 0; i <= n; i++) amp[i] = Math.exp(base[i]! + w[i]! * lnScale);
    let sum = 0;
    for (let i = 0; i <= n; i++) {
      const slope = i === 0 ? (amp[1]! - amp[0]!) / step : i === n ? (amp[n]! - amp[n - 1]!) / step : (amp[i + 1]! - amp[i - 1]!) / (2 * step);
      const power = 1.6 * om[i]! * om[i]! * amp[i]! * amp[i]! + 0.4 * slope * slope;
      sum += (i === 0 || i === n ? 0.5 : 1) * power;
    }
    return chirpSum * chirpStep + sum * step;
  };

  // The energy books (plan T24): what the fit says in total, less what the inspiral had
  // radiated. Without the caller's count that is the binding energy of the pair at hand-over:
  // Newtonian plus plan T07's first post-Newtonian energy. The dynamics also carry the second
  // order (Rev 2 of T07) but export no energy for it; that term is of relative order
  // (M / r)^2, which is 1/144 at a hand-over at 12 M. Its coefficient was not looked up.
  const bindingPerMu = 0.5 * v2 - total / r0 + pairEnergy1pn(total, nu, r0, v2, rdot);
  const counted = h.radiated !== undefined && Number.isFinite(h.radiated) ? h.radiated : Number.isFinite(bindingPerMu) ? -mu * bindingPerMu : 0;
  const inspiral = Math.min(Math.max(counted, 0), rem.radiated);
  const target = rem.radiated - inspiral;
  const unscaled = energyFor(0);
  let lo = Math.log(SCALE_MIN);
  let hi = Math.log(SCALE_MAX);
  let lnScale: number;
  let matched = true;
  if (!(energyFor(lo) < target)) {
    lnScale = lo;
    matched = false;
  } else if (!(energyFor(hi) > target)) {
    lnScale = hi;
    matched = false;
  } else {
    for (let it = 0; it < 60; it++) {
      const mid = 0.5 * (lo + hi);
      if (energyFor(mid) < target) lo = mid;
      else hi = mid;
    }
    lnScale = 0.5 * (lo + hi);
  }
  const modelEnergy = energyFor(lnScale);
  // The largest amplitude on either grid.
  let strainPeakAmplitude = 0;
  let strainPeakTime = 0;
  for (let i = 0; chirpN > 0 && i <= chirpN; i++) {
    if (chirpAmp[i]! > strainPeakAmplitude) {
      strainPeakAmplitude = chirpAmp[i]!;
      strainPeakTime = tc * (1 - Math.pow(omega0 / chirpOmega[i]!, 8 / 3));
    }
  }
  for (let i = 0; i <= n; i++) {
    if (amp[i]! > strainPeakAmplitude) {
      strainPeakAmplitude = amp[i]!;
      strainPeakTime = attachTime + i * step;
    }
  }

  const amplitudeOfT = (t: number, omega: number): number => {
    const lnBase = t < attachTime ? lnBaseChirp(omega) : lnBaseModel(sA + (t - attachTime) / tau, omega);
    return Math.exp(lnBase + weight(omega) * lnScale);
  };
  /** Orbital phase since hand-over: the chirp's closed form, then a cubic Hermite between grid points (the values are the integral, the slopes the frequency itself). */
  const phaseOfT = (t: number): number => {
    if (t < attachTime) return 1.6 * omega0 * tc * (1 - Math.pow(Math.max(1 - t / tc, 0), 0.625));
    const x = Math.min(t - attachTime, span) / step;
    const i = Math.min(Math.floor(x), n - 1);
    const f = x - i;
    const f2 = f * f;
    const f3 = f2 * f;
    return attachPhase + (2 * f3 - 3 * f2 + 1) * phi[i]! + (f3 - 2 * f2 + f) * step * om[i]! + (-2 * f3 + 3 * f2) * phi[i + 1]! + (f3 - f2) * step * om[i + 1]!;
  };
  /** The leftover of the hand-over value fades over one orbit of the pair as it was then (our choice). */
  const fadeTime = Math.min((2 * Math.PI) / omega0, 0.5 * duration);
  const separationOfT = (t: number, omega: number): number => {
    if (!(t < peakTime)) return 0;
    const kepler = r0 * Math.pow(omega0 / omega, 2 / 3);
    return t < attachTime ? kepler : kepler * (1 - smoothstep(attachTime, peakTime, t));
  };

  const sample = (t: number, out?: MergerSample): MergerSample => {
    const result = out ?? { q2: [0, 0, 0, 0, 0, 0], sep: 0, phase: 0 };
    if (!(t < duration)) {
      for (let c = 0; c < GW_STRIDE; c++) result.q2[c] = 0;
      result.sep = 0;
      result.phase = attachPhase + phi[n]!;
      return result;
    }
    const tt = clampT(t);
    const o = omegaOfT(tt);
    const phase = phaseOfT(tt);
    const a = amplitudeOfT(tt, o);
    const psi = 2 * phase + delta0;
    const cosPsi = Math.cos(psi);
    const sinPsi = Math.sin(psi);
    const fade = 1 - smoothstep(0, fadeTime, tt);
    for (let c = 0; c < GW_STRIDE; c++) result.q2[c] = -a * (cosPsi * p1[c]! + sinPsi * p2[c]!) + fade * residual[c]!;
    result.sep = separationOfT(tt, o);
    result.phase = phase;
    return result;
  };

  return {
    model: 'backwards-one-body',
    duration,
    attachTime,
    peakTime,
    strainPeakTime,
    strainPeakAmplitude,
    remnant: rem,
    ringdown,
    omega0,
    omegaDot0,
    attachOmega: omegaA,
    rateMatched,
    energy: { total: rem.radiated, inspiral, target, unscaled, model: modelEnergy, scale: Math.exp(lnScale), matched },
    basis: [e1, e2, e3],
    sample,
    omegaAt: (t: number): number => omegaOfT(clampT(t)),
    amplitudeAt: (t: number): number => {
      if (!(t < duration)) return 0;
      const tt = clampT(t);
      return amplitudeOfT(tt, omegaOfT(tt));
    },
    illustrativePositions: (t: number): { readonly pos1: Vec3; readonly pos2: Vec3 } => {
      const tt = clampT(t);
      const sep = t < duration ? separationOfT(tt, omegaOfT(tt)) : 0;
      const phase = phaseOfT(tt);
      const c = sep * Math.cos(phase);
      const sn = sep * Math.sin(phase);
      const rel: Vec3 = [c * e1[0] + sn * e2[0], c * e1[1] + sn * e2[1], c * e1[2] + sn * e2[2]];
      return { pos1: scale(rel, m2 / total), pos2: scale(rel, -m1 / total) };
    },
  };
}
