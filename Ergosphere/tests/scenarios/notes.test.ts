// The notes of the scenarios: complete enough for the notes panel, found by the registry, and
// every number in them the same as the constant or the measurement it speaks of.
import { describe, expect, it } from 'vitest';
import { SIM_TIME_S } from '../../src/contracts/units';
import { KNOWN_HOLES } from '../../src/data/blackholes';
import { petersDaDt } from '../../src/physics/orbits';
import { notes as registered } from '../../src/registry/notes';
import * as door from '../../src/scenarios/index';
import { DEFAULT_VIEW_DEG, DISK_OUTER_M, ILLUSTRATIVE_MDOT, ILLUSTRATIVE_SPIN, LIGHT_KELVIN } from '../../src/scenarios/known';
import { notes } from '../../src/scenarios/notes';
import { CLOSE_ORBIT } from '../../src/scenarios/orbits';
import { INTRUDER, JUPITER_HOLE, KUIPER_HOLE } from '../../src/scenarios/solar';

const note = (id: string) => notes.find((n) => n.id === id)!;

describe('notes of src/scenarios', () => {
  it('are complete: text, approximations, sources that can be found, and plain markup only', () => {
    expect(notes.map((n) => n.id)).toEqual(['scenes-known-holes', 'scenes-solar-system', 'scenes-s-stars', 'scenes-close-orbit', 'scenes-planetary-systems']);
    for (const n of notes) {
      expect(['data', 'motion']).toContain(n.feature);
      expect(n.title.length).toBeGreaterThan(10);
      expect(n.body.length).toBeGreaterThan(400);
      expect(n.approximations.length).toBeGreaterThanOrEqual(3);
      for (const s of n.sources) expect(s.doi ?? s.arxiv ?? s.url, `${n.id}: ${s.cite}`).toBeTruthy();
      for (const text of [n.title, n.body, ...n.approximations]) expect(text, n.id).not.toMatch(/[<>]|\*\*|undefined|NaN/);
    }
  });

  it('are in the registry, with ids no other plan uses', () => {
    // The registry throws on a repeated id, so reaching here means they are unique build-wide.
    const ids = registered.map((n) => n.id);
    for (const n of notes) expect(ids).toContain(n.id);
  });

  it('name every hole whose spin is a placeholder, and every choice made for a known hole\'s scene', () => {
    const n = note('scenes-known-holes');
    // Every hole with no spin in plan T09's table is named, the Gaia holes as one phrase.
    for (const h of KNOWN_HOLES.filter((x) => x.spin === null)) {
      const name = h.id.startsWith('gaia-') ? 'the three Gaia black holes' : h.id === 'omega-cen' ? 'the hole in Omega Centauri' : h.name;
      expect(n.body, h.id).toContain(name);
    }
    expect(KNOWN_HOLES.filter((h) => h.spin === null).length).toBe(14);
    // The display temperatures, as known.ts sets them.
    expect(n.body).toContain(`drawn at ${LIGHT_KELVIN.supermassive.toLocaleString('en-US')} K round a supermassive hole and ${LIGHT_KELVIN.stellar.toLocaleString('en-US')} K round a smaller one`);
    // QA rev 2: the hottest ring follows the spin; the two values quoted are known.test.ts's.
    expect(n.body).toContain('about 9,700 K round a supermassive hole of spin 0.5, about 15,400 K for Cygnus X-1 at 0.998');
    expect(n.body).toContain('the view is tilted towards the plane of the orbit until the star shows beside the hole');
    // Every merger and both disruption events are named.
    for (const id of ['GW150914', 'GW190521', 'GW190814', 'GW170104', 'GW190412', 'GW200105', 'GW200115', 'ASASSN-14li', 'AT2018hyz', 'OJ 287', 'LMC X-3', 'M33 X-7', 'A0620-00']) expect(n.body, id).toContain(id);
    expect(n.body).toContain(`the scene uses ${ILLUSTRATIVE_SPIN}, a placeholder`);
    expect(n.body).toContain(`a thin disk at ${ILLUSTRATIVE_MDOT} of the Eddington limit, an illustration`);
    expect(n.body).toContain(`Every disk ends ${DISK_OUTER_M} gravitational radii out`);
    expect(n.body).toContain(`the view starts ${DEFAULT_VIEW_DEG} degrees from the axis, or 30 for Sagittarius A*`);
    expect(n.approximations[0]).toContain(`given a spin of ${ILLUSTRATIVE_SPIN}: a placeholder`);
  });

  it('state the solar-system scenes\' chosen numbers as the scenes have them', () => {
    const n = note('scenes-solar-system');
    expect(n.body).toContain(`A hole of ${INTRUDER.mass} solar masses arrives at ${INTRUDER.speedKmPerS} km/s on an open path that passes ${INTRUDER.periapsisAu} au from the Sun`);
    expect(n.body).toContain(`A hole of ${JUPITER_HOLE.mass} solar mass is put on Jupiter's orbit`);
    expect(n.body).toContain(`A hole of ${KUIPER_HOLE.mass} solar masses on a wide orbit`);
    expect(n.body).toContain('4 December 2026');
    // "Better than a hundredth of a degree ... about a seventh of a degree": plan T09 measured
    // its positions against the ephemeris DE441 at 15 arcseconds for Mercury to Mars and 520 for
    // Jupiter and Saturn (src/data/solarsystem.ts, `planetState`).
    expect(15 / 3600).toBeLessThan(0.01);
    expect(520 / 3600).toBeCloseTo(1 / 7, 2);
  });

  it('state the close orbit as the scene has it, and what the waves it leaves out would do', () => {
    const n = note('scenes-close-orbit');
    expect(n.body).toContain(`spins at ${CLOSE_ORBIT.spin}`);
    expect(n.body).toContain(`Its closest point is ${CLOSE_ORBIT.periapsisM} gravitational radii out and its orbit is tilted ${CLOSE_ORBIT.tiltDeg} degrees`);
    expect(n.body).toContain('about 67 degrees');
    expect(n.body).toContain('about 11 degrees a loop');
    expect(n.body).toContain(`reach out to ${CLOSE_ORBIT.apoapsisM} gravitational radii`);
    // "By the simplest formula they would shrink the orbit by about seven millionths of a
    // gravitational radius each loop." Peters' rate for the semi-major axis (plan T07's
    // `petersDaDt`) of the ellipse between 10 M and 37.84 M, with a million solar masses and
    // the dwarf's 1.018, over a loop of 830 M (both measured in orbits.test.ts): 7.0e-6 M.
    // Peters' formula is only the lowest order this close in; the note says "simplest".
    // (In the first version the simulation itself lost 9e-5 M a loop here, an artefact; since
    // plan T07's Rev 2 the slow test measures 1e-9.)
    const M = CLOSE_ORBIT.holeMass;
    const a = 0.5 * (10 + 37.84) * M;
    const e = (37.84 - 10) / (37.84 + 10);
    const perLoop = (Math.abs(petersDaDt(a, e, M, 1.018)) * 830 * M) / M;
    console.log(`Peters' formula for the close orbit: ${perLoop.toExponential(2)} M a loop (${((830 * M * SIM_TIME_S) / 60).toFixed(0)} minutes)`);
    expect(n.approximations.join(' ')).toContain('about seven millionths of a gravitational radius each loop');
    expect(perLoop).toBeGreaterThan(6.5e-6);
    expect(perLoop).toBeLessThan(7.5e-6);
  });
});

describe('the door of src/scenarios', () => {
  it('hands out the builders and the tools plan T10 names', () => {
    for (const name of ['scenarios', 'buildKnownHole', 'orbiting', 'flyby', 'atDate', 'defaultView', 'buildSolarSystem', 'buildSunAsHole', 'buildIntruder', 'buildJupiterAsHole', 'buildKuiperHole', 'buildSStars', 'buildCloseOrbit', 'buildYourOwn', 'viewFrom', 'warpFor'] as const) {
      expect(typeof door[name] === 'function' || Array.isArray(door[name]), name).toBe(true);
    }
    expect(door.scenarios.length).toBe(42);
    for (const name of ['buildTrappist', 'buildTrappistHole', 'buildWasp12', 'buildKepler16', 'buildKepler16Hole', 'buildSolarSystemMoons', 'buildJupiterMoonsHole'] as const) expect(typeof door[name], name).toBe('function');
  });
});
