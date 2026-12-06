// The tour's camera path. Pure maths.
//
// The scene can fly the camera itself (SceneApi.flyTo with a time), but that eases to a full stop at
// every arrival, and a stop is no place to stand still. So the tour asks for a pose every frame
// (flyTo with no time) and works the path out here: each leg is a cubic Hermite curve that starts
// at the speed the camera already has and ends at the slow drift the next stop wants. Position and
// speed are continuous across stops, and Back, Next and Skip can cut in at any moment without a jump.
import type { Vec3 } from '../contracts';
import type { Drift } from './steps';

/** Six numbers that fully describe a camera: angles in degrees, the log of the distance, the
 *  point looked at, in meters. */
export interface Frame {
  az: number;
  el: number;
  ld: number;
  tx: number;
  ty: number;
  tz: number;
}

export interface Pose {
  target: Vec3;
  distance: number;
  azimuthDeg: number;
  elevationDeg: number;
}

const KEYS = ['az', 'el', 'ld', 'tx', 'ty', 'tz'] as const;

export const ZERO: Frame = { az: 0, el: 0, ld: 0, tx: 0, ty: 0, tz: 0 };

export const frameOf = (p: Pose): Frame => ({
  az: p.azimuthDeg, el: p.elevationDeg, ld: Math.log(p.distance), tx: p.target[0], ty: p.target[1], tz: p.target[2],
});

export const poseOf = (f: Frame): Pose => ({
  target: [f.tx, f.ty, f.tz], distance: Math.exp(f.ld), azimuthDeg: f.az, elevationDeg: f.el,
});

/**
 * The drift a stop asks for, turned to go the way the camera was already going. A camera that comes
 * to rest and then creeps back the way it came looks hesitant; one that slows into a drift in the same
 * direction looks like one long move. Only moves big enough to have a direction decide it.
 */
export function alignDrift(drift: Drift, from: Frame, to: Frame): Drift {
  const turn = (rate: number, delta: number, least: number): number =>
    (Math.abs(delta) > least ? Math.abs(rate) * Math.sign(delta) : rate);
  return {
    azimuthDegPerS: turn(drift.azimuthDegPerS, to.az - from.az, 3),
    elevationDegPerS: turn(drift.elevationDegPerS, to.el - from.el, 2),
    dollyPerS: turn(drift.dollyPerS, to.ld - from.ld, 0.05),
  };
}

/** The speed of a drift, as a frame's rates: degrees, degrees, log-distance, meters per second. */
export const velocityOf = (d: Drift): Frame => ({
  az: d.azimuthDegPerS, el: d.elevationDegPerS, ld: d.dollyPerS, tx: 0, ty: 0, tz: 0,
});

const wrap180 = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;

/** `to` with its azimuth turned to the side nearest `from`, so a leg never swings the long way round. */
export const nearest = (from: Frame, to: Frame): Frame => ({ ...to, az: from.az + wrap180(to.az - from.az) });

export interface Leg {
  from: Frame;
  /** speed at the start */
  v0: Frame;
  to: Frame;
  /** speed at the end, and for as long as the camera stays */
  v1: Frame;
  /** seconds */
  seconds: number;
}

export interface Sample {
  frame: Frame;
  velocity: Frame;
}

/** Position and speed `t` seconds into a leg. After the leg the camera goes on at `v1`. */
export function sample(leg: Leg, t: number): Sample {
  const T = Math.max(1e-3, leg.seconds);
  const frame = { ...ZERO };
  const velocity = { ...ZERO };
  if (t >= T) {
    for (const k of KEYS) {
      frame[k] = leg.to[k] + leg.v1[k] * (t - T);
      velocity[k] = leg.v1[k];
    }
    return { frame, velocity };
  }
  const s = Math.max(0, t) / T;
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  const d00 = 6 * s2 - 6 * s;
  const d10 = 3 * s2 - 4 * s + 1;
  const d01 = -6 * s2 + 6 * s;
  const d11 = 3 * s2 - 2 * s;
  for (const k of KEYS) {
    const p0 = leg.from[k];
    const p1 = leg.to[k];
    frame[k] = h00 * p0 + h10 * T * leg.v0[k] + h01 * p1 + h11 * T * leg.v1[k];
    velocity[k] = (d00 * p0 + d10 * T * leg.v0[k] + d01 * p1 + d11 * T * leg.v1[k]) / T;
  }
  return { frame, velocity };
}

/** Where a leg stands `t` seconds in, as a pose for SceneApi.flyTo. */
export const poseAt = (leg: Leg, t: number): Pose => poseOf(sample(leg, t).frame);

/** The camera never goes below this elevation or past these distances (the scene keeps it above the sand anyway). */
export function sane(f: Frame): Frame {
  return { ...f, el: Math.max(-80, Math.min(85, f.el)), ld: Math.max(Math.log(2), Math.min(Math.log(600), f.ld)) };
}
