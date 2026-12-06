// Small builders for the site definitions. Axes: x east, y up, z south, metres.
import type { Body, MaterialId, Vec3 } from '../contracts';

export function box(id: string, center: Vec3, size: Vec3, material: MaterialId, label?: string): Body {
  return { id, shape: { kind: 'box', center, size }, material, label };
}

/**
 * A straight passage of rectangular cross-section running north to south in the plane x = `x`.
 * `north` and `south` are the [y, z] of its floor line at the two ends; `height` is measured at
 * right angles to the floor. Built as a pitched box (positive pitch raises the south end).
 */
export function ramp(
  id: string,
  x: number,
  north: [y: number, z: number],
  south: [y: number, z: number],
  width: number,
  height: number,
  material: MaterialId,
  label?: string,
): Body {
  const [y0, z0] = north;
  const [y1, z1] = south;
  const pitch = Math.atan2(y1 - y0, z1 - z0);
  const length = Math.hypot(y1 - y0, z1 - z0);
  const center: Vec3 = [
    x,
    (y0 + y1) / 2 + (height / 2) * Math.cos(pitch),
    (z0 + z1) / 2 - (height / 2) * Math.sin(pitch),
  ];
  return { id, shape: { kind: 'box', center, size: [width, height, length], pitch }, material, label };
}

/** A vertical cylinder from height y0 to y1 about the axis (x, z). */
export function shaft(id: string, x: number, z: number, y0: number, y1: number, radius: number, material: MaterialId, label?: string): Body {
  return { id, shape: { kind: 'cylinder', a: [x, y0, z], b: [x, y1, z], radius }, material, label };
}
