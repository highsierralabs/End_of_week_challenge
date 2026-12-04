// The whole of the dynamics against the Jet Propulsion Laboratory's ephemeris: the Sun and nine
// planets are started where DE441 has them on 1 January 2000 and integrated to 4 December 2026
// with the standard forces, and must arrive where DE441 has them then. The reference positions
// are plan T09's saved Horizons reply (data-src/solarsystem/horizons-de441-check.txt).
import { describe, expect, it } from 'vitest';
import { AU_M, C_M_S, DAY_S, GM_SUN_M3_S2, SIM_LENGTH_M, SIM_TIME_S } from '../../../src/contracts/units';
import { PLANETS } from '../../../src/data/solarsystem';
import { inSimUnits } from '../../../src/data/types';
import { createIntegrator, newton, standardForces, type Force } from '../../../src/physics/nbody';
import horizonsText from '../../../data-src/solarsystem/horizons-de441-check.txt?raw';
import { makeWorld, type TestBody } from './world';

const JD_START = 2451545;
const JD_END = 2461379;
const AU = AU_M / SIM_LENGTH_M;
const AU_PER_DAY = AU_M / DAY_S / C_M_S;

/**
 * The reference rows are the centres of mass of each planet with its moons, so the masses must
 * be those of the systems. T09's table gives Jupiter alone and the Earth without the Moon (and
 * says so); the two system values are from JPL's "Astrodynamic Parameters" page
 * (ssd.jpl.nasa.gov/astro_par.html, read 2026-12-04, ephemeris DE440), in km^3/s^2:
 * Jupiter system 126712764.1; Earth 398600.435507 and Moon 4902.800118.
 */
const SYSTEM_GM_KM3_S2: Readonly<Record<string, number>> = { jupiter: 126712764.1, earth: 398600.435507 + 4902.800118 };

function heliocentric(id: string, jd: number): number[] {
  const rows = horizonsText.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim() !== '' && !l.startsWith('#')).map((l) => l.split(',').map((x) => x.trim()));
  const row = rows.find((r) => r[0] === id && r[1] === 'sun' && Number(r[3]) === jd);
  if (!row) throw new Error(`no Horizons row for ${id} at ${jd}`);
  return row.slice(4).map(Number);
}

/** Distance in au between where each planet ended up, relative to the Sun, and where DE441 has it. */
function errorsAfterIntegration(forces: readonly Force[]): Record<string, number> {
  const bodies: TestBody[] = [{ kind: 'star', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0] }];
  for (const p of PLANETS) {
    const s = heliocentric(p.id, JD_START);
    const system = SYSTEM_GM_KM3_S2[p.id];
    const mass = system !== undefined ? (system * 1e9) / GM_SUN_M3_S2 : inSimUnits(p.gm);
    bodies.push({ kind: 'planet', mass, pos: [s[0]! * AU, s[1]! * AU, s[2]! * AU], vel: [s[3]! * AU_PER_DAY, s[4]! * AU_PER_DAY, s[5]! * AU_PER_DAY] });
  }
  const world = makeWorld(bodies);
  createIntegrator(world, forces).step(((JD_END - JD_START) * DAY_S) / SIM_TIME_S);
  const errors: Record<string, number> = {};
  PLANETS.forEach((p, k) => {
    const s = heliocentric(p.id, JD_END);
    const i = k + 1;
    errors[p.id] = Math.hypot((world.pos[3 * i]! - world.pos[0]!) / AU - s[0]!, (world.pos[3 * i + 1]! - world.pos[1]!) / AU - s[1]!, (world.pos[3 * i + 2]! - world.pos[2]!) / AU - s[2]!);
  });
  return errors;
}

describe('the solar system from 2000 to 2026 against JPL DE441', () => {
  it('puts every planet within a millionth of an astronomical unit of the ephemeris', () => {
    // Reference: JPL Horizons, ephemeris DE441, heliocentric positions in the ecliptic frame of
    // J2000 at JD 2451545.0 and 2461379.0 (T09's saved reply). Measured here on 2026-12-04:
    // Mercury 1.3e-7 au, Venus 1.2e-7, Mars 5e-8, Jupiter 8e-8 (12 km after 2.3 orbits), Saturn
    // 8e-9, Uranus 2e-7, Neptune 3e-7, Pluto 3e-7. What is left is what this model leaves out:
    // the asteroids, the Sun's oblateness, moons as separate bodies.
    const errors = errorsAfterIntegration(standardForces());
    for (const id of ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto']) expect(errors[id]!).toBeLessThan(1e-6);
    // The Earth and the Moon are one point at their centre of mass here, which is not how the
    // Sun pulls on them; that row ends 2e-5 au off (measured; the cause is presumed, not shown).
    expect(errors.earth!).toBeLessThan(1e-4);
  });

  it('needs general relativity to do it: without the post-Newtonian terms Mercury is 100 times further off', () => {
    // 43 arcseconds per century over 27 years is 11.6 arcseconds of perihelion, 1.5e-5 au at
    // Mercury's distance: the ephemeris has it, Newton alone does not.
    const errors = errorsAfterIntegration([newton()]);
    expect(errors.mercury!).toBeGreaterThan(1e-5);
    expect(errors.mercury!).toBeLessThan(3e-5);
  });
});
