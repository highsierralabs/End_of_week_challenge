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
  /**
   * Set when `expected` carries the weather: the altitude shift (m) of each day counted. The
   * candidate is then given every one of those days with its own sensitivity to the shift. Leave
   * it out when `expected` is the plain rate times the days.
   */
  shifts?: ArrayLike<number>;
  /** the days counted, when `shifts` is not given (otherwise taken from `expected / rate`) */
  days?: number;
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

/**
 * N ln(mu1/mu0) - (mu1 - mu0) for one bin, with the zero cases done as the mathematics says:
 * counts where the candidate expects none are impossible (minus infinity), counts where the
 * reference expects none are impossible for it (plus infinity), and no counts cost exactly the
 * expected number under the candidate and gain the one under the reference.
 */
export function poissonLogRatio(n: number, mu0: number, mu1: number): number {
  if (n <= 0) return mu0 - mu1;
  if (mu1 <= 0 && mu0 <= 0) return 0;
  if (mu1 <= 0) return -Infinity;
  if (mu0 <= 0) return Infinity;
  return n * Math.log(mu1 / mu0) - (mu1 - mu0);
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
  for (const { geom, reference, counts, expected, shifts, days } of detectors) {
    const per = geom.raysPerBin;
    for (let bin = 0; bin < geom.bins * geom.bins; bin++) {
      const rate0 = reference.rate[bin]!;
      if (!(rate0 > 0)) continue;
      // Does any sample of this bin go through the ball? If not the bin is as the reference says.
      let hit = false;
      for (let s = 0; s < per && !hit; s++) {
        const ray = geom.rays[bin * per + s]!;
        hit = ray.dir[1] > HORIZON_COS && rayCrossing(ray.origin, ray.dir, ball.shape, span);
      }
      if (!hit) continue;
      let rate1 = 0;
      let slope1 = 0;
      for (let s = 0; s < per; s++) {
        const k = bin * per + s;
        const ray = geom.rays[k]!;
        const cos = ray.dir[1];
        if (!(cos > HORIZON_COS)) continue;
        const through = rayCrossing(ray.origin, ray.dir, ball.shape, span);
        const x = through ? opacityAlong(ray.origin, ray.dir, withBall) : NaN;
        const r = through ? ray.g * table.flux(cos, x) * DAY_S : reference.rayRate[k]!;
        rate1 += r;
        slope1 += r * (through ? table.dLnFluxDh(cos, x) : reference.raySlope[k]!);
      }
      slope1 = rate1 > 0 ? slope1 / rate1 : 0;
      const mu0 = expected[bin]!;
      let mu1: number;
      if (shifts) {
        // every day counted, with the candidate's own response to that day's pressure
        let sum = 0;
        for (let d = 0; d < shifts.length; d++) sum += Math.exp(slope1 * shifts[d]!);
        mu1 = rate1 * sum;
      } else {
        mu1 = rate1 * (days ?? mu0 / rate0);
      }
      llr += poissonLogRatio(counts[bin]!, mu0, mu1);
    }
  }
  // `sigma` is a likelihood score, sign(LLR) * sqrt(2|LLR|): it equals a Gaussian sigma for large counts but is
  // not a calibrated significance (and is flattered when the candidate was chosen by searching).
  return { logLikelihoodRatio: llr, sigma: llr === 0 ? 0 : Math.sign(llr) * Math.sqrt(2 * Math.abs(llr)) };
}
