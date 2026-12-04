// The scenes of the known black holes against plan T09's table: the mass is the table's and
// nothing else, a spin that nobody measured is said to be a placeholder wherever a visitor can
// read, a companion star is on the orbit the table gives, and the pairs hold together when run.
import { describe, expect, it } from 'vitest';
import { quatRotate } from '../../src/contracts/math';
import { SPIN_MAX } from '../../src/contracts/physics';
import { validateScene, type BlackHoleBody, type StarBody } from '../../src/contracts/scene';
import { SIM_TIME_S } from '../../src/contracts/units';
import { KNOWN_HOLES } from '../../src/data/blackholes';
import { inSimUnits } from '../../src/data/types';
import { apoapsisDistance, periapsisDistance, semiMajorAxis } from '../../src/physics/orbits';
import { DAY, DEG } from '../../src/scenarios/helpers';
import { DISK_OUTER_M, ILLUSTRATIVE_MDOT, ILLUSTRATIVE_SPIN, buildKnownHole, durationText, knownHoleScenarios, massText, stagingOf } from '../../src/scenarios/known';
import { allFinite, at, distance, energyOf, orbitAbout, relative, start } from './run';

const defs = knownHoleScenarios();
const defOf = (id: string) => defs.find((d) => d.knownHole === id)!;
const holeOf = (id: string): BlackHoleBody => buildKnownHole(id).bodies.find((b) => b.id === id) as BlackHoleBody;

/** The holes whose spin plan T09 records as not measured (its brief to this plan names them). */
const NO_SPIN = ['sgr-a-star', 'm87-star', 'v404-cygni', 'gaia-bh1', 'gaia-bh2', 'gaia-bh3', 'ton-618'];

describe('the scene of each known black hole', () => {
  it('exists for every hole of the table and names it, so the catalog card can open it', () => {
    expect(defs.map((d) => d.knownHole)).toEqual(KNOWN_HOLES.map((h) => h.id));
    for (const d of defs) {
      expect(d.group).toBe('known');
      expect(d.id).toBe(`known-${d.knownHole}`);
      expect(validateScene(d.build()).repairs).toEqual([]);
    }
    expect(() => buildKnownHole('no-such-hole')).toThrow();
  });

  it('uses exactly the mass the table gives, at rest at the origin when the hole is alone', () => {
    for (const h of KNOWN_HOLES) {
      const scene = buildKnownHole(h.id);
      const body = holeOf(h.id);
      expect(body.mass, h.id).toBe(inSimUnits(h.mass));
      expect(body.name).toBe(h.name);
      expect(scene.focus).toBe(h.id);
      if (scene.bodies.length === 1) expect([body.pos, body.vel]).toEqual([[0, 0, 0], [0, 0, 0]]);
    }
    // Spot values, read from the table's sources by plan T09: GRAVITY Collaboration 2022
    // (4.297 million solar masses), Event Horizon Telescope Collaboration 2019 paper VI (6.5
    // billion), Miller-Jones et al. 2021 (21.2), GWTC-1 table III (63.1, the remnant).
    expect(holeOf('sgr-a-star').mass).toBe(4.297e6);
    expect(holeOf('m87-star').mass).toBe(6.5e9);
    expect(holeOf('cygnus-x-1').mass).toBe(21.2);
    expect(holeOf('gw150914').mass).toBe(63.1);
  });

  it('gives a hole with no measured spin the placeholder, and says so in the caption and the blurb', () => {
    expect(KNOWN_HOLES.filter((h) => h.spin === null).map((h) => h.id).sort()).toEqual([...NO_SPIN].sort());
    for (const id of NO_SPIN) {
      expect(holeOf(id).chi, id).toEqual([0, 0, ILLUSTRATIVE_SPIN]);
      const d = defOf(id);
      expect(d.caption, id).toContain(`Spin not measured: an illustrative ${ILLUSTRATIVE_SPIN} is used.`);
      expect(d.blurb, id).toContain('Its spin is not measured.');
      expect(d.blurb, id).toContain(`The spin of ${ILLUSTRATIVE_SPIN} in this scene is a placeholder chosen for the picture, not a result.`);
      expect(d.blurb, id).not.toMatch(/published value|published estimate of its spin/);
    }
    expect(ILLUSTRATIVE_SPIN).toBe(0.5);
  });

  it('gives a hole with a published spin that spin, held to the simulation\'s limit, and says which', () => {
    // GRS 1915+105: 0.98 (Reid et al. 2014, section 3.3). GW150914 and GW190521: the remnants'
    // 0.69 (GWTC-1, table III) and 0.72 (Abbott et al. 2020, table I). All as plan T09 read them.
    expect(holeOf('grs-1915-105').chi).toEqual([0, 0, 0.98]);
    expect(holeOf('gw150914').chi).toEqual([0, 0, 0.69]);
    expect(holeOf('gw190521').chi).toEqual([0, 0, 0.72]);
    expect(defOf('grs-1915-105').blurb).toContain('The spin in this scene is 0.98, the published value.');
    expect(defOf('grs-1915-105').caption).toContain('Spin about 0.98.');
    // Cygnus X-1: a lower limit of 0.9985 (Miller-Jones et al. 2021), above the contract's 0.998.
    expect(holeOf('cygnus-x-1').chi).toEqual([0, 0, SPIN_MAX]);
    expect(defOf('cygnus-x-1').blurb).toContain(`The spin in this scene is ${SPIN_MAX}, the most the simulation allows; the published value is a lower limit of 0.9985.`);
    for (const h of KNOWN_HOLES) {
      // The table's own note on the spin is passed on word for word wherever a published value is shown.
      if (h.spin) expect(defOf(h.id).blurb, h.id).toContain(h.spinNote);
      expect(defOf(h.id).blurb, h.id).toContain(h.blurb);
    }
  });

  it('draws a disk only where gas is seen falling in, and owns up to every disk it made up', () => {
    for (const h of KNOWN_HOLES) {
      const s = stagingOf(h);
      const body = holeOf(h.id);
      const blurb = defOf(h.id).blurb;
      if (s.diskChoice === 'none') {
        expect(body.disk, h.id).toBeNull();
        expect(blurb, h.id).toContain('No disk is drawn');
      } else {
        expect(body.disk!.outer, h.id).toBe(DISK_OUTER_M);
        expect(body.disk!.displayKelvin, h.id).toBe(h.kind === 'supermassive' ? 5500 : 9000);
        if (s.diskChoice === 'published') {
          expect(body.disk!.mdot, h.id).toBe(h.accretion!.value);
          expect(blurb, h.id).toContain('the published estimate; its size is chosen for the picture');
        } else {
          expect(body.disk!.mdot, h.id).toBe(ILLUSTRATIVE_MDOT);
          expect(blurb, h.id).toContain('The disk is an illustration');
          expect(blurb, h.id).toContain('not measured');
        }
      }
    }
    // TON 618: luminosity 0.14 of the Eddington limit (Shemmer et al. 2004, table 2), the only rate in the table.
    expect(KNOWN_HOLES.filter((h) => h.accretion).map((h) => h.id)).toEqual(['ton-618']);
    expect(holeOf('ton-618').disk!.mdot).toBe(0.14);
    // The three Gaia holes are dormant (plan T09's notes) and the two remnants have no gas on record.
    for (const id of ['gaia-bh1', 'gaia-bh2', 'gaia-bh3', 'gw150914', 'gw190521']) expect(holeOf(id).disk, id).toBeNull();
    for (const id of ['sgr-a-star', 'm87-star', 'cygnus-x-1', 'v404-cygni', 'grs-1915-105']) expect(stagingOf(KNOWN_HOLES.find((h) => h.id === id)!).diskChoice, id).toBe('illustrative');
  });

  it('starts the view at the published viewing angle where there is one, and says when the angle is a choice', () => {
    for (const h of KNOWN_HOLES) {
      const scene = buildKnownHole(h.id);
      const back = quatRotate(scene.camera!.orientation, [0, 0, 1]);
      const fromAxis = Math.acos(back[2]) / DEG;
      const blurb = defOf(h.id).blurb;
      if (h.inclination) {
        expect(fromAxis, h.id).toBeCloseTo(h.inclination.value, 9);
        expect(blurb, h.id).toContain('the published angle');
      } else {
        expect(blurb, h.id).toContain('a choice: the angle we see it from is not in the data');
      }
      expect(scene.camera!.target).toBe(h.id);
      expect(scene.camera!.distance / inSimUnits(h.mass)).toBe(holeOf(h.id).disk ? 3 * DISK_OUTER_M : 40);
    }
    // M87*: 17 degrees between the jet and the line of sight (Event Horizon Telescope Collaboration 2019, paper VI, section 9.5).
    expect(Math.acos(quatRotate(buildKnownHole('m87-star').camera!.orientation, [0, 0, 1])[2]) / DEG).toBeCloseTo(17, 9);
    // Sagittarius A*: no published angle; the view starts inside the 50 degrees the image disfavours going beyond (plan T09's note).
    expect(Math.acos(quatRotate(buildKnownHole('sgr-a-star').camera!.orientation, [0, 0, 1])[2]) / DEG).toBeCloseTo(30, 9);
  });
});

describe('the companion stars', () => {
  const WITH_STAR = ['cygnus-x-1', 'gaia-bh1', 'gaia-bh2', 'gaia-bh3'];

  it('are shown exactly where the table gives a mass, a size, a temperature and an orbit', () => {
    expect(KNOWN_HOLES.filter((h) => buildKnownHole(h.id).bodies.length === 2).map((h) => h.id)).toEqual(WITH_STAR);
    for (const id of ['v404-cygni', 'grs-1915-105']) {
      expect(buildKnownHole(id).bodies.length, id).toBe(1);
      expect(defOf(id).blurb, id).toContain('Its companion star is not shown: the values read for this build do not fix its orbit and its size.');
    }
  });

  it('have the table\'s mass, size and temperature, on the table\'s orbit about the pair\'s centre of mass', () => {
    for (const id of WITH_STAR) {
      const h = KNOWN_HOLES.find((x) => x.id === id)!;
      const c = h.companion!;
      const scene = buildKnownHole(id);
      const star = scene.bodies.find((b) => b.kind === 'star') as StarBody;
      expect(star.mass, id).toBe(inSimUnits(c.mass!));
      expect(star.radius, id).toBe(inSimUnits(c.radius!));
      expect(star.teff, id).toBe(c.teff!.value);
      const { world } = start(scene);
      const el = orbitAbout(world, at(world, star.id), at(world, id));
      const a = semiMajorAxis(el);
      const period = 2 * Math.PI * Math.sqrt((a * a * a) / (star.mass + inSimUnits(h.mass)));
      expect(el.e, id).toBeCloseTo(c.eccentricity!.value, 9);
      // In the plane of the hole's equator (the arc cosine of a number one rounding below 1 is 1.5e-8), starting at the far point.
      expect(el.inc, id).toBeLessThan(1e-7);
      expect(distance(world, 0, 1) / apoapsisDistance(el), id).toBeCloseTo(1, 9);
      if (c.semiMajorAxis) expect(a / inSimUnits(c.semiMajorAxis), id).toBeCloseTo(1, 9);
      // Where the table has both a size and a period they must agree through Kepler's third law
      // with the two masses; the table's own uncertainties allow a percent. The line printed
      // below gives the two for each star.
      console.log(`${id}: period in the scene ${(period / DAY).toFixed(3)} days, tabulated ${c.period!.value} (${((period / inSimUnits(c.period!) - 1) * 100).toFixed(2)} percent apart)`);
      expect(period / inSimUnits(c.period!), id).toBeGreaterThan(0.99);
      expect(period / inSimUnits(c.period!), id).toBeLessThan(1.01);
      expect(stagingOf(h).companionPeriod / period, id).toBeCloseTo(1, 9);
      // The centre of mass is at rest at the origin.
      const hole = scene.bodies.find((b) => b.id === id)!;
      for (let d = 0; d < 3; d++) {
        expect(Math.abs(hole.mass * hole.pos[d]! + star.mass * star.pos[d]!) / (a * star.mass), id).toBeLessThan(1e-12);
        expect(Math.abs(hole.mass * hole.vel[d]! + star.mass * star.vel[d]!) / star.mass, id).toBeLessThan(1e-15);
      }
      // One turn of the orbit takes about a minute at the scene's warp, and the blurb gives the period.
      const wall = (period * SIM_TIME_S) / defOf(id).warp;
      expect(wall, id).toBeGreaterThan(35);
      expect(wall, id).toBeLessThan(100);
      expect(defOf(id).blurb, id).toContain(`about ${durationText(period)} a turn`);
      expect(defOf(id).caption, id).toContain('with its companion star');
    }
    // Gaia BH3 has a period and no size in the table (Gaia Collaboration 2024): 4253.1 days exactly, by construction.
    expect(stagingOf(KNOWN_HOLES.find((h) => h.id === 'gaia-bh3')!).companionPeriod / inSimUnits(KNOWN_HOLES.find((h) => h.id === 'gaia-bh3')!.companion!.period!)).toBeCloseTo(1, 12);
  });

  it('stay on their orbits for three turns under the simulation\'s own laws of motion', () => {
    for (const id of WITH_STAR) {
      const scene = buildKnownHole(id);
      const { world, integrator } = start(scene);
      const hole = at(world, id);
      const star = at(world, `${id}-companion`);
      const el = orbitAbout(world, star, hole);
      const period = stagingOf(KNOWN_HOLES.find((h) => h.id === id)!).companionPeriod;
      const e0 = energyOf(world);
      const r0 = relative(world, star, hole).pos;
      let lo = Infinity;
      let hi = 0;
      let steps = 0;
      for (let k = 1; k <= 600; k++) {
        steps += integrator.step((k * 3 * period) / 600);
        const d = distance(world, star, hole);
        lo = Math.min(lo, d);
        hi = Math.max(hi, d);
      }
      const r1 = relative(world, star, hole).pos;
      const back = Math.hypot(r1[0] - r0[0], r1[1] - r0[1], r1[2] - r0[2]) / Math.hypot(...r0);
      const drift = Math.abs((energyOf(world) - e0) / e0);
      console.log(`${id}: 3 orbits in ${steps} steps, distance ${(lo / periapsisDistance(el)).toFixed(6)} to ${(hi / apoapsisDistance(el)).toFixed(6)} of the ellipse's, back to the start within ${back.toExponential(1)}, energy ${drift.toExponential(1)}`);
      expect(allFinite(world), id).toBe(true);
      expect(drift, id).toBeLessThan(1e-9);
      // The post-Newtonian terms move the turning points by parts in a million at most here.
      expect(lo / periapsisDistance(el), id).toBeGreaterThan(0.999);
      expect(hi / apoapsisDistance(el), id).toBeLessThan(1.001);
      expect(back, id).toBeLessThan(1e-3);
    }
  });
});

describe('the lone holes', () => {
  it('start at a warp where a close orbit takes about ten seconds', () => {
    for (const h of KNOWN_HOLES) {
      if (buildKnownHole(h.id).bodies.length !== 1) continue;
      const mass = inSimUnits(h.mass);
      // Kepler's period ten gravitational radii out, 2 pi sqrt(1000) M: a yardstick, not the relativistic value.
      const wall = (2 * Math.PI * Math.sqrt(1000) * mass * SIM_TIME_S) / defOf(h.id).warp;
      expect(wall, h.id).toBeGreaterThan(6);
      expect(wall, h.id).toBeLessThan(16);
    }
  });
});

describe('the words for numbers', () => {
  it('round a mass and a time the way the captions need', () => {
    expect(massText(4.297e6)).toBe('4.3 million');
    expect(massText(6.6e10)).toBe('66 billion');
    expect(massText(6.5e9)).toBe('6.5 billion');
    expect(massText(21.2)).toBe('21.2');
    expect(massText(142)).toBe('142');
    expect(defOf('sgr-a-star').caption).toBe('About 4.3 million solar masses. Spin not measured: an illustrative 0.5 is used.');
    expect(defOf('cygnus-x-1').caption).toBe('About 21.2 solar masses, with its companion star. Spin at the simulation\'s limit, 0.998.');
    expect(defOf('gw150914').title).toBe('The remnant of GW150914');
    expect(defOf('gw150914').blurb).toContain('This scene shows the hole that was left, with its estimated mass and spin.');
  });
});
