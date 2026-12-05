// The Moon and the larger moons of Jupiter and Saturn (T09 Rev 4, backlog C4 and C5): their mass
// parameters and sizes, and where each was relative to its planet on the one date the
// solar-system scenes start at, from JPL's Horizons system.
//
// The one thing to know before changing anything: the planet rows of `PLANETS` place the centre
// of mass of each planet's system and carry the whole system's G M. A scene that shows moons must
// split that one body into the planet and its moons without moving the system's centre of mass
// or changing its total mass, or the planets' orbits stop matching the undisturbed scene. So the
// planet's own G M here is the system's less its moons' (`planetAloneGm`), computed, not typed,
// and `splitSystem` puts every body back about the system's centre of mass. The states are valid
// at `MOON_EPOCH_JD` only: there is no ephemeris of moons in this build.

import { AU_M, DAY_S, C_M_S, SIM_LENGTH_M } from '../contracts/units';
import { PLANETS } from './solarsystem';
import { inSimUnits, type Measured, type Moon, type PlanetId, type StateVector } from './types';

/** The date of every moon's state: Julian date 2461379.0 (TDB), 2026 December 4, 12:00, the start date of the solar-system scenes. */
export const MOON_EPOCH_JD = 2461379.0;

/** G M in km^3/s^2 as the Horizons reply prints it in its header, with the printed uncertainty. */
const gmHorizons = (value: number, plusMinus: number): Measured => ({ value, plus: plusMinus, minus: plusMinus, unit: 'km3/s2', source: 'jpl-horizons-moons', status: 'measured' });
/** A radius in km as the Horizons reply prints it; Io's comes without an uncertainty. */
const radiusHorizons = (value: number, plusMinus?: number, note?: string): Measured => ({
  value,
  ...(plusMinus !== undefined ? { plus: plusMinus, minus: plusMinus } : {}),
  unit: 'km',
  source: 'jpl-horizons-moons',
  status: 'measured',
  ...(note ? { note } : {}),
});

type Triple = readonly [number, number, number];
const state = (pos: Triple, vel: Triple): Moon['state'] => ({ pos, vel });

// States: data-src/solarsystem/horizons-moons.txt, digit for digit (a test compares them).
// G M and radii: the headers of the same replies, except the Moon's G M, which is DE440's from
// JPL's astrodynamic parameters page so that the Earth and the Moon add up to exactly the G M
// the Earth row of `PLANETS` carries (DE440's Earth plus Moon, T09 Rev 2). The Horizons header
// printed 4902.800066 (DE441), 1e-8 of it away.
export const MOONS: readonly Moon[] = [
  {
    id: 'moon',
    name: 'Moon',
    planet: 'earth',
    gm: { value: 4902.800118, unit: 'km3/s2', source: 'jpl-astro-par', status: 'measured', note: 'DE440, as for the Earth: the two add up to the Earth row\'s G M.' },
    meanRadius: radiusHorizons(1737.53, 0.03, 'The radius of a sphere of the same volume.'),
    state: state([-2.444283923336671e-3, -9.350128097715655e-4, -1.947179415319305e-4], [1.839123847448222e-4, -5.471232521069694e-4, -2.89543932588635e-5]),
    stateSource: 'jpl-horizons-moons',
    color: '#b8b4ac',
  },
  {
    id: 'io',
    name: 'Io',
    planet: 'jupiter',
    gm: gmHorizons(5959.9155, 0.004),
    meanRadius: radiusHorizons(1821.49, undefined, 'The reply prints no uncertainty.'),
    state: state([-1.049667537622943e-3, -2.613634321852175e-3, -1.097598123791071e-4], [9.309349310264897e-3, -3.693494229028598e-3, -5.910562108687147e-9]),
    stateSource: 'jpl-horizons-moons',
    color: '#e3d27a',
  },
  {
    id: 'europa',
    name: 'Europa',
    planet: 'jupiter',
    gm: gmHorizons(3202.7121, 0.0054),
    meanRadius: radiusHorizons(1560.8, 0.3),
    state: state([1.728183035147984e-3, -4.170962978639631e-3, -9.0329191621103e-5], [7.301625927463783e-3, 2.965499355279161e-3, 2.348860560488649e-4]),
    stateSource: 'jpl-horizons-moons',
    color: '#d9cfc0',
  },
  {
    id: 'ganymede',
    name: 'Ganymede',
    planet: 'jupiter',
    gm: gmHorizons(9887.8328, 0.0074),
    meanRadius: radiusHorizons(2631.2, 1.7),
    state: state([5.170145308697232e-3, 4.927948220933148e-3, 2.641017176387735e-4], [-4.330396561184498e-3, 4.561071911558504e-3, 1.109592102590351e-4]),
    stateSource: 'jpl-horizons-moons',
    color: '#a89c8c',
  },
  {
    id: 'callisto',
    name: 'Callisto',
    planet: 'jupiter',
    gm: gmHorizons(7179.2834, 0.0097),
    meanRadius: radiusHorizons(2410.3, 1.5),
    state: state([-1.245264961621674e-2, 2.331159684601778e-3, -9.44728646091242e-5], [-8.76317512656071e-4, -4.621358241738714e-3, -1.565397387366855e-4]),
    stateSource: 'jpl-horizons-moons',
    color: '#7d7468',
  },
  {
    id: 'titan',
    name: 'Titan',
    planet: 'saturn',
    gm: gmHorizons(8978.14, 0.06),
    meanRadius: radiusHorizons(2575.5, 2.0),
    state: state([5.854598942973976e-3, 4.62033602393265e-3, -2.964634826824108e-3], [-2.166103521520463e-3, 2.264132794259028e-3, -9.519555341812741e-4]),
    stateSource: 'jpl-horizons-moons',
    color: '#d8a65a',
  },
  {
    id: 'rhea',
    name: 'Rhea',
    planet: 'saturn',
    gm: gmHorizons(153.94, 0.16),
    meanRadius: radiusHorizons(764.5, 2),
    state: state([-2.481912053682232e-3, 2.3030926676757e-3, -9.871252981973723e-4], [-3.455642474143863e-3, -2.919205442738838e-3, 1.870702710585587e-3]),
    stateSource: 'jpl-horizons-moons',
    color: '#cfcac2',
  },
  {
    id: 'iapetus',
    name: 'Iapetus',
    planet: 'saturn',
    gm: gmHorizons(120.52, 0.03),
    meanRadius: radiusHorizons(734.5, 4.0, 'The reply calls it "radius" without saying mean; Iapetus is close to round.'),
    state: state([-2.19114822451422e-2, -8.801685921283426e-3, 6.422705927030242e-3], [7.455623819486872e-4, -1.657651509214477e-3, 2.31049075565705e-4]),
    stateSource: 'jpl-horizons-moons',
    color: '#9a8f80',
  },
  {
    id: 'dione',
    name: 'Dione',
    planet: 'saturn',
    gm: gmHorizons(73.116, 0.02),
    meanRadius: radiusHorizons(562.5, 5),
    state: state([2.39213643577037e-3, -7.867201501981291e-4, 1.809605644784174e-4], [1.772219677933227e-3, 4.809129728964051e-3, -2.688490147226019e-3]),
    stateSource: 'jpl-horizons-moons',
    color: '#dcd8d0',
  },
];

/** The planets that have moons in this table. */
export const PLANETS_WITH_MOONS: readonly PlanetId[] = ['earth', 'jupiter', 'saturn'];

/** The moons of one planet, in the table's order. */
export function moonsOf(planet: PlanetId): Moon[] {
  return MOONS.filter((m) => m.planet === planet);
}

/** The moon with this id. Throws on an unknown id. */
export function moon(id: string): Moon {
  const m = MOONS.find((x) => x.id === id);
  if (!m) throw new Error(`unknown moon "${id}"`);
  return m;
}

/**
 * G M of the planet alone, in km^3/s^2: the system's G M of the `PLANETS` row less the G M of its
 * moons in this table. For the Earth that is DE440's Earth, 398600.435507, because the Moon is
 * DE440's too. For Jupiter and Saturn it still holds their small moons (and is a mix of DE440's
 * system value with the satellite ephemerides' moons); the note says so. Computed, so the planet
 * and its moons always weigh what the system row weighs.
 */
export function planetAloneGm(planet: PlanetId): Measured {
  const row = PLANETS.find((p) => p.id === planet);
  if (!row) throw new Error(`unknown planet "${planet}"`);
  const moons = moonsOf(planet);
  const value = moons.reduce((g, m) => g - m.gm.value, row.gm.value);
  const names = moons.map((m) => m.name).join(', ');
  return {
    value,
    unit: 'km3/s2',
    source: row.gm.source,
    status: 'measured',
    note: moons.length ? `Computed here: the G M of the whole system (DE440) less that of ${names} (JPL Horizons). The smaller moons are left in.` : 'The planet has no moons in this table.',
  };
}

/** One au per day as a fraction of the speed of light. */
const AU_PER_DAY = AU_M / DAY_S / C_M_S;
/** One au in sim lengths. */
const AU = AU_M / SIM_LENGTH_M;

/** A moon's position and velocity relative to its planet's centre at `MOON_EPOCH_JD`, in sim units (ecliptic frame of J2000). */
export function moonState(id: string): StateVector {
  const m = moon(id);
  const p = m.state.pos;
  const v = m.state.vel;
  return { pos: [p[0] * AU, p[1] * AU, p[2] * AU], vel: [v[0] * AU_PER_DAY, v[1] * AU_PER_DAY, v[2] * AU_PER_DAY] };
}

/** A body of a split system: its mass in sim units, and its offset from the system's centre of mass. */
export interface SplitBody {
  readonly id: string;
  readonly mass: number;
  readonly pos: readonly [number, number, number];
  readonly vel: readonly [number, number, number];
}

/**
 * The planet and its moons as offsets from the centre of mass of the whole system, in sim units,
 * at `MOON_EPOCH_JD`: the planet first, then its moons in the table's order. The masses add up
 * to the `PLANETS` row's, and the mass-weighted offsets to zero, so adding the row's position and
 * velocity to each puts the system back where the row places it.
 */
export function splitSystem(planet: PlanetId): SplitBody[] {
  const moons = moonsOf(planet);
  const planetMass = inSimUnits(planetAloneGm(planet));
  const parts = moons.map((m) => ({ id: m.id, mass: inSimUnits(m.gm), ...moonState(m.id) }));
  const total = parts.reduce((s, x) => s + x.mass, planetMass);
  // The planet sits at minus the moons' mass-weighted offset over the total mass.
  const shift = (k: 'pos' | 'vel', i: number): number => parts.reduce((s, x) => s + x.mass * x[k][i]!, 0) / total;
  const planetPos = [-shift('pos', 0), -shift('pos', 1), -shift('pos', 2)] as const;
  const planetVel = [-shift('vel', 0), -shift('vel', 1), -shift('vel', 2)] as const;
  return [
    { id: planet, mass: planetMass, pos: planetPos, vel: planetVel },
    ...parts.map((x) => ({
      id: x.id,
      mass: x.mass,
      pos: [planetPos[0] + x.pos[0], planetPos[1] + x.pos[1], planetPos[2] + x.pos[2]] as const,
      vel: [planetVel[0] + x.vel[0], planetVel[1] + x.vel[1], planetVel[2] + x.vel[2]] as const,
    })),
  ];
}
