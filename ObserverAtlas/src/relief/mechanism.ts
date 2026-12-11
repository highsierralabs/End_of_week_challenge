import { PLANETS } from '../contracts.ts';
import type { Planet } from '../contracts.ts';

export const HUB_X = -2.85,
  HUB_Z = 0.04;
export const LEAF_TOP = 0.48;
export const BASE_Y = 0.59;
export const PAPER = 0.041;
export const BASE_GAP = 0.052;
export const LIFT_GAP = 0.385;
export const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'] as const;
export const PIGMENTS = [
  '#9c896b',
  '#c59950',
  '#527979',
  '#b55b42',
  '#b0865c',
  '#a58c4b',
  '#749a93',
  '#56768a',
] as const;
export const ORBITS = [0.65, 0.96, 1.27, 1.58, 1.89, 2.2, 2.51, 2.82] as const;
export const MEDALS = [0.115, 0.14, 0.142, 0.134, 0.177, 0.197, 0.14, 0.139] as const;
export const PLATES = PLANETS.map((body, index) => ({
  body,
  index,
  ordinal: ROMAN[index],
  ink: PIGMENTS[index],
  radius: ORBITS[index],
  medal: MEDALS[index],
  rim: ORBITS[index] + 0.15,
}));
export type Layer = (typeof PLATES)[number];
export function heightFor(index: number, lift: number) {
  const clamped = Math.min(1, Math.max(0, lift));
  return BASE_Y + (7 - index) * (BASE_GAP + clamped * LIFT_GAP);
}
export function wheelPose(body: Planet, longitude: number, lift: number) {
  return { rotation: (longitude * Math.PI) / 180, height: heightFor(PLANETS.indexOf(body), lift) };
}
export const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

type V3 = readonly [number, number, number];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const norm = (a: V3): V3 => {
  const m = Math.hypot(...a);
  return [a[0] / m, a[1] / m, a[2] / m];
};
export function fitDistance(
  points: readonly V3[],
  target: V3,
  direction: V3,
  aspect: number,
  fov: number,
  margin = 1.075,
  vertical: V3 = [0, 1, 0],
) {
  const eye = norm(direction),
    right = norm(cross(vertical, eye)),
    up = norm(cross(eye, right));
  const tangent = Math.tan(toRadians(fov) / 2);
  let dist = 0;
  for (const p of points) {
    const v: V3 = [p[0] - target[0], p[1] - target[1], p[2] - target[2]];
    dist = Math.max(
      dist,
      dot(v, eye) +
        margin *
          Math.max(Math.abs(dot(v, right)) / (tangent * aspect), Math.abs(dot(v, up)) / tangent),
    );
  }
  return dist;
}
export type Pose = 'folio' | 'wheel' | 'overhead' | 'edge' | 'leaf';
export const POSES: Record<Exclude<Pose, 'leaf'>, V3> = {
  folio: [-0.055, 0.64, 0.77],
  wheel: [-0.17, 0.78, 0.61],
  overhead: [0, 1, 0.018],
  edge: [-0.15, 0.28, 0.95],
};
export function boxPoints(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
): V3[] {
  return [x0, x1].flatMap((x) => [y0, y1].flatMap((y) => [z0, z1].map((z) => [x, y, z] as V3)));
}
