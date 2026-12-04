// The share of each law of motion for a pair of bodies, for use inside the force loops
// (architecture.md section 5.5). The rule itself is `lawWeights` in the contracts and exists
// only there.
//
// The one thing to know before changing anything: `lawWeights` returns a new object on every
// call, and the force loops may not allocate. So these functions answer by themselves only where
// the answer is certain to be exactly 0 or exactly 1 (far outside a band, on either side) and
// call `lawWeights` everywhere else, which is only inside a blend band. They compare against the
// contract's own constants, and tests/physics/nbody/weights.test.ts checks them against
// `lawWeights` over a hundred thousand random cases, the band edges included. If the contract's
// rule changes shape, change nothing here until that test fails.
import { GEODESIC_BLEND_M, GEODESIC_RANGE_M, LIGHT_RATIO, PN_COMPACTNESS_OFF, PN_COMPACTNESS_ON, lawWeights } from '../../contracts/physics';
import { type BodyKind } from '../../contracts/scene';

/** A rule giving one share of the laws for body I under body J at a distance; the arguments of `lawWeights`. */
export type ShareRule = (massI: number, kindI: BodyKind, massJ: number, kindJ: BodyKind, distance: number) => number;

/**
 * How much of body I's acceleration towards body J is the Kerr geodesic law: equal to
 * `lawWeights(massI, kindI, massJ, kindJ, distance).geodesic`. The Newtonian share is one minus
 * this.
 */
export function geodesicShare(massI: number, kindI: BodyKind, massJ: number, kindJ: BodyKind, distance: number): number {
  if (kindJ !== 'blackhole' || !(massJ > 0) || !(massI < LIGHT_RATIO * massJ)) return 0;
  const x = distance / massJ;
  if (x <= GEODESIC_RANGE_M) return 1;
  if (x >= GEODESIC_BLEND_M) return 0;
  return lawWeights(massI, kindI, massJ, kindJ, distance).geodesic;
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
