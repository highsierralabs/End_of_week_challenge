// Knob geometry: where on the dial a normalised value sits, and the SVG path of an arc between
// two values. Pure, so Node tests cover it.
//
// Before changing it: angles are in degrees clockwise from straight up, the dial spans 270
// degrees (from -135 to +135), and the SVG y axis points down. Knob.tsx draws its track, sweep,
// pointer and default mark from these, so they must stay in the same frame.

export const KNOB_SWEEP_DEG = 270;
export const KNOB_START_DEG = -135;

/** The dial angle of a normalised value. */
export function knobAngle(norm: number): number {
  const n = Math.min(1, Math.max(0, norm));
  return KNOB_START_DEG + n * KNOB_SWEEP_DEG;
}

/** A point at `angle` degrees and radius `r` around (cx, cy). */
export function polar(cx: number, cy: number, r: number, angle: number): { x: number; y: number } {
  const a = (angle * Math.PI) / 180;
  return { x: cx + r * Math.sin(a), y: cy - r * Math.cos(a) };
}

const f = (n: number) => (Math.abs(n) < 1e-9 ? '0' : n.toFixed(3).replace(/\.?0+$/, ''));

/**
 * The SVG path of the arc from angle a0 to angle a1 (either order), clockwise. An empty string
 * when the arc has no length, so a value at its origin draws nothing.
 */
export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const lo = Math.min(a0, a1);
  const hi = Math.max(a0, a1);
  if (hi - lo < 0.01) return '';
  const p0 = polar(cx, cy, r, lo);
  const p1 = polar(cx, cy, r, hi);
  const large = hi - lo > 180 ? 1 : 0;
  return `M${f(p0.x)} ${f(p0.y)}A${f(r)} ${f(r)} 0 ${large} 1 ${f(p1.x)} ${f(p1.y)}`;
}
