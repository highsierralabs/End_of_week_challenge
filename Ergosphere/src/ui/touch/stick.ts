// The on-screen stick's arithmetic (plan T31): where the thumb is on the stick's base, as the
// camera's virtual stick (`InputFrame.stick`, contracts/camera.ts). Pure: no DOM, no Preact.
//
// The one thing to know before changing anything: the stick's output goes to the camera through
// T11's `setStick` and nowhere else, and both rigs that read it (fly and ship) treat it as a
// velocity or thrust wish along right, up and forward. The response is quadratic past a dead
// zone, so a thumb resting near the centre asks for nothing and small moves give fine control;
// a full push gives exactly 1, which the rigs already scale (fly speed grows with distance,
// ship thrust is the throttle).
import { type Vec3 } from '../../contracts/math';

/** A push below this fraction of the base's radius is a resting thumb, not a wish. */
export const STICK_DEAD = 0.12;

/** What one position of the thumb asks for. */
export interface StickReading {
  /** Right, -1 to 1. */
  readonly right: number;
  /** Forward (the thumb pushed up the screen), -1 to 1. */
  readonly forward: number;
  /** Where the knob is drawn, CSS pixels from the base's centre: the thumb, held inside the base. */
  readonly knobX: number;
  readonly knobY: number;
}

export const STICK_REST: StickReading = { right: 0, forward: 0, knobX: 0, knobY: 0 };

const finite = (x: number): number => (Number.isFinite(x) ? x : 0);

/**
 * The reading for a thumb at (`dx`, `dy`) CSS pixels from the base's centre (screen axes: y down)
 * on a base of `radius` pixels. The reading's length is at most 1.
 */
export function stickFromOffset(dx: number, dy: number, radius: number): StickReading {
  const x = finite(dx);
  const y = finite(dy);
  const r = finite(radius);
  if (r <= 0) return STICK_REST;
  const len = Math.hypot(x, y);
  if (len === 0) return STICK_REST;
  const reach = Math.min(1, len / r);
  // The knob follows the thumb but stays on the base.
  const knobX = (x / len) * reach * r;
  const knobY = (y / len) * reach * r;
  if (reach <= STICK_DEAD) return { right: 0, forward: 0, knobX, knobY };
  const past = (reach - STICK_DEAD) / (1 - STICK_DEAD);
  const strength = past * past;
  return { right: (x / len) * strength, forward: (-y / len) * strength, knobX, knobY };
}

/** The camera's stick from the plane reading and the up and down rocker (-1, 0 or 1). */
export function stickVector(reading: Pick<StickReading, 'right' | 'forward'>, rise: number): Vec3 {
  const up = Math.max(-1, Math.min(1, finite(rise)));
  return [finite(reading.right), up, finite(reading.forward)];
}

/** The stick from held keys on the stick itself (arrows or W A S D), for a keyboard: full push in each held direction, diagonals normalised. */
export function stickFromKeys(held: ReadonlySet<string>): Pick<StickReading, 'right' | 'forward'> {
  const has = (...codes: string[]): number => (codes.some((c) => held.has(c)) ? 1 : 0);
  const right = has('ArrowRight', 'KeyD') - has('ArrowLeft', 'KeyA');
  const forward = has('ArrowUp', 'KeyW') - has('ArrowDown', 'KeyS');
  const len = Math.hypot(right, forward);
  return len === 0 ? { right: 0, forward: 0 } : { right: right / len, forward: forward / len };
}
