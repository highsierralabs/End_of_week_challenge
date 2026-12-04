// The shapes the science overlays draw (plan T16), built from a hole's parameters as plain
// Float64 arrays: the horizon and the ergosphere as surfaces of revolution about the spin axis,
// the photon orbits and the innermost stable orbits as equatorial rings, the tidal radius, the
// spin axis and the reference grid. Pure: the layer and the tests use the same builders.
//
// The one thing to know before changing anything: T02's radii are Boyer-Lindquist radii, and
// the build draws in Kerr-Schild Cartesian coordinates, where the surface of constant radius r
// is the spheroid (x^2 + y^2) / (r^2 + a^2) + z^2 / r^2 = 1 (src/physics/kerr/field.ts). So a
// ring "at radius r" is drawn at cylindrical radius sqrt(r^2 + a^2), and the horizon of a
// spinning hole is wider than it is tall. Points are offsets from the hole's position in the
// scene's axes and in sim units; nothing here knows about the camera.
import { type Vec3 } from '../../contracts/math';
import { type HoleParams } from '../../contracts/physics';
import { holeFrame, type HoleFrame, type KerrHole } from '../../physics/kerr/field';
import { ergosphereRadius, horizonRadius, iscoRadius, photonOrbitRadius } from '../../physics/kerr/radii';
import { tidalRadius } from '../../physics/tidal/tidal';

/** Lines on a surface: points with the outward normal at each, cut into strips. */
export interface Wire {
  /** x, y, z per point: offsets from the hole, scene axes, sim units. */
  readonly points: Float64Array;
  /** Unit outward normal per point, scene axes. */
  readonly normals: Float64Array;
  /** Pairs (first point, number of points), one pair per strip. */
  readonly strips: Int32Array;
}

/** Cylindrical radius and height, in the hole's own frame, of a surface of revolution at the angle theta from the spin axis. */
export type Profile = (theta: number, out: Float64Array) => void;

/**
 * The event horizon r = r+ in Kerr-Schild coordinates: the spheroid with polar radius r+ and
 * equatorial radius sqrt(r+^2 + a^2).
 */
export function horizonProfile(hole: KerrHole): Profile {
  const r = horizonRadius(hole);
  const wide = Math.hypot(r, hole.a);
  return (theta, out) => {
    out[0] = wide * Math.sin(theta);
    out[1] = r * Math.cos(theta);
  };
}

/**
 * The static limit r = M + sqrt(M^2 - a^2 cos^2(theta)), the outer edge of the ergosphere
 * (`ergosphereRadius`). theta is the spheroidal angle of Kerr-Schild coordinates, cos(theta) =
 * z / r, so the point at radius r and angle theta is at cylindrical radius sqrt(r^2 + a^2)
 * sin(theta) and height r cos(theta). It touches the horizon on the axis.
 */
export function ergosphereProfile(hole: KerrHole): Profile {
  return (theta, out) => {
    const c = Math.cos(theta);
    const r = ergosphereRadius(hole, c);
    out[0] = Math.hypot(r, hole.a) * Math.sin(theta);
    out[1] = r * c;
  };
}

const scratch = new Float64Array(2);
const scratchLo = new Float64Array(2);
const scratchHi = new Float64Array(2);

/** Outward normal of the profile at theta in the (cylindrical radius, height) plane, into `out`; unit length. */
function profileNormal(profile: Profile, theta: number, out: Float64Array): void {
  const h = 1e-4;
  profile(theta - h, scratchLo);
  profile(theta + h, scratchHi);
  // The tangent is d(rho, z)/d(theta); the outward normal is that turned by a quarter turn.
  const tr = scratchHi[0]! - scratchLo[0]!;
  const tz = scratchHi[1]! - scratchLo[1]!;
  let nr = -tz;
  let nz = tr;
  const n = Math.hypot(nr, nz);
  if (n > 0) {
    nr /= n;
    nz /= n;
  } else {
    nr = Math.sin(theta);
    nz = Math.cos(theta);
  }
  out[0] = nr;
  out[1] = nz;
}

/** Scene components of a vector given in a hole's own frame (`frame.rot` has the frame's axes as rows). */
function toScene(frame: HoleFrame, x: number, y: number, z: number, out: Float64Array, o: number): void {
  const m = frame.rot;
  out[o] = m[0] * x + m[3] * y + m[6] * z;
  out[o + 1] = m[1] * x + m[4] * y + m[7] * z;
  out[o + 2] = m[2] * x + m[5] * y + m[8] * z;
}

/**
 * A wireframe of a surface of revolution about the hole's spin axis: `meridians` half circles
 * from pole to pole and `parallels` circles of latitude, each as a strip of straight pieces.
 */
export function revolveWire(frame: HoleFrame, profile: Profile, meridians: number, parallels: number, pieces: number): Wire {
  const along = Math.max(4, pieces >> 1);
  const total = meridians * (along + 1) + parallels * (pieces + 1);
  const points = new Float64Array(total * 3);
  const normals = new Float64Array(total * 3);
  const strips = new Int32Array((meridians + parallels) * 2);
  const nrm = new Float64Array(2);
  let p = 0;
  let s = 0;
  for (let m = 0; m < meridians; m++) {
    const phi = (2 * Math.PI * m) / meridians;
    const c = Math.cos(phi);
    const sn = Math.sin(phi);
    strips[s++] = p;
    strips[s++] = along + 1;
    for (let i = 0; i <= along; i++) {
      const theta = (Math.PI * i) / along;
      profile(theta, scratch);
      profileNormal(profile, theta, nrm);
      toScene(frame, scratch[0]! * c, scratch[0]! * sn, scratch[1]!, points, p * 3);
      toScene(frame, nrm[0]! * c, nrm[0]! * sn, nrm[1]!, normals, p * 3);
      p++;
    }
  }
  for (let k = 0; k < parallels; k++) {
    const theta = (Math.PI * (k + 1)) / (parallels + 1);
    profile(theta, scratch);
    profileNormal(profile, theta, nrm);
    strips[s++] = p;
    strips[s++] = pieces + 1;
    for (let i = 0; i <= pieces; i++) {
      const phi = (2 * Math.PI * i) / pieces;
      const c = Math.cos(phi);
      const sn = Math.sin(phi);
      toScene(frame, scratch[0]! * c, scratch[0]! * sn, scratch[1]!, points, p * 3);
      toScene(frame, nrm[0]! * c, nrm[0]! * sn, nrm[1]!, normals, p * 3);
      p++;
    }
  }
  return { points, normals, strips };
}

export function horizonWire(hole: HoleParams, meridians = 12, parallels = 5, pieces = 72): Wire {
  const frame = holeFrame(hole);
  return revolveWire(frame, horizonProfile(frame.hole), meridians, parallels, pieces);
}

export function ergosphereWire(hole: HoleParams, meridians = 8, parallels = 3, pieces = 72): Wire {
  const frame = holeFrame(hole);
  return revolveWire(frame, ergosphereProfile(frame.hole), meridians, parallels, pieces);
}

/** A closed surface as triangles, for a translucent fill: three points per triangle, with normals. */
export interface Mesh {
  /** x, y, z per vertex, three vertices per triangle: offsets from the hole in the hole's OWN frame (spin along +z), in units of its mass. */
  readonly positions: Float32Array;
  /** Unit outward normal per vertex, own frame. */
  readonly normals: Float32Array;
}

/**
 * The surface of revolution of `profile` as triangles, in the hole's own frame and in units of
 * its mass, so the numbers are of order one whatever the hole and may be stored as Float32: they
 * are a shape, not a place. The layer gives the shader the hole's position (relative to the
 * camera), its axes and its mass.
 */
export function revolveMesh(hole: KerrHole, profile: Profile, bands: number, slices: number): Mesh {
  const m = hole.mass > 0 ? hole.mass : 1;
  const ring = slices + 1;
  const grid = new Float64Array((bands + 1) * ring * 6);
  const nrm = new Float64Array(2);
  for (let i = 0; i <= bands; i++) {
    const theta = (Math.PI * i) / bands;
    profile(theta, scratch);
    profileNormal(profile, theta, nrm);
    for (let j = 0; j <= slices; j++) {
      const phi = (2 * Math.PI * j) / slices;
      const o = (i * ring + j) * 6;
      grid[o] = (scratch[0]! * Math.cos(phi)) / m;
      grid[o + 1] = (scratch[0]! * Math.sin(phi)) / m;
      grid[o + 2] = scratch[1]! / m;
      grid[o + 3] = nrm[0]! * Math.cos(phi);
      grid[o + 4] = nrm[0]! * Math.sin(phi);
      grid[o + 5] = nrm[1]!;
    }
  }
  const positions = new Float32Array(bands * slices * 18);
  const normals = new Float32Array(bands * slices * 18);
  let v = 0;
  const put = (i: number, j: number): void => {
    const o = (i * ring + j) * 6;
    positions[v] = grid[o]!;
    positions[v + 1] = grid[o + 1]!;
    positions[v + 2] = grid[o + 2]!;
    normals[v] = grid[o + 3]!;
    normals[v + 1] = grid[o + 4]!;
    normals[v + 2] = grid[o + 5]!;
    v += 3;
  };
  for (let i = 0; i < bands; i++) {
    for (let j = 0; j < slices; j++) {
      put(i, j);
      put(i + 1, j);
      put(i + 1, j + 1);
      put(i, j);
      put(i + 1, j + 1);
      put(i, j + 1);
    }
  }
  return { positions, normals };
}

export function ergosphereMesh(hole: KerrHole, bands = 20, slices = 40): Mesh {
  return revolveMesh(hole, ergosphereProfile(hole), bands, slices);
}

/** The Boyer-Lindquist radii of the equatorial rings of a hole: the photon orbits and the innermost stable circular orbits, each way round. */
export interface HoleRings {
  readonly photonPrograde: number;
  readonly photonRetrograde: number;
  readonly iscoPrograde: number;
  readonly iscoRetrograde: number;
}

/** In the hole's own frame the spin is along +z and never negative, so the prograde sense is +1. */
export function holeRings(hole: KerrHole): HoleRings {
  return {
    photonPrograde: photonOrbitRadius(hole, 1),
    photonRetrograde: photonOrbitRadius(hole, -1),
    iscoPrograde: iscoRadius(hole, 1),
    iscoRetrograde: iscoRadius(hole, -1),
  };
}

/**
 * A circle about the hole as `pieces + 1` points (the last repeats the first), in the plane
 * through the hole with unit normal `normal`, of radius `radius` measured in that plane.
 */
export function circlePoints(normal: Vec3, radius: number, pieces: number, out?: Float64Array): Float64Array {
  const points = out && out.length >= (pieces + 1) * 3 ? out : new Float64Array((pieces + 1) * 3);
  // Two unit vectors that span the plane.
  const nx = normal[0];
  const ny = normal[1];
  const nz = normal[2];
  let ax = Math.abs(nx) < 0.9 ? 1 : 0;
  let ay = ax === 1 ? 0 : 1;
  let az = 0;
  const d = ax * nx + ay * ny;
  ax -= d * nx;
  ay -= d * ny;
  az -= d * nz;
  const n = Math.hypot(ax, ay, az) || 1;
  ax /= n;
  ay /= n;
  az /= n;
  const bx = ny * az - nz * ay;
  const by = nz * ax - nx * az;
  const bz = nx * ay - ny * ax;
  for (let i = 0; i <= pieces; i++) {
    const phi = (2 * Math.PI * (i % pieces)) / pieces;
    const c = radius * Math.cos(phi);
    const s = radius * Math.sin(phi);
    points[i * 3] = ax * c + bx * s;
    points[i * 3 + 1] = ay * c + by * s;
    points[i * 3 + 2] = az * c + bz * s;
  }
  return points;
}

/**
 * The equatorial ring at Boyer-Lindquist radius `r`: a circle about the spin axis at
 * Kerr-Schild cylindrical radius sqrt(r^2 + a^2).
 */
export function ringPoints(hole: HoleParams, r: number, pieces = 96): Float64Array {
  const frame = holeFrame(hole);
  const m = frame.rot;
  return circlePoints([m[6], m[7], m[8]], Math.hypot(r, frame.hole.a), pieces);
}

/** The unit spin axis of a hole in the scene's axes (+z for a hole with no spin, by the build's basis rule). */
export function spinAxis(hole: HoleParams): Vec3 {
  const m = holeFrame(hole).rot;
  return [m[6], m[7], m[8]];
}

/** What the tidal-radius overlay draws for one star and one hole. */
export interface TidalRing {
  /** The tidal radius r_t = R* (M / m*)^(1/3), sim lengths (T21's `tidalRadius`). */
  readonly radius: number;
  /** True when it lies inside the horizon: the star would be swallowed whole (Hills 1975). */
  readonly insideHorizon: boolean;
}

/**
 * The tidal radius of a star about a hole and whether it is inside the horizon. The radius is a
 * Newtonian distance and the horizon a coordinate radius, so "inside" compares it with r+.
 */
export function tidalRing(hole: HoleParams, starMass: number, starRadius: number): TidalRing {
  const radius = tidalRadius(hole.mass, starMass, starRadius);
  return { radius, insideHorizon: radius > 0 && radius < horizonRadius(holeFrame(hole).hole) };
}

/** 1, 2 or 5 times a power of ten: the largest such number not above `x`. 1 for anything that is not a positive number. */
export function niceStep(x: number): number {
  if (!(x > 0) || !Number.isFinite(x)) return 1;
  const decade = Math.pow(10, Math.floor(Math.log10(x)));
  const lead = x / decade;
  return (lead >= 5 ? 5 : lead >= 2 ? 2 : 1) * decade;
}

/** The reference grid: rings at whole multiples of `step` and spokes between the first and the last. */
export interface GridPlan {
  /** Distance between rings, sim lengths: a "nice" number of `unit`s. */
  readonly step: number;
  /** The same in the unit asked for. */
  readonly stepInUnit: number;
  readonly rings: number;
  readonly spokes: number;
}

/**
 * How the grid is laid out for a camera `distance` from its centre: rings every nice number of
 * `unit` (sim lengths per unit: a hole's mass, a kilometre, an astronomical unit), about four
 * rings between the centre and the point the camera is over, eight in all.
 */
export function planGrid(distance: number, unit: number): GridPlan {
  const u = unit > 0 && Number.isFinite(unit) ? unit : 1;
  const d = distance > 0 && Number.isFinite(distance) ? distance : u;
  const stepInUnit = niceStep(d / u / 3);
  return { step: stepInUnit * u, stepInUnit, rings: 8, spokes: 12 };
}
