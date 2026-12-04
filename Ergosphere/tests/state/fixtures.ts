// Scenes for the store's tests: one with every kind of body and every setting off its default,
// and stand-ins for the scenarios that do not exist yet (the solar system, the S stars).
//
// The one thing to know before changing anything: the numbers here are made up to have the
// shape of real scenes, with full-length digits so a share link is as long as a real one. They
// are not data and nothing may quote them; the real values belong to plans T09 and T10.
import { DEFAULT_OBSERVER, DEFAULT_VIEW, type Body, type Scene } from '../../src/contracts/scene';
import { AU_M, R_EARTH_M, R_SUN_M, SIM_LENGTH_M } from '../../src/contracts/units';

const AU = AU_M / SIM_LENGTH_M;

/** Every kind of body, an optional field of each, and nothing left at its default. */
export const everything: Scene = {
  v: 1,
  name: 'A little of everything',
  t: 12.5,
  bodies: [
    { id: 'hole', kind: 'blackhole', name: 'Hole', mass: 10, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0.1, -0.2, 0.7], disk: { mdot: 0.1, outer: 40, displayKelvin: 6500 } },
    { id: 'true', kind: 'blackhole', name: 'True colour hole', mass: 4.3e6, pos: [1e9, 0, 0], vel: [0, 1e-4, 0], chi: [0, 0, 0], disk: { mdot: 0.01, outer: 100, displayKelvin: null }, color: '#102030' },
    { id: 'bare', kind: 'blackhole', name: 'Bare hole', mass: 30, pos: [-1e9, 5, 0.25], vel: [0, -1e-4, 0], chi: [0, 0, 0], disk: null },
    { id: 'sun', kind: 'star', name: 'Star', mass: 1, pos: [1e6, 0, 0], vel: [0, 0.003, 0], radius: 4.7e5, teff: 5772, polytrope: 3, type: 'G2V', color: '#ffeecc' },
    { id: 'dwarf', kind: 'star', name: 'Convective star', mass: 0.2, pos: [2e6, 1, 2], vel: [0, 0, 0], radius: 1e5, teff: 3200, polytrope: 1.5 },
    { id: 'earth', kind: 'planet', name: 'Planet', mass: 3e-6, pos: [1e8, 0, 0], vel: [0, 1e-4, 0], radius: 4319 },
    { id: 'ship', kind: 'probe', name: 'Ship', mass: 0, pos: [100, 0, 0], vel: [0, 0.1, 0], tau: 3, piloted: true },
    { id: 'buoy', kind: 'probe', name: 'Buoy', mass: 1e-27, pos: [200, 0, 0], vel: [0, 0, 0], tau: 0, piloted: false },
    { id: 'gas', kind: 'cloud', name: 'Cloud', mass: 1e-5, pos: [0, 5e6, 0], vel: [0, 0, 0], radius: 1e6, temperature: 1e4 },
  ],
  focus: 'hole',
  camera: { rig: 'orbit', target: 'hole', offset: [0, 1, 0], distance: 300, orientation: [0, 0.6, 0, 0.8], fovY: 0.8 },
  view: {
    overlays: { horizon: true, ergosphere: true, photonOrbit: true, isco: true, tidalRadius: true, orbitPaths: true, trails: false, labels: false, grid: true, spinAxis: true },
    trueColour: true,
    diskTexture: false,
    bloom: false,
    exposureTrim: -1.5,
    waves: { grid: true, gridStyle: 'lattice', slice: true, sliceScalar: 'power', exaggeration: 1e20 },
  },
  observer: { distance: 1e22, inclination: 0.5, azimuth: 2 },
};

/** A small scene to edit: a hole and two bodies. */
export const small: Scene = {
  v: 1,
  name: 'Small',
  t: 0,
  bodies: [
    { id: 'hole', kind: 'blackhole', name: 'Hole', mass: 10, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0.5], disk: null },
    { id: 'star', kind: 'star', name: 'Star', mass: 1, pos: [1e6, 0, 0], vel: [0, 0.003, 0], radius: 4.7e5, teff: 5772, polytrope: 3 },
    { id: 'rock', kind: 'planet', name: 'Rock', mass: 3e-6, pos: [2e6, 0, 0], vel: [0, 0.002, 0], radius: 4319 },
  ],
  focus: 'hole',
  camera: null,
  view: DEFAULT_VIEW,
  observer: DEFAULT_OBSERVER,
};

export const extraPlanet: Body = { id: 'extra', kind: 'planet', name: 'Extra', mass: 1e-6, pos: [3e6, 0, 0], vel: [0, 0.001, 0], radius: 3000 };

/** A body on a tilted circle of radius `a` (sim lengths) round a mass `central`, at an angle that fills every digit. */
function onCircle(index: number, a: number, central: number): { pos: [number, number, number]; vel: [number, number, number] } {
  const angle = index * 2.399963229728653;
  const speed = Math.sqrt(central / a);
  const tilt = 0.05 * Math.sin(index * 1.7);
  return {
    pos: [a * Math.cos(angle), a * Math.sin(angle) * Math.cos(tilt), a * Math.sin(angle) * Math.sin(tilt)],
    vel: [-speed * Math.sin(angle), speed * Math.cos(angle) * Math.cos(tilt), speed * Math.cos(angle) * Math.sin(tilt)],
  };
}

/** The shape of the solar-system scenario: a star, nine planets, and an intruding hole with a disk. */
export function solarSystemLike(): Scene {
  const planets: readonly (readonly [string, number, number, number])[] = [
    ['Mercury', 0.387098, 1.6601e-7, 0.3829], ['Venus', 0.723332, 2.4478e-6, 0.9499], ['Earth', 1.000003, 3.0035e-6, 1], ['Mars', 1.523679, 3.2272e-7, 0.532],
    ['Jupiter', 5.2044, 9.5479e-4, 11.209], ['Saturn', 9.5826, 2.8588e-4, 9.449], ['Uranus', 19.2184, 4.3662e-5, 4.007], ['Neptune', 30.07, 5.1514e-5, 3.883], ['Pluto', 39.482, 6.55e-9, 0.1868],
  ];
  const bodies: Body[] = [{ id: 'sun', kind: 'star', name: 'Sun', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0], radius: R_SUN_M / SIM_LENGTH_M, teff: 5772, polytrope: 3, type: 'G2V' }];
  planets.forEach(([name, a, mass, radius], i) => {
    bodies.push({ id: name.toLowerCase(), kind: 'planet', name, mass, radius: (radius * R_EARTH_M) / SIM_LENGTH_M, ...onCircle(i + 1, a * AU, 1) });
  });
  bodies.push({ id: 'intruder', kind: 'blackhole', name: 'Intruder', mass: 10, pos: [-97.3 * AU, 12.1 * AU, 3.3 * AU], vel: [1.0007e-4, -3.1e-6, 0], chi: [0, 0, 0.5], disk: { mdot: 0.1, outer: 40, displayKelvin: 6500 } });
  return {
    v: 1, name: 'An intruder in the solar system', t: 0, bodies, focus: 'sun',
    camera: { rig: 'orbit', target: 'sun', offset: [0, 0, 0], distance: 60 * AU, orientation: [0.3826834323650898, 0, 0, 0.9238795325112867], fovY: 0.8 },
    view: { ...DEFAULT_VIEW, overlays: { ...DEFAULT_VIEW.overlays, orbitPaths: true } },
    observer: DEFAULT_OBSERVER,
  };
}

/** The shape of the S-star scenario: a heavy hole and `count` stars round it. */
export function starClusterLike(count: number): Scene {
  const mass = 4.3e6;
  const bodies: Body[] = [{ id: 'sgra', kind: 'blackhole', name: 'Sagittarius A*', mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0.5], disk: { mdot: 1e-4, outer: 30, displayKelvin: 6500 } }];
  for (let i = 1; i <= count; i++) {
    bodies.push({ id: `s${i}`, kind: 'star', name: `S${i}`, mass: 8 + (i % 7), radius: (5 * R_SUN_M) / SIM_LENGTH_M, teff: 21000 + 100 * i, polytrope: 3, type: 'B1V', ...onCircle(i, (400 + 310.7 * i) * AU, mass) });
  }
  return { v: 1, name: 'The S stars', t: 0, bodies, focus: 'sgra', camera: null, view: DEFAULT_VIEW, observer: DEFAULT_OBSERVER };
}

/** What a scene is after a trip through JSON: the same, except that a negative zero is a zero. */
export function asJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
