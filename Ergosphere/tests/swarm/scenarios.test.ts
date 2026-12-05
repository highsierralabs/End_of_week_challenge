// The swarm scenarios (plan T33): each builds a valid scene with its spec's marker and host, the
// swarm can be laid out on it, and the numbers in the texts are the scene's own.
import { describe, expect, it } from 'vitest';
import { validateScene } from '../../src/contracts/scene';
import { SIM_TIME_S } from '../../src/contracts/units';
import { elementsFromState, periapsisDistance } from '../../src/physics/orbits/kepler';
import { AU, DAY, YEAR, centreOfMass } from '../../src/scenarios/helpers';
import { sampleSwarm } from '../../src/swarm/sample';
import { BELT_HOLE, RAKE_HOLE, RING_HOLE, scenarios } from '../../src/swarm/scenarios';
import { KM_SIM, MPC_SIM, OMEGA_CEN_HOLE_MASS, SWARM_SPECS, swarmSpecFor } from '../../src/swarm/specs';
import { notes } from '../../src/swarm/notes';

describe('swarm scenarios', () => {
  for (const def of scenarios) {
    it(`${def.id}: valid, carries its swarm, and the swarm can be laid out`, () => {
      const scene = def.build();
      const v = validateScene(scene);
      expect(v.repairs).toEqual([]);
      const spec = swarmSpecFor(scene.bodies);
      expect(spec?.scenarioId).toBe(def.id);
      const bodies = new Map(scene.bodies.map((b) => [b.id, { mass: b.mass, pos: b.pos, vel: b.vel }]));
      expect(bodies.has(spec!.host)).toBe(true);
      const s = sampleSwarm(spec!, 1024, bodies);
      expect(s.pos.every(Number.isFinite) && s.vel.every(Number.isFinite)).toBe(true);
      expect(def.blurb.length).toBeLessThan(1200);
    });
  }
  it('every spec has a scenario and distinct markers', () => {
    expect(new Set(SWARM_SPECS.map((s) => s.marker)).size).toBe(SWARM_SPECS.length);
    for (const s of SWARM_SPECS) expect(scenarios.some((d) => d.id === s.scenarioId)).toBe(true);
  });
  it('the notes exist', () => {
    expect(notes.length).toBeGreaterThan(0);
  });
});

const seconds = (simTime: number, warp: number): number => (simTime * SIM_TIME_S) / warp;
const def = (id: string) => scenarios.find((d) => d.id === id)!;

describe('the numbers in the texts', () => {
  it('the belt hole passes 2.7 au from the centre of mass after a year, about 16 s at the scene\'s warp', () => {
    const scene = def('swarm-asteroid-belt').build();
    const hole = scene.bodies.find((b) => b.id === 'belt-hole')!;
    const rest = scene.bodies.filter((b) => b.id !== 'belt-hole');
    const c = centreOfMass(rest);
    const el = elementsFromState([hole.pos[0] - c.pos[0], hole.pos[1] - c.pos[1], hole.pos[2] - c.pos[2]], [hole.vel[0] - c.vel[0], hole.vel[1] - c.vel[1], hole.vel[2] - c.vel[2]], c.mass + hole.mass);
    expect(periapsisDistance(el) / AU).toBeCloseTo(BELT_HOLE.periapsisAu, 6);
    expect(Math.round(seconds(BELT_HOLE.yearsToPass * YEAR, def('swarm-asteroid-belt').warp))).toBe(16);
    expect(def('swarm-asteroid-belt').blurb).toContain('about 16 seconds');
  });
  it('the Kuiper hole passes after 60 years, about 10 s', () => {
    expect(Math.round(seconds(RAKE_HOLE.yearsToPass * YEAR, def('swarm-kuiper-belt').warp))).toBe(9);
    expect(def('swarm-kuiper-belt').blurb).toContain('about 10 seconds');
  });
  it('the ring hole: half Saturn\'s mass, about 50 Earths, under a metre across, 2.5 ring radii, about 17 s', () => {
    const scene = def('swarm-saturn-rings').build();
    const saturn = scene.bodies.find((b) => b.id === 'saturn')!;
    expect(RING_HOLE.mass / saturn.mass).toBeCloseTo(0.5, 1);
    // Earth's GM over the Sun's: 3.986004e14 / 1.3271244e20 (IAU 2015 B3 and the JPL value in units.ts).
    expect(Math.round(RING_HOLE.mass / (3.986004e14 / 1.3271244e20) / 10) * 10).toBe(50);
    // Horizon diameter 4 M in sim lengths of 1476.6 m.
    expect(4 * RING_HOLE.mass * 1476.6).toBeLessThan(1);
    expect(RING_HOLE.periapsisKm / 136770).toBeCloseTo(2.5, 0);
    expect(Math.round(seconds(RING_HOLE.daysToPass * DAY, def('swarm-saturn-rings').warp))).toBe(17);
    expect(RING_HOLE.periapsisKm * KM_SIM).toBeGreaterThan(0);
  });
  it('the innermost cluster stars go round in a few decades, a second or two at the warp', () => {
    const r = 2 * MPC_SIM;
    const period = 2 * Math.PI * Math.sqrt((r * r * r) / OMEGA_CEN_HOLE_MASS);
    const years = period / YEAR;
    expect(years).toBeGreaterThan(20);
    expect(years).toBeLessThan(60);
    const s = seconds(period, def('swarm-omega-cen').warp);
    expect(s).toBeGreaterThan(0.8);
    expect(s).toBeLessThan(2.5);
    // 50 milliparsecs is about a sixth of a light year (1 pc = 3.2616 ly).
    expect(0.05 * 3.2616).toBeCloseTo(1 / 6, 1);
  });
});
