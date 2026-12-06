// The test of one candidate body against "nothing there" (plan T02, architecture 4):
//   ln L1/L0 = sum over bins of N ln(mu1/mu0) - (mu1 - mu0),
// reported also as sign * sqrt(|2 ln L1/L0|). For a body fixed beforehand that is the usual
// "number of sigma"; for a body moved about until the number is largest it overstates the case.
import { DAY_S, type Body, type Hypothesis, type HypothesisResult } from '../contracts';
import { opacityAlong, rayCrossing } from '../geometry';
import { HORIZON_COS, type FluxTable } from '../physics';
import type { DetectorGeometry, Expectation } from './expectation';

/** One detector's data, as the analysis sees it. */
export interface DetectorData {
  geom: DetectorGeometry;
  /** the expectation for the known structure */
  reference: Expectation;
  /** muons counted per bin */
  counts: ArrayLike<number>;
  /** muons expected per bin for the known structure over the same days */
  expected: ArrayLike<number>;
}

/** The body a claim stands for: a ball of air (void) or of ore (dense). */
export function hypothesisBody(h: Hypothesis): Body {
  const r = h.radiusM;
  return {
    id: 'hypothesis',
    material: h.sign === 'void' ? 'air' : 'ore',
    shape: { kind: 'ellipsoid', center: h.center, radii: [r, r, r] },
  };
}

export function hypothesisTest(
  detectors: readonly DetectorData[],
  known: readonly Body[],
  h: Hypothesis,
  table: FluxTable,
): HypothesisResult {
  const ball = hypothesisBody(h);
  const withBall = [...known, ball];
  const span = [0, 0];
  let llr = 0;
  for (const { geom, reference, counts, expected } of detectors) {
    const per = geom.raysPerBin;
    for (let bin = 0; bin < geom.bins * geom.bins; bin++) {
      const mu0 = expected[bin]!;
      const rate0 = reference.rate[bin]!;
      if (!(mu0 > 0) || !(rate0 > 0)) continue;
      let rate1 = rate0;
      for (let s = 0; s < per; s++) {
        const k = bin * per + s;
        const ray = geom.rays[k]!;
        const cos = ray.dir[1];
        if (!(cos > HORIZON_COS) || !rayCrossing(ray.origin, ray.dir, ball.shape, span)) continue;
        const x = opacityAlong(ray.origin, ray.dir, withBall);
        rate1 += ray.g * table.flux(cos, x) * DAY_S - reference.rayRate[k]!;
      }
      if (rate1 === rate0) continue;
      const ratio = Math.max(1e-12, rate1 / rate0);
      llr += counts[bin]! * Math.log(ratio) - mu0 * (ratio - 1);
    }
  }
  return { logLikelihoodRatio: llr, sigma: Math.sign(llr) * Math.sqrt(2 * Math.abs(llr)) };
}
