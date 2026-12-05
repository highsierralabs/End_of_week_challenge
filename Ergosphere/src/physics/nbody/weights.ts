// The share of each law of motion for a pair of bodies, for use inside the force loops
// (architecture.md section 5.5). The rule itself is `lawWeights` in the contracts and exists
// only there.
//
// The one thing to know before changing anything: `lawWeights` returns a new object on every
// call, and the force loops may not allocate. So these functions answer by themselves only where
// the answer is certain to be exactly 0 or exactly 1 and call `lawWeights` everywhere else,
// which is only inside a blend band. Where the geodesic law's band lies is not copied from the
// contract's constants: it is measured from `lawWeights` itself when this module loads, so that
// a change of the rule's distances (or their removal: Rev 2 of plan T07 asks for the geodesic
// law at every distance) needs no change here. tests/physics/nbody/forces.test.ts checks these
// functions against `lawWeights` over a hundred thousand random cases and at the band edges. If
// the contract's rule changes shape, change nothing here until that test fails.
import { LIGHT_RATIO, PN_COMPACTNESS_OFF, PN_COMPACTNESS_ON, lawWeights } from '../../contracts/physics';
import { type BodyKind } from '../../contracts/scene';
import { type World } from '../../contracts/sim';

/**
 * The active gravitational mass of body `i`: the mass that pulls on other bodies, and the mass
 * every force law and share rule of this folder is given. A probe is a test body (Rev 5 of plan
 * T07): it responds to the field and pulls on nothing, whatever mass the scene gives it, so its
 * active mass is zero. Its stored mass only sets the inertia the ship's thrust works against
 * (plan T19), and that is not this folder's business. No allocation: the force loops call this.
 */
export function activeMass(world: World, i: number): number {
  return world.meta[i]!.kind === 'probe' ? 0 : world.mass[i]!;
}

/** A rule giving one share of the laws for body I under body J at a distance; the arguments of `lawWeights`. */
export type ShareRule = (massI: number, kindI: BodyKind, massJ: number, kindJ: BodyKind, distance: number) => number;

/**
 * The geodesic share of a massless probe at `x` gravitational radii from a hole of unit mass.
 * The rule depends on distance only through this ratio (the test confirms it for other masses).
 */
const probeShare = (x: number): number => lawWeights(0, 'probe', 1, 'blackhole', x).geodesic;

/**
 * The largest distance, in gravitational radii, up to which `inside(x)` holds, for a condition
 * that holds near the hole and fails far away: bisection on the exponent, then on the value.
 */
function edge(inside: (x: number) => boolean): number {
  if (inside(Number.MAX_VALUE)) return Infinity;
  if (!inside(Number.MIN_VALUE)) return 0;
  let lo = Number.MIN_VALUE;
  let hi = Number.MAX_VALUE;
  for (let it = 0; it < 200 && hi > lo * (1 + 4 * Number.EPSILON); it++) {
    const mid = Math.sqrt(lo) * Math.sqrt(hi);
    if (!(mid > lo && mid < hi)) break;
    if (inside(mid)) lo = mid;
    else hi = mid;
  }
  return lo;
}

/** Up to this many gravitational radii the geodesic share of a light body is exactly 1 (with a margin of one part in a million). */
const FULL_UNTIL = edge((x) => probeShare(x) >= 1) * (1 - 1e-6);
/** From this many on it is exactly 0. Infinity when the rule has no outer limit. */
const NONE_FROM = edge((x) => probeShare(x) > 0) * (1 + 1e-6);

/**
 * How much of body I's acceleration towards body J is the Kerr geodesic law: equal to
 * `lawWeights(massI, kindI, massJ, kindJ, distance).geodesic`.
 */
export function geodesicShare(massI: number, kindI: BodyKind, massJ: number, kindJ: BodyKind, distance: number): number {
  if (kindJ !== 'blackhole' || !(massJ > 0) || !(massI < LIGHT_RATIO * massJ)) return 0;
  const x = distance / massJ;
  if (x <= FULL_UNTIL) return 1;
  if (x >= NONE_FROM) return 0;
  return lawWeights(massI, kindI, massJ, kindJ, distance).geodesic;
}

/**
 * The geodesic share of the pair, whichever of the two is the light one: the larger of the two
 * ordered shares (at most one of them is not zero, since a body cannot be a thousand times
 * lighter than one that is a thousand times lighter than it).
 */
export function pairGeodesicShare(massI: number, kindI: BodyKind, massJ: number, kindJ: BodyKind, distance: number): number {
  const forward = geodesicShare(massI, kindI, massJ, kindJ, distance);
  return forward > 0 ? forward : geodesicShare(massJ, kindJ, massI, kindI, distance);
}

/**
 * The weight of the post-Newtonian pair terms between I and J: equal to
 * `lawWeights(massI, kindI, massJ, kindJ, distance).pn`, and the same for both orders of the
 * pair.
 */
export function pnShare(massI: number, kindI: BodyKind, massJ: number, kindJ: BodyKind, distance: number): number {
  if (!(distance > 0)) return lawWeights(massI, kindI, massJ, kindJ, distance).pn;
  const compactness = (massI + massJ) / distance;
  // Below the switch-off compactness the weight is zero whatever the kinds are. The margin of
  // one part in a thousand keeps this test clear of how the contract rounds its logarithm.
  if (!(compactness > PN_COMPACTNESS_OFF * 0.999)) return 0;
  const forward = geodesicShare(massI, kindI, massJ, kindJ, distance);
  const reverse = geodesicShare(massJ, kindJ, massI, kindI, distance);
  if (forward >= 1 || reverse >= 1) return 0;
  if (forward === 0 && reverse === 0 && compactness >= PN_COMPACTNESS_ON * 1.001) return 1;
  return lawWeights(massI, kindI, massJ, kindJ, distance).pn;
}
