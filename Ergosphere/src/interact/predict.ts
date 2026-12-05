// The predicted path of a throw (plan T20): where the new body would go, found by integrating
// it ahead of time with the simulation's own integrator and forces (plan T07) in a small copy of
// the world. No page; the clock, if any, is handed in.
//
// The one thing to know before changing anything: this is a short IAS15 integration, not a
// Kepler conic, and what it leaves out is exactly this. Two bodies move: the new one and the
// body that pulls hardest on it where it starts (the "reference"), so for those two alone the
// prediction is the simulation's own answer, the reference's recoil and the relativistic laws
// included. Every other body is frozen in the reference's frame (it rides along with the
// reference and feels nothing), and only the few with the strongest pull at the starting point
// are counted at all. The path is given relative to the reference. So it is right for a throw
// round one body and "predicted, ignoring the motion of other bodies" for the rest, which is how
// the tool labels it. It also stops at the first capture or collision: what the simulation does
// with the pieces afterwards is not predicted.
import { norm, sub, type Vec3 } from '../contracts/math';
import { type Body } from '../contracts/scene';
import { createDetectors, createIntegrator, geodesicShare, standardForces, type Force } from '../physics/nbody/index';
import { tidalApplies, tidalRadius } from '../physics/tidal/tidal';
import { plungeRadius } from '../sim/core/absorb';
import { createWorld } from '../sim/core/world';
import { type BodyView, toBody } from '../ui/editor/model';

/** Bodies besides the reference and the new one that the prediction counts: the strongest pulls at the start. */
export const MAX_OTHERS = 8;
/** Points taken from inside each integrator step, so the drawn path is smooth where steps are long. */
const SAMPLES_PER_STEP = 4;
const DEFAULT_MAX_STEPS = 3000;
/** A closed orbit is followed for this many of its periods. */
const ORBITS = 1.25;
/** An open path is followed for this many circular periods at the starting distance, or until it is this many starting distances away. */
const OPEN_PERIODS = 4;
const LEAVE_DISTANCES = 6;
/** No closed orbit is followed for longer than this many circular periods at the starting distance. */
const LONGEST_PERIODS = 40;

export type PathEnd =
  /** The whole span was covered. */
  | 'time'
  /** The step limit or the time budget ran out first: the path is cut short. */
  | 'steps'
  | 'budget'
  /** The body crossed a horizon or reached the end of its orbit round a hole. */
  | 'captured'
  /** It hit a star, a planet or a cloud. */
  | 'collision'
  /** It left the neighbourhood on an open path. */
  | 'left'
  /** The forces returned something that is not a number. */
  | 'stalled'
  /** Nothing in the scene pulls on it: a straight line. */
  | 'none';

export type MarkerKind = 'periapsis' | 'horizon' | 'tidal' | 'collision';

export interface PathMarker {
  readonly kind: MarkerKind;
  /** Where on the path, relative to the reference body. */
  readonly pos: Vec3;
  /** Time after the throw. */
  readonly t: number;
  /** The body it is about: the reference for a periapsis, the hole or the body hit for the rest. */
  readonly bodyId: string;
  /** Distance from that body there. */
  readonly distance: number;
}

export interface Prediction {
  /** The body the path is drawn relative to; null when nothing pulls on the new body. */
  readonly refId: string | null;
  /** Position of the new body minus the reference's, three numbers per point, the start first. */
  readonly points: Float64Array;
  /** Time after the throw of each point. */
  readonly times: Float64Array;
  readonly count: number;
  readonly end: PathEnd;
  readonly markers: readonly PathMarker[];
  /** The closest the path comes to the reference, when that is inside the path and not at an end of it. */
  readonly periapsis: number | null;
  /** The least distance from the reference anywhere on the path. */
  readonly closest: number;
  /** Time covered. */
  readonly span: number;
  /** Integrator steps taken. */
  readonly steps: number;
  /** Ids of the frozen bodies that were counted. */
  readonly counted: readonly string[];
}

/**
 * Rev 6: time after the throw, in simulation time units, of the first event on the predicted
 * path that a visitor waits to see: the closest approach, the start of a tidal disruption, the
 * horizon or a collision. Null when the path shows none of them (it leaves, or was cut short
 * before one): then the wait is not known and no warp is suggested.
 */
export function approachTime(prediction: Prediction): number | null {
  let best: number | null = null;
  for (const m of prediction.markers) {
    if (m.t > 0 && Number.isFinite(m.t) && (best === null || m.t < best)) best = m.t;
  }
  return best;
}

export interface PredictInput {
  /** The scene now, without the new body. */
  readonly bodies: readonly BodyView[];
  /** The body as it would be added. */
  readonly thrown: Body;
  /** The body it goes round (speed.ts `dominantAt`), or null. */
  readonly refId: string | null;
}

export interface PredictOptions {
  readonly maxSteps?: number;
  /** Wall milliseconds; needs the predictor's clock. */
  readonly budgetMs?: number;
  /** Follow the path for this long instead of the span chosen from the orbit. */
  readonly span?: number;
}

export interface Predictor {
  predict(input: PredictInput, options?: PredictOptions): Prediction;
}

const INDEX_REF = 0;
const INDEX_NEW = 1;

/** The span of time worth following for a body at `r0` moving at `v0` relative to a reference, with `mu` the sum of the masses. */
export function predictionSpan(r0: number, v0: number, mu: number): { readonly span: number; readonly bound: boolean } {
  if (!(r0 > 0) || !(mu > 0)) return { span: 0, bound: false };
  const circular = 2 * Math.PI * Math.sqrt((r0 * r0 * r0) / mu);
  // The orbital energy per unit mass and Kepler's third law (plan T07's kepler.ts has both; the
  // span is only a choice of how long to look, so they are not imported for one line each).
  const energy = 0.5 * v0 * v0 - mu / r0;
  if (energy < 0) {
    const a = -mu / (2 * energy);
    const period = 2 * Math.PI * Math.sqrt((a * a * a) / mu);
    return { span: Math.min(ORBITS * period, LONGEST_PERIODS * circular), bound: true };
  }
  return { span: OPEN_PERIODS * circular, bound: false };
}

/**
 * A reusable predictor. `now` is a clock in milliseconds for the time budget; without one the
 * budget is ignored and the same input always gives the same path.
 */
export function createPredictor(now?: () => number): Predictor {
  const capacity = 2 + MAX_OTHERS;
  const world = createWorld(capacity);
  const laws = standardForces();
  // Only the reference and the new body are moved by the laws: everything else is frozen.
  const frozen: Force = {
    accel(w, out) {
      for (const law of laws) law.accel(w, out);
      out.fill(0, 3 * 2, 3 * w.count);
    },
  };
  const detectors = createDetectors(world);
  const densePos = new Float64Array(3 * capacity);
  const denseVel = new Float64Array(3 * capacity);

  // The state of the run in progress, read by `afterStep`.
  let points = new Float64Array(0);
  let times = new Float64Array(0);
  let count = 0;
  let maxSteps = DEFAULT_MAX_STEPS;
  let steps = 0;
  let end: PathEnd = 'time';
  let markers: PathMarker[] = [];
  let leaveAt = Infinity;
  let closest = Infinity;
  let periapsis: number | null = null;
  let tidalSeen = false;
  // The last two distances from the reference and the time of the last, to find a minimum.
  let dPrev = NaN;
  let dPrev2 = NaN;
  let tPrev = 0;
  let tPrev2 = 0;

  const idOf = (i: number): string => world.meta[i]!.id;

  /** Look at one sampled state; true ends the run. */
  const look = (t: number): boolean => {
    const rx = densePos[3 * INDEX_NEW]! - densePos[3 * INDEX_REF]!;
    const ry = densePos[3 * INDEX_NEW + 1]! - densePos[3 * INDEX_REF + 1]!;
    const rz = densePos[3 * INDEX_NEW + 2]! - densePos[3 * INDEX_REF + 2]!;
    const d = Math.sqrt(rx * rx + ry * ry + rz * rz);
    if (!Number.isFinite(d)) {
      end = 'stalled';
      return true;
    }
    points[3 * count] = rx;
    points[3 * count + 1] = ry;
    points[3 * count + 2] = rz;
    times[count] = t;
    count++;
    if (d < closest) closest = d;

    // A closest approach: the distance fell and now rises. The first one is marked, at the
    // vertex of the parabola through the three samples around it.
    if (periapsis === null && dPrev2 > dPrev && dPrev <= d && count >= 3) {
      const h1 = tPrev - tPrev2;
      const h2 = t - tPrev;
      let at = tPrev;
      let least = dPrev;
      if (h1 > 0 && h2 > 0) {
        const s1 = (dPrev - dPrev2) / h1;
        const s2 = (d - dPrev) / h2;
        const curve = (s2 - s1) / (0.5 * (h1 + h2));
        if (curve > 0) {
          const slope = (s1 * h2 + s2 * h1) / (h1 + h2);
          const shift = Math.max(-h1, Math.min(h2, -slope / curve));
          at = tPrev + shift;
          least = dPrev + slope * shift + 0.5 * curve * shift * shift;
        }
      }
      periapsis = Math.min(least, dPrev);
      const k = 3 * (count - 2);
      markers.push({ kind: 'periapsis', pos: [points[k]!, points[k + 1]!, points[k + 2]!], t: at, bodyId: idOf(INDEX_REF), distance: periapsis });
    }
    dPrev2 = dPrev;
    tPrev2 = tPrev;
    dPrev = d;
    tPrev = t;

    const here: Vec3 = [rx, ry, rz];
    const mNew = world.mass[INDEX_NEW]!;
    const kNew = world.meta[INDEX_NEW]!.kind;
    for (let j = 0; j < world.count; j++) {
      if (j === INDEX_NEW) continue;
      const mj = world.mass[j]!;
      const kj = world.meta[j]!.kind;
      const dx = densePos[3 * INDEX_NEW]! - densePos[3 * j]!;
      const dy = densePos[3 * INDEX_NEW + 1]! - densePos[3 * j + 1]!;
      const dz = densePos[3 * INDEX_NEW + 2]! - densePos[3 * j + 2]!;
      const dj = Math.sqrt(dx * dx + dy * dy + dz * dz);

      if (kj === 'blackhole' || kNew === 'blackhole') {
        // The worker's own rules (src/sim/core/core.ts `captureOnce`): a body on a hole's
        // geodesics is caught inside the horizon, a heavier one where its orbit ends.
        let caught = false;
        if (kj === 'blackhole' && geodesicShare(mNew, kNew, mj, kj, dj) > 0.5) caught = detectors.horizonDepth(world, densePos, denseVel, INDEX_NEW, j) < 0;
        else if (kNew === 'blackhole' && geodesicShare(mj, kj, mNew, kNew, dj) > 0.5) caught = detectors.horizonDepth(world, densePos, denseVel, j, INDEX_NEW) < 0;
        else if (dj < 6 * (mj + mNew)) caught = dj < plungeRadius(world, j, INDEX_NEW);
        if (caught) {
          markers.push({ kind: 'horizon', pos: here, t, bodyId: idOf(j), distance: dj });
          end = 'captured';
          return true;
        }
        // Where a star or a cloud starts to be pulled apart: the tidal radius of plan T21. Rev 7: only
        // where the tde system applies tides at all (T21 `tidalApplies`: the hole ten times the star).
        if (!tidalSeen && kj === 'blackhole' && (kNew === 'star' || kNew === 'cloud') && tidalApplies(mj, mNew)) {
          const rt = tidalRadius(mj, mNew, world.radius[INDEX_NEW]!);
          if (rt > 0 && dj < rt) {
            tidalSeen = true;
            markers.push({ kind: 'tidal', pos: here, t, bodyId: idOf(j), distance: dj });
          }
        }
      } else if (kj !== 'probe' && kNew !== 'probe' && dj < world.radius[j]! + world.radius[INDEX_NEW]!) {
        markers.push({ kind: 'collision', pos: here, t, bodyId: idOf(j), distance: dj });
        end = 'collision';
        return true;
      }
    }
    if (d > leaveAt) {
      end = 'left';
      return true;
    }
    return false;
  };

  const afterStep = (dt: number): boolean => {
    steps++;
    const t0 = integrator.lastT;
    for (let k = 1; k <= SAMPLES_PER_STEP; k++) {
      const t = k === SAMPLES_PER_STEP ? world.t : t0 + (dt * k) / SAMPLES_PER_STEP;
      integrator.denseState(t, densePos, denseVel);
      if (look(t)) return true;
    }
    if (steps >= maxSteps) {
      end = 'steps';
      return true;
    }
    return false;
  };

  const integrator = createIntegrator(world, [frozen], { ...(now ? { now } : {}), onStep: afterStep });

  return {
    predict(input: PredictInput, options: PredictOptions = {}): Prediction {
      const ref = input.bodies.find((b) => b.id === input.refId && b.mass > 0) ?? null;
      const thrown = input.thrown;
      if (!ref) {
        // Nothing to go round: a straight line, one second of sim time long for a body at rest.
        return {
          refId: null, points: new Float64Array([0, 0, 0, thrown.vel[0], thrown.vel[1], thrown.vel[2]]), times: new Float64Array([0, 1]), count: 2,
          end: 'none', markers: [], periapsis: null, closest: 0, span: 1, steps: 0, counted: [],
        };
      }
      const rel0 = sub(thrown.pos, ref.pos);
      const r0 = norm(rel0);
      const v0 = norm(sub(thrown.vel, ref.vel));
      const mu = ref.mass + Math.max(thrown.mass, 0);
      const chosen = predictionSpan(r0, v0, mu);
      const span = options.span !== undefined && options.span > 0 ? options.span : chosen.span;

      // The frozen bodies that matter most where the new body starts.
      const others = input.bodies
        .filter((b) => b.id !== ref.id && b.id !== thrown.id && b.mass > 0)
        .map((b) => {
          const d = norm(sub(b.pos, thrown.pos));
          return { body: b, pull: d > 0 ? b.mass / (d * d) : Infinity };
        })
        .sort((a, b) => b.pull - a.pull)
        .slice(0, MAX_OTHERS)
        .map((o) => o.body);

      world.clear(0, 0);
      world.addBody(toBody(ref));
      world.addBody(thrown);
      // Frozen in the reference's frame: they ride along with it and feel nothing.
      for (const b of others) world.addBody({ ...toBody(b), vel: ref.vel });
      integrator.reset();

      maxSteps = Math.max(1, Math.floor(options.maxSteps ?? DEFAULT_MAX_STEPS));
      const room = maxSteps * SAMPLES_PER_STEP + 1;
      if (points.length < 3 * room) {
        points = new Float64Array(3 * room);
        times = new Float64Array(room);
      }
      count = 0;
      steps = 0;
      end = 'time';
      markers = [];
      leaveAt = chosen.bound && options.span === undefined ? Infinity : LEAVE_DISTANCES * r0;
      closest = r0;
      periapsis = null;
      tidalSeen = false;
      dPrev = NaN;
      dPrev2 = NaN;
      tPrev = 0;
      tPrev2 = 0;

      // The start itself is the first point, and may already be inside something.
      densePos.set(world.pos.subarray(0, 3 * world.count));
      denseVel.set(world.vel.subarray(0, 3 * world.count));
      const over = look(0);
      if (!over && span > 0) {
        integrator.step(span, options.budgetMs);
        // The integrator's own reasons for stopping, when none of ours ended the run.
        if (end === 'time' && world.t < span) end = integrator.stalled ? 'stalled' : 'budget';
      }
      return {
        refId: ref.id,
        points: points.slice(0, 3 * count),
        times: times.slice(0, count),
        count,
        end,
        markers,
        periapsis,
        closest,
        span: world.t,
        steps,
        counted: others.map((b) => b.id),
      };
    },
  };
}
