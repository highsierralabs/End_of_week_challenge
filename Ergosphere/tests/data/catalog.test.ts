// Sanity ranges for the catalogue, not values (the values are the papers' business, plan T09),
// plus the checks one table can make on another: a merger's energy budget, a star's period from
// its orbit and the hole's mass.
import { describe, expect, it } from 'vitest';
import { SPIN_MAX } from '../../src/contracts/physics';
import { fromSim } from '../../src/contracts/units';
import { KNOWN_HOLES } from '../../src/data/blackholes';
import { PLANETS } from '../../src/data/solarsystem';
import { S_STARS, sStarOrbit } from '../../src/data/sstars';
import { STAR_TYPES } from '../../src/data/stars';
import { HOLE_KINDS, inSimUnits, type KnownHole } from '../../src/data/types';

const hole = (id: string): KnownHole => {
  const h = KNOWN_HOLES.find((x) => x.id === id);
  if (!h) throw new Error(`no hole "${id}"`);
  return h;
};

describe('known black holes', () => {
  it('are the eleven of architecture section 5.9, with unique ids', () => {
    expect(KNOWN_HOLES.map((h) => h.id)).toEqual(['sgr-a-star', 'm87-star', 'cygnus-x-1', 'v404-cygni', 'grs-1915-105', 'gaia-bh1', 'gaia-bh2', 'gaia-bh3', 'ton-618', 'gw150914', 'gw190521']);
    for (const h of KNOWN_HOLES) {
      expect(HOLE_KINDS).toContain(h.kind);
      expect(h.name.length).toBeGreaterThan(0);
      expect(h.blurb.length, h.id).toBeGreaterThan(40);
      expect(h.blurb.length, h.id).toBeLessThan(400);
    }
  });

  it('have masses in solar masses in the range of their kind', () => {
    for (const h of KNOWN_HOLES) {
      expect(h.mass.unit, h.id).toBe('msun');
      if (h.kind === 'stellar') {
        expect(h.mass.value, h.id).toBeGreaterThan(3);
        expect(h.mass.value, h.id).toBeLessThan(100);
      }
      if (h.kind === 'supermassive') {
        expect(h.mass.value, h.id).toBeGreaterThan(1e5);
        expect(h.mass.value, h.id).toBeLessThan(1e11);
      }
      if (h.kind === 'merger') {
        expect(h.mass.value, h.id).toBeGreaterThan(3);
        expect(h.mass.value, h.id).toBeLessThan(1e3);
      }
    }
  });

  it('have spins between 0 and 1, or none with a note saying why', () => {
    for (const h of KNOWN_HOLES) {
      expect(h.spinNote.length, h.id).toBeGreaterThan(10);
      if (h.spin === null) continue;
      expect(h.spin.unit, h.id).toBe('1');
      expect(h.spin.value, h.id).toBeGreaterThanOrEqual(0);
      expect(h.spin.value, h.id).toBeLessThanOrEqual(1);
      expect(h.spin.value - (h.spin.minus ?? 0), h.id).toBeGreaterThanOrEqual(0);
      expect(h.spin.value + (h.spin.plus ?? 0), h.id).toBeLessThanOrEqual(1);
    }
    // Spin is not measured for Sagittarius A* (plan T09): the entry must say so, not guess.
    expect(hole('sgr-a-star').spin).toBeNull();
    // The one spin above the simulation's cap is a lower limit and is marked as one.
    const high = KNOWN_HOLES.filter((h) => h.spin !== null && h.spin.value > SPIN_MAX);
    expect(high.map((h) => h.id)).toEqual(['cygnus-x-1']);
    expect(high[0]!.spin!.status).toBe('lower-limit');
  });

  it('have positive distances in a length unit, nearest to farthest as expected', () => {
    for (const h of KNOWN_HOLES) {
      expect(['pc', 'kpc', 'Mpc', 'Gpc'], h.id).toContain(h.distance.unit);
      expect(h.distance.value, h.id).toBeGreaterThan(0);
      expect(h.distance.value - (h.distance.minus ?? 0), h.id).toBeGreaterThan(0);
    }
    const d = (id: string): number => inSimUnits(hole(id).distance);
    expect(d('gaia-bh1')).toBeLessThan(d('gaia-bh3'));
    expect(d('gaia-bh3')).toBeLessThan(d('gaia-bh2'));
    expect(d('cygnus-x-1')).toBeLessThan(d('sgr-a-star'));
    expect(d('sgr-a-star')).toBeLessThan(d('m87-star'));
    expect(d('m87-star')).toBeLessThan(d('gw150914'));
    expect(d('gw150914')).toBeLessThan(d('gw190521'));
  });

  it('have inclinations between 0 and 180 degrees and companions that make sense', () => {
    for (const h of KNOWN_HOLES) {
      if (h.inclination) {
        expect(h.inclination.unit, h.id).toBe('deg');
        expect(h.inclination.value, h.id).toBeGreaterThanOrEqual(0);
        expect(h.inclination.value, h.id).toBeLessThanOrEqual(180);
      }
      const c = h.companion;
      if (!c) continue;
      if (c.mass) expect(c.mass.value, h.id).toBeGreaterThan(0.05);
      if (c.eccentricity) {
        expect(c.eccentricity.value, h.id).toBeGreaterThanOrEqual(0);
        expect(c.eccentricity.value, h.id).toBeLessThan(1);
      }
      if (c.teff) {
        expect(c.teff.value, h.id).toBeGreaterThan(2000);
        expect(c.teff.value, h.id).toBeLessThan(60000);
      }
      // Kepler's third law ties the companion's orbit to the two masses. Where a source gives
      // the size, the period and both masses, they must agree: within 3 percent here, since the
      // inputs carry errors of that order.
      if (c.semiMajorAxis && c.period && c.mass) {
        const a = inSimUnits(c.semiMajorAxis);
        const kepler = 2 * Math.PI * Math.sqrt((a * a * a) / (h.mass.value + c.mass.value));
        const ratio = kepler / inSimUnits(c.period);
        console.log(`${h.id}: Kepler period over published period = ${ratio.toFixed(4)}`);
        expect(Math.abs(ratio - 1), h.id).toBeLessThan(0.03);
      }
    }
  });

  it('carry both holes and the remnant for each merger, with an energy budget that closes', () => {
    const mergers = KNOWN_HOLES.filter((h) => h.kind === 'merger');
    expect(mergers.map((h) => h.id)).toEqual(['gw150914', 'gw190521']);
    for (const h of mergers) {
      const m = h.merger;
      expect(m, h.id).toBeDefined();
      if (!m) continue;
      for (const part of [m.primary, m.secondary]) {
        expect(part.mass.value, h.id).toBeGreaterThan(3);
        expect(part.mass.value, h.id).toBeLessThan(100);
        if (part.spin === null) expect(part.spinNote?.length ?? 0, h.id).toBeGreaterThan(10);
        else expect(part.spin.value, h.id).toBeLessThanOrEqual(1);
      }
      expect(m.primary.mass.value, h.id).toBeGreaterThanOrEqual(m.secondary.mass.value);
      expect(m.remnant.mass).toEqual(expect.objectContaining({ value: h.mass.value }));
      expect(m.remnant.spin.value, h.id).toBeGreaterThan(0);
      expect(m.remnant.spin.value, h.id).toBeLessThan(1);
      // The remnant is lighter than the pair by what the waves carried off: a few percent.
      const lost = m.primary.mass.value + m.secondary.mass.value - m.remnant.mass.value;
      expect(lost, h.id).toBeGreaterThan(0);
      expect(lost / (m.primary.mass.value + m.secondary.mass.value), h.id).toBeLessThan(0.12);
      if (m.radiatedEnergy) {
        console.log(`${h.id}: masses in minus mass out = ${lost.toFixed(2)}, published radiated energy = ${m.radiatedEnergy.value}`);
        expect(Math.abs(lost - m.radiatedEnergy.value), h.id).toBeLessThan((m.radiatedEnergy.plus ?? 0) + 0.2);
      }
      expect(Math.abs(m.effectiveSpin.value), h.id).toBeLessThanOrEqual(1);
      expect(m.redshift.value, h.id).toBeGreaterThan(0);
    }
    // GW150914 carries the peak strain and the peak luminosity (plan T09).
    const first = hole('gw150914').merger!;
    expect(first.peakStrain?.value).toBeGreaterThan(1e-22);
    expect(first.peakStrain?.value).toBeLessThan(1e-20);
    expect(first.peakLuminosity?.unit).toBe('erg/s');
  });
});

describe('stars around Sagittarius A*', () => {
  const sgr = hole('sgr-a-star');

  it('have closed orbits with angles in range', () => {
    expect(S_STARS.map((s) => s.id)).toContain('s2');
    expect(new Set(S_STARS.map((s) => s.id)).size).toBe(S_STARS.length);
    for (const s of S_STARS) {
      expect(s.semiMajorAxis.unit).toBe('arcsec');
      expect(s.semiMajorAxis.value, s.id).toBeGreaterThan(0);
      expect(s.eccentricity.value, s.id).toBeGreaterThanOrEqual(0);
      expect(s.eccentricity.value, s.id).toBeLessThan(1);
      expect(s.inclination.value, s.id).toBeGreaterThanOrEqual(0);
      expect(s.inclination.value, s.id).toBeLessThanOrEqual(180);
      for (const angle of [s.node, s.argPeri]) {
        expect(angle.value, s.id).toBeGreaterThanOrEqual(0);
        expect(angle.value, s.id).toBeLessThan(360);
      }
      expect(s.tPeri.unit).toBe('epoch-yr');
      expect(s.tPeri.value, s.id).toBeGreaterThan(1950);
      expect(s.tPeri.value, s.id).toBeLessThan(2050);
    }
  });

  it('give S2 a 16 year period and a closest approach of about 120 au with the GRAVITY mass and distance', () => {
    // GRAVITY Collaboration 2022, section 1: "the 16-year highly elliptical orbit of the star
    // S2" and "S2's (3D) pericenter distance of 14 mas (or 120 AU)". Gillessen et al. 2017,
    // table 3: period 16.00 +/- 0.02 yr.
    const s2 = S_STARS.find((s) => s.id === 's2')!;
    const orbit = sStarOrbit(s2, sgr.mass.value, sgr.distance.value);
    const years = fromSim(orbit.period, 'yr');
    const periAu = fromSim(orbit.periapsis, 'au');
    console.log(`S2 with the GRAVITY 2022 mass and distance: period ${years.toFixed(3)} yr, closest approach ${periAu.toFixed(1)} au`);
    expect(Math.abs(years / 16.0 - 1)).toBeLessThan(0.01);
    expect(Math.abs(periAu - 120)).toBeLessThan(2);
    // The closest approach is far outside the horizon: about 1400 Schwarzschild radii (same section).
    expect(orbit.periapsis / (2 * sgr.mass.value)).toBeGreaterThan(1300);
    expect(orbit.periapsis / (2 * sgr.mass.value)).toBeLessThan(1500);
  });

  it('reproduce the tabulated periods of the Gillessen stars with that paper\'s own potential', () => {
    // Gillessen et al. 2017: table 3 was determined in the potential of the S2 fit, which the
    // paper gives as 4.35e6 solar masses at 8.33 kpc. Within 2.5 percent: the paper's
    // potential is known here only to its printed digits.
    for (const s of S_STARS) {
      if (s.semiMajorAxis.source !== 'gillessen2017' || !s.period) continue;
      const years = fromSim(sStarOrbit(s, 4.35e6, 8330).period, 'yr');
      console.log(`${s.name}: Kepler period ${years.toFixed(2)} yr, tabulated ${s.period.value} yr`);
      expect(Math.abs(years / s.period.value - 1), s.id).toBeLessThan(0.025);
    }
  });

  it('does not divide by zero for a hole of no mass', () => {
    expect(Number.isNaN(sStarOrbit(S_STARS[0]!, 0, 8277).period)).toBe(false);
  });
});

describe('star types', () => {
  it('are about a dozen kinds with unique ids, from O dwarfs to a white dwarf', () => {
    expect(STAR_TYPES.length).toBeGreaterThanOrEqual(10);
    expect(STAR_TYPES.length).toBeLessThanOrEqual(14);
    expect(new Set(STAR_TYPES.map((t) => t.id)).size).toBe(STAR_TYPES.length);
    for (const id of ['o-dwarf', 'b-dwarf', 'a-dwarf', 'f-dwarf', 'g-dwarf', 'k-dwarf', 'm-dwarf', 'brown-dwarf', 'red-giant', 'red-supergiant', 'white-dwarf']) {
      expect(STAR_TYPES.map((t) => t.id)).toContain(id);
    }
  });

  it('have masses, radii and temperatures in the range of stars', () => {
    for (const t of STAR_TYPES) {
      expect(t.mass.unit).toBe('msun');
      expect(t.radius.unit).toBe('rsun');
      expect(t.teff.unit).toBe('K');
      expect(t.mass.value, t.id).toBeGreaterThan(0.01);
      expect(t.mass.value, t.id).toBeLessThan(150);
      expect(t.radius.value, t.id).toBeGreaterThan(0.005);
      expect(t.radius.value, t.id).toBeLessThan(2000);
      expect(t.teff.value, t.id).toBeGreaterThan(1000);
      expect(t.teff.value, t.id).toBeLessThan(60000);
      expect([1.5, 3]).toContain(t.polytrope);
    }
  });

  it('run hotter, heavier and larger up the main sequence', () => {
    const order = ['m-dwarf', 'k-dwarf', 'g-dwarf', 'f-dwarf', 'a-dwarf', 'b-dwarf', 'o-dwarf'].map((id) => STAR_TYPES.find((t) => t.id === id)!);
    for (let i = 1; i < order.length; i++) {
      expect(order[i]!.mass.value).toBeGreaterThan(order[i - 1]!.mass.value);
      expect(order[i]!.radius.value).toBeGreaterThan(order[i - 1]!.radius.value);
      expect(order[i]!.teff.value).toBeGreaterThan(order[i - 1]!.teff.value);
    }
  });

  it('give the Sun-like star the Sun\'s numbers to within a few percent', () => {
    // The Sun is 1 solar mass and 1 solar radius by definition, with a nominal effective
    // temperature of 5772 K (IAU 2015 Resolution B3); the table's G2 V row is a mean star.
    const g = STAR_TYPES.find((t) => t.id === 'g-dwarf')!;
    expect(g.mass.value).toBeCloseTo(1, 1);
    expect(Math.abs(g.radius.value - 1)).toBeLessThan(0.05);
    expect(Math.abs(g.teff.value - 5772)).toBeLessThan(60);
  });

  it('use index 1.5 for the fully convective and degenerate kinds and 3 for the others', () => {
    const n = (id: string): number => STAR_TYPES.find((t) => t.id === id)!.polytrope;
    for (const id of ['m-dwarf', 'brown-dwarf', 'white-dwarf']) expect(n(id), id).toBe(1.5);
    for (const id of ['o-dwarf', 'b-dwarf', 'a-dwarf', 'f-dwarf', 'g-dwarf', 'k-dwarf', 'red-giant', 'red-supergiant']) expect(n(id), id).toBe(3);
  });

  it('mark the brown dwarf\'s mass as assumed and keep it below the lightest star', () => {
    const bd = STAR_TYPES.find((t) => t.id === 'brown-dwarf')!;
    expect(bd.mass.status).toBe('assumed');
    expect(bd.mass.value).toBeLessThan(0.085);
    // It is about the size of Jupiter: within 20 percent of Jupiter's mean radius.
    const jupiterKm = PLANETS.find((p) => p.id === 'jupiter')!.meanRadius.value;
    expect(Math.abs(fromSim(inSimUnits(bd.radius), 'km') / jupiterKm - 1)).toBeLessThan(0.2);
  });
});
