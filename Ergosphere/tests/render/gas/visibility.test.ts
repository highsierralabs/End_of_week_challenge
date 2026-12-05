// Rev 8 of plan T23 (visitor QA, 2026-12-05: torn stars mostly invisible): the display key from
// cells, the dimming of a picture covered by gas, the fade of splats as wide as the screen, and the
// disruption scenes' cameras that keep the debris in the picture.
import { describe, expect, it } from 'vitest';
import { R_SUN_M, SIM_LENGTH_M } from '../../../src/contracts/units';
import { mostBoundReturnTime, tidalRadius } from '../../../src/physics/tidal/index';
import {
  GAS_COVER_REF, GAS_KEY_CELLS, GAS_KEY_SPAN, GAS_TOP, SPLAT_FADE_FROM, SPLAT_FADE_TO, gasCoverTop, gasKeyGrid, gasKeyLog, gasStretch, gasTone, splatScreenFade,
} from '../../../src/render/gas/physics';
import { DEBRIS_VIEW_LEAD, debrisDirection, debrisViewDistance, scenarios } from '../../../src/render/gas/scenarios';

const SUN_RADIUS = R_SUN_M / SIM_LENGTH_M;

describe('the key of the gas picture (Rev 8)', () => {
  it('is set by the typical lit cell, not by one bright knot', () => {
    // A stream of 300 cells near 1e-6 and one knot of 1: the key stays near the stream.
    const logs = [...Array.from({ length: 300 }, (_, i) => Math.log(1e-6 * (1 + 0.5 * Math.sin(i)))), Math.log(1)];
    const key = Math.exp(gasKeyLog(logs));
    expect(key).toBeLessThan(1e-4);
    expect(key).toBeGreaterThan(1e-6);
    // The stream then shows at a good part of the tone curve's top; under the Rev 4 key (the
    // brightest sample, the knot) it was at the floor and showed nothing.
    expect(gasStretch(1e-6, 0, key)).toBeGreaterThan(0.2 * GAS_TOP);
    expect(gasStretch(1e-6, 0, 1)).toBeLessThan(1e-5);
  });

  it('is never more than GAS_KEY_SPAN decades under the brightest cell, and NaN without cells', () => {
    const logs = [...Array.from({ length: 1000 }, () => Math.log(1e-20)), Math.log(1)];
    expect(gasKeyLog(logs)).toBeGreaterThanOrEqual(-GAS_KEY_SPAN * Math.LN10 - 1e-12);
    expect(gasKeyLog([])).toBeNaN();
  });

  it('cuts the picture into at most GAS_KEY_CELLS cells that cover every pixel', () => {
    for (const [w, h] of [[1440, 900], [3840, 2400], [412 * 2.6, 915 * 2.6], [7680, 4320], [10, 10]] as const) {
      const g = gasKeyGrid(Math.round(w), Math.round(h));
      expect(g.cols).toBeLessThanOrEqual(GAS_KEY_CELLS[0] + 1);
      expect(g.rows).toBeLessThanOrEqual(GAS_KEY_CELLS[1] + 1);
      expect(g.cols * g.cell).toBeGreaterThanOrEqual(Math.round(w));
      expect(g.rows * g.cell).toBeGreaterThanOrEqual(Math.round(h));
    }
  });
});

describe('a picture covered by gas (Rev 8)', () => {
  it('keeps the full top up to GAS_COVER_REF of the cells lit and dims as the square root beyond', () => {
    expect(gasCoverTop(0)).toBe(1);
    expect(gasCoverTop(GAS_COVER_REF)).toBe(1);
    expect(gasCoverTop(1)).toBeCloseTo(Math.sqrt(GAS_COVER_REF), 12);
    // Gas at the key over the whole screen: no longer an opaque sheet near the top.
    expect(gasStretch(1e-6, 0, 1e-6, gasCoverTop(1))).toBeCloseTo(gasTone(1) * Math.sqrt(GAS_COVER_REF), 12);
    expect(gasStretch(1e-6, 0, 1e-6, gasCoverTop(1))).toBeLessThan(0.25);
  });
});

describe('splats as wide as the screen (Rev 8)', () => {
  it('keep their light up to SPLAT_FADE_FROM of the half height and none from SPLAT_FADE_TO', () => {
    expect(splatScreenFade(0.01)).toBe(1);
    expect(splatScreenFade(SPLAT_FADE_FROM)).toBe(1);
    expect(splatScreenFade(0.5 * (SPLAT_FADE_FROM + SPLAT_FADE_TO))).toBeCloseTo(0.5, 12);
    expect(splatScreenFade(SPLAT_FADE_TO)).toBe(0);
    // The QA disc of "Three stars" at 33 s spanned about 1.1 half heights.
    expect(splatScreenFade(1.1)).toBe(0);
  });
});

describe('the disruption scenes keep the debris in view (Rev 8)', () => {
  it('stand back to twice the semi-major axis of debris returning at the given time', () => {
    // A Sun-like star and a hole of 1e6: the most bound debris returns after about 41 days on an
    // orbit of semi-major axis r_t^2 / (2 R*) (Stone, Sari and Loeb 2013, eq. 3, Delta E = M R* / r_t^2,
    // and a = M / (2 Delta E)), about 2,360 M.
    const rt = tidalRadius(1e6, 1, SUN_RADIUS);
    const aMin = (rt * rt) / (2 * SUN_RADIUS);
    const d1 = debrisViewDistance(1e6, { mass: 1, radius: SUN_RADIUS }, 1);
    expect(d1 * Math.tan(0.4)).toBeCloseTo(2 * aMin, -1);
    // Kepler: a grows as the period to the 2/3.
    const d15 = debrisViewDistance(1e6, { mass: 1, radius: SUN_RADIUS }, 1.5);
    expect(d15 / d1).toBeCloseTo(Math.pow(1.5, 2 / 3), 9);
    expect(mostBoundReturnTime(1e6, 1, SUN_RADIUS)).toBeGreaterThan(0);
  });

  it('look along the outgoing branch of the orbit, away from the periapsis', () => {
    // A parabola about a unit mass with periapsis 1 on +x, seen at true anomaly -90 degrees
    // (r = 2, at (0, -2)), moving towards the periapsis: the debris leaves along -x.
    const h = { mass: 1, pos: [0, 0, 0] as [number, number, number], vel: [0, 0, 0] as [number, number, number] };
    const v = Math.sqrt(2 / 2);
    const out = debrisDirection(h, { pos: [0, -2, 0], vel: [v * Math.SQRT1_2, v * Math.SQRT1_2, 0] })!;
    expect(out[0]).toBeCloseTo(-1, 9);
    expect(out[1]).toBeCloseTo(0, 9);
  });

  it('give every disruption scene with gas a camera that frames its debris', () => {
    for (const id of ['tde-star-torn-apart', 'tde-three-stars', 'tde-partial', 'tde-red-giant', 'tde-white-dwarf', 'tde-deep-plunge']) {
      const s = scenarios.find((x) => x.id === id)!.build();
      const hole = s.bodies.find((b) => b.kind === 'blackhole')!;
      const star = s.bodies.find((b) => b.kind === 'star')!;
      expect(s.camera).not.toBeNull();
      const rt = tidalRadius(hole.mass, star.mass, star.kind === 'star' ? star.radius : 0);
      // At least a hundred tidal radii out for the stars of the 1e6 hole (was 8 to 80), and the lead at most half the half height.
      if (hole.mass === 1e6 && id !== 'tde-deep-plunge') expect(s.camera!.distance).toBeGreaterThan(100 * rt);
      const lead = Math.hypot(...s.camera!.offset);
      expect(lead).toBeLessThanOrEqual(DEBRIS_VIEW_LEAD * s.camera!.distance * Math.tan(0.4) * (1 + 1e-12));
    }
  });
});
