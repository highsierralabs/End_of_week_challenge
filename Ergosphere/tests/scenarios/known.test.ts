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
import { decodeShare, encodeShare } from '../../src/state/share';
import { FIELD_REACH, SGR_A_SKY, SKY_FIELDS } from '../../src/scenarios/sky';
import { COMPANION_FOV_MAX_DEG, COMPANION_GAP_DEG, COMPANION_HOLE_HALF_DEG, COMPANION_MIN_DEG, COMPANION_RING_GAP_DEG, COMPANION_TURN_S, DISK_OUTER_M, ILLUSTRATIVE_MDOT, ILLUSTRATIVE_SPIN, LIGHT_KELVIN, LIGHT_SHARE, TDE_START_TIDAL_RADII, TDE_VIEW_DEG, TDE_VIEW_RETURNS, buildKnownHole, displayKelvinFor, durationText, knownHoleScenarios, imageDegFromHole, massText, outgoingDirection, stagingOf } from '../../src/scenarios/known';
import { parabolicApproach } from '../../src/sph/orbits';
import { diskTemperature, displayTemperature } from '../../src/physics/disk/flux';
import { mostBoundReturnTime } from '../../src/physics/tidal/index';
import { allFinite, at, distance, energyOf, orbitAbout, relative, start } from './run';

const defs = knownHoleScenarios();
const defOf = (id: string) => defs.find((d) => d.knownHole === id)!;
const holeOf = (id: string): BlackHoleBody => buildKnownHole(id).bodies.find((b) => b.id === id) as BlackHoleBody;

/** The holes whose spin plan T09 records as not measured (its brief to this plan names them). */
const NO_SPIN = ['sgr-a-star', 'm87-star', 'v404-cygni', 'gaia-bh1', 'gaia-bh2', 'gaia-bh3', 'ton-618', 'omega-cen', 'ngc-4258', 'm31-star', 'ngc-1277', 'holm-15a', 'asassn-14li', 'at2018hyz'];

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
      const chi = holeOf(id).chi;
      // Sagittarius A*'s spin axis is turned towards our line of sight (QA rev); its size is the placeholder all the same.
      if (id === 'sgr-a-star') expect(Math.hypot(chi[0], chi[1], chi[2]), id).toBeCloseTo(ILLUSTRATIVE_SPIN, 12);
      else expect(chi, id).toEqual([0, 0, ILLUSTRATIVE_SPIN]);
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
    // T09 Rev 3: Gou et al. 2010 (0.12), Steiner et al. 2014 (0.21), Ramachandran et al. 2022
    // (about 0.6), Dey et al. 2018 (0.381), and the remnants of GW190814 (0.28, Abbott et al.
    // 2020, table 1) and GW170104 (0.66, GWTC-1 table III).
    for (const [id, chi] of [['a0620-00', 0.12], ['lmc-x-3', 0.21], ['m33-x-7', 0.6], ['oj-287', 0.381], ['gw190814', 0.28], ['gw170104', 0.66]] as const) expect(holeOf(id).chi, id).toEqual([0, 0, chi]);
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
        expect(body.disk!.displayKelvin, h.id).toBe(displayKelvinFor(h.kind === 'supermassive' ? LIGHT_KELVIN.supermassive : LIGHT_KELVIN.stellar, s.spin));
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
    for (const id of ['gaia-bh1', 'gaia-bh2', 'gaia-bh3', 'gw150914', 'gw190521', 'gw190814', 'gw170104', 'omega-cen', 'ngc-1277', 'holm-15a', 'asassn-14li', 'at2018hyz']) expect(holeOf(id).disk, id).toBeNull();
    for (const id of ['gaia-bh1', 'gaia-bh2', 'gaia-bh3']) expect(defOf(id).blurb, id).toContain('No disk is drawn: no gas is seen falling into this hole.');
    for (const id of ['ngc-1277', 'holm-15a', 'omega-cen']) expect(defOf(id).blurb, id).toContain('No disk is drawn: the sources read for this build record no disk of gas around this hole.');
    for (const id of ['asassn-14li', 'at2018hyz']) expect(defOf(id).blurb, id).toContain('No disk is drawn at the start: whatever disk forms is made of the star.');
    // Sagittarius A*: no disk since the QA rev (2026-12-05); its faint flow is said in words instead.
    expect(holeOf('sgr-a-star').disk).toBeNull();
    expect(defOf('sgr-a-star').blurb).toContain('No disk is drawn. The gas falling into this hole is a hot, thick, faint flow');
    for (const id of ['m87-star', 'cygnus-x-1', 'v404-cygni', 'grs-1915-105', 'a0620-00', 'lmc-x-3', 'm33-x-7', 'ngc-4258', 'm31-star', 'oj-287']) expect(stagingOf(KNOWN_HOLES.find((h) => h.id === id)!).diskChoice, id).toBe('illustrative');
  });

  it('finds where a disrupted star\'s debris leaves the hole from its geodesic', () => {
    const hole = { mass: 1, chi: [0, 0, 0] as [number, number, number], pos: [0, 0, 0] as [number, number, number], vel: [0, 0, 0] as [number, number, number] };
    /** The angle swept from the start to the way out, about the orbit's axis (+z), degrees in [0, 360). */
    const swept = (rp: number): number => {
      const st = parabolicApproach(hole, 3 * rp, rp)!;
      const out = outgoingDirection(hole, st, st.periapsis)!;
      let d = Math.atan2(out[1], out[0]) - Math.atan2(st.pos[1], st.pos[0]);
      while (d < 0) d += 2 * Math.PI;
      return d / DEG;
    };
    // Far out the orbit is Newton's parabola, r = 2 rp / (1 + cos nu): it starts at nu = -acos(2/3 - 1)
    // = -109.5 degrees and is followed out to r = 200 rp, nu = acos(2/200 - 1) = 171.9 degrees: 281.4
    // swept. The relativistic advance per pass, 6 pi M / p with p = 2 rp for a parabola (the
    // perihelion advance of Weinberg 1972, eq. 8.6.11), is 0.54 degrees at 1000 M.
    const far = swept(1000);
    expect(far).toBeGreaterThan(281.4 + 0.54 - 0.3);
    expect(far).toBeLessThan(281.4 + 0.54 + 0.3);
    // Near the hole it turns further, more than Newton's answer by tens of degrees at 8 M.
    const near = swept(8);
    console.log(`swept from the start to the way out: ${far.toFixed(2)} degrees at 1000 M, ${near.toFixed(1)} at 8 M`);
    expect(Math.abs(near - 281.4)).toBeGreaterThan(20);
    // A plunge has no way out.
    const plunge = parabolicApproach(hole, 40, 0)!;
    expect(outgoingDirection(hole, plunge, 0)).toBeNull();
  });

  it('starts the view at the published viewing angle where there is one, and says when the angle is a choice', () => {
    for (const h of KNOWN_HOLES) {
      const scene = buildKnownHole(h.id);
      const back = quatRotate(scene.camera!.orientation, [0, 0, 1]);
      const fromAxis = Math.acos(back[2]) / DEG;
      const blurb = defOf(h.id).blurb;
      const s = stagingOf(h);
      if (s.disrupted) {
        // A disruption scene looks down on the star's orbit from far out, as plan T23's scenes do.
        expect(fromAxis, h.id).toBeCloseTo(TDE_VIEW_DEG, 9);
        expect(blurb, h.id).toContain('looking down on the orbit so the stream stays in view: a choice');
        // Rev (2026-12-05): T23 Rev 8's framing. The camera stands at the distance from which debris
        // returning after TDE_VIEW_RETURNS most-bound return times, out at twice its semi-major axis
        // (Kepler's third law), meets the edge of the picture's half height (fovY 0.8).
        const star = s.disrupted;
        const period = TDE_VIEW_RETURNS * mostBoundReturnTime(holeOf(h.id).mass, star.mass, star.radius);
        const a = Math.cbrt(holeOf(h.id).mass * (period / (2 * Math.PI)) ** 2);
        expect(scene.camera!.distance / ((2 * a) / Math.tan(0.4)), h.id).toBeCloseTo(1, 12);
        expect(scene.camera!.distance / s.tidalRadius, h.id).toBeGreaterThan(200);
        // ...and looks past the hole along the outgoing stream by half the half height, in the
        // direction the star's own geodesic leaves in.
        const off = scene.camera!.offset;
        const hb = holeOf(h.id);
        const out = outgoingDirection(hb, star, s.periapsis)!;
        expect(out, h.id).not.toBeNull();
        const lead = 0.5 * scene.camera!.distance * Math.tan(0.4);
        for (let i = 0; i < 3; i++) expect(off[i]! / lead, `${h.id} ${i}`).toBeCloseTo(out[i]!, 9);
        expect(s.periapsis / hb.mass, h.id).toBeLessThan(15);
        continue;
      }
      if (h.id === 'sgr-a-star') {
        // Seen from the Earth's direction: the camera's angle from the spin axis, not from +z, is the chosen 30 degrees.
        const chi = holeOf(h.id).chi;
        const n = Math.hypot(chi[0], chi[1], chi[2]);
        expect(Math.acos((back[0] * chi[0] + back[1] * chi[1] + back[2] * chi[2]) / n) / DEG, h.id).toBeCloseTo(30, 9);
        expect(blurb, h.id).toContain('from the Earth\'s direction');
        expect(blurb, h.id).toContain('a choice inside the 50 degrees');
      } else if (h.inclination && s.viewPublished) {
        expect(fromAxis, h.id).toBeCloseTo(h.inclination.value, 9);
        expect(blurb, h.id).toContain('the published angle');
      } else if (h.inclination) {
        // Tilted so that the companion star shows (QA rev 2); the text gives the published angle.
        expect(fromAxis, h.id).toBeCloseTo(s.viewDeg, 9);
        expect(s.seenDeg, h.id).toBe(h.inclination.value);
        expect(blurb, h.id).toContain('a choice made so that the companion star shows beside the hole');
        expect(blurb, h.id).toContain(`we see the orbit from about ${Number(h.inclination.value.toPrecision(3))} degrees, the published angle`);
      } else {
        expect(blurb, h.id).toContain('a choice: the angle we see it from is not in the data');
      }
      expect(scene.camera!.target).toBe(h.id);
      expect(scene.camera!.distance / inSimUnits(h.mass)).toBe(holeOf(h.id).disk ? 3 * DISK_OUTER_M : 40);
    }
    // M87*: 17 degrees between the jet and the line of sight (Event Horizon Telescope Collaboration 2019, paper VI, section 9.5).
    expect(Math.acos(quatRotate(buildKnownHole('m87-star').camera!.orientation, [0, 0, 1])[2]) / DEG).toBeCloseTo(17, 9);
    // Sagittarius A*: no published angle; the view starts inside the 50 degrees the image disfavours going beyond (plan T09's note).
    // Since the QA rev it looks from the Earth's direction: the camera stands on the far side from
    // Sagittarius A*'s place on the sky (RA 266.417, Dec -29.008; Reid and Brunthaler 2004).
    const sgr = buildKnownHole('sgr-a-star').camera!;
    const sgrBack = quatRotate(sgr.orientation, [0, 0, 1]);
    const toward = SGR_A_SKY.sim;
    expect(sgrBack[0] * toward[0] + sgrBack[1] * toward[1] + sgrBack[2] * toward[2]).toBeCloseTo(-1, 9);
  });

  it('looks through a rich star field when there is no disk, and says so (QA rev)', () => {
    for (const h of KNOWN_HOLES) {
      const s = stagingOf(h);
      if (s.disrupted || s.diskChoice !== 'none' || h.id === 'sgr-a-star') continue;
      const scene = buildKnownHole(h.id);
      const sight = quatRotate(scene.camera!.orientation, [0, 0, -1]);
      const field = SKY_FIELDS.find((f) => f.name === s.field);
      expect(field, h.id).toBeDefined();
      const angle = Math.acos(Math.min(1, sight[0] * field!.sim[0] + sight[1] * field!.sim[1] + sight[2] * field!.sim[2])) / DEG;
      console.log(`${h.id}: through ${field!.name}, ${angle.toFixed(1)} degrees off its middle`);
      expect(angle, h.id).toBeLessThan(FIELD_REACH / DEG + 1e-6);
      expect(defOf(h.id).blurb, h.id).toContain(`The camera looks through the stars of ${field!.name} on our sky`);
    }
    // The dormant Gaia holes, by the views tilted to show their stars (QA rev 2; since the polish
    // rev of 2026-12-05 all three 82 degrees from the axis, on its north side, because the star is
    // aimed along straight lines nearer the hole than its image shows; published 126.6, 34.87 and 110.58).
    expect(stagingOf(KNOWN_HOLES.find((h) => h.id === 'gaia-bh1')!).field).toBe('Sagittarius, towards the centre of the galaxy');
    expect(stagingOf(KNOWN_HOLES.find((h) => h.id === 'gaia-bh2')!).field).toBe('Sagittarius, towards the centre of the galaxy');
    expect(stagingOf(KNOWN_HOLES.find((h) => h.id === 'gaia-bh3')!).field).toBe('Sagittarius, towards the centre of the galaxy');
    // A hole with a disk keeps the view it had.
    expect(stagingOf(KNOWN_HOLES.find((h) => h.id === 'm87-star')!).field).toBeNull();
  });

  it('points GW150914\'s remnant at the scene of its last orbits', () => {
    expect(defOf('gw150914').blurb).toContain('The last orbits before the merger are a scene of their own, among the merging pairs.');
  });
});

describe('the companion stars', () => {
  const WITH_STAR = ['cygnus-x-1', 'gaia-bh1', 'gaia-bh2', 'gaia-bh3', 'lmc-x-3', 'm33-x-7'];

  it('are shown exactly where the table gives a mass, a size, a temperature and an orbit', () => {
    expect(KNOWN_HOLES.filter((h) => buildKnownHole(h.id).bodies.some((b) => b.id === `${h.id}-companion` && b.kind === 'star')).map((h) => h.id)).toEqual(WITH_STAR);
    for (const id of ['v404-cygni', 'grs-1915-105', 'a0620-00']) {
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
      // LMC X-3: no eccentricity was read, and the orbit is a circle that the blurb owns up to.
      expect(el.e, id).toBeCloseTo(c.eccentricity?.value ?? 0, 9);
      if (!c.eccentricity) expect(defOf(id).blurb, id).toContain('The orbit is taken as a circle: no eccentricity was read.');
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
      // One turn of the orbit takes about COMPANION_TURN_S (five minutes) at the scene's warp (Rev 7;
      // a minute before), and the blurb gives the period.
      const wall = (period * SIM_TIME_S) / defOf(id).warp;
      expect(wall, id).toBeGreaterThan(COMPANION_TURN_S / 2.5);
      expect(wall, id).toBeLessThan(COMPANION_TURN_S * 2.5);
      expect(defOf(id).blurb, id).toContain(`about ${durationText(period)} a turn`);
      expect(defOf(id).caption, id).toContain('with its companion star');
    }
    // Gaia BH3 has a period and no size in the table (Gaia Collaboration 2024): 4253.1 days exactly, by construction.
    expect(stagingOf(KNOWN_HOLES.find((h) => h.id === 'gaia-bh3')!).companionPeriod / inSimUnits(KNOWN_HOLES.find((h) => h.id === 'gaia-bh3')!.companion!.period!)).toBeCloseTo(1, 12);
  });

  it('show whole in the opening picture, clear of the hole and of the picture\'s edges (QA rev 2, Rev 7)', () => {
    const angle = (a: readonly number[], b: readonly number[]): number => Math.acos(Math.max(-1, Math.min(1, (a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!) / (Math.hypot(a[0]!, a[1]!, a[2]!) * Math.hypot(b[0]!, b[1]!, b[2]!))))) / DEG;
    for (const id of WITH_STAR) {
      const h = KNOWN_HOLES.find((x) => x.id === id)!;
      const s = stagingOf(h);
      const scene = buildKnownHole(id);
      const cam = scene.camera!;
      const half = cam.fovY / 2 / DEG;
      const hole = scene.bodies.find((b) => b.id === id)!;
      const star = scene.bodies.find((b) => b.kind === 'star') as StarBody;
      const back = quatRotate(cam.orientation, [0, 0, 1]);
      const sight = back.map((x) => -x);
      // The camera stands at target + offset + distance * back (helpers.ts, viewFrom).
      const eye = [0, 1, 2].map((k) => hole.pos[k]! + cam.offset[k]! + cam.distance * back[k]!);
      const toStar = [0, 1, 2].map((k) => star.pos[k]! - eye[k]!);
      const toHole = [0, 1, 2].map((k) => hole.pos[k]! - eye[k]!);
      const far = Math.hypot(toStar[0]!, toStar[1]!, toStar[2]!);
      const radius = Math.asin(star.radius / far) / DEG;
      const starOff = angle(toStar, sight);
      const holeOff = angle(toHole, sight);
      const apart = angle(toStar, toHole);
      console.log(`${id}: viewed from ${s.viewDeg.toFixed(1)} degrees (published ${h.inclination!.value}), picture ${(2 * half).toFixed(1)} degrees tall, star ${starOff.toFixed(1)} degrees from the middle and ${radius.toFixed(2)} in radius, hole ${holeOff.toFixed(1)} from the middle, ${apart.toFixed(1)} apart`);
      // The star's centre where the staging says along straight lines (polish rev 2026-12-05:
      // nearer the hole than where it shows, for a small star bent outwards by the hole)...
      const bend = s.starSeparation - s.starSourceDeg;
      expect(apart, id).toBeCloseTo(s.starSourceDeg, 1);
      expect(starOff, id).toBeCloseTo(s.starFromMiddle - bend, 1);
      // ...and its first image (T02's exact map, as the bodies layer draws it) where it shows, its
      // near limb clear of the hole...
      const viewM = cam.distance / hole.mass;
      const seen = bend > 0 ? imageDegFromHole(apart, viewM, far / hole.mass) : apart;
      expect(seen, id).toBeCloseTo(s.starSeparation, 1);
      expect(seen - radius, id).toBeGreaterThan(COMPANION_GAP_DEG - 0.1);
      expect(seen, id).toBeGreaterThanOrEqual(COMPANION_MIN_DEG - 0.1);
      // Clear of the Einstein ring, inside which no first image can lie.
      expect(seen, id).toBeGreaterThan(imageDegFromHole(0, viewM, far / hole.mass) + COMPANION_RING_GAP_DEG - 0.1);
      // ...the whole star inside the picture's height, at least 3 degrees from its edge (Rev 7; the
      // widest picture, M33 X-7's, keeps less than COMPANION_EDGE_TOP_DEG), and the hole with its
      // disk inside it as well, on the other side of the middle.
      expect(starOff + bend + radius, id).toBeLessThan(half - 3);
      expect(holeOff + COMPANION_HOLE_HALF_DEG, id).toBeLessThan(half - 3);
      expect(cam.fovY / DEG, id).toBeLessThanOrEqual(COMPANION_FOV_MAX_DEG + 1e-9);
      if (holeOff > 0.1) expect(starOff + holeOff, id).toBeCloseTo(apart, 0);
    }
    // The small stars of the Gaia holes show beside a hole in the middle of a picture widened to
    // hold their images outside the Einstein ring (polish rev 2026-12-05: about 64 degrees; 0.8
    // radians before, which put the images above the top edge); the three giants that nearly fill
    // their Roche lobes have the hole below the middle (Cygnus X-1 about 25 degrees in radius).
    const viewed = (id: string) => stagingOf(KNOWN_HOLES.find((x) => x.id === id)!);
    for (const id of ['gaia-bh1', 'gaia-bh2', 'gaia-bh3']) {
      expect(viewed(id).fovY, id).toBeGreaterThan(0.8);
      expect(viewed(id).fovY / DEG, id).toBeLessThan(70);
      expect(viewed(id).starFromMiddle, id).toBe(viewed(id).starSeparation);
      expect(viewed(id).holeSeenDeg, id).toBe(viewed(id).viewDeg);
      expect(viewed(id).starSourceDeg, id).toBeLessThan(viewed(id).starSeparation - 5);
      // Above the hole, clear of the time bar: the view from the north side of the equator.
      expect(viewed(id).viewDeg, id).toBeLessThan(90);
      expect(defOf(id).blurb, id).toContain("the hole bends the star's light, so the star shows about");
    }
    for (const id of ['cygnus-x-1', 'lmc-x-3', 'm33-x-7']) expect(viewed(id).starSourceDeg, id).toBe(viewed(id).starSeparation);
    for (const id of ['cygnus-x-1', 'lmc-x-3', 'm33-x-7']) expect(viewed(id).fovY, id).toBeGreaterThan(0.8);
    for (const id of WITH_STAR) expect(viewed(id).viewPublished, id).toBe(false);
  });

  it('turn slowly enough that the star stays in the picture for the first ten seconds (Rev 7)', () => {
    for (const id of WITH_STAR) {
      const h = KNOWN_HOLES.find((x) => x.id === id)!;
      const wall = (stagingOf(h).companionPeriod * SIM_TIME_S) / defOf(id).warp;
      // At most a turn in COMPANION_TURN_S seconds rounded onto the 1, 2, 5 ladder: at least about 150 s a turn, 24 degrees in ten seconds.
      expect(wall, id).toBeGreaterThan(COMPANION_TURN_S / 2.5);
    }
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

describe('the colours of the disks (QA rev 2)', () => {
  it('draw the ring inside which three quarters of the light comes out at the chosen temperature, whatever the spin', () => {
    const hole = (spin: number) => ({ mass: 1, chi: [0, 0, spin] as [number, number, number], pos: [0, 0, 0] as [number, number, number], vel: [0, 0, 0] as [number, number, number] });
    for (const spin of [0, 0.12, 0.5, 0.9, 0.98, SPIN_MAX]) {
      const shown = displayKelvinFor(LIGHT_KELVIN.stellar, spin);
      const spec = { mdot: ILLUSTRATIVE_MDOT, outer: DISK_OUTER_M, displayKelvin: shown };
      // The ring enclosing LIGHT_SHARE of the light (T^4 times 2 pi r dr), found again here more finely.
      const n = 20000;
      const lights: number[] = [];
      let total = 0;
      for (let i = 0; i < n; i++) {
        const r = ((i + 0.5) / n) * DISK_OUTER_M;
        const t = diskTemperature(r, { ...spec, displayKelvin: null }, hole(spin));
        total += t ** 4 * r;
        lights.push(total);
      }
      const r75 = ((lights.findIndex((x) => x >= LIGHT_SHARE * total) + 0.5) / n) * DISK_OUTER_M;
      const drawn = displayTemperature(diskTemperature(r75, { ...spec, displayKelvin: null }, hole(spin)), spec, hole(spin));
      console.log(`spin ${spin}: hottest ring drawn at ${shown} K, the three-quarter-light ring (${r75.toFixed(2)} M) at ${drawn.toFixed(0)} K`);
      // Rounded to 100 K at the peak, so within about 1 percent of the chosen temperature.
      expect(Math.abs(drawn / LIGHT_KELVIN.stellar - 1), String(spin)).toBeLessThan(0.012);
    }
    // A faster spin's disk falls off more steeply, so its hottest ring is drawn hotter; a big hole's a little cooler.
    expect(displayKelvinFor(LIGHT_KELVIN.stellar, SPIN_MAX)).toBeGreaterThan(1.4 * displayKelvinFor(LIGHT_KELVIN.stellar, 0.5));
    expect(displayKelvinFor(LIGHT_KELVIN.supermassive, 0.5)).toBeLessThan(displayKelvinFor(LIGHT_KELVIN.stellar, 0.5));
    // The values the notes quote and the app was looked at with (shots/qa2fix, not tracked).
    expect(displayKelvinFor(LIGHT_KELVIN.supermassive, 0.5)).toBe(9700);
    expect(displayKelvinFor(LIGHT_KELVIN.stellar, SPIN_MAX)).toBe(15400);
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

describe('OJ 287 and its second hole', () => {
  const h = KNOWN_HOLES.find((x) => x.id === 'oj-287')!;
  const scene = buildKnownHole('oj-287');
  const s = stagingOf(h);

  it('puts a second black hole, not a star, on the model\'s orbit with the period at the source', () => {
    const second = scene.bodies.find((b) => b.id === 'oj-287-companion') as BlackHoleBody;
    expect(second.kind).toBe('blackhole');
    expect(second.mass).toBe(inSimUnits(h.companion!.mass!));
    expect(second.chi).toEqual([0, 0, 0]);
    expect(second.disk).toBeNull();
    // Dey et al. 2018, table 2: 12.062 years as observed, at redshift 0.306 (section 1).
    expect(s.companionPeriod / (inSimUnits(h.companion!.period!) / 1.306)).toBeCloseTo(1, 12);
    const { world } = start(scene);
    const el = orbitAbout(world, at(world, 'oj-287-companion'), at(world, 'oj-287'));
    expect(el.e).toBeCloseTo(0.657, 9);
    const a = semiMajorAxis(el) / inSimUnits(h.mass);
    console.log(`OJ 287: semi-major axis ${a.toFixed(1)} M of the larger hole, closest ${(periapsisDistance(el) / inSimUnits(h.mass)).toFixed(1)} M, farthest ${(apoapsisDistance(el) / inSimUnits(h.mass)).toFixed(1)} M; a turn every ${durationText(s.companionPeriod)}`);
    expect(defOf('oj-287').caption).toBe('About 18 billion solar masses, with the second black hole of the model. Spin about 0.381.');
    expect(defOf('oj-287').blurb).toContain('The smaller black hole goes round on the model\'s orbit, about 9.24 years a turn at the source');
    const wall = (s.companionPeriod * SIM_TIME_S) / defOf('oj-287').warp;
    expect(wall).toBeGreaterThan(35);
    expect(wall).toBeLessThan(100);
  });

  it('holds together for one turn under the simulation\'s laws of motion', () => {
    const { world, integrator } = start(scene);
    const big = at(world, 'oj-287');
    const small = at(world, 'oj-287-companion');
    const M = inSimUnits(h.mass);
    let lo = Infinity;
    let hi = 0;
    for (let k = 1; k <= 400; k++) {
      integrator.step((k * s.companionPeriod) / 400);
      const d = distance(world, small, big);
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    console.log(`OJ 287, one turn: separation ${(lo / M).toFixed(2)} to ${(hi / M).toFixed(2)} M`);
    expect(allFinite(world)).toBe(true);
    // The orbit is relativistic (the ellipse's closest point is 22 M) and the post-Newtonian
    // terms pull the closest approach in from the Kepler ellipse started from the same state
    // (measured 19.8 M, 0.90 of it), but within one turn it stays bound and near its ellipse.
    const w0 = start(scene).world;
    const el0 = orbitAbout(w0, at(w0, 'oj-287-companion'), at(w0, 'oj-287'));
    expect(lo / periapsisDistance(el0)).toBeGreaterThan(0.85);
    expect(hi / apoapsisDistance(el0)).toBeLessThan(1.1);
  });
});

describe('the tidal disruption events', () => {
  const TDES = ['asassn-14li', 'at2018hyz'];

  it('put the fitted star on its way in from outside the watch radius, to pass at the fitted depth', () => {
    for (const id of TDES) {
      const h = KNOWN_HOLES.find((x) => x.id === id)!;
      const d = h.disruption!;
      const s = stagingOf(h);
      const scene = buildKnownHole(id);
      const star = scene.bodies.find((b) => b.kind === 'star') as StarBody;
      expect(star.mass, id).toBe(inSimUnits(d.starMass));
      expect(star.radius, id).toBe(inSimUnits(d.starRadius));
      expect(star.teff, id).toBe(d.starTeff.value);
      expect(star.polytrope, id).toBe(d.polytrope);
      const M = inSimUnits(h.mass);
      const r0 = Math.hypot(...star.pos);
      // T22's search found the wanted closest approach, the tidal radius over beta (Mockler et
      // al. 2019 table 2: 0.90; Gomez et al. 2020 table 2: 0.61), to a part in a thousand.
      console.log(`${id}: tidal radius ${(s.tidalRadius / M).toFixed(2)} M, closest approach ${(s.periapsis / M).toFixed(2)} M (wanted ${(s.tidalRadius / d.beta.value / M).toFixed(2)}), starts ${(r0 / M).toFixed(1)} M out; warp ${defOf(id).warp}`);
      expect(s.periapsis / (s.tidalRadius / d.beta.value), id).toBeCloseTo(1, 3);
      expect(r0 / s.tidalRadius, id).toBeGreaterThanOrEqual(TDE_START_TIDAL_RADII * (1 - 1e-9));
      // Falling in, not out: the radial velocity is negative.
      expect(star.pos[0] * star.vel[0] + star.pos[1] * star.vel[1] + star.pos[2] * star.vel[2], id).toBeLessThan(0);
      // In the hole's equator, as the blurb says.
      expect(Math.abs(star.pos[2]) + Math.abs(star.vel[2]), id).toBeLessThan(1e-12);
      // The scene needs the fluid's system; the catalog opens the plain hole without it.
      expect(defOf(id).needs, id).toEqual(['tde']);
      expect(defOf(id).caption, id).toContain('with the star it tore apart');
      expect(defOf(id).blurb, id).toContain(`passes the hole at its tidal radius divided by ${d.beta.value}, the fitted penetration factor`);
      expect(defOf(id).blurb, id).toContain('the fit does not print the size it used');
      expect(scene.view.overlays.orbitPaths, id).toBe(false);
    }
    // Nothing else needs a worker system.
    for (const d of defs) if (!TDES.includes(d.knownHole!)) expect(d.needs, d.id).toEqual([]);
  });
});

describe('every known-hole scene', () => {
  it('round-trips a share link with no repairs', async () => {
    let longest = 0;
    for (const d of defs) {
      const scene = d.build();
      const link = await encodeShare(scene);
      longest = Math.max(longest, link.length);
      const back = await decodeShare(link);
      expect(back.ok, d.id).toBe(true);
      if (!back.ok) continue;
      expect(back.repairs, d.id).toEqual([]);
      expect(back.scene, d.id).toEqual(scene);
    }
    console.log(`share links of the ${defs.length} known-hole scenes: up to ${longest} characters`);
  });

  it('says "at least" for a mass that is a lower limit', () => {
    expect(defOf('omega-cen').caption).toBe('At least about 8,200 solar masses. Spin not measured: an illustrative 0.5 is used.');
    expect(defOf('omega-cen').blurb).toContain('The scene uses the least mass the measurement allows, 8,200 solar masses.');
  });
});

describe('the words for numbers', () => {
  it('round a mass and a time the way the captions need', () => {
    expect(massText(4.297e6)).toBe('4.3 million');
    expect(massText(6.6e10)).toBe('66 billion');
    expect(massText(6.5e9)).toBe('6.5 billion');
    expect(massText(21.2)).toBe('21.2');
    expect(massText(142)).toBe('142');
    expect(massText(8200)).toBe('8,200');
    expect(defOf('sgr-a-star').caption).toBe('About 4.3 million solar masses. Spin not measured: an illustrative 0.5 is used.');
    expect(defOf('cygnus-x-1').caption).toBe('About 21.2 solar masses, with its companion star. Spin at the simulation\'s limit, 0.998.');
    expect(defOf('gw150914').title).toBe('The remnant of GW150914');
    expect(defOf('gw150914').blurb).toContain('This scene shows the hole that was left, with its estimated mass and spin.');
  });
});
