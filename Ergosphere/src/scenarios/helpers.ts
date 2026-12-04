// The tools the ready-made scenes are built with (plan T10): put a body on an orbit round
// another, send one past on a flyby, lay out the solar system at a date, bring a set of bodies
// to rest about their centre of mass, and choose a camera, the overlays and a time warp.
//
// The one thing to know before changing anything: nothing here knows a formula of its own. The
// orbits are plan T07's (src/physics/orbits), the planets plan T09's (src/data), and this file
// only joins them into bodies of the scene contract. Everything is pure: the same call gives
// the same numbers, so a scenario's `build` does too. All quantities are in sim units
// (G = c = 1, solar masses); the constants below are the only place a unit is converted.
import { add, cross, norm, scale, sub, type Quat, type Vec3 } from '../contracts/math';
import {
  DEFAULT_OBSERVER,
  DEFAULT_VIEW,
  type Body,
  type CameraPose,
  type OverlaySettings,
  type PlanetBody,
  type Scene,
  type StarBody,
  type ViewSettings,
} from '../contracts/scene';
import { LIGHT_RATIO } from '../contracts/physics';
import { AU_M, C_M_S, DAY_S, R_SUN_M, SIM_LENGTH_M, SIM_TIME_S, T_EFF_SUN_K, YEAR_S } from '../contracts/units';
import { J2000_JD, PLANETS, planetState } from '../data/solarsystem';
import { inSimUnits, type PlanetId } from '../data/types';
import { elementsFromClassical, harmonicToKerrSchild, semiMajorAxisForPeriod, stateAbout, type OrbitElements } from '../physics/orbits';

/** One astronomical unit in sim lengths. */
export const AU = AU_M / SIM_LENGTH_M;
/** One Julian year in sim times. */
export const YEAR = YEAR_S / SIM_TIME_S;
/** One day in sim times. */
export const DAY = DAY_S / SIM_TIME_S;
/** One kilometre per second as a fraction of the speed of light. */
export const KM_PER_S = 1e3 / C_M_S;
/** One degree in radians. */
export const DEG = Math.PI / 180;

/**
 * The date the solar-system scenes and the S stars start at: Julian date 2461379.0, which is
 * 2026 December 4, 12:00 (9,834 days after J2000). A fixed date, not "today": a scenario may
 * not read a clock, and a share link must open as the same scene tomorrow.
 */
export const START_JD = 2461379.0;
/** What a visitor is told the start date is. */
export const START_DATE_TEXT = '4 December 2026';

/** A Julian date as a decimal year, the way orbit tables print dates: 2000.0 plus Julian years since J2000. */
export function decimalYear(julianDate: number): number {
  return 2000 + (julianDate - J2000_JD) / 365.25;
}

/** What an orbit needs to be placed round something: a mass, a position and a velocity. */
export type Centre = Pick<Body, 'mass' | 'pos' | 'vel'>;

export interface OrbitSpec {
  /** Semi-major axis in sim lengths. Give this or `period`. */
  readonly a?: number;
  /** Orbital period in sim times; the semi-major axis then follows from Kepler's third law. */
  readonly period?: number;
  /** Eccentricity, 0 (the default) to below 1. */
  readonly e?: number;
  /** Inclination to the scene's x-y plane, radians. Default 0. */
  readonly inclination?: number;
  /** Longitude of the ascending node from +x, radians. Default 0. */
  readonly node?: number;
  /** Argument of the closest point from the node, radians. Default 0. */
  readonly argPeri?: number;
  /** Where on the orbit the body starts: 0 (the default) is the closest point, pi the farthest. Mean anomaly, radians. */
  readonly meanAnomaly?: number;
}

/**
 * The same body, placed on a Kepler ellipse round `around`. The elements describe the motion of
 * the body relative to `around`, so the mass that sets the speed is the sum of the two (plan
 * T07's `stateAbout`). `around` itself is not moved: for two bodies of comparable mass, follow
 * with `atRest` to put their centre of mass at the origin.
 */
export function orbiting<B extends Body>(body: B, around: Centre, spec: OrbitSpec): B {
  const mu = around.mass + body.mass;
  const e = Math.min(Math.max(spec.e ?? 0, 0), 0.999999);
  const a = spec.a ?? (spec.period !== undefined ? semiMajorAxisForPeriod(spec.period, mu) : NaN);
  if (!(a > 0) || !Number.isFinite(a)) throw new Error(`orbiting: "${body.id}" needs a semi-major axis or a period`);
  const el = elementsFromClassical(a, e, spec.inclination ?? 0, spec.node ?? 0, spec.argPeri ?? 0, spec.meanAnomaly ?? 0);
  return placed(body, around, el);
}

export interface FlybySpec {
  /** Distance at closest approach, sim lengths. */
  readonly periapsis: number;
  /** Speed far away, before the pull of `around` is felt, as a fraction of light speed. */
  readonly speedAtInfinity: number;
  /** Time from the start of the scene to the closest approach, sim times. Positive: it is still coming. */
  readonly timeToPeriapsis: number;
  /** Tilt of the path's plane to the scene's x-y plane, radians. Default 0. */
  readonly inclination?: number;
  readonly node?: number;
  readonly argPeri?: number;
}

/**
 * The same body, placed on the hyperbola that passes `around` at the given distance having come
 * in at the given speed. For a hyperbola the semi-major axis is -mu / v_inf^2 and the
 * eccentricity 1 + q v_inf^2 / mu (both from the vis-viva equation at infinity and at the
 * closest point); the body starts where it is `timeToPeriapsis` before the closest point.
 */
export function flyby<B extends Body>(body: B, around: Centre, spec: FlybySpec): B {
  const mu = around.mass + body.mass;
  const v2 = spec.speedAtInfinity * spec.speedAtInfinity;
  if (!(v2 > 0) || !(spec.periapsis > 0) || !(mu > 0)) throw new Error(`flyby: "${body.id}" needs a speed, a distance and a mass above zero`);
  const a = -mu / v2;
  const e = 1 + (spec.periapsis * v2) / mu;
  const rate = Math.sqrt(mu / (-a * a * a));
  const el = elementsFromClassical(a, e, spec.inclination ?? 0, spec.node ?? 0, spec.argPeri ?? 0, -rate * spec.timeToPeriapsis);
  return placed(body, around, el);
}

function placed<B extends Body>(body: B, around: Centre, el: OrbitElements): B {
  const s = stateAbout(around, body.mass, el);
  return { ...body, pos: s.pos, vel: s.vel };
}

/** Total mass, centre of mass and its velocity, of a set of bodies. */
export function centreOfMass(bodies: readonly Body[]): Centre {
  let mass = 0;
  let pos: Vec3 = [0, 0, 0];
  let vel: Vec3 = [0, 0, 0];
  for (const b of bodies) {
    mass += b.mass;
    pos = add(pos, scale(b.pos, b.mass));
    vel = add(vel, scale(b.vel, b.mass));
  }
  if (!(mass > 0)) return { mass: 0, pos: [0, 0, 0], vel: [0, 0, 0] };
  return { mass, pos: scale(pos, 1 / mass), vel: scale(vel, 1 / mass) };
}

/** The same bodies seen from their centre of mass: it sits at the origin and does not drift. */
export function atRest<B extends Body>(bodies: readonly B[]): B[] {
  const c = centreOfMass(bodies);
  return bodies.map((b) => ({ ...b, pos: sub(b.pos, c.pos), vel: sub(b.vel, c.vel) }));
}

/**
 * The same body, with its place and motion relative to a black hole rewritten in the hole's own
 * (Kerr-Schild) coordinates, for a body placed there from an orbit's elements or a planet
 * table.
 *
 * Why it is needed: a body lighter than `LIGHT_RATIO` of a hole moves on that hole's geodesics
 * at every distance (the contract's `lawWeights`), and that law reads positions in Kerr-Schild
 * coordinates, whose radius is one gravitational radius more than the radius orbit elements
 * and the post-Newtonian law mean. The same numbers under the two laws are two slightly
 * different orbits: Mercury round a hole in place of the Sun ends 3.4e-5 of its orbit away
 * after ten years. Plan T07's `harmonicToKerrSchild` is the conversion; it is right for a hole
 * without spin, and for a spinning one far out. A body too heavy to be on the hole's geodesics
 * is returned as it came: the post-Newtonian law moves it, in the coordinates it already has.
 */
export function inHoleCoordinates<B extends Body>(body: B, hole: Centre): B {
  if (!(body.mass < LIGHT_RATIO * hole.mass)) return body;
  const s = harmonicToKerrSchild(sub(body.pos, hole.pos), sub(body.vel, hole.vel), hole.mass + body.mass);
  return { ...body, pos: add(hole.pos, s.pos), vel: add(hole.vel, s.vel) };
}

/** The Sun as a body of the scene: one solar mass, the nominal radius and temperature of IAU 2015 Resolution B3. */
export function sunBody(): StarBody {
  return { id: 'sun', kind: 'star', name: 'Sun', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0], radius: R_SUN_M / SIM_LENGTH_M, teff: T_EFF_SUN_K, polytrope: 3 };
}

/** A planet of plan T09's table as a body, where the table's elements put it at a Julian date, relative to the Sun. */
export function planetBody(id: PlanetId, julianDate: number): PlanetBody {
  const p = PLANETS.find((x) => x.id === id);
  if (!p) throw new Error(`unknown planet "${id}"`);
  const s = planetState(id, julianDate);
  return { id: p.id, kind: 'planet', name: p.name, mass: inSimUnits(p.gm), pos: [s.pos[0], s.pos[1], s.pos[2]], vel: [s.vel[0], s.vel[1], s.vel[2]], radius: inSimUnits(p.meanRadius), color: p.color };
}

/**
 * The Sun and the planets where they are at a Julian date, in the ecliptic frame of J2000 (the
 * planets' common plane is close to the scene's x-y plane), seen from their centre of mass.
 * `only` picks planets; left out, all nine of the table (Pluto included).
 */
export function atDate(julianDate: number, only?: readonly PlanetId[]): (StarBody | PlanetBody)[] {
  const ids = only ?? PLANETS.map((p) => p.id);
  return atRest<StarBody | PlanetBody>([sunBody(), ...ids.map((id) => planetBody(id, julianDate))]);
}

/**
 * The unit quaternion that turns a camera's own axes (x to its right, y up, z towards the
 * viewer: it looks along -z) into the scene's axes given as `right`, `up` and `back`.
 * Shepperd's method: divide by the largest of the four candidates, so nothing small is divided by.
 */
function quatFromAxes(right: Vec3, up: Vec3, back: Vec3): Quat {
  const m00 = right[0], m10 = right[1], m20 = right[2];
  const m01 = up[0], m11 = up[1], m21 = up[2];
  const m02 = back[0], m12 = back[1], m22 = back[2];
  const trace = m00 + m11 + m22;
  let q: [number, number, number, number];
  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1);
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
  }
  const n = Math.hypot(q[0], q[1], q[2], q[3]);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

export interface ViewFrom {
  /** Body the camera follows, or null for the scene's origin. */
  readonly target: string | null;
  /** Distance from the target, sim lengths. */
  readonly distance: number;
  /** Angle between the scene's +z axis and the direction from the target to the camera, radians: 0 looks straight down on the x-y plane, pi/2 sees it edge on. */
  readonly polar: number;
  /** Angle about +z of that direction, from +x, radians. Default -pi/2, which puts +x to the right. */
  readonly azimuth?: number;
  /** Vertical field of view, radians. Default 0.8, about 46 degrees. */
  readonly fovY?: number;
}

/**
 * A camera placement for the orbit rig: it looks at the target from the given direction, with
 * the scene's +z as "up" as far as that is possible.
 *
 * The convention used for `orientation`, which the frozen contract does not state: it is the
 * rotation from the camera's own axes (x right, y up, looking along -z) to the scene's, and the
 * camera sits at `target + offset + distance * back`, where `back` is the image of the camera's
 * +z. Looking straight down or up the z axis, "up" on the screen is the scene's +y.
 */
export function viewFrom(v: ViewFrom): CameraPose {
  const azimuth = v.azimuth ?? -Math.PI / 2;
  const sp = Math.sin(v.polar);
  const back: Vec3 = [sp * Math.cos(azimuth), sp * Math.sin(azimuth), Math.cos(v.polar)];
  const sideways = cross([0, 0, 1], back);
  const n = norm(sideways);
  // On the axis there is no "sideways" to take from +z: choose the one that puts +y up.
  const right: Vec3 = n > 1e-9 ? scale(sideways, 1 / n) : [back[2] >= 0 ? 1 : -1, 0, 0];
  const up = cross(back, right);
  return { rig: 'orbit', target: v.target, offset: [0, 0, 0], distance: v.distance, orientation: quatFromAxes(right, up, back), fovY: v.fovY ?? 0.8 };
}

/**
 * View settings to start a scene with: the defaults of the contract, with the overlays that
 * suit what is in it. A scene with bodies in orbit shows their predicted paths; a hole alone
 * needs none. `overlays` switches further ones on or off.
 */
export function defaultView(bodies: readonly Body[], overlays: Partial<OverlaySettings> = {}): ViewSettings {
  const moving = bodies.length > 1;
  return { ...DEFAULT_VIEW, overlays: { ...DEFAULT_VIEW.overlays, orbitPaths: moving, ...overlays } };
}

/**
 * The time warp, in simulation seconds per wall second, at which `simTime` (sim times) passes
 * in about `wallSeconds`, moved to the nearest step of the 1, 2, 5 ladder the time bar uses, so
 * the number a visitor reads is a round one.
 */
export function warpFor(simTime: number, wallSeconds: number): number {
  const raw = (simTime * SIM_TIME_S) / wallSeconds;
  if (!(raw > 0) || !Number.isFinite(raw)) return 1;
  // The rungs are written as decimal text and parsed, so that 5e-4 is the double nearest to
  // 0.0005 and not a power of ten times five, one rounding further off.
  const exponent = Math.floor(Math.log10(raw));
  let best = Number(`1e${exponent}`);
  for (const rung of [`2e${exponent}`, `5e${exponent}`, `1e${exponent + 1}`]) {
    const value = Number(rung);
    if (Math.abs(Math.log(value / raw)) < Math.abs(Math.log(best / raw))) best = value;
  }
  return best;
}

/** A scene from its parts, with the defaults of the contract for the rest. */
export function sceneOf(name: string, bodies: readonly Body[], focus: string | null, camera: CameraPose | null, view: ViewSettings): Scene {
  return { v: 1, name, t: 0, bodies, focus, camera, view, observer: DEFAULT_OBSERVER };
}
