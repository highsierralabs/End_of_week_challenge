// A vector as a size and a direction, and back: the arithmetic behind Vector3's second form
// (plan T12). No DOM.
//
// The one thing to know before changing anything: the angles follow the scene's convention for
// the wave observer (`GwObserver` in the contracts): `tilt` is measured from the +z axis, 0 to
// pi, and `turn` about +z from +x, 0 up to 2 pi. A vector of no length has no direction, so
// `toPolar` takes the direction to keep; without that, shrinking a vector to zero and growing
// it again would snap it to an axis.
import { type Vec3 } from '../../contracts/math';

export interface Polar {
  /** Length, in the vector's own unit. Never negative. */
  readonly size: number;
  /** Angle from +z in radians, 0 to pi. */
  readonly tilt: number;
  /** Angle about +z from +x in radians, 0 up to (not including) 2 pi. */
  readonly turn: number;
}

const TWO_PI = 2 * Math.PI;

/** `angle` brought into 0 up to 2 pi. */
export function wrapTurn(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  const a = angle % TWO_PI;
  return a < 0 ? a + TWO_PI : a;
}

/** The direction to assume for a vector of no length: along +x. */
export const DEFAULT_DIRECTION: Pick<Polar, 'tilt' | 'turn'> = { tilt: Math.PI / 2, turn: 0 };

export function toPolar(v: Vec3, keep: Pick<Polar, 'tilt' | 'turn'> = DEFAULT_DIRECTION): Polar {
  const size = Math.hypot(v[0], v[1], v[2]);
  if (!(size > 0) || !Number.isFinite(size)) return { size: 0, tilt: keep.tilt, turn: keep.turn };
  const tilt = Math.acos(Math.min(1, Math.max(-1, v[2] / size)));
  // Along the z axis the turn means nothing: keep the one the visitor last saw.
  const turn = Math.hypot(v[0], v[1]) > size * 1e-12 ? wrapTurn(Math.atan2(v[1], v[0])) : keep.turn;
  return { size, tilt, turn };
}

export function fromPolar(p: Polar): Vec3 {
  const size = Number.isFinite(p.size) ? Math.max(0, p.size) : 0;
  const tilt = Number.isFinite(p.tilt) ? Math.min(Math.PI, Math.max(0, p.tilt)) : 0;
  const turn = wrapTurn(p.turn);
  const s = Math.sin(tilt);
  return [size * s * Math.cos(turn), size * s * Math.sin(turn), size * Math.cos(tilt)];
}
