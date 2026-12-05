// T10 Rev 5 (backlog C5): the scenes of other planetary systems and of the solar system with its
// larger moons. Each is built from plan T09's data as its paper's fit leaves it; these tests check
// the placing against the papers' own numbers, that the scenes survive a share link, and that the
// numbers in their texts are what the scenes do at their own warps.
import { describe, expect, it } from 'vitest';
import { cross, dot, norm, type Vec3 } from '../../src/contracts/math';
import { MAX_MASSIVE_BODIES } from '../../src/contracts/physics';
import { type Body, type Scene } from '../../src/contracts/scene';
import { SIM_LENGTH_M, SIM_TIME_S } from '../../src/contracts/units';
import { planetarySystem } from '../../src/data/exoplanets';
import { moonsOf } from '../../src/data/moons';
import { inSimUnits } from '../../src/data/types';
import { elementsFromState, propagateKepler, semiMajorAxis } from '../../src/physics/orbits';
import { AU, DAY, DEG, START_JD, YEAR, atDate, centreOfMass } from '../../src/scenarios/helpers';
import { GALILEAN, JUPITER_MOON_HOLE, buildJupiterMoonsHole, buildSolarSystemMoons, solarSystemWithMoons } from '../../src/scenarios/moons';
import { KEPLER16_HOLE, TRAPPIST_HOLE, buildKepler16, buildKepler16Hole, buildTrappist, buildTrappistHole, buildWasp12, kepler16Bodies, trappistBodies, wasp12Bodies } from '../../src/scenarios/planetary';
import { scenarios } from '../../src/scenarios/scenarios';
import { decodeShare, encodeShare } from '../../src/state/share';

const NEW = ['solar-system-moons', 'jupiter-moons-black-hole', 'trappist-1', 'trappist-1-black-hole', 'wasp-12', 'kepler-16', 'kepler-16-black-hole'];
const def = (id: string) => scenarios.find((s) => s.id === id)!;
const byId = (bodies: readonly Body[], id: string): Body => bodies.find((b) => b.id === id)!;
const rel = (a: Body, b: Body): { pos: Vec3; vel: Vec3 } => ({ pos: [a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]], vel: [a.vel[0] - b.vel[0], a.vel[1] - b.vel[1], a.vel[2] - b.vel[2]] });
/** Seconds on the visitor's clock that `simTime` takes at a scene's warp. */
const wall = (id: string, simTime: number): number => (simTime * SIM_TIME_S) / def(id).warp;

describe('the scenes of T10 Rev 5', () => {
  it('are registered, build within the body limit and survive a share link unchanged', async () => {
    let longest = 0;
    for (const id of NEW) {
      const scene: Scene = def(id).build();
      expect(scene.bodies.length, id).toBeLessThanOrEqual(MAX_MASSIVE_BODIES);
      const link = await encodeShare(scene);
      longest = Math.max(longest, link.length);
      const back = await decodeShare(link);
      expect(back.ok, id).toBe(true);
      if (!back.ok) continue;
      expect(back.repairs, id).toEqual([]);
      expect(back.scene, id).toEqual(scene);
    }
    console.log(`share links of the ${NEW.length} new scenes: up to ${longest} characters`);
  });
});

describe('TRAPPIST-1', () => {
  const sys = planetarySystem('trappist-1');
  const bodies = trappistBodies();

  it('gives each planet its published period about the star and the planets inside it (Agol et al. 2021, table 2)', () => {
    for (let k = 1; k < bodies.length; k++) {
      const inner = centreOfMass(bodies.slice(0, k));
      const p = bodies[k]!;
      const r = rel(p, { ...p, pos: inner.pos, vel: inner.vel });
      const mu = inner.mass + p.mass;
      const a = semiMajorAxis(elementsFromState(r.pos, r.vel, mu));
      const period = 2 * Math.PI * Math.sqrt((a * a * a) / mu);
      expect(period / inSimUnits(sys.planets[k - 1]!.period), p.id).toBeCloseTo(1, 10);
    }
  });

  it('puts each planet in front of the star, on the Earth\'s side (+y), at its published transit time', () => {
    for (let k = 1; k < bodies.length; k++) {
      const inner = centreOfMass(bodies.slice(0, k));
      const p = bodies[k]!;
      const r = rel(p, { ...p, pos: inner.pos, vel: inner.vel });
      const planet = sys.planets[k - 1]!;
      const back = propagateKepler(r.pos, r.vel, inner.mass + p.mass, (planet.transitTime!.value - sys.epochBjd) * DAY);
      const angle = Math.atan2(back.pos[1], back.pos[0]) / DEG;
      expect(angle, p.id).toBeCloseTo(90, 6);
    }
  });

  it('says in its texts what the scene does at its warp', () => {
    // "The innermost goes round in 1.5 days, about 3 seconds here."
    expect(wall('trappist-1', inSimUnits(sys.planets[0]!.period))).toBeGreaterThan(2.5);
    expect(wall('trappist-1', inSimUnits(sys.planets[0]!.period))).toBeLessThan(3.5);
    // "About 12 days after the start, about 21 seconds here, it passes 0.3 au ... about five times farther out than the outermost planet."
    expect(wall('trappist-1-black-hole', TRAPPIST_HOLE.daysToPass * DAY)).toBeCloseTo(21, 0);
    expect(TRAPPIST_HOLE.periapsisAu / sys.planets[6]!.semiMajorAxis!.value).toBeCloseTo(5, 0);
    // "about 110 times the star's mass"
    expect(TRAPPIST_HOLE.mass / sys.stars[0]!.mass.value).toBeCloseTo(111, -1);
    expect(def('trappist-1-black-hole').caption).toContain(`${TRAPPIST_HOLE.mass} solar masses passes ${TRAPPIST_HOLE.periapsisAu} au`);
    const scene = buildTrappistHole();
    expect(scene.bodies.length).toBe(9);
    expect(buildTrappist().bodies.length).toBe(8);
  });
});

describe('WASP-12', () => {
  it('starts with the planet in transit, on its published period', () => {
    const [star, planet] = wasp12Bodies();
    const r = rel(planet!, star!);
    expect(Math.atan2(r.pos[1], r.pos[0]) / DEG).toBeCloseTo(90, 9);
    const mu = star!.mass + planet!.mass;
    const el = elementsFromState(r.pos, r.vel, mu);
    expect(el.e).toBeLessThan(1e-9);
    const a = semiMajorAxis(el);
    expect(2 * Math.PI * Math.sqrt((a * a * a) / mu) / DAY).toBeCloseTo(1.0914203, 7);
    // The planet's centre is about 3 of the star's radii out (Collins et al. 2017, table 3: a/R* = 3.039).
    expect(a / (star as { radius: number }).radius).toBeCloseTo(3.04, 1);
    // "One orbit takes about 5 seconds here."
    expect(wall('wasp-12', 1.0914203 * DAY)).toBeCloseTo(5, 0);
    expect(buildWasp12().bodies.length).toBe(2);
  });
});

describe('Kepler-16', () => {
  const sys = planetarySystem('kepler-16');
  const bodies = kepler16Bodies();

  it('lays the stars\' orbit in the scene\'s plane with its published shape, and the planet\'s tilted to it by about 0.3 degrees', () => {
    const [a, b, planet] = bodies;
    const stars = rel(b!, a!);
    const L = cross(stars.pos, stars.vel);
    expect(L[2] / norm(L)).toBeCloseTo(1, 12);
    const el = elementsFromState(stars.pos, stars.vel, a!.mass + b!.mass);
    // Doyle et al. 2011, table 1: e1 = 0.15944, a1 = 0.22431 au.
    expect(el.e).toBeCloseTo(0.15944, 6);
    expect(semiMajorAxis(el) / AU).toBeCloseTo(0.22431, 4);
    const c = centreOfMass([a!, b!]);
    const p = rel(planet!, { ...planet!, pos: c.pos, vel: c.vel });
    const Lp = cross(p.pos, p.vel);
    const tilt = Math.acos(dot(L, Lp) / (norm(L) * norm(Lp))) / DEG;
    // The angle between two orbits with inclinations i1 = 90.3401 and i2 = 90.0322 degrees to the
    // sky and nodes 0 and 0.003 degrees apart: about 0.308 degrees (table 1; "within 0.4" in the text).
    const i1 = 90.3401 * DEG;
    const i2 = 90.0322 * DEG;
    const expected = Math.acos(Math.cos(i1) * Math.cos(i2) + Math.sin(i1) * Math.sin(i2) * Math.cos(0.003 * DEG)) / DEG;
    console.log(`Kepler-16: planet's orbit ${tilt.toFixed(4)} degrees from the stars', expected ${expected.toFixed(4)}`);
    expect(tilt).toBeCloseTo(expected, 6);
    expect(semiMajorAxis(elementsFromState(p.pos, p.vel, c.mass + planet!.mass)) / AU).toBeCloseTo(0.7048, 3);
  });

  it('says in its texts what the scene does at its warp', () => {
    // "every 41 days ..., about 7 seconds here, ... every 229 days, about 40 seconds here"
    expect(wall('kepler-16', inSimUnits(sys.starOrbit!.period))).toBeCloseTo(7, 0);
    expect(Math.abs(wall('kepler-16', inSimUnits(sys.planets[0]!.period)) - 40)).toBeLessThan(1);
    // "About 150 days after the start, about 26 seconds here, it passes 1.5 au ..., about twice as far out as the planet."
    expect(wall('kepler-16-black-hole', KEPLER16_HOLE.daysToPass * DAY)).toBeCloseTo(26, 0);
    expect(KEPLER16_HOLE.periapsisAu / 0.7048).toBeCloseTo(2, 0);
    // "more than five times the two stars together"; "three times closer together than the planet is to them"
    expect(KEPLER16_HOLE.mass / (0.6897 + 0.20255)).toBeGreaterThan(5);
    expect(0.7048 / 0.22431).toBeCloseTo(3, 0);
    expect(buildKepler16().bodies.length).toBe(3);
    expect(buildKepler16Hole().bodies.length).toBe(4);
  });
});

describe('the solar system with its larger moons', () => {
  const plain = atDate(START_JD);
  const withMoons = solarSystemWithMoons();

  it('keeps every other body as in the undisturbed scene, and each planet\'s system where its row was', () => {
    expect(withMoons.length).toBe(plain.length + 9);
    for (const b of plain) {
      const kept = byId(withMoons, b.id);
      if (!['earth', 'jupiter', 'saturn'].includes(b.id)) {
        expect(kept, b.id).toEqual(b);
        continue;
      }
      const parts = [kept, ...moonsOf(b.id as 'earth' | 'jupiter' | 'saturn').map((m) => byId(withMoons, m.id))];
      const c = centreOfMass(parts);
      expect(c.mass / b.mass, b.id).toBeCloseTo(1, 13);
      for (let i = 0; i < 3; i++) {
        expect(Math.abs(c.pos[i]! - b.pos[i]!) / AU, b.id).toBeLessThan(1e-12);
        expect(Math.abs(c.vel[i]! - b.vel[i]!), b.id).toBeLessThan(1e-17);
      }
    }
  });

  it('says in its texts what the scenes do at their warps', () => {
    // "Io goes round in under two days, about 3 seconds here"; "a year takes about 10 minutes here".
    expect(wall('solar-system-moons', 1.77 * DAY)).toBeCloseTo(3, 0);
    expect(Math.abs(wall('solar-system-moons', YEAR) / 60 - 10)).toBeLessThan(1);
    // "About 10 days after the start, about 17 seconds here, it passes Jupiter between the orbits of Europa and Ganymede."
    expect(wall('jupiter-moons-black-hole', JUPITER_MOON_HOLE.daysToPass * DAY)).toBeCloseTo(17, 0);
    const jupiter = byId(withMoons, 'jupiter');
    const radius = (id: string): number => norm(rel(byId(withMoons, id), jupiter).pos) / AU;
    expect(radius('europa')).toBeLessThan(JUPITER_MOON_HOLE.periapsisAu);
    expect(radius('ganymede')).toBeGreaterThan(JUPITER_MOON_HOLE.periapsisAu);
    // "A hole this light would be about 6 metres across": twice the radius 2 G M / c^2.
    expect(4 * JUPITER_MOON_HOLE.mass * SIM_LENGTH_M).toBeCloseTo(6, 0);
    // As heavy as Jupiter: within 5 percent of the Jupiter row's G M (with its moons) over the Sun's.
    expect(JUPITER_MOON_HOLE.mass / byId(plain, 'jupiter').mass).toBeCloseTo(1.05, 1);
    expect(buildSolarSystemMoons().bodies.length).toBe(19);
    expect(buildJupiterMoonsHole().bodies.length).toBe(20);
    expect(GALILEAN.length).toBe(4);
  });
});
