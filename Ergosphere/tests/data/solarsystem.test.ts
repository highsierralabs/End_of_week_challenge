// The solar system table against its sources: the element numbers against the saved copy of
// JPL's table, the periods the elements imply against the tabulated sidereal periods, and
// planetState against the integrated ephemeris DE441 within the errors JPL states for its
// approximate formulae.
import { describe, expect, it } from 'vitest';
import { AU_M, C_M_S, DAY_S, GM_SUN_M3_S2, SIM_LENGTH_M, YEAR_S, fromSim } from '../../src/contracts/units';
import { DAYS_PER_CENTURY, J2000_JD, PLANETS, PLANET_TYPES, planet, planetState } from '../../src/data/solarsystem';
import { PLANET_IDS, inSimUnits, type PlanetId } from '../../src/data/types';
import tableText from '../../data-src/solarsystem/jpl-approx-pos-table1.txt?raw';
import plutoText from '../../data-src/solarsystem/jpl-p-elem-t1-2018-pluto.txt?raw';
import horizonsText from '../../data-src/solarsystem/horizons-de441-check.txt?raw';

const norm3 = (v: readonly [number, number, number]): number => Math.hypot(v[0], v[1], v[2]);
const ARCSEC = Math.PI / (180 * 3600);

/** The two number rows of a planet in a saved table: values, then rates. */
function tableRows(text: string, label: string): [number[], number[]] {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const i = lines.findIndex((l) => l.startsWith(label));
  if (i < 0) throw new Error(`no row "${label}" in the saved table`);
  const nums = (l: string): number[] => (l.match(/-?\d+\.\d+/g) ?? []).map(Number);
  return [nums(lines[i]!.slice(label.length)), nums(lines[i + 1]!)];
}

const TABLE_LABEL: Record<PlanetId, string> = {
  mercury: 'Mercury', venus: 'Venus', earth: 'EM Bary', mars: 'Mars', jupiter: 'Jupiter', saturn: 'Saturn', uranus: 'Uranus', neptune: 'Neptune', pluto: 'Pluto',
};

describe('the planets table', () => {
  it('lists the eight planets and Pluto, in order from the Sun', () => {
    expect(PLANETS.map((p) => p.id)).toEqual([...PLANET_IDS]);
    const a = PLANETS.map((p) => p.elements.a.at);
    expect([...a].sort((x, y) => x - y)).toEqual(a);
  });

  it('holds the element numbers of the saved JPL table, digit for digit', () => {
    // JPL, "Approximate Positions of the Planets", table 1, saved 2026-12-04 in
    // data-src/solarsystem/; Pluto from the 2018 file of the same table.
    for (const p of PLANETS) {
      const [values, rates] = tableRows(p.id === 'pluto' ? plutoText : tableText, TABLE_LABEL[p.id]);
      const e = p.elements;
      expect([e.a.at, e.e.at, e.inclination.at, e.meanLongitude.at, e.longPeri.at, e.longNode.at], p.id).toEqual(values);
      expect([e.a.perCentury, e.e.perCentury, e.inclination.perCentury, e.meanLongitude.perCentury, e.longPeri.perCentury, e.longNode.perCentury], p.id).toEqual(rates);
    }
  });

  it('gives each planet a mass parameter, a radius and a colour', () => {
    for (const p of PLANETS) {
      expect(p.gm.unit).toBe('km3/s2');
      expect(p.gm.value).toBeGreaterThan(0);
      expect(p.meanRadius.unit).toBe('km');
      expect(p.meanRadius.value).toBeGreaterThan(1000);
      expect(p.color).toMatch(/^#[0-9a-f]{6}$/);
    }
    // The Sun is 1047.57 Jupiters and 332,946 Earths: the ratios of the nominal mass
    // parameters of IAU 2015 Resolution B3, 1.3271244e20, 1.2668653e17 and 3.986004e14
    // m^3/s^2 (Prsa et al. 2016, table of nominal values).
    expect(1 / inSimUnits(planet('jupiter').gmBody!)).toBeCloseTo(1047.57, 1);
    expect(1 / inSimUnits(planet('earth').gmBody!)).toBeCloseTo(332946.0, 0);
  });

  it('gives each row the mass of the whole system it places, moons included', () => {
    // JPL, "Astrodynamic Parameters", planetary masses from DE440 (read 2026-12-04): Earth
    // 398600.435507, Moon 4902.800118, Jupiter system 126712764.1 km^3/s^2. The element rows
    // are system barycentres, so a planet's pull on the others must be its system's.
    expect(planet('earth').gm.value).toBeCloseTo(403503.235625, 6);
    expect(planet('jupiter').gm.value).toBe(126712764.1);
    expect(planet('earth').gm.source).toBe('jpl-astro-par');
    expect(planet('jupiter').gm.source).toBe('jpl-astro-par');
    // The planet alone is lighter than its system: by 1.2 percent for the Earth (the Moon),
    // by 2 parts in 10,000 for Jupiter.
    expect(planet('earth').gm.value / planet('earth').gmBody!.value - 1).toBeCloseTo(0.0123, 4);
    expect(planet('jupiter').gm.value / planet('jupiter').gmBody!.value - 1).toBeCloseTo(0.000207, 5);
    for (const p of PLANETS) if (p.gmBody) expect(p.gmBody.value, p.id).toBeLessThan(p.gm.value);
  });

  it('offers an Earth-like, a Neptune-like and a Jupiter-like planet to throw, copied from the table', () => {
    expect(PLANET_TYPES.map((t) => t.modelledOn)).toEqual(['earth', 'neptune', 'jupiter']);
    for (const t of PLANET_TYPES) {
      expect(t.gm).toBe(planet(t.modelledOn).gmBody ?? planet(t.modelledOn).gm);
      expect(t.meanRadius).toBe(planet(t.modelledOn).meanRadius);
    }
  });
});

describe('periods implied by the elements', () => {
  it('match the sidereal periods to 0.1 percent, from the rate of mean longitude', () => {
    // Sidereal orbital periods: JPL, "Planetary Physical Parameters" (from the Explanatory
    // Supplement to the Astronomical Almanac, 1992, table 15.8), read 2026-12-04.
    for (const p of PLANETS) {
      const years = 36000 / p.elements.meanLongitude.perCentury;
      expect(Math.abs(years / p.siderealPeriod.value - 1), p.id).toBeLessThan(1e-3);
    }
  });

  it('match them to 0.1 percent from Kepler\'s third law with the table\'s semi-major axis and masses', () => {
    for (const p of PLANETS) {
      const a = (p.elements.a.at * AU_M) / SIM_LENGTH_M;
      const seconds = fromSim(2 * Math.PI * Math.sqrt((a * a * a) / (1 + inSimUnits(p.gm))), 's');
      expect(Math.abs(seconds / YEAR_S / p.siderealPeriod.value - 1), p.id).toBeLessThan(1e-3);
    }
  });
});

describe('planetState', () => {
  it('puts the Earth 1.000 +/- 0.02 au from the Sun at J2000, moving at 29.8 +/- 0.6 km/s', () => {
    // Plan T09's check. The Earth-Moon barycentre was 0.9833 au from the Sun and moving at
    // 30.29 km/s at J2000, two days before perihelion (JPL Horizons, DE441: see
    // data-src/solarsystem/horizons-de441-check.txt).
    const s = planetState('earth', J2000_JD);
    const au = fromSim(norm3(s.pos), 'au');
    const kms = fromSim(norm3(s.vel), 'km/s');
    console.log(`planetState earth at J2000: r = ${au.toFixed(6)} au, v = ${kms.toFixed(4)} km/s`);
    expect(Math.abs(au - 1.0)).toBeLessThan(0.02);
    expect(Math.abs(kms - 29.8)).toBeLessThan(0.6);
  });

  it('has a velocity that is the time derivative of its position', () => {
    const h = 0.01; // days
    for (const id of PLANET_IDS) {
      for (const jd of [J2000_JD, J2000_JD + 9834]) {
        const s = planetState(id, jd);
        const a = planetState(id, jd - h).pos;
        const b = planetState(id, jd + h).pos;
        const scale = norm3(s.vel);
        for (let k = 0; k < 3; k++) {
          const numeric = (b[k]! - a[k]!) / (2 * h * DAY_S * (C_M_S / SIM_LENGTH_M));
          // The formula leaves out the drift of a, e, I and the node: parts in a million.
          expect(Math.abs(numeric - s.vel[k]!) / scale, `${id} component ${k}`).toBeLessThan(2e-5);
        }
      }
    }
  });

  it('obeys the vis-viva equation with the Sun\'s mass to 0.2 percent', () => {
    // v^2 = G (M_sun + m) (2/r - 1/a), with G = 1 and the Sun's mass 1 in sim units.
    for (const id of PLANET_IDS) {
      const p = planet(id);
      const s = planetState(id, J2000_JD);
      const a = (p.elements.a.at * AU_M) / SIM_LENGTH_M;
      const v2 = (1 + inSimUnits(p.gm)) * (2 / norm3(s.pos) - 1 / a);
      expect(Math.abs(Math.sqrt(v2) / norm3(s.vel) - 1), id).toBeLessThan(2e-3);
    }
  });

  // Errors for 1800 to 2050 from the accuracy table of JPL's "Approximate Positions of the
  // Planets": heliocentric longitude and latitude in arcseconds, distance in thousands of km.
  // Pluto has no row in that table any more; its numbers here are this build's own, loose.
  const STATED: Record<PlanetId, { lon: number; lat: number; rho: number }> = {
    mercury: { lon: 15, lat: 1, rho: 1 },
    venus: { lon: 20, lat: 1, rho: 4 },
    earth: { lon: 20, lat: 8, rho: 6 },
    mars: { lon: 40, lat: 2, rho: 25 },
    jupiter: { lon: 400, lat: 10, rho: 600 },
    saturn: { lon: 600, lat: 25, rho: 1500 },
    uranus: { lon: 50, lat: 2, rho: 1000 },
    neptune: { lon: 10, lat: 1, rho: 200 },
    pluto: { lon: 20, lat: 5, rho: 500 },
  };

  interface Offsets { id: PlanetId; centre: string; jd: number; lon: number; lat: number; rho: number; vel: number }

  /** planetState minus each DE441 row: longitude and latitude in arcseconds, distance in thousands of km, velocity as a fraction. */
  function offsets(): Offsets[] {
    const rows = horizonsText.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim() !== '' && !l.startsWith('#'));
    return rows.map((line) => {
      const f = line.split(',').map((x) => x.trim());
      const id = f[0] as PlanetId;
      const jd = Number(f[3]);
      const ref = f.slice(4, 10).map(Number);
      const s = planetState(id, jd);
      const pos = s.pos.map((x) => fromSim(x, 'au')) as [number, number, number];
      const vel = s.vel.map((x) => (x * C_M_S * DAY_S) / AU_M) as [number, number, number];
      const refPos: [number, number, number] = [ref[0]!, ref[1]!, ref[2]!];
      const refVel: [number, number, number] = [ref[3]!, ref[4]!, ref[5]!];
      let dLon = Math.atan2(pos[1], pos[0]) - Math.atan2(refPos[1], refPos[0]);
      if (dLon > Math.PI) dLon -= 2 * Math.PI;
      if (dLon < -Math.PI) dLon += 2 * Math.PI;
      const dLat = Math.asin(pos[2] / norm3(pos)) - Math.asin(refPos[2] / norm3(refPos));
      return {
        id,
        centre: f[1]!,
        jd,
        lon: dLon / ARCSEC,
        lat: dLat / ARCSEC,
        rho: ((norm3(pos) - norm3(refPos)) * AU_M) / 1e6,
        vel: norm3([vel[0] - refVel[0], vel[1] - refVel[1], vel[2] - refVel[2]]) / norm3(refVel),
      };
    });
  }

  it('agrees with the ephemeris DE441, Sun-centred, within the errors JPL states, from Mercury to Saturn', () => {
    // Reference: JPL Horizons, DE441, saved in data-src/solarsystem/horizons-de441-check.txt.
    const all = offsets().filter((o) => o.centre === 'sun');
    expect(all.length).toBe(18);
    for (const o of all) {
      console.log(`planetState ${o.id} JD ${o.jd} against DE441 about the Sun: longitude ${o.lon.toFixed(1)}", latitude ${o.lat.toFixed(1)}", distance ${o.rho.toFixed(1)} thousand km, velocity ${(o.vel * 1e6).toFixed(0)} parts per million`);
      if (o.id === 'uranus' || o.id === 'neptune' || o.id === 'pluto') continue;
      // Twice the stated error: the table gives nominal errors, not bounds.
      const e = STATED[o.id];
      expect(Math.abs(o.lon), `${o.id} longitude at ${o.jd}`).toBeLessThan(2 * e.lon);
      expect(Math.abs(o.lat), `${o.id} latitude at ${o.jd}`).toBeLessThan(2 * e.lat + 1);
      expect(Math.abs(o.rho), `${o.id} distance at ${o.jd}`).toBeLessThan(2 * e.rho);
      expect(o.vel, `${o.id} velocity at ${o.jd}`).toBeLessThan(3e-3);
    }
  });

  it('follows Uranus, Neptune and Pluto about the barycentre within the stated errors, and about the Sun to within the Sun\'s own wobble', () => {
    // Observed 2026-12-04: for the three outermost bodies the formulae sit within JPL's stated
    // errors of the DE441 position about the solar system's barycentre, not of the one about
    // the Sun. The Sun was 0.0077 au from the barycentre at J2000 (the difference of the two
    // Horizons vectors for one body), about 1.1 million km, which at Neptune is 50 arcseconds.
    const all = offsets().filter((o) => o.id === 'uranus' || o.id === 'neptune' || o.id === 'pluto');
    expect(all.length).toBe(12);
    const SUN_WOBBLE_AU = 0.01;
    for (const o of all) {
      const e = STATED[o.id];
      if (o.centre === 'ssb') {
        console.log(`planetState ${o.id} JD ${o.jd} against DE441 about the barycentre: longitude ${o.lon.toFixed(1)}", latitude ${o.lat.toFixed(1)}", distance ${o.rho.toFixed(1)} thousand km`);
        expect(Math.abs(o.lon), `${o.id} longitude at ${o.jd}`).toBeLessThan(2 * e.lon);
        expect(Math.abs(o.rho), `${o.id} distance at ${o.jd}`).toBeLessThan(2 * e.rho);
      } else {
        const a = planet(o.id).elements.a.at;
        expect(Math.abs(o.lon), `${o.id} longitude at ${o.jd}`).toBeLessThan(2 * e.lon + SUN_WOBBLE_AU / a / ARCSEC);
        expect(Math.abs(o.rho), `${o.id} distance at ${o.jd}`).toBeLessThan(2 * e.rho + (SUN_WOBBLE_AU * AU_M) / 1e6);
        expect(o.vel, `${o.id} velocity at ${o.jd}`).toBeLessThan(5e-3);
      }
    }
  });

  it('returns finite numbers centuries outside the fitted span', () => {
    for (const id of PLANET_IDS) {
      for (const jd of [J2000_JD - 20 * DAYS_PER_CENTURY, J2000_JD + 20 * DAYS_PER_CENTURY]) {
        const s = planetState(id, jd);
        for (const x of [...s.pos, ...s.vel]) expect(Number.isFinite(x)).toBe(true);
      }
    }
  });

  it('uses the Sun\'s nominal mass parameter for one sim mass', () => {
    // 1 sim mass is G M = 1.3271244e20 m^3/s^2 (IAU 2015 Resolution B3), so a G M given in
    // km^3/s^2 divides by 1.3271244e11.
    expect(inSimUnits({ value: GM_SUN_M3_S2 / 1e9, unit: 'km3/s2', source: 'iau2015-b3', status: 'measured' })).toBeCloseTo(1, 12);
  });
});
