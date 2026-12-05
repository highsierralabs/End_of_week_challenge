// Frozen potentials for the swarm's checks (plan T33): fields made by hand, frame by frame, for
// the Float64 reference here and for the GPU comparison on the dev page.
//
// The one thing to know before changing anything: units are the swarm's (a mass is a length,
// G = c = 1). The bodies of the restricted three-body problem move on exact circles about their
// centre of mass at the origin, and each frame hands the integrator their positions and
// velocities at its two ends, as the layer does with two snapshots.
import { type Mat3, type Vec3 } from '../../src/contracts/math';
import { type SwarmBody, type SwarmField, type SwarmHole } from '../../src/swarm/integrate';

const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** A body at rest at `pos`: the same at both ends of every frame. */
export function staticBody(pos: Vec3, mass: number, radius: number): SwarmBody {
  return { p0: pos, v0: [0, 0, 0], p1: pos, v1: [0, 0, 0], mass, radius };
}

/** A hole at rest at the origin, spin along +z. */
export function staticHole(mass: number, chi = 0): SwarmHole {
  return { p0: [0, 0, 0], v0: [0, 0, 0], p1: [0, 0, 0], v1: [0, 0, 0], mass, a: chi * mass, rot: IDENTITY };
}

/** A two-body system on circles: masses m1 and m2 a apart, turning about +z at omega = sqrt((m1 + m2) / a^3). */
export interface Binary {
  readonly m1: number;
  readonly m2: number;
  readonly a: number;
  readonly omega: number;
  readonly r1: number;
  readonly r2: number;
}

export function binary(m1: number, m2: number, a: number, r1: number, r2: number): Binary {
  return { m1, m2, a, omega: Math.sqrt((m1 + m2) / (a * a * a)), r1, r2 };
}

function circle(radius: number, omega: number, phase: number, t: number): { p: Vec3; v: Vec3 } {
  const th = omega * t + phase;
  return { p: [radius * Math.cos(th), radius * Math.sin(th), 0], v: [-radius * omega * Math.sin(th), radius * omega * Math.cos(th), 0] };
}

/** The binary's bodies over the frame from t0 to t1, as a field (times relative to t1). */
export function binaryField(b: Binary, t0: number, t1: number): SwarmField {
  const d1 = (b.m2 / (b.m1 + b.m2)) * b.a;
  const d2 = (b.m1 / (b.m1 + b.m2)) * b.a;
  const s0 = circle(d1, b.omega, 0, t0);
  const s1 = circle(d1, b.omega, 0, t1);
  const p0 = circle(d2, b.omega, Math.PI, t0);
  const p1 = circle(d2, b.omega, Math.PI, t1);
  return {
    span: t1 - t0,
    holes: [],
    bodies: [
      { p0: s0.p, v0: s0.v, p1: s1.p, v1: s1.v, mass: b.m1, radius: b.r1 },
      { p0: p0.p, v0: p0.v, p1: p1.p, v1: p1.v, mass: b.m2, radius: b.r2 },
    ],
  };
}

/** The Jacobi constant of a test particle in the binary's field at time t (inertial frame): E - omega L_z. */
export function jacobi(b: Binary, t: number, x: ArrayLike<number>, v: ArrayLike<number>): number {
  const d1 = (b.m2 / (b.m1 + b.m2)) * b.a;
  const d2 = (b.m1 / (b.m1 + b.m2)) * b.a;
  const s = circle(d1, b.omega, 0, t).p;
  const p = circle(d2, b.omega, Math.PI, t).p;
  const r1 = Math.hypot(x[0]! - s[0], x[1]! - s[1], x[2]! - s[2]);
  const r2 = Math.hypot(x[0]! - p[0], x[1]! - p[1], x[2]! - p[2]);
  const energy = 0.5 * (v[0]! * v[0]! + v[1]! * v[1]! + v[2]! * v[2]!) - b.m1 / r1 - b.m2 / r2;
  const lz = x[0]! * v[1]! - x[1]! * v[0]!;
  return energy - b.omega * lz;
}

/** Newtonian energy of a test particle about a body at rest at the origin. */
export function keplerEnergy(mass: number, x: ArrayLike<number>, v: ArrayLike<number>): number {
  return 0.5 * (v[0]! * v[0]! + v[1]! * v[1]! + v[2]! * v[2]!) - mass / Math.hypot(x[0]!, x[1]!, x[2]!);
}

/** A particle at pericentre q of an orbit of eccentricity e about mass m at the origin, in the x-y plane. */
export function atPericentre(m: number, q: number, e: number): { x: number[]; v: number[] } {
  return { x: [q, 0, 0], v: [0, Math.sqrt((m * (1 + e)) / q), 0] };
}
