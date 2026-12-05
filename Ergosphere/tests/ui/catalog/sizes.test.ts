// Tests of the size strip (plan T18): the horizon widths, where each mark falls on the
// logarithmic line, and the sentence that compares the chosen hole with a familiar length.
import { describe, expect, it } from 'vitest';
import { AU_M, C_M_S, GM_SUN_M3_S2, R_SUN_M } from '../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { type KnownHole } from '../../../src/data/types';
import { CITY_KM, aboutKm, comparison, horizonWidthKm, openKnownHole, sizeReferences, sizeStrip, spunSentence, spunWidthKm } from '../../../src/ui/catalog/sizes';

const byId = (id: string): KnownHole => KNOWN_HOLES.find((h) => h.id === id)!;
const sun = (solarMasses: number): KnownHole => ({ ...byId('gaia-bh1'), id: 'test', name: 'Test', mass: { ...byId('gaia-bh1').mass, value: solarMasses }, spin: null });

describe('horizon widths', () => {
  it('is twice the Schwarzschild radius for a hole that does not spin', () => {
    // The horizon of a hole with no spin is at r = 2 G M / c^2 (Bardeen, Press and Teukolsky
    // 1972, ApJ 178, 347, eq. 2.6 with a = 0; Schwarzschild 1916). For the Sun's nominal
    // G M (IAU 2015 Resolution B3) that is 2.953 km, so the width is 5.906 km per solar mass.
    const perSun = (4 * GM_SUN_M3_S2) / (C_M_S * C_M_S) / 1e3;
    expect(perSun).toBeCloseTo(5.906, 2);
    expect(horizonWidthKm(sun(1))).toBeCloseTo(perSun, 9);
    expect(horizonWidthKm(sun(10))).toBeCloseTo(10 * perSun, 8);
    const sgr = byId('sgr-a-star');
    expect(horizonWidthKm(sgr)).toBeCloseTo(sgr.mass.value * perSun, 3);
  });

  it('is smaller with spin, and half at the most spin possible', () => {
    // r+ = M + sqrt(M^2 - a^2) (the same eq. 2.6): M at a = M, against 2 M at a = 0.
    const grs = byId('grs-1915-105');
    const chi = grs.spin!.value;
    expect(spunWidthKm(grs)! / horizonWidthKm(grs)).toBeCloseTo((1 + Math.sqrt(1 - chi * chi)) / 2, 12);
    expect(spunWidthKm({ ...grs, spin: { ...grs.spin!, value: 1 } })! / horizonWidthKm(grs)).toBeCloseTo(0.5, 12);
    expect(spunWidthKm(byId('sgr-a-star'))).toBeNull();
  });

  it('calls a lower limit on the spin an upper limit on the width', () => {
    expect(spunSentence(byId('cygnus-x-1'))).toMatch(/^With a spin of at least 0\.9985, it is at most about \d+ km across\.$/);
    expect(spunSentence(byId('grs-1915-105'))).toMatch(/^With its spin of 0\.98, it is about \d+ km across\.$/);
    expect(spunSentence(byId('gaia-bh3'))).toBeNull();
  });
});

describe('familiar lengths', () => {
  it('takes them from the data and the unit contract, smallest first', () => {
    const refs = sizeReferences();
    expect(refs.map((r) => r.id)).toEqual(['city', 'earth', 'sun', 'mercury-orbit', 'neptune-orbit']);
    for (let i = 1; i < refs.length; i++) expect(refs[i]!.km).toBeGreaterThan(refs[i - 1]!.km);
    expect(refs[0]!.km).toBe(CITY_KM);
    expect(refs[2]!.km).toBe((2 * R_SUN_M) / 1e3);
    // The Earth's mean radius is 6371 km and Neptune's orbit is 30.07 au in semi-major axis
    // (JPL, through src/data/solarsystem.ts): loose bounds, the values are the data's business.
    expect(refs[1]!.km).toBeGreaterThan(12_700);
    expect(refs[1]!.km).toBeLessThan(12_800);
    expect(refs[4]!.km / (AU_M / 1e3)).toBeGreaterThan(60);
    expect(refs[4]!.km / (AU_M / 1e3)).toBeLessThan(60.3);
  });
});

describe('words for a length', () => {
  it('rounds to two digits and names the thousands', () => {
    expect(aboutKm(52.8)).toBe('53 km');
    expect(aboutKm(839)).toBe('840 km');
    expect(aboutKm(12_742)).toBe('13,000 km');
    expect(aboutKm(1_391_400)).toBe('1.4 million km');
    expect(aboutKm(2.538e7)).toBe('25 million km');
    expect(aboutKm(3.84e10)).toBe('38 billion km');
    expect(aboutKm(999_600)).toBe('1 million km');
    expect(aboutKm(Number.NaN)).toBe('no length');
  });

  it('compares with the widest familiar length that is not wider', () => {
    const refs = sizeReferences();
    expect(comparison(60, refs)).toBe('about 2 times the width of a large city');
    expect(comparison(refs[2]!.km * 18.2, refs)).toBe('about 18 times the width of the Sun');
    expect(comparison(refs[2]!.km * 1.05, refs)).toBe('about the width of the Sun');
    expect(comparison(15, refs)).toBe('about 50 percent of the width of a large city');
  });
});

describe('the strip', () => {
  const model = sizeStrip(KNOWN_HOLES, 'sgr-a-star');

  it('places every mark inside the strip, in order of size', () => {
    const marks = [...model.references, ...model.holes];
    for (const mark of marks) {
      expect(mark.x).toBeGreaterThan(0);
      expect(mark.x).toBeLessThan(1);
    }
    const sorted = [...marks].sort((a, b) => a.km - b.km);
    for (let i = 1; i < sorted.length; i++) expect(sorted[i]!.x).toBeGreaterThanOrEqual(sorted[i - 1]!.x);
    expect(model.holes).toHaveLength(KNOWN_HOLES.length);
  });

  it('is logarithmic: equal ratios are equal steps', () => {
    const d = model.decades;
    expect(d.length).toBeGreaterThan(8);
    for (let i = 2; i < d.length; i++) expect(d[i]!.x - d[i - 1]!.x).toBeCloseTo(d[1]!.x - d[0]!.x, 12);
    const refs = model.references;
    const step = (model.hi - model.lo);
    expect((refs[2]!.x - refs[1]!.x) * step).toBeCloseTo(Math.log10(refs[2]!.km / refs[1]!.km), 12);
  });

  it('picks out the chosen hole and says how big it is', () => {
    expect(model.holes.filter((h) => h.selected).map((h) => h.id)).toEqual(['sgr-a-star']);
    expect(model.sentence).toBe('Without spin, the horizon of Sagittarius A* is about 25 million km across: about 18 times the width of the Sun.');
    expect(sizeStrip(KNOWN_HOLES, 'm87-star').sentence).toMatch(/times the width of Neptune’s orbit\.$/);
    expect(sizeStrip(KNOWN_HOLES, 'gaia-bh2').sentence).toMatch(/the width of a large city\.$/);
    expect(sizeStrip(KNOWN_HOLES, null).sentence).toBeNull();
    expect(sizeStrip(KNOWN_HOLES, 'cygnus-x-1').sentence).toMatch(/at most about \d+ km across\.$/);
  });
});

describe('the hole the strip compares first (visitor QA 3)', () => {
  it('is the known hole of the open scene, the heaviest if several, and none for a scene without one', () => {
    const meta = [
      { id: 'star-1', kind: 'star' },
      { id: 'ton-618', kind: 'blackhole' },
      { id: 'my-hole', kind: 'blackhole' },
      { id: 'sgr-a-star', kind: 'blackhole' },
    ];
    const mass = [1, 4e10, 1e12, 4e6];
    expect(openKnownHole(KNOWN_HOLES, meta, (i) => mass[i]!)).toBe('ton-618');
    expect(openKnownHole(KNOWN_HOLES, meta.slice(0, 1), () => 1)).toBeNull();
    expect(openKnownHole(KNOWN_HOLES, [{ id: 'my-hole', kind: 'blackhole' }], () => 10)).toBeNull();
    expect(openKnownHole(KNOWN_HOLES, null, () => 0)).toBeNull();
  });
});