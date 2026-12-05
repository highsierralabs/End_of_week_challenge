// The wave displays' sizes, exaggeration, label and grid shapes (plan T26): pure parts of
// src/render/gw, checked without a GPU.
import { describe, expect, it } from 'vitest';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_VEL } from '../../../src/contracts/sim';
import { createGwTexture, packHistory, packedTexels } from '../../../src/render/gw/field';
import { RING_SEGMENTS, SEGMENT_FILL, latticeRings, planeLattice } from '../../../src/render/gw/geometry';
import {
  FAR_FIELD_FULL,
  GRID_HALF_CELLS,
  SHOWN_STRAIN,
  SPACING_PER_WAVELENGTH,
  autoExaggeration,
  createScales,
  peakQdd,
  radiiOf,
  roundSig2,
  stepScales,
  waveOmegaOf,
} from '../../../src/render/gw/scale';
import { orbitNormal, pairCentre, pairNormal, radiatingPair } from '../../../src/render/gw/shared';
import { GRID_END_ON_FADE, GRID_INSIDE_FADE, GRID_SPAN_FADE, GRID_VERT } from '../../../src/render/gw/gw.glsl';
import { circularBinaryHistory, orbitalOmega, type CircularBinary } from '../../../src/render/gw/synthetic';
import { compactLabel, cornerLabel, factorText, labelLines, lengthText } from '../../../src/render/gw/text';

describe('the exaggeration', () => {
  it('is rounded to two significant figures', () => {
    expect(roundSig2(1234.5)).toBe(1200);
    expect(roundSig2(0.003149)).toBe(0.0031);
    expect(roundSig2(3.14e19)).toBe(3.1e19);
    expect(roundSig2(0)).toBe(0);
    expect(roundSig2(Number.NaN)).toBe(0);
  });

  it('prints exactly the factor it applies', () => {
    const s = createScales();
    for (const peak of [1e-3, 3.3e-2, 7.77e-9]) {
      stepScales(s, 1000, peak, null, 10, false);
      const line = labelLines({ grid: true, gridStyle: 'planes', slice: false, sliceScalar: 'plus', active: true, exaggeration: s.exaggeration, manual: s.manual, spacing: s.spacing, wavelength: 1000 })[0]!;
      expect(line).toContain(`drawn ${factorText(s.exaggeration)} times`);
      // The text read back is the number applied.
      const printed = Number(factorText(s.exaggeration).replace(/,/g, '').replace(' × 10', 'e').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => String('⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(c))));
      expect(printed).toBe(s.exaggeration);
    }
  });

  it('makes the strain at the far-field radius look like the set fraction', () => {
    const rFull = 500;
    const q = 2;
    const e = autoExaggeration(q, rFull);
    // Half the exaggerated strain is the relative stretch drawn.
    expect((0.5 * e * (2 * q)) / rFull).toBeCloseTo(SHOWN_STRAIN, 12);
    expect(autoExaggeration(0, rFull)).toBe(0);
  });

  it('follows a manual setting exactly', () => {
    const s = stepScales(createScales(), 1000, 1e-3, 7, 0.016, false);
    expect(s.exaggeration).toBe(7);
    expect(s.manual).toBe(true);
  });

  it('glides with motion and steps with reduced motion', () => {
    const glide = createScales();
    stepScales(glide, 1000, 1e-3, null, 10, false);
    const before = glide.exaggeration;
    stepScales(glide, 1000, 1.3e-3, null, 0.1, false);
    expect(glide.gliding).toBeLessThan(before);
    expect(glide.gliding).toBeGreaterThan(before / 1.3);

    const step = createScales();
    stepScales(step, 1000, 1e-3, null, 10, true);
    const held = step.exaggeration;
    stepScales(step, 1000, 1.3e-3, null, 0.1, true);
    expect(step.exaggeration).toBe(held);
    stepScales(step, 1000, 4e-3, null, 0.1, true);
    expect(step.exaggeration).toBe(roundSig2(autoExaggeration(4e-3, radiiOf(step.spacing).full)));
  });

  it('at a factor of one, GW150914 would not visibly move the grid', () => {
    // GW150914-like pair (36 and 29 solar masses) at 6 total masses apart, near the last stable
    // orbit, where the strain near the source is largest before the merger.
    const M = 65;
    const b: CircularBinary = { m1: 36, m2: 29, a: 6 * M, dt: (2 * Math.PI) / Math.sqrt(M / (6 * M) ** 3) / 64, count: 400 };
    const h = circularBinaryHistory(b);
    const lambda = Math.PI / orbitalOmega(b);
    const rFull = lambda * FAR_FIELD_FULL;
    const strain = (2 * peakQdd(h, h.t0 + (h.count - 1) * h.dt, rFull, 2 * lambda)) / rFull;
    // A square's corner moves by half the strain times its half-side: as a fraction of the side,
    // a quarter of the strain.
    const fraction = 0.25 * strain;
    expect(fraction).toBeGreaterThan(0);
    // The grid spans the view in about twenty squares, so a square is under 100 pixels on any
    // screen here; under half a pixel is not visible. Measured: about 2.5e-3 of a square.
    expect(fraction * 100).toBeLessThan(0.5);
  });
});

describe('the scale', () => {
  it('reads the wave frequency off the history when no system gives it', () => {
    const b: CircularBinary = { m1: 1, m2: 1, a: 20, dt: 0.7, count: 200 };
    expect(waveOmegaOf(circularBinaryHistory(b)) / (2 * orbitalOmega(b))).toBeCloseTo(1, 5);
    expect(waveOmegaOf({ ...circularBinaryHistory(b), waveOmega: 0.25 } as never)).toBe(0.25);
  });

  it('chooses a quarter wavelength spacing and changes it only past the hysteresis', () => {
    const s = createScales();
    stepScales(s, 1000, 1e-3, null, 0.016, false);
    expect(s.spacing).toBe(1000 * SPACING_PER_WAVELENGTH);
    stepScales(s, 800, 1e-3, null, 0.016, false);
    expect(s.spacingGoal).toBe(250);
    stepScales(s, 600, 1e-3, null, 0.016, false);
    expect(s.spacingGoal).toBe(150);
    // Gliding: part of the way there after one frame, all of it with reduced motion.
    expect(s.spacing).toBeLessThan(250);
    expect(s.spacing).toBeGreaterThan(150);
    stepScales(s, 600, 1e-3, null, 0.016, true);
    expect(s.spacing).toBe(150);
    const r = radiiOf(150);
    expect(r.wavelength).toBe(600);
    expect(r.outer).toBe(150 * GRID_HALF_CELLS);
  });
});

describe('the label', () => {
  it('formats factors and lengths', () => {
    expect(factorText(1234)).toBe('1,200');
    expect(factorText(4.2)).toBe('4.2');
    expect(factorText(3.1e19)).toBe('3.1 × 10¹⁹');
    expect(factorText(9.96e7)).toBe('1.0 × 10⁸');
    // One sim length is about 1.477 km.
    expect(lengthText(1000)).toBe('1,500 km');
    expect(lengthText(1e9)).toMatch(/au$/);
    expect(lengthText(1e14)).toMatch(/light years$/);
  });

  it('says nothing when both displays are off and says why when nothing radiates', () => {
    const base = { grid: false, gridStyle: 'planes', slice: false, sliceScalar: 'plus', active: true, exaggeration: 10, manual: false, spacing: 1, wavelength: 4 } as const;
    expect(labelLines(base)).toEqual([]);
    expect(labelLines({ ...base, slice: true, active: false })[0]).toMatch(/nothing in this scene is radiating/);
    expect(labelLines({ ...base, grid: true }).join(' ')).toMatch(/Illustration/);
  });

  it('is compact on a small picture: one short line per display, the same factor (visitor QA 3)', () => {
    const base = { grid: true, gridStyle: 'planes', slice: true, sliceScalar: 'plus', active: true, exaggeration: 370, manual: false, spacing: 2500, wavelength: 10000, compact: true } as const;
    const lines = labelLines(base);
    expect(lines).toEqual([`Grid: strain 370 times larger, lines ${lengthText(2500)} apart.`, 'Slice: orange stretched, blue squeezed.']);
    const full = labelLines({ ...base, compact: false });
    expect(full.length).toBe(4);
    // Shorter than the full label by more than half, line for line the widest.
    expect(Math.max(...lines.map((l) => l.length))).toBeLessThan(0.75 * Math.max(...full.map((l) => l.length)));
    expect(labelLines({ ...base, active: false })).toEqual(['Waves: nothing is radiating yet.']);
    // A phone held sideways (915 by 412 CSS pixels) and upright take it; the default 1440 by 900 does not.
    expect(compactLabel(915, 412)).toBe(true);
    expect(compactLabel(412, 915)).toBe(true);
    expect(compactLabel(1440, 900)).toBe(false);
  });

  it('is one line in a corner on a short picture (polish rev 2026-12-05)', () => {
    const base = { grid: true, gridStyle: 'planes', slice: true, sliceScalar: 'plus', active: true, exaggeration: 370, manual: false, spacing: 2500, wavelength: 10000, compact: true, corner: true } as const;
    expect(labelLines(base)).toEqual(['Strain 370 times larger; orange stretched, blue squeezed.']);
    expect(labelLines({ ...base, slice: false })).toEqual([`Strain 370 times larger; lines ${lengthText(2500)} apart.`]);
    expect(labelLines({ ...base, grid: false })).toEqual(['Slice: orange stretched, blue squeezed.']);
    expect(labelLines({ ...base, active: false })).toEqual(['Waves: nothing is radiating yet.']);
    // Short enough for the corner left of the hint at the top of a phone held sideways.
    expect(labelLines(base)[0]!.length).toBeLessThan(60);
    // A phone held sideways takes it; upright and the default 1440 by 900 do not.
    expect(cornerLabel(915, 412)).toBe(true);
    expect(cornerLabel(412, 915)).toBe(false);
    expect(cornerLabel(1440, 900)).toBe(false);
  });
});

describe('the grid shapes', () => {
  it('is a lattice in three planes, each line a pair of vertices about its own centre (Rev 3)', () => {
    const g = planeLattice(GRID_HALF_CELLS);
    expect(g.count % 2).toBe(0);
    expect(g.count).toBeGreaterThan(0);
    for (let v = 0; v < g.count; v += 2) {
      const at = (arr: Float32Array, k: number, i: number) => arr[(v + k) * 3 + i]!;
      // Both ends share a centre and sit symmetrically about it, SEGMENT_FILL of a spacing apart.
      for (let i = 0; i < 3; i++) {
        expect(at(g.cell, 0, i)).toBe(at(g.cell, 1, i));
        expect(at(g.corner, 0, i)).toBeCloseTo(-at(g.corner, 1, i), 6);
      }
      expect(Math.hypot(at(g.corner, 0, 0), at(g.corner, 0, 1), at(g.corner, 0, 2)) * 2).toBeCloseTo(SEGMENT_FILL, 6);
      // The normal is one axis, the one along which the centre and the offset are both zero.
      const n = [0, 1, 2].map((i) => at(g.normal, 0, i));
      expect(n.filter((x) => x === 1).length).toBe(1);
      const k = n.indexOf(1);
      expect(at(g.cell, 0, k)).toBe(0);
      expect(at(g.corner, 0, k)).toBe(0);
      // No line runs through the source or along the line where two planes cross, and the
      // lattice is a disc of GRID_HALF_CELLS.
      const r = Math.hypot(at(g.cell, 0, 0), at(g.cell, 0, 1), at(g.cell, 0, 2));
      expect(r).toBeGreaterThan(0.4);
      expect(r).toBeLessThanOrEqual(GRID_HALF_CELLS + 1e-9);
    }
    // Neighbouring lines meet near a lattice point: the ends of two lines along one axis are
    // 1 - SEGMENT_FILL of a spacing apart there.
    expect(1 - SEGMENT_FILL).toBeLessThan(0.2);
  });

  it('has rings in a ball, none at the source', () => {
    const g = latticeRings(GRID_HALF_CELLS);
    expect(g.count % (RING_SEGMENTS * 2)).toBe(0);
    for (let v = 0; v < g.count; v++) {
      const r = Math.hypot(g.cell[v * 3]!, g.cell[v * 3 + 1]!, g.cell[v * 3 + 2]!);
      expect(r).toBeGreaterThan(0);
      expect(r).toBeLessThanOrEqual(GRID_HALF_CELLS + 1e-9);
    }
  });
});

describe('the orbit plane', () => {
  it('is the plane of the pair, kept when there is none', () => {
    const state = new Float64Array(2 * BODY_STRIDE);
    state[OFF_MASS] = 2;
    state[OFF_POS] = 1;
    state[OFF_VEL + 2] = 0.3;
    state[BODY_STRIDE + OFF_MASS] = 2;
    state[BODY_STRIDE + OFF_POS] = -1;
    state[BODY_STRIDE + OFF_VEL + 2] = -0.3;
    // Positions along x, velocities along z: the plane is xz, its normal along -y.
    const n = orbitNormal(state, 2, [0, 0, 1]);
    expect(n[1]).toBeCloseTo(-1, 12);
    const one = new Float64Array(BODY_STRIDE);
    one[OFF_MASS] = 1;
    expect(orbitNormal(one, 1, [0, 0, 1])).toEqual([0, 0, 1]);
  });

  it('leaves a probe out, so a ship of unit mass does not tip the plane (Rev 2)', () => {
    // A pair of 2 + 2 in the x-y plane, and a probe of mass 1 far out moving along z: counted,
    // its angular momentum would turn the normal by most of a right angle.
    const state = new Float64Array(3 * BODY_STRIDE);
    state[OFF_MASS] = 2;
    state[OFF_POS] = 1;
    state[OFF_VEL + 1] = 0.5;
    state[BODY_STRIDE + OFF_MASS] = 2;
    state[BODY_STRIDE + OFF_POS] = -1;
    state[BODY_STRIDE + OFF_VEL + 1] = -0.5;
    state[2 * BODY_STRIDE + OFF_MASS] = 1;
    state[2 * BODY_STRIDE + OFF_POS + 1] = 400;
    state[2 * BODY_STRIDE + OFF_VEL + 2] = 0.5;
    const kinds = [{ kind: 'blackhole' }, { kind: 'blackhole' }, { kind: 'probe' }];
    const tipped = orbitNormal(state, 3, [0, 0, 1]);
    expect(Math.abs(tipped[2])).toBeLessThan(0.5);
    const n = orbitNormal(state, 3, [0, 0, 1], kinds);
    expect(n[2]).toBeCloseTo(1, 12);
  });

  it('hands the kit exactly cols x rows texels after a longer history (Rev 3)', () => {
    // A long history grows the buffer; a short one after it must not hand the kit the whole
    // buffer (it threw "need 8192 numbers, got 32768" and switched the wave layers off).
    const tex = createGwTexture();
    packHistory(tex, circularBinaryHistory({ m1: 1, m2: 1, a: 10, dt: 1, count: 4000 }));
    expect(packedTexels(tex).length).toBe(tex.cols * tex.rows * 4);
    packHistory(tex, circularBinaryHistory({ m1: 1, m2: 1, a: 10, dt: 1, count: 300 }));
    expect(tex.data.length).toBeGreaterThan(tex.cols * tex.rows * 4);
    expect(packedTexels(tex).length).toBe(tex.cols * tex.rows * 4);
  });

  it('packs a history into a texture the shader can index', () => {
    const h = circularBinaryHistory({ m1: 1, m2: 1, a: 10, dt: 1, count: 1500 });
    const t = packHistory(createGwTexture(), h);
    expect(t.rows).toBe(4);
    expect(t.count).toBe(1500);
    expect(t.data.length).toBeGreaterThanOrEqual(t.cols * t.rows * 4);
  });
});

describe('three or more massive bodies (Rev 4)', () => {
  /** Bodies on circular orbits in the x-y plane: [mass, x, y, z, vx, vy, vz]. */
  const stateOf = (bodies: readonly (readonly number[])[]): Float64Array => {
    const state = new Float64Array(bodies.length * BODY_STRIDE);
    bodies.forEach((b, i) => {
      const k = i * BODY_STRIDE;
      state[k + OFF_MASS] = b[0]!;
      for (let c = 0; c < 3; c++) {
        state[k + OFF_POS + c] = b[1 + c]!;
        state[k + OFF_VEL + c] = b[4 + c]!;
      }
    });
    return state;
  };
  // The three-hole scene's shape: two holes of 30 a distance 2a apart (a = 300), circling at
  // Kepler's rate, and a third of 20 four times farther out on an orbit tipped 40 degrees.
  const a = 300;
  const vIn = Math.sqrt(60 / (2 * a)) / 2;
  const R = 4 * 2 * a;
  const vOut = Math.sqrt(80 / R);
  const tip = (40 * Math.PI) / 180;
  const three = stateOf([
    [30, 0, -a, 0, vIn, 0, 0],
    [30, 0, a, 0, -vIn, 0, 0],
    [20, R, 0, 0, 0, vOut * Math.cos(tip), vOut * Math.sin(tip)],
  ]);

  it('finds the pair that radiates most, by the rating the wave system uses', () => {
    // Peters and Mathews 1963: power scales as mu^2 M^3 / r^5. The inner pair: mu 15, M 60,
    // r 600; the wide pair (third hole and one inner hole): mu 12, M 50, r about 2,470. The
    // inner pair is louder by about a factor of (15/12)^2 (60/50)^3 (2470/600)^5, some 3,000.
    const pair: [number, number] = [-1, -1];
    expect(radiatingPair(three, 3, pair)).toBe(true);
    expect(pair).toEqual([0, 1]);
    // A probe never counts; one massive body is not a pair.
    const withProbe = stateOf([[1, 0, 0, 0, 0, 0, 0], [5, 3, 0, 0, 0, 1, 0], [30, 2000, 0, 0, 0, 0.1, 0]]);
    expect(radiatingPair(withProbe, 3, pair, [{ kind: 'probe' }, { kind: 'probe' }, { kind: 'blackhole' }])).toBe(false);
    expect(radiatingPair(stateOf([[30, 0, 0, 0, 0, 0, 0]]), 1, pair)).toBe(false);
  });

  it('centres the grid on that pair and turns it with that pair, not with every orbit', () => {
    const centre = pairCentre(three, 0, 1, [9, 9, 9]);
    centre.forEach((c) => expect(c).toBeCloseTo(0, 12));
    // The barycentre of all three is a whole inner separation away: 20 R / 80 = 600.
    // The inner pair's plane is x-y (normal along -z for this sense of turning); the sum of all
    // angular momenta is tipped by the third hole's orbit, much the larger of the two.
    const n = pairNormal(three, 0, 1, [0, 0, 1]);
    expect(Math.abs(n[2])).toBeCloseTo(1, 12);
    const all = orbitNormal(three, 3, [0, 0, 1]);
    expect(Math.abs(all[2])).toBeLessThan(0.95);
    // With two bodies the pair's normal is the one orbitNormal gives.
    const two = stateOf([[2, 1, 0, 0, 0, 0, 0.3], [2, -1, 0, 0, 0, 0, -0.3]]);
    expect(pairNormal(two, 0, 1, [0, 0, 1])).toEqual(orbitNormal(two, 2, [0, 0, 1]).map((x) => x));
    // A head-on fall keeps the previous normal.
    const fall = stateOf([[2, 1, 0, 0, -0.1, 0, 0], [2, -1, 0, 0, 0.1, 0, 0]]);
    expect(pairNormal(fall, 0, 1, [0, 1, 0])).toEqual([0, 1, 0]);
  });

  it('fades lines that cross much of the picture, lines seen end on, and the whole grid seen from inside it', () => {
    expect(GRID_SPAN_FADE[0]).toBeLessThan(GRID_SPAN_FADE[1]);
    expect(GRID_END_ON_FADE[0]).toBeLessThan(GRID_END_ON_FADE[1]);
    expect(GRID_INSIDE_FADE[0]).toBeGreaterThanOrEqual(1);
    // Both ends of a line: the other end is displaced by -d.
    expect(GRID_VERT).toContain('vec3 q = u_src + c - x - d;');
    expect(GRID_VERT).toContain('spanFade * endFade * outside');
    // A lattice line seen from outside at the distance of the QA view (about 3.7 grid radii,
    // GW150914 zoomed out) is about 0.06 of the picture's height: under the fade.
    const fovY = (40 * Math.PI) / 180;
    const span = (SEGMENT_FILL / (3.7 * GRID_HALF_CELLS)) / (2 * Math.tan(fovY / 2));
    expect(span).toBeLessThan(GRID_SPAN_FADE[0]);
  });
});

