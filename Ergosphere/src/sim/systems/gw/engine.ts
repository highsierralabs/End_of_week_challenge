// The wave system of the worker (plan T25, architecture.md section 5.6): it records how the
// mass quadrupole of everything in the scene is changing, as the wave history that the rippling
// grid, the slice, the strain panel and the sound all read. Any scene has one, merger or not.
//
// The one thing to know before changing anything: the history is not made from the bodies'
// positions at the ends of steps. An integrator step is a large part of an orbit, far too
// coarse to draw a wave from, and differentiating positions twice would be noise. Instead the
// `accel` hook, which the core calls inside every force evaluation after every force has been
// added, computes the quadrupole's second derivative exactly from the positions, velocities and
// accelerations of that substep (plan T24's `quadrupole2Into` formula). The last evaluation at
// each substep of an accepted step is a true sample, so a step leaves eight of them, unevenly
// spaced; `afterStep` puts the one polynomial through them and reads it off on the history's
// even grid. For that to hold, this system's `order` must stay above every system that adds a
// force. The wave of a merger being played is not in the bodies' motion at all: the merger
// system's model supplies it (link.ts), and it is added on the grid directly.
//
// Probes have no active gravitational mass (they pull on nothing), so every sum here reads the
// masses through `sourceMasses`, which gives a probe zero whatever mass its scene gave it.
import { GW_STRIDE, GW_STRIDE3 } from '../../../contracts/gw';
import { type Vec3 } from '../../../contracts/math';
import { type SimSystem, type SimSystemDef, type World } from '../../../contracts/sim';
import { quadrupole2Into, radiatedPower } from '../../../physics/merger/quadrupole';
import { resolveHeld, waveSourcesOf, type WaveSources } from './link';
import { createWaveRing, type WaveRing } from './ring';
import { GW_SYSTEM_ID, type GwExtra } from './wire';

/** Samples the history holds. One row of a texture on every device (plan T26 uploads it as one). */
export const GW_CAPACITY = 4096;
/**
 * Samples per period of the fastest orbit that matters when a grid is chosen. The grid is
 * re-chosen when this drifts by more than a factor of two, so the history never has fewer than
 * 32 per orbit, which is 16 per wave cycle: the straight-line interpolation of `sampleQ2` is
 * then good to two percent, and to half a percent at the chosen 64.
 */
export const GW_SAMPLES_PER_ORBIT = 64;
/** A pair counts towards "the fastest orbit that matters" if it radiates at least this fraction of the strongest pair's power. */
export const GW_POWER_FLOOR = 1e-4;
/** After every system that adds forces (the merger system is 500). */
export const GW_ORDER = 900;

/**
 * Rev 5 (CCR-11): numbers per sample of the second ring, the merger models' higher multipoles: the
 * octupole's third derivative (`GW_STRIDE3`) then the current quadrupole's second (`GW_STRIDE`).
 */
const HIGHER_STRIDE = GW_STRIDE3 + GW_STRIDE;

/** Substep samples kept for one step: the integrator makes eight, and room is left for a scheme with more. */
const NODE_MAX = 16;

const EMPTY = new Float32Array(0);

export interface WaveSystem extends SimSystem {
  /** The history as it stands, for tests and for a host that runs the core on the main thread. */
  readonly ring: WaveRing;
  /** Power and dominant wave frequency at the last sample (see wire.ts). */
  readonly power: number;
  readonly waveOmega: number;
}

export function createWaveSystem(world: World, capacity = GW_CAPACITY): WaveSystem {
  const ring = createWaveRing(capacity);
  const sources: WaveSources = waveSourcesOf(world);
  // Rev 5 (CCR-11): the higher multipoles of merger models that carry them, on the same grid. Every
  // call on `ring` that moves the grid is made on this one too (`startRings`, `jumpRings`,
  // `regridRings`), so the two always hold the same samples at the same times.
  const higher = createWaveRing(capacity, HIGHER_STRIDE);
  const higherSample = new Float64Array(HIGHER_STRIDE);
  const higherI3 = higherSample.subarray(0, GW_STRIDE3);
  const higherJ2 = higherSample.subarray(GW_STRIDE3);
  /** The time of the last sample with any higher multipole in it; the payload carries them while the history still reaches back to it. */
  let higherUntil = -Infinity;
  function startRings(t: number, dt: number): void {
    ring.start(t, dt);
    higher.start(t, dt);
    higherUntil = -Infinity;
  }
  function jumpRings(samples: number): void {
    ring.jump(samples);
    higher.jump(samples);
  }
  function regridRings(dt: number): void {
    ring.regrid(dt);
    higher.regrid(dt);
  }

  // The samples of the step being taken: time, and six numbers each.
  const nodeT = new Float64Array(NODE_MAX);
  const nodeQ = new Float64Array(NODE_MAX * GW_STRIDE);
  const nodeW = new Float64Array(NODE_MAX);
  /** Each sample's six numbers as an array of its own over the same memory. */
  const nodeViews = Array.from({ length: NODE_MAX }, (_, k) => nodeQ.subarray(k * GW_STRIDE, (k + 1) * GW_STRIDE));
  let nodeCount = 0;
  // The barycentre as the vectors `quadrupole2Into` takes, and three points for a held pair:
  // its two holes with their masses negated, and their sum at their centre of mass.
  const origin: [number, number, number] = [0, 0, 0];
  const originVel: [number, number, number] = [0, 0, 0];
  const swapMass = new Float64Array(3);
  const swapPos = new Float64Array(9);
  const swapVel = new Float64Array(9);
  const swapAcc = new Float64Array(9);
  const swap = new Float64Array(GW_STRIDE);

  // The newest sample pushed, in full precision, and the one before it.
  const sample = new Float64Array(GW_STRIDE);
  const previous = new Float64Array(GW_STRIDE);
  const rate = new Float64Array(GW_STRIDE);
  /** How many samples in a row `previous` and `sample` have been neighbours on the present grid. */
  let run = 0;
  let power = 0;
  let waveOmega = 0;
  /** The last time the present grid was no finer than the motion needed. */
  let needed = -Infinity;

  // The payload last sent, and what the ring had held then.
  let sent: GwExtra | null = null;
  let sentEpoch = -1;
  let sentPushed = -1;

  /** The masses that make waves, one per body: a probe's is zero. Filled by `sourceMasses`. */
  const source = new Float64Array(world.capacity);

  /** Copy the bodies' masses into `source`, a probe's as zero, and return it. */
  function sourceMasses(): Float64Array {
    const n = world.count;
    const mass = world.mass;
    const meta = world.meta;
    for (let i = 0; i < n; i++) source[i] = meta[i]!.kind === 'probe' ? 0 : mass[i]!;
    return source;
  }

  // Totals of the massive bodies, filled by `barycentre`.
  let total = 0;
  let bx = 0;
  let by = 0;
  let bz = 0;
  let bvx = 0;
  let bvy = 0;
  let bvz = 0;

  function barycentre(): void {
    const n = world.count;
    const mass = sourceMasses();
    const pos = world.pos;
    const vel = world.vel;
    total = 0;
    bx = by = bz = bvx = bvy = bvz = 0;
    for (let i = 0; i < n; i++) {
      const m = mass[i]!;
      if (!(m > 0)) continue;
      total += m;
      bx += m * pos[3 * i]!;
      by += m * pos[3 * i + 1]!;
      bz += m * pos[3 * i + 2]!;
      bvx += m * vel[3 * i]!;
      bvy += m * vel[3 * i + 1]!;
      bvz += m * vel[3 * i + 2]!;
    }
    if (total > 0) {
      bx /= total;
      by /= total;
      bz /= total;
      bvx /= total;
      bvy /= total;
      bvz /= total;
    }
  }

  /**
   * The second derivative of sum m x_i x_j of the bodies about their barycentre, from the
   * accelerations `acc`, into sample `node` of the step: plan T24's `quadrupole2Into`. A pair of
   * holes held by a merger model counts as one point at its centre of mass, because the model
   * supplies what the two do about it: the two are taken out again as points of negative mass
   * and their sum is put back at that centre, by the same function.
   */
  function pointQ2(acc: Float64Array, node: number): void {
    const out = nodeViews[node]!;
    // Filled by `barycentre` below.
    const mass = source;
    const pos = world.pos;
    const vel = world.vel;
    barycentre();
    if (!(total > 0)) {
      out.fill(0);
      return;
    }
    origin[0] = bx;
    origin[1] = by;
    origin[2] = bz;
    originVel[0] = bvx;
    originVel[1] = bvy;
    originVel[2] = bvz;
    quadrupole2Into(out, world.count, mass, pos, vel, acc, origin, originVel);
    const models = sources.models;
    for (let k = 0; k < models.length; k++) {
      const model = models[k]!;
      if (!resolveHeld(world, model)) continue;
      const a = model.i1;
      const b = model.i2;
      const ma = mass[a]!;
      const mb = mass[b]!;
      const m = ma + mb;
      if (!(m > 0)) continue;
      swapMass[0] = -ma;
      swapMass[1] = -mb;
      swapMass[2] = m;
      for (let c = 0; c < 3; c++) {
        swapPos[c] = pos[3 * a + c]!;
        swapPos[3 + c] = pos[3 * b + c]!;
        swapPos[6 + c] = (ma * pos[3 * a + c]! + mb * pos[3 * b + c]!) / m;
        swapVel[c] = vel[3 * a + c]!;
        swapVel[3 + c] = vel[3 * b + c]!;
        swapVel[6 + c] = (ma * vel[3 * a + c]! + mb * vel[3 * b + c]!) / m;
        swapAcc[c] = acc[3 * a + c]!;
        swapAcc[3 + c] = acc[3 * b + c]!;
        swapAcc[6 + c] = (ma * acc[3 * a + c]! + mb * acc[3 * b + c]!) / m;
      }
      quadrupole2Into(swap, 3, swapMass, swapPos, swapVel, swapAcc, origin, originVel);
      for (let c = 0; c < GW_STRIDE; c++) out[c]! += swap[c]!;
    }
  }

  // What `measure` found: the fastest orbit that matters and the orbit that radiates most.
  let omegaFast = 0;
  let omegaLoud = 0;

  /** True when bodies `i` and `j` are the two holes of one merger model (indices already resolved). */
  function heldTogether(i: number, j: number): boolean {
    const models = sources.models;
    for (let k = 0; k < models.length; k++) {
      const model = models[k]!;
      if (model.held && ((model.i1 === i && model.i2 === j) || (model.i1 === j && model.i2 === i))) return true;
    }
    return false;
  }

  /**
   * The orbital frequencies present. For each pair of massive bodies the frequency is the
   * larger of Kepler's sqrt(M / r^3) and the rate the line between them is turning at, and its
   * power is rated by the quadrupole formula's scaling for a circular pair, mu^2 r^4 omega^6
   * (Peters and Mathews 1963: (32/5) mu^2 M^3 / r^5 with omega^2 = M / r^3). A fast pair too
   * faint to matter, a moon round a planet beside two holes, does not set the grid.
   */
  function measure(t: number): void {
    const n = world.count;
    const mass = sourceMasses();
    const pos = world.pos;
    const vel = world.vel;
    const models = sources.models;
    let strongest = 0;
    omegaLoud = 0;
    omegaFast = 0;
    let anyHeld = false;
    for (let k = 0; k < models.length; k++) if (resolveHeld(world, models[k]!)) anyHeld = true;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < n; i++) {
        const mi = mass[i]!;
        if (!(mi > 0)) continue;
        for (let j = i + 1; j < n; j++) {
          const mj = mass[j]!;
          if (!(mj > 0)) continue;
          // Two holes a merger model holds are drawn, not simulated: as the picture brings them
          // together their distance says nothing about a frequency. The model speaks for them below.
          if (anyHeld && heldTogether(i, j)) continue;
          const x = pos[3 * i]! - pos[3 * j]!;
          const y = pos[3 * i + 1]! - pos[3 * j + 1]!;
          const z = pos[3 * i + 2]! - pos[3 * j + 2]!;
          const r2 = x * x + y * y + z * z;
          if (!(r2 > 0)) continue;
          const u = vel[3 * i]! - vel[3 * j]!;
          const v = vel[3 * i + 1]! - vel[3 * j + 1]!;
          const w = vel[3 * i + 2]! - vel[3 * j + 2]!;
          const lx = y * w - z * v;
          const ly = z * u - x * w;
          const lz = x * v - y * u;
          const kepler2 = (mi + mj) / (r2 * Math.sqrt(r2));
          const turn2 = (lx * lx + ly * ly + lz * lz) / (r2 * r2);
          const omega2 = kepler2 > turn2 ? kepler2 : turn2;
          const mu = (mi * mj) / (mi + mj);
          const rating = mu * mu * r2 * r2 * omega2 * omega2 * omega2;
          if (!Number.isFinite(rating)) continue;
          if (pass === 0) {
            if (rating > strongest) {
              strongest = rating;
              omegaLoud = Math.sqrt(omega2);
            }
          } else if (rating >= GW_POWER_FLOOR * strongest && omega2 > omegaFast * omegaFast) {
            omegaFast = Math.sqrt(omega2);
          }
        }
      }
    }
    // A merger being played outshines everything else, and near its end it is faster than any orbit.
    for (let k = 0; k < models.length; k++) {
      const model = models[k]!;
      if (!(t < model.tEnd)) continue;
      const omega = model.omegaAt(t);
      if (omega > omegaFast) omegaFast = omega;
      omegaLoud = omega;
    }
  }

  /** Barycentric weights of the step's samples, with time scaled to the step so the products stay near one. */
  function prepareWeights(span: number): void {
    for (let j = 0; j < nodeCount; j++) {
      let w = 1;
      for (let k = 0; k < nodeCount; k++) {
        if (k !== j) w *= (nodeT[j]! - nodeT[k]!) / span;
      }
      nodeW[j] = w !== 0 ? 1 / w : 0;
    }
  }

  /** The history's value at time `t` inside the step just taken, into `sample`: the polynomial through the step's samples, and the merger models on top. */
  function evaluate(t: number, span: number): void {
    let exact = -1;
    let denominator = 0;
    for (let c = 0; c < GW_STRIDE; c++) sample[c] = 0;
    for (let j = 0; j < nodeCount && exact < 0; j++) {
      const d = (t - nodeT[j]!) / span;
      if (d === 0) {
        exact = j;
        break;
      }
      const w = nodeW[j]! / d;
      denominator += w;
      for (let c = 0; c < GW_STRIDE; c++) sample[c]! += w * nodeQ[j * GW_STRIDE + c]!;
    }
    if (exact >= 0) {
      for (let c = 0; c < GW_STRIDE; c++) sample[c] = nodeQ[exact * GW_STRIDE + c]!;
    } else if (denominator !== 0 && Number.isFinite(denominator)) {
      for (let c = 0; c < GW_STRIDE; c++) sample[c]! /= denominator;
    } else {
      for (let c = 0; c < GW_STRIDE; c++) sample[c] = 0;
    }
    const models = sources.models;
    higherSample.fill(0);
    let any = false;
    for (let k = 0; k < models.length; k++) {
      const model = models[k]!;
      if (t > model.t0 && t <= model.tEnd) {
        model.addQ2(t, sample);
        if (model.addHigher) {
          model.addHigher(t, higherI3, higherJ2);
          any = true;
        }
      }
    }
    // Only a sample with something in it counts: an equal pair's model carries (4,4) alone, which
    // no tensor here holds, so its octupole and current quadrupole stay zero and are not sent.
    if (any) {
      for (let c = 0; c < HIGHER_STRIDE; c++) {
        if (higherSample[c] !== 0) {
          higherUntil = t;
          break;
        }
      }
    }
  }

  /** Push every place of the grid from the next one up to time `t1`, read off the step just taken. */
  function fill(t1: number, span: number): void {
    const behind = Math.floor((t1 - ring.tNext) / ring.dt);
    if (behind >= ring.capacity) {
      // The step is longer than the whole history: only its end can be kept.
      jumpRings(behind - ring.capacity + 1);
      run = 0;
    }
    for (let guard = 0; guard <= ring.capacity; guard++) {
      const t = ring.tNext;
      if (!(t <= t1)) break;
      for (let c = 0; c < GW_STRIDE; c++) previous[c] = sample[c]!;
      evaluate(t, span);
      ring.push(sample);
      higher.push(higherSample);
      run++;
      if (run >= 2) {
        for (let c = 0; c < GW_STRIDE; c++) rate[c] = (sample[c]! - previous[c]!) / ring.dt;
        power = radiatedPower(rate);
      }
    }
  }

  const system: WaveSystem = {
    ring,
    get power() { return power; },
    get waveOmega() { return waveOmega; },

    accel(_world: World, out: Float64Array): void {
      const t = world.t;
      // A later look at a time already sampled replaces it: the integrator repeats its substeps
      // until they settle, and tries a step again shorter when it must.
      while (nodeCount > 0 && !(nodeT[nodeCount - 1]! < t)) nodeCount--;
      if (nodeCount === NODE_MAX) {
        nodeT.copyWithin(0, 1);
        nodeQ.copyWithin(0, GW_STRIDE);
        nodeCount--;
      }
      pointQ2(out, nodeCount);
      nodeT[nodeCount++] = t;
    },

    afterStep(_world: World, dtStep: number): void {
      const t1 = world.t;
      const t0 = nodeCount > 0 ? nodeT[0]! : t1 - dtStep;
      const span = t1 - t0;
      if (!(span > 0) || !Number.isFinite(span)) {
        nodeCount = 0;
        return;
      }
      measure(t1);
      waveOmega = 2 * omegaLoud;
      const wanted = omegaFast > 0 ? (2 * Math.PI) / (GW_SAMPLES_PER_ORBIT * omegaFast) : 0;
      if (ring.dt === 0) {
        // The first step of this scene. With nothing in orbit there is no time scale: one sample a step.
        startRings(t0, wanted > 0 ? wanted : span);
        run = 0;
      } else if (ring.tNext < t0 || (ring.count > 0 && ring.tLast > t1)) {
        // The clock moved without a step (an empty scene), or went back: what is held does not lead here.
        startRings(t0, ring.dt);
        run = 0;
      }
      prepareWeights(span);
      fill(t1, span);
      if (wanted > 0) {
        // The grid is re-chosen only after the step was recorded on the old one, and then the
        // new grid's places up to the step's end are read off the same step: so no place on
        // either grid is ever left to be guessed.
        if (wanted < 0.5 * ring.dt) {
          // The motion became faster than the grid resolves: refine at once. The newest sample
          // keeps its place, so it is still the neighbour of the next one.
          regridRings(wanted);
          run = Math.min(run, 1);
          needed = t1;
          fill(t1, span);
        } else if (wanted > 2 * ring.dt) {
          // Slower. Coarsen only once everything held was recorded since the fast motion ended,
          // or the fast part of the history, a merger just played, would be smeared.
          if (t1 - needed >= ring.capacity * ring.dt) {
            regridRings(wanted);
            run = Math.min(run, 1);
            fill(t1, span);
          }
        } else {
          needed = t1;
        }
      }
      nodeCount = 0;
    },

    snapshot(_world: World, extras: Record<string, unknown>): void {
      if (sent !== null && sentEpoch === ring.epoch && sentPushed === ring.pushed) {
        extras[GW_SYSTEM_ID] = sent;
        return;
      }
      barycentre();
      const origin: Vec3 = [bx, by, bz];
      const count = ring.count;
      const q2 = count > 0 ? new Float32Array(count * GW_STRIDE) : EMPTY;
      if (count > 0) ring.copyInto(q2);
      const appended = sent !== null && sentEpoch === ring.epoch ? Math.min(ring.pushed - sentPushed, count) : count;
      // Rev 5 (CCR-11): the higher multipoles ride along only while the history still holds a
      // sample a merger model gave them to (about 260 kB more a snapshot at 4,096 samples).
      let extra: { i3: Float32Array; j2: Float32Array } | null = null;
      if (count > 0 && higher.count === count && higherUntil >= ring.t0) {
        const both = new Float32Array(count * HIGHER_STRIDE);
        higher.copyInto(both);
        const i3 = new Float32Array(count * GW_STRIDE3);
        const j2 = new Float32Array(count * GW_STRIDE);
        for (let k = 0; k < count; k++) {
          i3.set(both.subarray(k * HIGHER_STRIDE, k * HIGHER_STRIDE + GW_STRIDE3), k * GW_STRIDE3);
          j2.set(both.subarray(k * HIGHER_STRIDE + GW_STRIDE3, (k + 1) * HIGHER_STRIDE), k * GW_STRIDE);
        }
        extra = { i3, j2 };
      }
      sent = {
        dt: ring.dt > 0 ? ring.dt : 1,
        t0: count > 0 ? ring.t0 : world.t,
        count,
        q2,
        ...(extra ?? {}),
        origin,
        epoch: ring.epoch,
        appended,
        capacity: ring.capacity,
        power: Number.isFinite(power) ? power : 0,
        waveOmega: Number.isFinite(waveOmega) ? waveOmega : 0,
      };
      sentEpoch = ring.epoch;
      sentPushed = ring.pushed;
      extras[GW_SYSTEM_ID] = sent;
    },
  };
  return system;
}

/** The wave system as the registry lists it. */
export const waveSystemDef: SimSystemDef = {
  id: GW_SYSTEM_ID,
  order: GW_ORDER,
  create: (world) => createWaveSystem(world),
};
