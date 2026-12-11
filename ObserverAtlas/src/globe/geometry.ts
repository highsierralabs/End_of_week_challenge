import { AstroTime, RotateVector, Rotation_ECL_EQJ, Vector } from 'astronomy-engine';
import type { Direction } from '../register-map/geometry.ts';

export type Vec = readonly [number, number, number];
export type Side = 'outside' | 'inside';
export type Point = { x: number; y: number; z: number };
export const RAD = Math.PI / 180;
export const wrap = (v: number) => ((v % 360) + 360) % 360;
export const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const dot = (p: Vec, q: Vec) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
export function vector(p: Direction): Vec {
  const a = p.ra * RAD,
    d = p.dec * RAD,
    k = Math.cos(d);
  return [k * Math.cos(a), k * Math.sin(a), Math.sin(d)];
}
export function direction(p: Vec): Direction {
  return {
    ra: wrap(Math.atan2(p[1], p[0]) / RAD),
    dec: Math.atan2(p[2], Math.hypot(p[0], p[1])) / RAD,
  };
}
export function frame(aim: Direction, side: Side) {
  const a = aim.ra * RAD,
    d = aim.dec * RAD;
  const east: Vec = [-Math.sin(a), Math.cos(a), 0],
    north: Vec = [-Math.sin(d) * Math.cos(a), -Math.sin(d) * Math.sin(a), Math.cos(d)];
  const outward = vector(aim),
    hand = side === 'outside' ? 1 : -1;
  return {
    east,
    north,
    outward,
    hand,
    project(p: Vec): Point {
      return { x: hand * dot(east, p), y: -dot(north, p), z: dot(outward, p) };
    },
    inverse(x: number, y: number): Direction | null {
      const rr = x * x + y * y;
      if (rr > 1 + 1e-12) return null;
      const z = Math.sqrt(Math.max(0, 1 - rr)),
        h = hand * x;
      return direction([
        h * east[0] - y * north[0] + z * outward[0],
        h * east[1] - y * north[1] + z * outward[1],
        h * east[2] - y * north[2] + z * outward[2],
      ]);
    },
  };
}
export type Frame = ReturnType<typeof frame>;
export function limb(a: Point, b: Point): Point {
  const t = a.z / (a.z - b.z),
    x = a.x + (b.x - a.x) * t,
    y = a.y + (b.y - a.y) * t;
  // The chord intersects the camera plane in the same direction as its short great-circle arc.
  const l = Math.hypot(x, y);
  return { x: x / l, y: y / l, z: 0 };
}
export function visibleChord(a: Point, b: Point, back = false): [Point, Point] | null {
  const av = back ? a.z < 0 : a.z >= 0,
    bv = back ? b.z < 0 : b.z >= 0;
  if (av && bv) return [a, b];
  if (!av && !bv) return null;
  const hit = limb(a, b);
  return av ? [a, hit] : [hit, b];
}
export function dragAim(aim: Direction, side: Side, dx: number, dy: number): Direction {
  // dx and dy are offsets in sphere radii. The declination fence preserves a usable east tangent at a pole.
  return {
    ra: wrap(
      aim.ra - ((side === 'outside' ? 1 : -1) * dx) / RAD / Math.max(0.26, Math.cos(aim.dec * RAD)),
    ),
    dec: clamp(aim.dec + dy / RAD, -90, 90),
  };
}
export function sample(start: number, end: number, step: number, fn: (v: number) => Vec): Vec[] {
  const n = Math.max(1, Math.ceil((end - start) / step));
  return Array.from({ length: n + 1 }, (_, i) => fn(start + ((end - start) * i) / n));
}
const fromEcliptic = Rotation_ECL_EQJ(),
  epoch = new AstroTime(0);
export function ecliptic(lon: number): Vec {
  const l = lon * RAD,
    p = RotateVector(fromEcliptic, new Vector(Math.cos(l), Math.sin(l), 0, epoch));
  return [p.x, p.y, p.z];
}
export function nearestMark<T>(
  marks: readonly { x: number; y: number; item: T }[],
  x: number,
  y: number,
  radius: number,
): T | null {
  let distance = radius * radius,
    nearest: T | null = null;
  for (const m of marks) {
    const d = (m.x - x) ** 2 + (m.y - y) ** 2;
    if (d < distance) {
      distance = d;
      nearest = m.item;
    }
  }
  return nearest;
}
export const formatRA = (degrees: number) => {
  const minutes = Math.round(wrap(degrees) * 4) % 1440;
  return Math.floor(minutes / 60) + 'h ' + String(minutes % 60).padStart(2, '0') + 'm';
};
export const formatDec = (degrees: number) =>
  (degrees < 0 ? '−' : '+') + Math.abs(degrees).toFixed(1) + '°';
