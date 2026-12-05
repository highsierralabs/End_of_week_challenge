// T09 Rev 4: the planetary systems around other stars, the larger moons of the solar system and
// the three merger events added to the catalogue. Spot values against their papers, the checks
// one value can make on another (Kepler's third law closing on the published semi-major axes),
// and the moons' table against the saved Horizons replies, digit for digit.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { KNOWN_HOLES } from '../../src/data/blackholes';
import { PLANETARY_SYSTEMS, planetarySystem } from '../../src/data/exoplanets';
import { MOONS, MOON_EPOCH_JD, moonState, moonsOf, planetAloneGm, splitSystem } from '../../src/data/moons';
import { PLANETS } from '../../src/data/solarsystem';
import { inSimUnits, type KnownHole, type PlanetMeasured } from '../../src/data/types';
import { elementsFromState, orbitalPeriod, semiMajorAxis, semiMajorAxisForPeriod } from '../../src/physics/orbits';
import { AU_M, DAY_S, SIM_LENGTH_M, SIM_TIME_S } from '../../src/contracts/units';

const AU = AU_M / SIM_LENGTH_M;
const DAY = DAY_S / SIM_TIME_S;

const hole = (id: string): KnownHole => {
  const h = KNOWN_HOLES.find((x) => x.id === id);
  if (!h) throw new Error(`no hole "${id}"`);
  return h;
};
const sim = (m: PlanetMeasured): number => inSimUnits(m);

describe('the planetary systems', () => {
  it('are TRAPPIST-1, WASP-12 and Kepler-16 with their stars and planets', () => {
    expect(PLANETARY_SYSTEMS.map((s) => s.id)).toEqual(['trappist-1', 'wasp-12', 'kepler-16']);
    expect(planetarySystem('trappist-1').planets.map((p) => p.id)).toEqual(['b', 'c', 'd', 'e', 'f', 'g', 'h'].map((l) => `trappist-1${l}`));
    expect(planetarySystem('kepler-16').stars.length).toBe(2);
    expect(() => planetarySystem('no-such')).toThrow(/unknown/);
    const ids = PLANETARY_SYSTEMS.flatMap((s) => [...s.stars.map((x) => x.id), ...s.planets.map((x) => x.id)]);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of PLANETARY_SYSTEMS) {
      expect(s.blurb.length, s.id).toBeGreaterThan(100);
      expect(s.blurb.length, s.id).toBeLessThan(400);
      expect(s.orbitNote.length, s.id).toBeGreaterThan(50);
      for (const p of s.planets) expect(p.color, p.id).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('carry spot values as read from their papers', () => {
    const t = planetarySystem('trappist-1');
    // Agol et al. 2021, table 7 (star) and tables 6 and 2 (planet b, planet h).
    expect(t.stars[0]!.mass.value).toBe(0.0898);
    expect(t.stars[0]!.teff.value).toBe(2566);
    expect(t.planets[0]!.mass.value).toBe(1.374);
    expect(t.planets[0]!.period.value).toBe(1.510826);
    expect(t.planets[6]!.transitTime!.value).toBeCloseTo(2457249.60676, 6);
    expect(t.epochBjd).toBe(2457257.93115525);
    // Collins et al. 2017, table 3; Yee et al. 2020, table 6.
    const w = planetarySystem('wasp-12');
    expect(w.planets[0]!.mass.value).toBe(1.47);
    expect(w.planets[0]!.period.value).toBe(1.0914203);
    expect(w.planets[0]!.periodChangePerOrbit!.value).toBe(-10.04e-10);
    // Doyle et al. 2011, table 1.
    const k = planetarySystem('kepler-16');
    expect(k.stars[1]!.mass.value).toBe(0.20255);
    expect(k.starOrbit!.eccentricity.value).toBe(0.15944);
    expect(k.planets[0]!.meanLongitude!.value).toBe(106.51);
  });

  it('close Kepler\'s third law on the published semi-major axes', () => {
    // TRAPPIST-1 (Agol et al. 2021): each Jacobi orbit about the star and the planets inside it.
    const t = planetarySystem('trappist-1');
    let inner = sim(t.stars[0]!.mass);
    for (const p of t.planets) {
      const a = semiMajorAxisForPeriod(sim(p.period), inner + sim(p.mass)) / AU;
      const ratio = a / p.semiMajorAxis!.value;
      console.log(`${p.id}: Kepler ${a.toFixed(5)} au against ${p.semiMajorAxis!.value} (${ratio.toFixed(4)})`);
      // Table 6's a carries about 0.9 percent; it scales with the cube root of the star's mass (2.6 percent).
      expect(Math.abs(ratio - 1), p.id).toBeLessThan(0.01);
      inner += sim(p.mass);
    }
    // Kepler-16 (Doyle et al. 2011, table 1): the stars' orbit and the planet's.
    const k = planetarySystem('kepler-16');
    const stars = sim(k.stars[0]!.mass) + sim(k.stars[1]!.mass);
    const aStars = semiMajorAxisForPeriod(sim(k.starOrbit!.period), stars) / AU;
    const aPlanet = semiMajorAxisForPeriod(sim(k.planets[0]!.period), stars + sim(k.planets[0]!.mass)) / AU;
    console.log(`Kepler-16: stars ${aStars.toFixed(5)} au against 0.22431; planet ${aPlanet.toFixed(4)} au against 0.7048`);
    expect(aStars / k.starOrbit!.semiMajorAxis.value).toBeCloseTo(1, 3);
    expect(aPlanet / k.planets[0]!.semiMajorAxis!.value).toBeCloseTo(1, 2);
    // WASP-12 (Collins et al. 2017, table 3): a = 0.02340 +0.00056/-0.00050 au.
    const w = planetarySystem('wasp-12');
    const aw = semiMajorAxisForPeriod(sim(w.planets[0]!.period), sim(w.stars[0]!.mass) + sim(w.planets[0]!.mass)) / AU;
    console.log(`WASP-12 b: Kepler ${aw.toFixed(5)} au against 0.0234`);
    expect(Math.abs(aw - 0.0234)).toBeLessThan(0.0005);
  });

  it('give WASP-12 b a decay time that is its period over the rate of change (Yee et al. 2020)', () => {
    const p = planetarySystem('wasp-12').planets[0]!;
    // dP/dt = (dP/dN) / P; tau = P / (dP/dt) = P^2 / |dP/dN|, in years.
    const tauYears = (p.period.value * p.period.value) / Math.abs(p.periodChangePerOrbit!.value) / 365.25;
    console.log(`WASP-12 b: P^2 / |dP/dN| = ${(tauYears / 1e6).toFixed(2)} million years against ${p.decayTime!.value / 1e6}`);
    expect(tauYears / p.decayTime!.value).toBeCloseTo(1, 1);
    // And the 29 ms a year of the abstract: (dP/dN) / P in seconds per year.
    expect((Math.abs(p.periodChangePerOrbit!.value) / p.period.value) * 365.25 * 86400 * 1000).toBeCloseTo(29, -0.5);
  });
});

describe('the moons', () => {
  const saved = readFileSync(new URL('../../data-src/solarsystem/horizons-moons.txt', import.meta.url), 'utf8')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((l) => l.trim() !== '' && !l.startsWith('#'))
    .map((l) => l.split(',').map((x) => x.trim()));

  it('hold the saved Horizons states digit for digit, for the start date of the scenes', () => {
    expect(MOON_EPOCH_JD).toBe(2461379.0);
    expect(saved.map((r) => r[0])).toEqual(MOONS.map((m) => m.id));
    for (const r of saved) {
      const m = MOONS.find((x) => x.id === r[0])!;
      expect(m.planet, m.id).toBe(r[1]);
      expect(Number(r[3]), m.id).toBe(MOON_EPOCH_JD);
      expect([...m.state.pos, ...m.state.vel], m.id).toEqual(r.slice(4, 10).map(Number));
    }
  });

  it('are bound to their planets on the orbits Horizons describes', () => {
    for (const m of MOONS) {
      const s = moonState(m.id);
      const mu = inSimUnits(planetAloneGm(m.planet)) + inSimUnits(m.gm);
      const el = elementsFromState([...s.pos], [...s.vel], mu);
      expect(el.e, m.id).toBeLessThan(0.1);
      const days = orbitalPeriod(semiMajorAxis(el), mu) / DAY;
      console.log(`${m.id}: e ${el.e.toFixed(4)}, period ${days.toFixed(3)} days`);
      // The Horizons reply's header for Io: "Orbital period ~ 1.77 d".
      if (m.id === 'io') expect(days).toBeCloseTo(1.77, 1);
    }
    // The 1:2:4 lockstep of Io, Europa and Ganymede the scene's text describes (from these states).
    const period = (id: string): number => {
      const m = MOONS.find((x) => x.id === id)!;
      const s = moonState(id);
      const mu = inSimUnits(planetAloneGm('jupiter')) + inSimUnits(m.gm);
      return orbitalPeriod(semiMajorAxis(elementsFromState([...s.pos], [...s.vel], mu)), mu);
    };
    expect(period('europa') / period('io')).toBeCloseTo(2, 1);
    expect(period('ganymede') / period('europa')).toBeCloseTo(2, 1);
  });

  it('leave each planet the G M of its row less its moons\'', () => {
    // DE440 (JPL astrodynamic parameters): Earth 398600.435507, Moon 4902.800118 km^3/s^2.
    expect(planetAloneGm('earth').value).toBeCloseTo(398600.435507, 5);
    // Horizons printed Jupiter's G M as 126686531.900 +-1.2732 (JUP365) and Saturn's as
    // 37931206.234 +-98 (SAT441): the system values less the moons are within a few sigma.
    expect(Math.abs(planetAloneGm('jupiter').value - 126686531.9)).toBeLessThan(5 * 1.2732);
    expect(Math.abs(planetAloneGm('saturn').value - 37931206.234)).toBeLessThan(98);
    expect(planetAloneGm('mars').value).toBe(PLANETS.find((p) => p.id === 'mars')!.gm.value);
    expect(moonsOf('jupiter').map((m) => m.id)).toEqual(['io', 'europa', 'ganymede', 'callisto']);
  });

  it('split a planet\'s system without moving its centre of mass or changing its weight', () => {
    for (const planet of ['earth', 'jupiter', 'saturn'] as const) {
      const parts = splitSystem(planet);
      const row = PLANETS.find((p) => p.id === planet)!;
      const total = parts.reduce((s, x) => s + x.mass, 0);
      expect(total / inSimUnits(row.gm), planet).toBeCloseTo(1, 14);
      for (let i = 0; i < 3; i++) {
        const p = parts.reduce((s, x) => s + x.mass * x.pos[i]!, 0) / total;
        const v = parts.reduce((s, x) => s + x.mass * x.vel[i]!, 0) / total;
        expect(Math.abs(p), planet).toBeLessThan(1e-9 * AU);
        expect(Math.abs(v), planet).toBeLessThan(1e-18);
      }
      expect(parts[0]!.id).toBe(planet);
    }
  });
});

describe('the mergers added in T09 Rev 4', () => {
  it('carry the values of their papers, a remnant from the same table and the neutron stars marked as such', () => {
    // Abbott et al. 2020 (GW190412), table II, combined column.
    const a = hole('gw190412').merger!;
    expect([a.primary.mass.value, a.secondary.mass.value, a.remnant.mass.value, a.remnant.spin.value]).toEqual([30.1, 8.3, 37.3, 0.67]);
    expect(a.primary.spin?.value).toBe(0.44);
    expect(a.secondary.kind).toBeUndefined();
    // GWTC-3, table IV: GW200105_162426 and GW200115_042309.
    const b = hole('gw200105').merger!;
    expect([b.primary.mass.value, b.secondary.mass.value, b.remnant.mass.value, b.remnant.spin.value]).toEqual([9.1, 1.91, 10.8, 0.43]);
    const c = hole('gw200115').merger!;
    expect([c.primary.mass.value, c.secondary.mass.value, c.remnant.mass.value, c.remnant.spin.value]).toEqual([5.9, 1.44, 7.2, 0.42]);
    for (const m of [b, c]) {
      expect(m.secondary.kind).toBe('neutron-star');
      expect(m.secondary.kindNote).toMatch(/Most likely a neutron star/);
      expect(m.remnant.mass.source).toBe('gwtc3');
      expect(m.remnant.mass.status).toBe('model-dependent');
    }
    expect(hole('gw200105').distance.unit).toBe('Gpc');
    // GW170817 is not in the table: its remnant is not known to be a black hole.
    expect(KNOWN_HOLES.some((h) => h.id === 'gw170817')).toBe(false);
  });
});
