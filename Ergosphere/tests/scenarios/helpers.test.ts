// The tools the scenes are built with: an orbit asked for is the orbit got, a flyby passes at
// the distance and the time asked for, the solar system is where plan T09's table puts it, and
// the camera looks from where it was told to.
import { describe, expect, it } from 'vitest';
import { quatRotate } from '../../src/contracts/math';
import { DEFAULT_VIEW, type BlackHoleBody, type Body } from '../../src/contracts/scene';
import { AU_M, C_M_S, SIM_LENGTH_M, SIM_TIME_S, YEAR_S } from '../../src/contracts/units';
import { J2000_JD, PLANETS, planetState } from '../../src/data/solarsystem';
import { inSimUnits } from '../../src/data/types';
import { elementsFromState, periapsisDistance, propagateKepler, semiMajorAxis, specificEnergy } from '../../src/physics/orbits';
import { AU, DAY, DEG, KM_PER_S, START_DATE_TEXT, START_JD, YEAR, atDate, atRest, centreOfMass, decimalYear, defaultView, flyby, orbiting, sunBody, viewFrom, warpFor } from '../../src/scenarios/helpers';

const hole = (id: string, mass: number): BlackHoleBody => ({ id, kind: 'blackhole', name: id, mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null });

describe('units and the start date', () => {
  it('are the contract\'s', () => {
    expect(AU).toBe(AU_M / SIM_LENGTH_M);
    expect(YEAR).toBe(YEAR_S / SIM_TIME_S);
    expect(DAY * 365.25).toBeCloseTo(YEAR, 3);
    expect(30 * KM_PER_S).toBeCloseTo(30e3 / C_M_S, 15);
  });

  it('start on 4 December 2026 at noon: 9,834 days after J2000', () => {
    // 26 years from 1 January 2000, seven of them leap years (2000 to 2024), is 9,497 days to
    // 1 January 2026; 337 more to 4 December.
    expect(26 * 365 + 7 + 337).toBe(9834);
    expect(START_JD - J2000_JD).toBe(9834);
    expect(new Date(Date.UTC(2000, 0, 1, 12) + 9834 * 86_400_000).toISOString()).toBe('2026-12-04T12:00:00.000Z');
    expect(START_DATE_TEXT).toBe('4 December 2026');
    expect(decimalYear(START_JD)).toBeCloseTo(2026.924, 3);
    expect(decimalYear(J2000_JD)).toBe(2000);
  });
});

describe('orbiting', () => {
  it('puts a body on the orbit asked for, about a centre that is itself moving', () => {
    const centre = { mass: 5, pos: [1e6, -2e6, 3e5] as const, vel: [1e-4, 2e-4, -1e-4] as const };
    const spec = { a: 3 * AU, e: 0.4, inclination: 50 * DEG, node: 200 * DEG, argPeri: 75 * DEG, meanAnomaly: 1.3 };
    const b = orbiting(hole('b', 2), centre, spec);
    const el = elementsFromState([b.pos[0] - centre.pos[0], b.pos[1] - centre.pos[1], b.pos[2] - centre.pos[2]], [b.vel[0] - centre.vel[0], b.vel[1] - centre.vel[1], b.vel[2] - centre.vel[2]], 7);
    expect(semiMajorAxis(el) / spec.a).toBeCloseTo(1, 12);
    expect(el.e).toBeCloseTo(0.4, 12);
    expect(el.inc).toBeCloseTo(spec.inclination, 12);
    expect(el.node).toBeCloseTo(spec.node, 12);
    expect(el.argp).toBeCloseTo(spec.argPeri, 12);
    expect(b.id).toBe('b');
    expect(b.mass).toBe(2);
  });

  it('takes a period in place of a size, by Kepler\'s third law with both masses', () => {
    // One year about one solar mass is one astronomical unit, to the four digits to which a Julian year is the Earth's.
    const b = orbiting(hole('b', 1e-12), sunBody(), { period: YEAR });
    expect(Math.hypot(...b.pos) / AU).toBeCloseTo(1, 4);
    expect(() => orbiting(hole('b', 1), sunBody(), {})).toThrow();
    // Starting at the far point when the mean anomaly is half a turn.
    const far = orbiting(hole('b', 1e-12), sunBody(), { a: AU, e: 0.5, meanAnomaly: Math.PI });
    expect(Math.hypot(...far.pos) / AU).toBeCloseTo(1.5, 12);
  });
});

describe('flyby', () => {
  it('comes in at the speed asked for and passes at the distance and the time asked for', () => {
    const centre = sunBody();
    const spec = { periapsis: 8 * AU, speedAtInfinity: 30 * KM_PER_S, timeToPeriapsis: 6 * YEAR, inclination: 30 * DEG, node: 240 * DEG, argPeri: 60 * DEG };
    const b = flyby(hole('b', 10), centre, spec);
    const mu = 11;
    // Energy per unit mass on an open orbit is half the square of the speed far away.
    expect(Math.sqrt(2 * specificEnergy(b.pos, b.vel, mu)) / KM_PER_S).toBeCloseTo(30, 9);
    const el = elementsFromState(b.pos, b.vel, mu);
    expect(el.e).toBeGreaterThan(1);
    expect(periapsisDistance(el) / AU).toBeCloseTo(8, 9);
    expect(el.inc).toBeCloseTo(30 * DEG, 12);
    // Still on its way in, and at its closest exactly six years later.
    expect(b.pos[0] * b.vel[0] + b.pos[1] * b.vel[1] + b.pos[2] * b.vel[2]).toBeLessThan(0);
    const then = propagateKepler(b.pos, b.vel, mu, 6 * YEAR);
    expect(Math.hypot(...then.pos) / AU).toBeCloseTo(8, 7);
    expect(Math.abs(then.pos[0] * then.vel[0] + then.pos[1] * then.vel[1] + then.pos[2] * then.vel[2]) / (Math.hypot(...then.pos) * Math.hypot(...then.vel))).toBeLessThan(1e-7);
    expect(() => flyby(hole('b', 10), centre, { ...spec, speedAtInfinity: 0 })).toThrow();
  });
});

describe('atDate', () => {
  it('is the Sun and the nine planets of the table, each where the table puts it relative to the Sun', () => {
    const bodies = atDate(START_JD);
    expect(bodies.map((b) => b.id)).toEqual(['sun', ...PLANETS.map((p) => p.id)]);
    const sun = bodies[0]!;
    expect(sun.kind).toBe('star');
    expect(sun.mass).toBe(1);
    for (const p of PLANETS) {
      const b = bodies.find((x) => x.id === p.id)!;
      const s = planetState(p.id, START_JD);
      expect(b.kind).toBe('planet');
      expect(b.mass, p.id).toBe(inSimUnits(p.gm));
      expect('radius' in b && b.radius, p.id).toBe(inSimUnits(p.meanRadius));
      expect(b.color).toBe(p.color);
      for (let d = 0; d < 3; d++) {
        expect(Math.abs(b.pos[d]! - sun.pos[d]! - s.pos[d]!) / AU, p.id).toBeLessThan(1e-12);
        expect(Math.abs(b.vel[d]! - sun.vel[d]! - s.vel[d]!), p.id).toBeLessThan(1e-18);
      }
    }
  });

  it('is at rest about its centre of mass, and the Sun is within its own width or so of it', () => {
    const c = centreOfMass(atDate(START_JD));
    expect(Math.hypot(...c.pos) / AU).toBeLessThan(1e-13);
    expect(Math.hypot(...c.vel)).toBeLessThan(1e-19);
    const sun = atDate(START_JD)[0]!;
    // Jupiter alone, a thousandth of the Sun's mass at 5.2 au, holds the Sun 0.005 au from the centre of mass; the other planets add to or take from that.
    expect(Math.hypot(...sun.pos) / AU).toBeLessThan(0.012);
    expect(Math.hypot(...sun.pos) / AU).toBeGreaterThan(1e-4);
  });

  it('keeps only the planets asked for', () => {
    expect(atDate(START_JD, ['jupiter', 'saturn']).map((b) => b.id)).toEqual(['sun', 'jupiter', 'saturn']);
  });
});

describe('atRest', () => {
  it('moves every body by the same amount and leaves the centre of mass at the origin, still', () => {
    const bodies: Body[] = [{ ...hole('a', 3), pos: [1, 2, 3], vel: [0.1, 0, 0] }, { ...hole('b', 1), pos: [5, 2, -1], vel: [-0.1, 0.2, 0] }];
    const rest = atRest(bodies);
    const c = centreOfMass(rest);
    expect(Math.hypot(...c.pos)).toBeLessThan(1e-15);
    expect(Math.hypot(...c.vel)).toBeLessThan(1e-17);
    expect(rest[1]!.pos[0] - rest[0]!.pos[0]).toBeCloseTo(4, 14);
    expect(centreOfMass([]).mass).toBe(0);
  });
});

describe('viewFrom', () => {
  it('looks at the target from the direction given, with the scene\'s +z upward on the screen', () => {
    const pose = viewFrom({ target: 'x', distance: 100, polar: 60 * DEG });
    expect(pose).toMatchObject({ rig: 'orbit', target: 'x', offset: [0, 0, 0], distance: 100, fovY: 0.8 });
    const back = quatRotate(pose.orientation, [0, 0, 1]);
    const right = quatRotate(pose.orientation, [1, 0, 0]);
    const up = quatRotate(pose.orientation, [0, 1, 0]);
    // From azimuth -90 degrees: the camera stands on the -y side, 60 degrees down from +z, with +x to its right.
    expect(back[0]).toBeCloseTo(0, 14);
    expect(back[1]).toBeCloseTo(-Math.sin(60 * DEG), 14);
    expect(back[2]).toBeCloseTo(Math.cos(60 * DEG), 14);
    expect(right).toEqual([expect.closeTo(1, 14), expect.closeTo(0, 14), expect.closeTo(0, 14)]);
    expect(up[2]).toBeCloseTo(Math.sin(60 * DEG), 14);
    expect(Math.hypot(...pose.orientation)).toBeCloseTo(1, 15);
  });

  it('gives a unit rotation from every direction, the two poles included', () => {
    for (let polar = 0; polar <= 180; polar += 15) {
      for (let azimuth = -150; azimuth <= 150; azimuth += 30) {
        const q = viewFrom({ target: null, distance: 1, polar: polar * DEG, azimuth: azimuth * DEG }).orientation;
        expect(Math.hypot(...q)).toBeCloseTo(1, 14);
        const back = quatRotate(q, [0, 0, 1]);
        expect(back[2]).toBeCloseTo(Math.cos(polar * DEG), 12);
        if (polar > 0 && polar < 180) expect(Math.atan2(back[1], back[0])).toBeCloseTo(azimuth * DEG, 10);
      }
    }
    // Straight down the axis from either side, +y is up on the screen; from below, +x is to the left, as east is on a star chart.
    const below = viewFrom({ target: null, distance: 1, polar: Math.PI }).orientation;
    expect(quatRotate(below, [0, 1, 0])[1]).toBeCloseTo(1, 14);
    expect(quatRotate(below, [1, 0, 0])[0]).toBeCloseTo(-1, 14);
    const above = viewFrom({ target: null, distance: 1, polar: 0 }).orientation;
    expect(quatRotate(above, [0, 1, 0])[1]).toBeCloseTo(1, 14);
    expect(quatRotate(above, [1, 0, 0])[0]).toBeCloseTo(1, 14);
  });
});

describe('defaultView and warpFor', () => {
  it('show orbit paths only where something is in orbit, and let a scene switch overlays', () => {
    const one: Body[] = [hole('a', 1)];
    expect(defaultView(one)).toEqual(DEFAULT_VIEW);
    expect(defaultView([...one, hole('b', 1)]).overlays.orbitPaths).toBe(true);
    expect(defaultView([...one, hole('b', 1)], { orbitPaths: false, spinAxis: true }).overlays).toMatchObject({ orbitPaths: false, spinAxis: true, trails: true, labels: true });
  });

  it('pick the nearest step of the 1, 2, 5 ladder', () => {
    // 16 years in 30 seconds is 1.68e7 simulation seconds a second: nearest rung 2e7.
    expect(warpFor(16 * YEAR, 30)).toBe(2e7);
    expect(warpFor(YEAR, 3.2)).toBe(1e7);
    expect(warpFor(1e-3 / SIM_TIME_S, 1)).toBe(1e-3);
    expect(warpFor(4.9e-4 / SIM_TIME_S, 1)).toBe(5e-4);
    expect(warpFor(8e5 / SIM_TIME_S, 1)).toBe(1e6);
    expect(warpFor(0, 1)).toBe(1);
    expect(warpFor(1, 0)).toBe(1);
  });
});
