// The merger system of the worker (plan T25, architecture.md section 5.6): it watches every
// pair of black holes, takes a pair over when its simulated inspiral ends (plan T24's test),
// plays plan T24's merger model, and at the model's peak replaces the two by one remnant with
// the fitted mass, spin and kick. It also answers the "skip to the last N orbits" command.
//
// The one thing to know before changing anything: while a pair is held, the two holes are
// drawn, not simulated. Between integrator steps they are put exactly on plan T24's
// illustrative trajectory about their common centre of mass (`place`). Inside a step they turn
// about that centre at the model's frequency under a plain spring-like pull (`accel`), which is
// smooth, so the integrator keeps its accuracy and a third body feels two masses that move the
// right way; the centre of mass itself is pulled by the rest of the scene as one body. Do not
// take the pull inside a step from the model's stored phase: it is only once differentiable,
// and an integrator of this order answers a force that is not smooth by cutting its step to
// nothing. The wave of a held pair never comes from this drawn motion: the wave system adds the
// model's own quadrupole (src/sim/systems/gw/link.ts). Two more things are written back after
// every step (Rev 3): the spins as they were at hand-over, and the mass the waves have carried off
// so far along the model's own energy curve (`shed`), so the mass falls smoothly to the remnant's.
import { GW_STRIDE } from '../../../contracts/gw';
import { basisFromAxis, cross, dot, norm, normalize, smoothstep, type Vec3 } from '../../../contracts/math';
import { LIGHT_RATIO, type RemnantInfo } from '../../../contracts/physics';
import { type SimCommand, type SimSystem, type SimSystemDef, type World } from '../../../contracts/sim';
import { HANDOVER_SPEED, handOverReason, mergerWaveform, quadrupole2Into, skipTo, SYM3_STRIDE, type HigherSample, type MergerSample, type MergerWaveform } from '../../../physics/merger/index';
import { standardForces } from '../../../physics/nbody/index';
import { plungeRadius } from '../../core/absorb';
import { MERGER_SYSTEM_ID } from '../../core/ids';
import { resolveHeld, waveSourcesOf, type WaveModel } from '../gw/link';
import { holdSpins } from '../spin/hold';
import { SKIP_OPTION, type MergerActive, type MergerExtra, type MergerJump, type MergerSummary } from './wire';

/** Rev 6: the name the remnant of two plainly named holes is given. */
export const REMNANT_NAME = 'Merged hole';

/**
 * Rev 6 (visitor QA): what the remnant of holes named `heavier` and `lighter` is called. When both
 * names only say what the hole is ("Larger hole", "Second hole", a remnant's own name: anything
 * ending in "hole"), `REMNANT_NAME`; a name a visitor or a catalogue gave the heavier hole is kept,
 * since the remnant is that hole grown.
 */
export function remnantName(heavier: string, lighter: string): string {
  const plain = (name: string): boolean => /\bhole$/i.test(name.trim());
  return plain(heavier) && plain(lighter) ? REMNANT_NAME : heavier;
}

/** Before the wave system (900), so that it sees the pull given to a held pair. */
export const MERGER_ORDER = 500;

/**
 * No pair farther apart than this many gravitational radii of its total mass can pass plan
 * T24's test: a bound pair's speed squared is below 2 M / r, and the test asks for at least
 * `HANDOVER_SPEED` squared, so r is below 2 / HANDOVER_SPEED^2 (24 M). Farther pairs are not
 * looked at, which keeps the test, which allocates, out of almost every step.
 */
const WATCH_RADII = 2 / (HANDOVER_SPEED * HANDOVER_SPEED) + 1;
/** Points along the model at which its power is looked at for the peak. */
const POWER_POINTS = 2048;
/**
 * Of those, how many are looked at after each step while the pair is held. The search used to
 * run whole at hand-over, beside plan T24's `mergerWaveform` in the same step, and that step's
 * advance already runs over the worker's 8 ms (measured 10 to 16 ms in plan T25 Rev 2); spread
 * out it costs a few hundredths of a millisecond a step, and whatever is left runs at the peak.
 */
const POWER_SLICE = 128;

/**
 * Below this, what the post-Newtonian and geodesic laws add to Newton's pull between a held hole
 * and another body (of the order of the pair's M / r and v^2) is left out of the pull on the
 * hole. Our choice: a part in a million.
 */
const BEYOND_NEWTON = 1e-6;

type Stage = 'pair' | 'ringdown';

/** A world of two bodies with arrays of its own, for asking the laws of motion about one pair. */
function makeDuo(world: World): World {
  const duo: World = {
    t: 0,
    count: 2,
    capacity: 2,
    pos: new Float64Array(6),
    vel: new Float64Array(6),
    mass: new Float64Array(2),
    chi: new Float64Array(6),
    radius: new Float64Array(2),
    tau: new Float64Array(2),
    meta: [],
    rng: world.rng,
    indexOf: (): number => -1,
    addBody: (): number => -1,
    removeBody: (): void => undefined,
    emit: (): void => undefined,
  };
  return duo;
}

/** Body `i` of `from` into slot `k` of `to`. */
function copyBody(from: World, i: number, to: World, k: number): void {
  for (let c = 0; c < 3; c++) {
    to.pos[3 * k + c] = from.pos[3 * i + c]!;
    to.vel[3 * k + c] = from.vel[3 * i + c]!;
    to.chi[3 * k + c] = from.chi[3 * i + c]!;
  }
  to.mass[k] = from.mass[i]!;
  to.radius[k] = from.radius[i]!;
  to.meta[k] = from.meta[i]!;
}

interface Held {
  readonly ids: readonly [string, string];
  readonly names: readonly [string, string];
  readonly masses: readonly [number, number];
  readonly t0: number;
  readonly wave: MergerWaveform;
  readonly model: WaveModel;
  readonly info: RemnantInfo;
  /** The search for the largest power, a slice at a time (`searchPower`). */
  readonly power: PowerSearch;
  readonly cause: string;
  /**
   * The two spins at hand-over (of `model.i1`, then `model.i2`), which the remnant's fit was given.
   * `place` writes them back after every step, so the spins stay frozen while the pair is drawn
   * (Rev 3: the spin system would otherwise turn them with the drawn motion).
   */
  readonly chi1: Vec3;
  readonly chi2: Vec3;
  /**
   * Mass the waves have carried off so far, of the fit's `info.radiated` (Rev 3). It leaves
   * along the model's own energy curve (`shed`), not all at the peak, so the holes' mass, and
   * the shadow drawn from it, falls smoothly from the pair's to the remnant's.
   */
  lost: number;
  /** False once the remnant's mass was edited during the ringdown: the visitor's number stands. */
  shedding: boolean;
  stage: Stage;
  /** World time at which the two were made one; the model's own peak time until then. */
  tPeak: number;
  /** The ringdown's end has been passed, and the wave system has sampled the step that passed it: the model can go. */
  expired: boolean;
}

const vecAt = (a: Float64Array, i: number): Vec3 => [a[3 * i]!, a[3 * i + 1]!, a[3 * i + 2]!];

/** Where the search for the model's largest power has got to. */
interface PowerSearch {
  k: number;
  best: number;
  /** The model's energy radiated from hand-over to each of the points, by the same power (Rev 3): `cum[k]` up to point k. */
  readonly cum: Float64Array;
}

function startPowerSearch(): PowerSearch {
  return { k: 0, best: 0, cum: new Float64Array(POWER_POINTS + 1) };
}

/**
 * The share of the model's whole energy that it has radiated by model time `tau`, 0 to 1, read
 * off the search's running sum (Rev 3). Null while the search has not yet looked at every point:
 * the share needs the total.
 */
function radiatedShare(wave: MergerWaveform, s: PowerSearch, tau: number): number | null {
  if (s.k < POWER_POINTS) return null;
  const total = s.cum[POWER_POINTS]!;
  if (!(total > 0)) return tau >= wave.duration ? 1 : 0;
  const x = (tau / wave.duration) * POWER_POINTS;
  if (!(x > 0)) return 0;
  if (x >= POWER_POINTS) return 1;
  const k = Math.floor(x);
  const e = s.cum[k]! + (x - k) * (s.cum[k + 1]! - s.cum[k]!);
  return Math.min(1, Math.max(0, e / total));
}

/**
 * Look at up to `count` more of the `POWER_POINTS` points for the largest power of the model's
 * wave, all its modes together (plan T24's `powerAt`, the same power its energy books integrate).
 * Returns the largest found so far; once every point was looked at, the answer.
 */
function searchPower(wave: MergerWaveform, s: PowerSearch, count: number): number {
  const step = wave.duration / POWER_POINTS;
  const stop = Math.min(POWER_POINTS, s.k + count);
  for (; s.k < stop; s.k++) {
    const k = s.k;
    // Rev 5: plan T24's `powerAt` (its Rev 4), the power in every mode the model carries, (2,2)
    // by the same (8/5) Omega^2 A^2 + (2/5) (dA/dt)^2 and the higher modes beside it, so that the
    // peak luminosity and the mass shed along the energy curve include the harmonics of an
    // unequal pair, as the fit's radiated energy does.
    const p = wave.powerAt(k * step);
    if (p > s.best) s.best = p;
    s.cum[k + 1] = s.cum[k]! + (Number.isFinite(p) ? p : 0) * step;
  }
  return Number.isFinite(s.best) ? s.best : 0;
}

export interface MergerSystem extends SimSystem {
  /** How many pairs the model holds as two bodies now. */
  readonly held: number;
  /** The model of the merger taken over most recently in this scene and the world time it started at, or null. For tests and diagnostics. */
  readonly latest: { readonly t0: number; readonly wave: MergerWaveform } | null;
}

export function createMergerSystem(world: World): MergerSystem {
  const sources = waveSourcesOf(world);
  // A new scene: nothing the last one was playing leads here.
  sources.models.length = 0;
  const active: Held[] = [];
  // The three laws alone, to ask what the pair's acceleration was at the moment of hand-over.
  const laws = standardForces();
  const acc = new Float64Array(3 * world.capacity);
  const pull = new Float64Array(3);
  const rel = new Float64Array(3);
  const relA = new Float64Array(3);
  const relB = new Float64Array(3);
  const scratch: MergerSample = { q2: [0, 0, 0, 0, 0, 0], sep: 0, phase: 0 };
  const scratchHigher: HigherSample = { i3: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], j2: [0, 0, 0, 0, 0, 0] };

  let radiatedMass = 0;
  const radiatedMomentum: [number, number, number] = [0, 0, 0];
  let last: MergerSummary | null = null;
  let jump: MergerJump | null = null;
  let latest: { readonly t0: number; readonly wave: MergerWaveform } | null = null;

  // What one body does to one held hole under the three laws, asked of the laws themselves on a
  // world of just those two. One such world and one set of laws for each hole of a pair, so
  // that what the laws remember about a hole's spin frame stays true from call to call.
  const duos = [makeDuo(world), makeDuo(world)] as const;
  const duoLaws = [standardForces(), standardForces()] as const;
  const duoAcc = new Float64Array(6);

  /**
   * The acceleration of body `i` (a held hole, side 0 or 1 of its pair) caused by body `j`
   * alone, added to `pull` with weight `share`. Far and slow bodies get Newton's law written
   * out; the rest are put to the three laws, so that what `j` feels from the hole and what the
   * hole feels from `j` are the two halves of one interaction and their momentum balances.
   */
  function pullOf(side: 0 | 1, i: number, j: number, share: number): void {
    const pos = world.pos;
    const vel = world.vel;
    const dx = pos[3 * j]! - pos[3 * i]!;
    const dy = pos[3 * j + 1]! - pos[3 * i + 1]!;
    const dz = pos[3 * j + 2]! - pos[3 * i + 2]!;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (!(d2 > 0)) return;
    const d = Math.sqrt(d2);
    const ux = vel[3 * j]! - vel[3 * i]!;
    const uy = vel[3 * j + 1]! - vel[3 * i + 1]!;
    const uz = vel[3 * j + 2]! - vel[3 * i + 2]!;
    const mj = world.mass[j]!;
    // The size of everything beyond Newton, relative to it: the pair's compactness and speed squared.
    if ((world.mass[i]! + mj) / d + ux * ux + uy * uy + uz * uz < BEYOND_NEWTON) {
      const w = (share * mj) / (d2 * d);
      if (!Number.isFinite(w)) return;
      pull[0]! += w * dx;
      pull[1]! += w * dy;
      pull[2]! += w * dz;
      return;
    }
    const duo = duos[side];
    copyBody(world, i, duo, 0);
    copyBody(world, j, duo, 1);
    duo.t = world.t;
    duoAcc.fill(0);
    const laws2 = duoLaws[side];
    for (let f = 0; f < laws2.length; f++) laws2[f]!.accel(duo, duoAcc);
    if (!Number.isFinite(duoAcc[0]! + duoAcc[1]! + duoAcc[2]!)) return;
    pull[0]! += share * duoAcc[0]!;
    pull[1]! += share * duoAcc[1]!;
    pull[2]! += share * duoAcc[2]!;
  }

  /** Hole 1 relative to hole 2 on the model's illustrative trajectory at model time `tau`. */
  function relativeAt(h: Held, tau: number, out: Float64Array): void {
    const s = h.wave.sample(tau > 0 ? tau : 0, scratch);
    const e1 = h.wave.basis[0];
    const e2 = h.wave.basis[1];
    const c = s.sep * Math.cos(s.phase);
    const sn = s.sep * Math.sin(s.phase);
    out[0] = c * e1[0] + sn * e2[0];
    out[1] = c * e1[1] + sn * e2[1];
    out[2] = c * e1[2] + sn * e2[2];
  }

  /** Put the two holes on the illustrative trajectory about the centre of mass they have now, keeping its position and velocity. */
  function place(h: Held, tau: number): void {
    const a = h.model.i1;
    const b = h.model.i2;
    const ma = world.mass[a]!;
    const mb = world.mass[b]!;
    const m = ma + mb;
    if (!(m > 0)) return;
    const omega = h.wave.omegaAt(tau);
    // The velocity is the trajectory's own slope, by a difference small beside an orbit.
    const delta = omega > 0 ? 1e-4 / omega : 1e-4 * m;
    const tA = tau - delta > 0 ? tau - delta : 0;
    const tB = tau + delta;
    relativeAt(h, tau, rel);
    relativeAt(h, tA, relA);
    relativeAt(h, tB, relB);
    const fa = mb / m;
    const fb = -ma / m;
    for (let c = 0; c < 3; c++) {
      const x = (ma * world.pos[3 * a + c]! + mb * world.pos[3 * b + c]!) / m;
      const v = (ma * world.vel[3 * a + c]! + mb * world.vel[3 * b + c]!) / m;
      const u = (relB[c]! - relA[c]!) / (tB - tA);
      world.pos[3 * a + c] = x + fa * rel[c]!;
      world.pos[3 * b + c] = x + fb * rel[c]!;
      world.vel[3 * a + c] = v + fa * u;
      world.vel[3 * b + c] = v + fb * u;
      // The spins stay as they were at hand-over (Rev 3, Rev 4). The spin system gives a held hole
      // no spin rate (registered below with `holdSpins`), so inside every force evaluation of the
      // step its spin is already this value; before Rev 4 it went on turning them from the drawn
      // motion, which is not an orbit the precession equations know, and a force read spins as
      // large as 1e298 inside a step although this write restored them after it. The write is
      // kept as a backstop: it changes nothing when the spin system holds them.
      world.chi[3 * a + c] = h.chi1[c]!;
      world.chi[3 * b + c] = h.chi2[c]!;
    }
  }

  // The spin system (plan T07 Rev 7) leaves the spins of a held pair alone inside every step (Rev 4).
  holdSpins(world, MERGER_SYSTEM_ID, (w, index) => {
    if (active.length === 0 || index >= w.count) return false;
    const m = w.meta[index];
    return m !== undefined && m.kind === 'blackhole' && isHeld(m.id);
  });

  function forget(h: Held): void {
    const k = active.indexOf(h);
    if (k >= 0) active.splice(k, 1);
    const m = sources.models.indexOf(h.model);
    if (m >= 0) sources.models.splice(m, 1);
  }

  function isHeld(id: string): boolean {
    for (let k = 0; k < active.length; k++) {
      const h = active[k]!;
      if (h.stage === 'pair' && (h.ids[0] === id || h.ids[1] === id)) return true;
    }
    return false;
  }

  /** The model takes over holes `s` (the heavier) and `b`. */
  function handOver(s: number, b: number, pos: Vec3, vel: Vec3, cause: string): void {
    const n = world.count;
    const m1 = world.mass[s]!;
    const m2 = world.mass[b]!;
    const total = m1 + m2;
    const mu = (m1 * m2) / total;
    // What the three laws were doing to the pair at this moment: the model starts from the wave
    // the simulated orbit was making, and that needs the true acceleration, which this close is
    // far from Newton's.
    acc.fill(0, 0, 3 * n);
    for (let f = 0; f < laws.length; f++) laws[f]!.accel(world, acc);
    const a: Vec3 = [acc[3 * s]! - acc[3 * b]!, acc[3 * s + 1]! - acc[3 * b + 1]!, acc[3 * s + 2]! - acc[3 * b + 2]!];
    const usable = Number.isFinite(a[0] + a[1] + a[2]);
    const r2 = dot(pos, pos);
    const r = Math.sqrt(r2);
    const turn = norm(cross(pos, vel));
    // The pair's own quadrupole second derivative about its centre of mass: that of one point of
    // the reduced mass at the relative position (plan T24's `quadrupole2Into`).
    const q2 = quadrupole2Into([0, 0, 0, 0, 0, 0], 1, [mu], pos, vel, a);
    const chi1 = vecAt(world.chi, s);
    const chi2 = vecAt(world.chi, b);
    const state = { m1, m2, chi1, chi2, pos, vel, ...(usable ? { acc: a, q2 } : {}) };
    // No rate of the frequency is passed: the rate at one instant swings with the least
    // eccentricity (plan T24 measured 0.5 to 2 times Peters' within one run), and the model's
    // own default, Peters' rate at the hand-over frequency, is what its tests were measured with.
    let wave = mergerWaveform(state);
    // Two holes that are falling together more than they are orbiting (turning at less than
    // half of Kepler's rate for their separation) have no inspiral for the model's chirp to
    // carry on from: left to itself the chirp would start from almost no rotation and hold the
    // pair apart for ages. Our choice: the chirp is given the time the fall itself would take,
    // the separation over the closing speed, or at most a free fall from rest,
    // (pi / (2 sqrt 2)) sqrt(r^3 / M) (half the period of a Kepler ellipse of major axis r).
    // The model's frequency is Omega0 (1 - t / tc)^(-3/8) with tc = (3/8) Omega0 / OmegaDot0.
    const plunging = !(turn / r2 >= 0.5 * Math.sqrt(total / (r2 * r)));
    if (plunging && r > 0) {
      const closing = -dot(pos, vel) / r;
      const fall = (Math.PI / (2 * Math.SQRT2)) * Math.sqrt((r2 * r) / total);
      const limit = closing > 0 ? Math.min(r / closing, fall) : fall;
      if (wave.attachTime > limit && limit > 0) wave = mergerWaveform({ ...state, omegaDot: (0.375 * wave.omega0) / limit });
    }
    const rem = wave.remnant;
    // The fits are for pairs that spiralled together; a plunge is flagged whether or not it was bound.
    const info: RemnantInfo = { mass: rem.mass, chi: rem.chi, kick: rem.kick, radiated: rem.radiated, outsideCalibration: rem.outsideCalibration || plunging, modelled: true };
    const t0 = world.t;
    const ids = [world.meta[s]!.id, world.meta[b]!.id] as const;
    /** One orbit at the hand-over frequency: the fade-in of the higher modes (Rev 5). */
    const higherFade = wave.omega0 > 0 ? (2 * Math.PI) / wave.omega0 : 0;
    const model: WaveModel = {
      t0,
      tEnd: t0 + wave.duration,
      ids,
      held: true,
      i1: s,
      i2: b,
      addQ2(t: number, out: Float64Array | number[]): void {
        const sample = wave.sample(t - t0, scratch);
        for (let c = 0; c < GW_STRIDE; c++) out[c]! += sample.q2[c]!;
      },
      omegaAt: (t: number): number => wave.omegaAt(t - t0),
      // Rev 5 (CCR-11): the (3,3) and (2,1) modes, for a model that carries them. The simulated
      // inspiral before hand-over records none (the wave system sums the quadrupole of point
      // masses only), so they are faded in over the first orbit after hand-over (our choice): a
      // harmonic switched on at once would click in the sound.
      ...(wave.modes.length > 0
        ? {
            addHigher(t: number, i3: Float64Array | number[], j2: Float64Array | number[]): void {
              const tau = t - t0;
              const h = wave.sampleHigher(tau, scratchHigher);
              const w = smoothstep(0, higherFade, tau);
              for (let c = 0; c < SYM3_STRIDE; c++) i3[c]! += w * h.i3[c]!;
              for (let c = 0; c < GW_STRIDE; c++) j2[c]! += w * h.j2[c]!;
            },
          }
        : {}),
    };
    const h: Held = {
      ids,
      names: [world.meta[s]!.name, world.meta[b]!.name],
      masses: [m1, m2],
      t0,
      wave,
      model,
      info,
      power: startPowerSearch(),
      cause,
      chi1,
      chi2,
      lost: 0,
      shedding: true,
      stage: 'pair',
      tPeak: t0 + wave.peakTime,
      expired: false,
    };
    active.push(h);
    sources.models.push(model);
    latest = { t0, wave };
    world.emit({ type: 'merger-start', t: t0, ids, predicted: info });
    if (!wave.energy.matched) {
      world.emit({ type: 'notice', t: t0, reason: `The wave of the merger of ${h.names[0]} and ${h.names[1]} could not be made to carry exactly the energy that the fit for their remnant says is radiated, so its loudness is approximate. The remnant's mass, spin and kick are the fits' all the same.` });
    }
    place(h, 0);
  }

  /** Take `d` of mass off body `i`, booking it and the momentum it carries at the body's velocity. */
  function lose(i: number, d: number): void {
    world.mass[i] = world.mass[i]! - d;
    radiatedMass += d;
    for (let c = 0; c < 3; c++) radiatedMomentum[c]! += d * world.vel[3 * i + c]!;
  }

  /**
   * Let the waves carry off the part of the fit's radiated mass that the model has radiated by
   * model time `tau` (Rev 3), from both held holes in proportion to their masses before the peak,
   * from the remnant after it. `final` takes the rest, so the remnant ends at the fit's mass
   * exactly (plus any gas it was fed). Mass leaves at the velocity of the hole it leaves, so the
   * worker's momentum plus the books' is unchanged. Mass only ever leaves: the share is monotone.
   */
  function shed(h: Held, tau: number, final: boolean): void {
    if (!h.shedding) return;
    const radiated = h.info.radiated;
    let share = final ? 1 : radiatedShare(h.wave, h.power, tau);
    // The search for the peak power runs ahead of the hold a slice at a time, and the share needs
    // all of it. Before it is done nothing leaves, unless the hold has already got past what the
    // search has looked at (a short plunge): then it is finished now.
    if (share === null) {
      if (tau <= (h.power.k / POWER_POINTS) * h.wave.duration) return;
      searchPower(h.wave, h.power, POWER_POINTS);
      share = radiatedShare(h.wave, h.power, tau) ?? 0;
    }
    const want = radiated * share;
    const d = want - h.lost;
    if (!(d > 0)) return;
    h.lost = want;
    if (h.stage === 'pair') {
      const a = h.model.i1;
      const b = h.model.i2;
      const m = world.mass[a]! + world.mass[b]!;
      if (!(m > 0)) return;
      const da = (d * world.mass[a]!) / m;
      lose(a, da);
      lose(b, d - da);
      return;
    }
    const i = world.indexOf(h.ids[0]);
    if (i < 0) return;
    lose(i, d);
    // Rounding in the sum of the small losses must not leave the remnant a hair off the fit's mass.
    if (final && Math.abs(world.mass[i]! - h.wave.remnant.mass) < 1e-12 * (h.masses[0] + h.masses[1])) {
      radiatedMass += world.mass[i]! - h.wave.remnant.mass;
      world.mass[i] = h.wave.remnant.mass;
    }
  }

  /** The model's peak: the heavier hole becomes the remnant and the lighter one is removed. */
  function peak(h: Held): void {
    // What the waves have carried off up to the peak leaves first (about 80 percent of it for an
    // equal pair); the remnant starts with the pair's mass as it then is, and the rest leaves
    // over the ringdown (Rev 3: before, all of it left here at once, and the shadow jumped).
    searchPower(h.wave, h.power, POWER_POINTS);
    shed(h, h.wave.peakTime, false);
    const a = h.model.i1;
    const b = h.model.i2;
    const ma = world.mass[a]!;
    const mb = world.mass[b]!;
    const m = ma + mb;
    const rem = h.wave.remnant;
    for (let c = 0; c < 3; c++) {
      const x = (ma * world.pos[3 * a + c]! + mb * world.pos[3 * b + c]!) / m;
      const v = (ma * world.vel[3 * a + c]! + mb * world.vel[3 * b + c]!) / m;
      const out = v + rem.kick[c]!;
      // The books: what the pair's momentum was, less what the remnant carries.
      radiatedMomentum[c]! += m * (v - out);
      world.pos[3 * a + c] = x;
      world.vel[3 * a + c] = out;
      world.chi[3 * a + c] = rem.chi[c]!;
    }
    world.mass[a] = m;
    // The remnant keeps a disk if either hole had one, the heavier hole's first. Rev 6 (visitor
    // QA): and it is named for what it is now when the two had plain names ("Larger hole" was
    // still the label of the merged hole).
    const metaA = world.meta[a]!;
    const metaB = world.meta[b]!;
    const name = remnantName(metaA.name, metaB.name);
    if ((metaA.disk === null && metaB.disk !== null) || name !== metaA.name) world.meta[a] = { ...metaA, disk: metaA.disk ?? metaB.disk, name };
    world.removeBody(b);
    h.model.held = false;
    h.stage = 'ringdown';
    h.tPeak = world.t;
    world.emit({ type: 'merger-peak', t: world.t, ids: h.ids });
    world.emit({ type: 'remnant', t: world.t, id: h.ids[0], from: h.ids, info: h.info });
    last = {
      ids: h.ids,
      remnantId: h.ids[0],
      masses: h.masses,
      remnant: h.info,
      spin: rem.spin,
      kickSpeed: rem.kickSpeed,
      peakLuminosity: searchPower(h.wave, h.power, POWER_POINTS),
      ringdownOmega: h.wave.ringdown.omega,
      ringdownTau: h.wave.ringdown.tau,
      tHandOver: h.t0,
      tPeak: world.t,
      cause: h.cause,
      energyMatched: h.wave.energy.matched,
      rateMatched: h.wave.rateMatched,
      rings: [
        { l: 2, m: 2, omega: h.wave.ringdown.omega, tau: h.wave.ringdown.tau, ratio: 1 },
        ...h.wave.modes.map((mode) => ({ l: mode.l, m: mode.m, omega: mode.ringdown.omega, tau: mode.ringdown.tau, ratio: mode.ringdownRatio })),
      ],
      higherShare: h.wave.energy.model > 0 ? h.wave.energy.higher / h.wave.energy.model : 0,
    };
  }

  /** Look for pairs of holes whose simulated orbit has ended. */
  function watch(): void {
    const n = world.count;
    const meta = world.meta;
    const mass = world.mass;
    const pos = world.pos;
    for (let i = 0; i < n; i++) {
      if (meta[i]!.kind !== 'blackhole' || !(mass[i]! > 0) || isHeld(meta[i]!.id)) continue;
      for (let j = i + 1; j < n; j++) {
        if (meta[j]!.kind !== 'blackhole' || !(mass[j]! > 0)) continue;
        const dx = pos[3 * i]! - pos[3 * j]!;
        const dy = pos[3 * i + 1]! - pos[3 * j + 1]!;
        const dz = pos[3 * i + 2]! - pos[3 * j + 2]!;
        const d2 = dx * dx + dy * dy + dz * dz;
        const far = WATCH_RADII * (mass[i]! + mass[j]!);
        if (!(d2 < far * far) || isHeld(meta[j]!.id)) continue;
        const s = mass[i]! >= mass[j]! ? i : j;
        const b = s === i ? j : i;
        // A hole light enough to move on the other's geodesics is captured at the horizon by the core's own rule.
        if (mass[b]! < LIGHT_RATIO * mass[s]!) continue;
        const p: Vec3 = s === i ? [dx, dy, dz] : [-dx, -dy, -dz];
        const v: Vec3 = [world.vel[3 * s]! - world.vel[3 * b]!, world.vel[3 * s + 1]! - world.vel[3 * b + 1]!, world.vel[3 * s + 2]! - world.vel[3 * b + 2]!];
        let cause: string | null = handOverReason({ m1: mass[s]!, m2: mass[b]!, chi1: vecAt(world.chi, s), chi2: vecAt(world.chi, b), pos: p, vel: v });
        // Plan T24's test leaves a pair that is not bound alone until its horizons touch. The
        // laws of motion stop being right well before that, so such a pair is taken where the
        // core would have combined it: inside the last orbit a passing body can have.
        if (cause === null && d2 < plungeRadius(world, s, b) ** 2) cause = 'plunge';
        if (cause === null) continue;
        handOver(s, b, p, v, cause);
        break;
      }
    }
  }

  /** The closest pair of holes in orbit round each other that the model does not hold: [heavier, lighter], or null. */
  function closestPair(): [number, number] | null {
    const n = world.count;
    let best: [number, number] | null = null;
    let bestRadii = Infinity;
    for (let i = 0; i < n; i++) {
      if (world.meta[i]!.kind !== 'blackhole' || isHeld(world.meta[i]!.id)) continue;
      for (let j = i + 1; j < n; j++) {
        if (world.meta[j]!.kind !== 'blackhole' || isHeld(world.meta[j]!.id)) continue;
        const m = world.mass[i]! + world.mass[j]!;
        const p: Vec3 = [world.pos[3 * i]! - world.pos[3 * j]!, world.pos[3 * i + 1]! - world.pos[3 * j + 1]!, world.pos[3 * i + 2]! - world.pos[3 * j + 2]!];
        const v: Vec3 = [world.vel[3 * i]! - world.vel[3 * j]!, world.vel[3 * i + 1]! - world.vel[3 * j + 1]!, world.vel[3 * i + 2]! - world.vel[3 * j + 2]!];
        const r = norm(p);
        if (!(m > 0) || !(r > 0) || !(dot(v, v) < (2 * m) / r)) continue;
        if (r / m < bestRadii) {
          bestRadii = r / m;
          best = world.mass[i]! >= world.mass[j]! ? [i, j] : [j, i];
        }
      }
    }
    return best;
  }

  /** "Skip to the last N orbits": put a pair where the simulation needs N more orbits to bring it to hand-over. */
  function skip(value: unknown): void {
    const refuse = (reason: string): void => world.emit({ type: 'refused', t: world.t, reason });
    const asObject = typeof value === 'object' && value !== null ? (value as { orbits?: unknown; pair?: unknown }) : null;
    const orbits = asObject ? asObject.orbits : value;
    if (typeof orbits !== 'number' || !Number.isFinite(orbits) || orbits < 0) return refuse('The number of orbits to skip to must be zero or more.');
    let pair: [number, number] | null;
    if (asObject && asObject.pair !== undefined) {
      const given = asObject.pair;
      const i = Array.isArray(given) && typeof given[0] === 'string' ? world.indexOf(given[0]) : -1;
      const j = Array.isArray(given) && typeof given[1] === 'string' ? world.indexOf(given[1]) : -1;
      if (i < 0 || j < 0 || i === j || world.meta[i]!.kind !== 'blackhole' || world.meta[j]!.kind !== 'blackhole') return refuse('Skipping ahead needs two black holes of this scene.');
      if (isHeld(world.meta[i]!.id) || isHeld(world.meta[j]!.id)) return refuse('Those two holes are already merging.');
      pair = world.mass[i]! >= world.mass[j]! ? [i, j] : [j, i];
    } else {
      pair = closestPair();
      if (!pair) return refuse('There is no pair of black holes in orbit round each other to move.');
    }
    const [s, b] = pair;
    const m1 = world.mass[s]!;
    const m2 = world.mass[b]!;
    const m = m1 + m2;
    const p: Vec3 = [world.pos[3 * s]! - world.pos[3 * b]!, world.pos[3 * s + 1]! - world.pos[3 * b + 1]!, world.pos[3 * s + 2]! - world.pos[3 * b + 2]!];
    const v: Vec3 = [world.vel[3 * s]! - world.vel[3 * b]!, world.vel[3 * s + 1]! - world.vel[3 * b + 1]!, world.vel[3 * s + 2]! - world.vel[3 * b + 2]!];
    // The orbit keeps its plane and the pair its direction in it; only the distance and the speed change.
    const axis = normalize(cross(p, v), [0, 0, 1]);
    const [ex, ey] = basisFromAxis(axis);
    const state = skipTo({ m1, m2, chi1: vecAt(world.chi, s), chi2: vecAt(world.chi, b), axis, phase: Math.atan2(dot(p, ey), dot(p, ex)) }, orbits);
    if (!(m > 0) || !(state.separation > 0) || !Number.isFinite(state.separation)) return refuse('That pair could not be moved.');
    const fs = m2 / m;
    const fb = -m1 / m;
    for (let c = 0; c < 3; c++) {
      const x = (m1 * world.pos[3 * s + c]! + m2 * world.pos[3 * b + c]!) / m;
      const u = (m1 * world.vel[3 * s + c]! + m2 * world.vel[3 * b + c]!) / m;
      world.pos[3 * s + c] = x + fs * state.pos[c]!;
      world.pos[3 * b + c] = x + fb * state.pos[c]!;
      world.vel[3 * s + c] = u + fs * state.vel[c]!;
      world.vel[3 * b + c] = u + fb * state.vel[c]!;
    }
    const ids = [world.meta[s]!.id, world.meta[b]!.id] as const;
    jump = { t: world.t, ids, orbits: state.orbits, timeToHandOver: state.timeToHandOver, separation: state.separation, exact: state.exact };
    const count = state.orbits >= 10 ? Math.round(state.orbits).toString() : state.orbits.toFixed(1);
    const how = state.exact ? '' : ' The place is an estimate from the lowest-order formula for the decay of an orbit, so the count is rough.';
    world.emit({ type: 'notice', t: world.t, reason: `Skipped ahead: ${world.meta[s]!.name} and ${world.meta[b]!.name} were moved to about ${count} orbits before the model of their merger takes over. Everything else is where it was.${how}` });
  }

  const system: MergerSystem = {
    get held() {
      let n = 0;
      for (const h of active) if (h.stage === 'pair') n++;
      return n;
    },
    get latest() { return latest; },

    accel(_world: World, out: Float64Array): void {
      const n = world.count;
      const mass = world.mass;
      const pos = world.pos;
      for (let k = 0; k < active.length; k++) {
        const h = active[k]!;
        if (h.stage !== 'pair' || !resolveHeld(world, h.model)) continue;
        const a = h.model.i1;
        const b = h.model.i2;
        const ma = mass[a]!;
        const mb = mass[b]!;
        const m = ma + mb;
        if (!(m > 0)) continue;
        // The rest of the scene pulls the pair as one body: its pull on each hole, shared by mass.
        pull[0] = pull[1] = pull[2] = 0;
        const meta = world.meta;
        for (let j = 0; j < n; j++) {
          // A probe has no active gravitational mass: it pulls on nothing, whatever mass it was given.
          if (j === a || j === b || !(mass[j]! > 0) || meta[j]!.kind === 'probe') continue;
          pullOf(0, a, j, ma / m);
          pullOf(1, b, j, mb / m);
        }
        const cx = pull[0]!;
        const cy = pull[1]!;
        const cz = pull[2]!;
        // About that centre the two turn at the model's frequency: a pull of -Omega^2 times the
        // separation keeps a circle turning at Omega, and is as smooth as the frequency.
        const omega = h.wave.omegaAt(world.t - h.t0);
        const k2 = omega * omega;
        const rx = pos[3 * a]! - pos[3 * b]!;
        const ry = pos[3 * a + 1]! - pos[3 * b + 1]!;
        const rz = pos[3 * a + 2]! - pos[3 * b + 2]!;
        const fa = (-k2 * mb) / m;
        const fb = (k2 * ma) / m;
        out[3 * a] = cx + fa * rx;
        out[3 * a + 1] = cy + fa * ry;
        out[3 * a + 2] = cz + fa * rz;
        out[3 * b] = cx + fb * rx;
        out[3 * b + 1] = cy + fb * ry;
        out[3 * b + 2] = cz + fb * rz;
      }
    },

    afterStep(): void {
      const t = world.t;
      for (let k = active.length - 1; k >= 0; k--) {
        const h = active[k]!;
        if (h.stage === 'pair') {
          // One of the two is gone without a command saying so: nothing is left to play.
          if (!resolveHeld(world, h.model)) forget(h);
          else if (t - h.t0 >= h.wave.peakTime) peak(h);
          else {
            place(h, t - h.t0);
            searchPower(h.wave, h.power, POWER_SLICE);
            shed(h, t - h.t0, false);
          }
        } else if (h.expired) {
          forget(h);
        } else if (!(t < h.model.tEnd)) {
          // Not dropped yet: the wave system (order 900) samples the step just taken after this
          // hook, and that step may reach back into the ringdown. A long step across the end
          // would otherwise erase the ringdown from the history. It goes after the next step.
          shed(h, t - h.t0, true);
          h.expired = true;
        } else {
          shed(h, t - h.t0, false);
        }
      }
      watch();
    },

    claims(_world: World, index: number): boolean {
      if (active.length === 0) return false;
      const m = world.meta[index];
      return m !== undefined && m.kind === 'blackhole' && isHeld(m.id);
    },

    onCommand(cmd: SimCommand): void {
      if (cmd.type === 'setOption') {
        if (cmd.key === SKIP_OPTION) skip(cmd.value);
        return;
      }
      if (cmd.type !== 'editBody' && cmd.type !== 'removeBody') return;
      for (let k = active.length - 1; k >= 0; k--) {
        const h = active[k]!;
        if (h.stage === 'pair' && (cmd.id === h.ids[0] || cmd.id === h.ids[1])) {
          // A name, a colour or a disk can change under the model; a mass, a spin or a place cannot.
          const p = cmd.type === 'editBody' ? cmd.patch : null;
          if (p !== null && p.mass === undefined && p.pos === undefined && p.vel === undefined && p.chi === undefined) continue;
          forget(h);
          world.emit({ type: 'notice', t: world.t, reason: `The merger of ${h.names[0]} and ${h.names[1]} was interrupted because one of them was changed while it was being played. What is left of the pair is back under the ordinary laws of motion.` });
        } else if (h.stage === 'ringdown' && cmd.type === 'removeBody' && cmd.id === h.ids[0]) {
          forget(h);
        } else if (h.stage === 'ringdown' && cmd.type === 'editBody' && cmd.id === h.ids[0] && cmd.patch.mass !== undefined) {
          // The visitor set the remnant's mass: what the waves had still to carry off does not leave it.
          h.shedding = false;
        }
      }
    },

    snapshot(_world: World, extras: Record<string, unknown>): void {
      const list: MergerActive[] = [];
      for (const h of active) {
        if (h.expired) continue;
        const tau = world.t - h.t0;
        let pos1: Vec3 = [0, 0, 0];
        let pos2: Vec3 = [0, 0, 0];
        if (h.stage === 'pair' && resolveHeld(world, h.model)) {
          pos1 = vecAt(world.pos, h.model.i1);
          pos2 = vecAt(world.pos, h.model.i2);
        } else {
          const i = world.indexOf(h.ids[0]);
          if (i >= 0) pos1 = pos2 = vecAt(world.pos, i);
        }
        list.push({
          ids: h.ids,
          stage: h.stage,
          tHandOver: h.t0,
          tPeak: h.tPeak,
          tEnd: h.model.tEnd,
          pos1,
          pos2,
          blend: h.stage === 'pair' ? smoothstep(h.wave.attachTime, h.wave.peakTime, tau) : 1,
          remnant: h.info,
          energyMatched: h.wave.energy.matched,
          // Rev 5: the higher modes, for readers that will play or draw them (plan T24 Rev 4).
          modes: h.wave.modesAt(tau),
          ...h.wave.sampleHigher(tau),
        });
      }
      const extra: MergerExtra = { active: list, last, books: { radiatedMass, radiatedMomentum: [radiatedMomentum[0], radiatedMomentum[1], radiatedMomentum[2]] }, jump };
      jump = null;
      extras[MERGER_SYSTEM_ID] = extra;
    },
  };
  return system;
}

/** The merger system as the registry lists it. Its id is the one the core looks for before it combines two holes by its own plain rule. */
export const mergerSystemDef: SimSystemDef = {
  id: MERGER_SYSTEM_ID,
  order: MERGER_ORDER,
  create: (world) => createMergerSystem(world),
};
