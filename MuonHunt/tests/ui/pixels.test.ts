import { describe, expect, it } from 'vitest';
import type { DetectorImage, Peak, SiteDef } from '../../src/contracts';
import {
  binValues, cellAt, cellUv, colorOf, drawRadiograph, duskColor, hostRock, NO_DATA, offAxisDeg, rockMeters,
  scaleFor, sigmaColor, totals,
} from '../../src/ui/pixels';

const BINS = 4;
const N = BINS * BINS;
const fill = (v: number): Float32Array => new Float32Array(N).fill(v);

function image(over: Partial<DetectorImage> = {}): DetectorImage {
  return {
    detectorId: 'A', bins: BINS, uMax: 1.25, days: 3, total: 480,
    counts: fill(30), expected: fill(30), sigma: fill(0), opacity: fill(100), impliedOpacity: fill(100),
    ...over,
  };
}

describe('colors', () => {
  it('is cyan for more muons and magenta for fewer, and quiet near zero', () => {
    const up = sigmaColor(6);
    const down = sigmaColor(-6);
    const flat = sigmaColor(0.1);
    expect(up[2]).toBeGreaterThan(up[0]);
    expect(up[1]).toBeGreaterThan(up[0]);
    expect(down[0]).toBeGreaterThan(down[1]);
    expect(down[2]).toBeGreaterThan(down[1]);
    const brightness = (c: number[]): number => c[0]! + c[1]! + c[2]!;
    expect(brightness(flat)).toBeLessThan(brightness(sigmaColor(3)));
    expect(brightness(sigmaColor(3))).toBeLessThan(brightness(up));
  });

  it('is symmetric in strength', () => {
    const brightness = (c: number[]): number => c[0]! + c[1]! + c[2]!;
    expect(Math.abs(brightness(sigmaColor(4)) - brightness(sigmaColor(-4)))).toBeLessThan(120);
  });

  it('runs the dusk ramp dark to bright', () => {
    expect(duskColor(0)[0]).toBeLessThan(duskColor(1)[0]);
    expect(duskColor(-3)).toEqual(duskColor(0));
    expect(duskColor(3)).toEqual(duskColor(1));
  });

  it('shows no data as its own color', () => {
    const scale = { min: 0, max: 10 };
    expect(colorOf(Number.NaN, 'counts', scale)).toEqual(NO_DATA);
    expect(colorOf(5, 'counts', scale)).not.toEqual(NO_DATA);
  });

  it('makes little rock bright in the thickness picture: more muons get through', () => {
    const scale = { min: 0, max: 100 };
    const thin = colorOf(5, 'thickness', scale);
    const thick = colorOf(95, 'thickness', scale);
    expect(thin[0] + thin[1] + thin[2]).toBeGreaterThan(thick[0] + thick[1] + thick[2]);
  });
});

describe('values', () => {
  it('has no values before anything is counted, or below the horizon', () => {
    expect(binValues(image({ days: 0 }), 'sigma', 2.2).every(Number.isNaN)).toBe(true);
    const below = image();
    below.opacity[0] = Number.NaN;
    const v = binValues(below, 'counts', 2.2);
    expect(Number.isNaN(v[0]!)).toBe(true);
    expect(v[1]).toBe(30);
  });

  it('shows the field of each mode', () => {
    const img = image({ sigma: fill(2), expected: fill(7), impliedOpacity: fill(22000) });
    expect(binValues(img, 'sigma', 2.2)[0]).toBe(2);
    expect(binValues(img, 'expected', 2.2)[0]).toBe(7);
    // 100 m of 2.2 g/cm^3 rock is 100 * 100 cm * 2.2 = 22,000 g/cm^2
    expect(binValues(img, 'thickness', 2.2)[0]).toBeCloseTo(100);
    expect(rockMeters(22000, 2.2)).toBeCloseTo(100);
    expect(rockMeters(220, 2.2)).toBeCloseTo(1);
  });

  it('scales counted and expected together, so they compare', () => {
    const img = image({ counts: fill(10), expected: fill(40) });
    expect(scaleFor(img, 'counts', 2.2)).toEqual(scaleFor(img, 'expected', 2.2));
    expect(scaleFor(img, 'counts', 2.2).max).toBe(40);
    expect(scaleFor(img, 'sigma', 2.2)).toEqual({ min: -6, max: 6 });
  });

  it('holds the thickness scale still while counts come in', () => {
    const a = scaleFor(image({ impliedOpacity: fill(10) }), 'thickness', 2.2);
    const b = scaleFor(image({ impliedOpacity: fill(900) }), 'thickness', 2.2);
    expect(a).toEqual(b);
  });

  it('names the host rock from the first solid body', () => {
    const site = {
      known: [
        { id: 'void', material: 'air', shape: { kind: 'box', center: [0, 0, 0], size: [1, 1, 1] } },
        { id: 'stone', material: 'limestone', shape: { kind: 'box', center: [0, 0, 0], size: [9, 9, 9] } },
      ],
    } as unknown as SiteDef;
    expect(hostRock(site)).toEqual({ name: 'limestone', density: 2.2 });
  });
});

describe('totals', () => {
  it('compares everything counted with everything expected, above the horizon', () => {
    const t = totals(image({ counts: fill(31), expected: fill(30) }))!;
    expect(t.counted).toBe(31 * N);
    expect(t.expected).toBe(30 * N);
    expect(t.percent).toBeCloseTo((31 / 30 - 1) * 100, 4);
    expect(t.uncertainty).toBeCloseTo(100 / Math.sqrt(30 * N), 6);
  });

  it('shrinks its uncertainty as counts grow, so a uniform offset shows', () => {
    const small = totals(image({ counts: fill(31), expected: fill(30) }))!;
    const big = totals(image({ counts: fill(31e4), expected: fill(30e4) }))!;
    expect(big.uncertainty).toBeLessThan(small.uncertainty / 50);
    expect(big.percent / big.uncertainty).toBeGreaterThan(20);
  });

  it('skips squares below the horizon and has nothing before counting', () => {
    const img = image({ counts: fill(10), expected: fill(10) });
    img.opacity[0] = Number.NaN;
    img.counts[0] = 9999;
    expect(totals(img)!.counted).toBe(10 * (N - 1));
    expect(totals(image({ days: 0 }))).toBeNull();
    expect(totals(image({ expected: fill(0) }))).toBeNull();
  });
});

describe('geometry of the picture', () => {
  it('finds the bin under a point, with the bottom row first', () => {
    expect(cellAt(1, 1, 100, 4)).toEqual({ ix: 0, iy: 3 });
    expect(cellAt(99, 99, 100, 4)).toEqual({ ix: 3, iy: 0 });
    expect(cellAt(-5, 500, 100, 4)).toEqual({ ix: 0, iy: 0 });
  });

  it('gives the coordinates of a bin middle: left is negative u, bottom is negative v', () => {
    expect(cellUv({ ix: 0, iy: 0 }, 4, 1)).toEqual({ u: -0.75, v: -0.75 });
    expect(cellUv({ ix: 3, iy: 3 }, 4, 1)).toEqual({ u: 0.75, v: 0.75 });
  });

  it('measures the angle off the axis from the tangents', () => {
    expect(offAxisDeg(0, 0)).toBe(0);
    expect(offAxisDeg(1, 0)).toBeCloseTo(45);
    expect(offAxisDeg(1, 1)).toBeCloseTo(54.74, 1);
  });
});

/** A canvas context that remembers what was asked of it. */
function recorder() {
  const log: Record<string, number> = {};
  const fills: string[] = [];
  const texts: string[] = [];
  const target: Record<string, unknown> = {
    fillStyle: '',
    measureText: () => ({ width: 30 }),
    fillText: (t: string) => { texts.push(t); log.fillText = (log.fillText ?? 0) + 1; },
    fillRect: () => { log.fillRect = (log.fillRect ?? 0) + 1; fills.push(String(target.fillStyle)); },
  };
  const ctx = new Proxy(target, {
    get: (t, key: string) => (key in t ? t[key] : () => { log[key] = (log[key] ?? 0) + 1; }),
    set: (t, key: string, value) => { t[key] = value; return true; },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, log, fills, texts };
}

describe('drawRadiograph', () => {
  const base = { density: 2.2, ratio: 1 };

  it('paints one block per bin, crisp', () => {
    const { ctx, log } = recorder();
    drawRadiograph(ctx, 80, image(), { ...base, mode: 'counts', detail: false });
    expect(log.fillRect).toBe(N);
    expect(log.arc ?? 0).toBe(0);
  });

  it('marks a strong excess with a ring and a deficit with a slash, so color is not the only cue', () => {
    const sigma = fill(0);
    sigma[5] = 6;
    sigma[10] = -6;
    const { ctx, log } = recorder();
    drawRadiograph(ctx, 80, image({ sigma }), { ...base, mode: 'sigma', detail: true });
    // one ring for the excess (the guide circles are drawn as arcs too, two of them at most)
    expect(log.arc).toBeGreaterThanOrEqual(1);
    expect(log.lineTo).toBeGreaterThanOrEqual(1);
    expect(log.stroke).toBeGreaterThanOrEqual(2);
  });

  it('labels the strongest patches with their significance', () => {
    const peak: Peak = {
      detectorId: 'A', origin: [0, 0, 0], direction: [0, 1, 0], sigma: 12.34, sign: -1, u: 0.2, v: -0.3,
    };
    const { ctx, texts } = recorder();
    drawRadiograph(ctx, 200, image(), { ...base, mode: 'sigma', detail: true, peaks: [peak] });
    expect(texts).toContain('−12.3σ');
  });

  it('says what a band below the horizon is', () => {
    const img = image();
    for (let ix = 0; ix < BINS; ix++) img.opacity[ix] = Number.NaN;
    const { ctx, texts } = recorder();
    drawRadiograph(ctx, 80, img, { ...base, mode: 'counts', detail: true });
    expect(texts.some((t) => t.includes('below the horizon'))).toBe(true);
  });

  it('draws a cursor without failing at the corners', () => {
    const { ctx } = recorder();
    for (const cursor of [{ ix: 0, iy: 0 }, { ix: 3, iy: 3 }]) {
      expect(() => drawRadiograph(ctx, 80, image(), { ...base, mode: 'sigma', detail: true, cursor })).not.toThrow();
    }
  });
});
