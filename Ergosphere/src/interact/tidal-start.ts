// Where a thrown star may start (plan T20, Rev 2): never inside a few tidal radii of the hole it
// is thrown at, where it would already be coming apart before the throw began.
//
// The one thing to know before changing anything: a star is far larger than the scale a hole is
// usually seen at. A Sun-like star at a hole of ten solar masses has a radius of about 48,000
// gravitational radii and a tidal radius of about 100,000; a press 40 gravitational radii from
// the hole used to leave it pushed only just clear of the hole along the ray, inside its own
// tidal radius and with the camera nearly inside it, and its surface filled the view as a flat
// grey wash (visitor QA, 2026-12-05). So the place is moved straight out from the hole, in the
// working plane, to TIDAL_START_RADII tidal radii, and the read-out says so.
import { add, norm, scale, sub, type Vec3 } from '../contracts/math';
import { tidalApplies, tidalRadius } from '../physics/tidal/tidal';
import { type BodyView } from '../ui/editor/model';
import { planeAxes } from './geometry';
import { dominantAt } from './speed';

/** A thrown star starts at least this many of its tidal radii from the hole that pulls hardest where it is put. */
export const TIDAL_START_RADII = 3;

export interface TidalStart {
  readonly point: Vec3;
  /** Name of the hole the place was moved away from, or null when it was far enough already. */
  readonly hole: string | null;
  /** The star's tidal radius about that hole, sim lengths; 0 when there is none. */
  readonly tidal: number;
}

/**
 * Keep a star's starting place `point` at least TIDAL_START_RADII tidal radii from the hole
 * that pulls hardest there, moving it straight out from the hole (or, exactly on the hole, along
 * the working plane's first axis). Anything but a star, or a star whose strongest pull is not a
 * hole, is left where it is.
 */
export function keepOutsideTidal(point: Vec3, spec: { readonly kind: string; readonly mass: number; readonly radius: number }, bodies: readonly BodyView[], normal: Vec3, exceptId: string | null = null): TidalStart {
  if (spec.kind !== 'star' || !(spec.radius > 0) || !(spec.mass > 0)) return { point, hole: null, tidal: 0 };
  const centre = dominantAt(point, bodies, exceptId);
  // Rev 7: a star heavier than a tenth of the hole is not torn by it (T21 `tidalApplies`, the tde
  // system's own test): no tidal radius to keep out of, and no warning.
  if (!centre || centre.kind !== 'blackhole' || !tidalApplies(centre.mass, spec.mass)) return { point, hole: null, tidal: 0 };
  const tidal = tidalRadius(centre.mass, spec.mass, spec.radius);
  const least = TIDAL_START_RADII * tidal;
  const rel = sub(point, centre.pos);
  const d = norm(rel);
  if (!(least > 0) || d >= least) return { point, hole: null, tidal };
  const dir = d > 0 ? scale(rel, 1 / d) : planeAxes(normal)[0];
  return { point: add(centre.pos, scale(dir, least)), hole: centre.name, tidal };
}

/** The read-out's line for a place moved out of a hole's reach. */
export function tidalStartLine(hole: string): string {
  return `Started ${TIDAL_START_RADII} tidal radii from ${hole}: any closer, the star would already be coming apart.`;
}
