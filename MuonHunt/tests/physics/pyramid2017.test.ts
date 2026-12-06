// An order-of-magnitude check against a measurement. K. Morishima et al., "Discovery of a big void
// in Khufu's Pyramid by observation of cosmic-ray muons", Nature (2017),
// doi:10.1038/nature24647, preprint arXiv:1711.01576: nuclear emulsion films with an effective
// area of 0.45 m^2 accumulated 4.4 million muon tracks in 98 days at position NE1, a niche beside
// the Queen's chamber; the paper gives the angular acceptance as about |tan theta| <= 1.3 and the
// pyramid as 139 m high and 230 m wide.
//
// The model here is a plain limestone pyramid with no rooms or passages, a point detector 21 m up
// near the middle, and no efficiency loss, so only agreement within a factor of 2 is asked.
import { describe, expect, it } from 'vitest';
import { DAY_S, MATERIALS, type Body, type Vec3 } from '../../src/contracts';
import { detectorFrame, directionFor, opacityAlong } from '../../src/geometry';
import { createFluxTable } from '../../src/physics';

const pyramid: Body = {
  id: 'pyramid',
  material: 'limestone',
  shape: { kind: 'pyramid', base: [0, 0, 0], halfWidth: 115, height: 139 },
};

/** Muons expected on a flat horizontal film; `accept` says which directions (u, v) it records. */
function expectedMuons(accept: (u: number, v: number) => boolean): number {
  const origin: Vec3 = [0, 21, 0];
  const frame = detectorFrame({ azimuthDeg: 90, tiltDeg: 0 });
  const table = createFluxTable(60);
  const areaM2 = 0.45;
  const days = 98;
  const uMax = 1.3;
  const n = 130;
  const du = (2 * uMax) / n;
  let rate = 0; // muons per second
  for (let iy = 0; iy < n; iy++) {
    for (let ix = 0; ix < n; ix++) {
      const u = -uMax + (ix + 0.5) * du;
      const v = -uMax + (iy + 0.5) * du;
      if (!accept(u, v)) continue;
      const dir = directionFor(frame, u, v);
      // a flat film: area x cos(angle to its normal) x solid angle
      const g = (areaM2 * du * du) / (1 + u * u + v * v) ** 2;
      rate += table.flux(dir[1], opacityAlong(origin, dir, [pyramid])) * g;
    }
  }
  return rate * days * DAY_S;
}

describe('the 2017 pyramid', () => {
  it('expects the number of muons the emulsion saw, within a factor of 2', () => {
    expect(MATERIALS.limestone.density).toBe(2.2); // the density the paper's simulation used
    const square = expectedMuons(() => true); // |u|, |v| <= 1.3
    const cone = expectedMuons((u, v) => u * u + v * v <= 1.3 * 1.3); // tan(zenith) <= 1.3
    console.log(`2017 pyramid: expected ${(square / 1e6).toFixed(2)} million muons for |u|,|v| <= 1.3, ${(cone / 1e6).toFixed(2)} million for a cone tan <= 1.3 (measured: about 4.4 million)`);
    for (const total of [square, cone]) {
      expect(total).toBeGreaterThan(2.2e6);
      expect(total).toBeLessThan(8.8e6);
    }
  });
});
