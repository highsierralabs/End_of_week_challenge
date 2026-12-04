// The two scenes of orbits: the S stars are on plan T09's measured orbits, seen as on the sky,
// and S2's orbit turns by the angle general relativity gives; the close orbit turns where it
// was designed to, never closes, and has its plane dragged round by the hole's spin.
import { describe, expect, it } from 'vitest';
import { cross, dot, norm, quatRotate, scale, sub, type Vec3 } from '../../src/contracts/math';
import { type Scene, type StarBody } from '../../src/contracts/scene';
import { type World } from '../../src/contracts/sim';
import { SIM_LENGTH_M, SIM_TIME_S, YEAR_S } from '../../src/contracts/units';
import { KNOWN_HOLES } from '../../src/data/blackholes';
import { S_STARS, sStarOrbit } from '../../src/data/sstars';
import { STAR_TYPES } from '../../src/data/stars';
import { inSimUnits } from '../../src/data/types';
import { holeRadius } from '../../src/physics/nbody';
import { elementsFromState, kerrSchildToHarmonic, periapsisAdvancePerOrbit, periapsisDistance, semiMajorAxis } from '../../src/physics/orbits';
import { AU, DEG, START_JD, YEAR, decimalYear } from '../../src/scenarios/helpers';
import { ILLUSTRATIVE_SPIN } from '../../src/scenarios/known';
import { CLOSE_ORBIT, S_STAR_STAND_IN, buildCloseOrbit, buildSStars, periapsisSpeed } from '../../src/scenarios/orbits';
import { scenarios } from '../../src/scenarios/scenarios';
import { allFinite, at, relative, start } from './run';

const def = (id: string) => scenarios.find((s) => s.id === id)!;
const ARCMIN = DEG / 60;

/** The vector from the centre to the closest point of the Kepler orbit a body is on, of length e: (v x h) / mu - r / |r|. */
function eccentricityVector(pos: Vec3, vel: Vec3, mu: number): Vec3 {
  return sub(scale(cross(vel, cross(pos, vel)), 1 / mu), scale(pos, 1 / norm(pos)));
}

/**
 * Where body `i` is and how it moves relative to the hole `j`, read back from the hole's own
 * (Kerr-Schild) coordinates, in which the scene stores a star on the hole's geodesics, into the
 * coordinates an orbit table's elements are in (plan T07's `kerrSchildToHarmonic`).
 */
function tabled(world: World, i: number, j: number): { readonly pos: Vec3; readonly vel: Vec3 } {
  const r = relative(world, i, j);
  return kerrSchildToHarmonic(r.pos, r.vel, world.mass[i]! + world.mass[j]!);
}

describe('the S stars', () => {
  const scene = buildSStars();
  const sgr = KNOWN_HOLES.find((h) => h.id === 'sgr-a-star')!;

  it('are Sagittarius A* at plan T09\'s mass and the eight stars of its table', () => {
    expect(scene.bodies.map((b) => b.id)).toEqual(['sgr-a-star', ...S_STARS.map((s) => s.id)]);
    const hole = scene.bodies[0]!;
    expect(hole.mass).toBe(inSimUnits(sgr.mass));
    // The spin is not measured; this scene gives the hole none and the blurb says so. (Why none
    // and not the placeholder of the hole's own scene: the last test of this group.)
    expect(hole.kind === 'blackhole' && hole.chi).toEqual([0, 0, 0]);
    expect(def('s-stars').blurb).toContain('The hole\'s spin is not measured and is left at zero in this scene.');
    // Every star is drawn as the same stand-in type, and the blurb says so.
    const type = STAR_TYPES.find((t) => t.id === S_STAR_STAND_IN)!;
    for (const b of scene.bodies.slice(1) as StarBody[]) {
      expect(b).toMatchObject({ kind: 'star', mass: inSimUnits(type.mass), radius: inSimUnits(type.radius), teff: type.teff.value, type: S_STAR_STAND_IN });
      expect(b.mass / hole.mass).toBeLessThan(2e-6);
    }
    expect(def('s-stars').blurb).toContain('The stars\' own masses and sizes are not in this build\'s data, so each is drawn as the same typical hot star');
  });

  it('are on the table\'s orbits: size, shape, tilt, node and closest point, in the sky\'s own convention', () => {
    const { world } = start(scene);
    const distancePc = 8277; // GRAVITY Collaboration 2022, as plan T09's table gives it.
    expect(sgr.distance).toMatchObject({ value: distancePc, unit: 'pc' });
    for (const s of S_STARS) {
      // Stored in the hole's own coordinates, one gravitational radius (0.042 au here) further out than the table's.
      const stored = relative(world, at(world, s.id), 0);
      const r = tabled(world, at(world, s.id), 0);
      expect(norm(stored.pos) - norm(r.pos), s.id).toBeCloseTo(world.mass[0]! + world.mass[at(world, s.id)]!, 0);
      // Back from scene axes (east, north, away) to the table's (north, east, away).
      const el = elementsFromState([r.pos[1], r.pos[0], r.pos[2]], [r.vel[1], r.vel[0], r.vel[2]], world.mass[0]! + world.mass[at(world, s.id)]!);
      const orbit = sStarOrbit(s, inSimUnits(sgr.mass), distancePc);
      expect(semiMajorAxis(el) / orbit.semiMajorAxis, s.id).toBeCloseTo(1, 9);
      expect(el.e, s.id).toBeCloseTo(s.eccentricity.value, 9);
      expect(el.inc / DEG, s.id).toBeCloseTo(s.inclination.value, 7);
      expect(el.node / DEG, s.id).toBeCloseTo(s.node.value, 7);
      expect(el.argp / DEG, s.id).toBeCloseTo(s.argPeri.value, 7);
      // An arcsecond at a parsec is an astronomical unit: S2's 0.12495 arcseconds at 8277 pc is 1034.2 au.
      if (s.id === 's2') expect(semiMajorAxis(el) / AU).toBeCloseTo(1034.2, 1);
    }
  });

  it('are seen from our side, north up and east to the left, as the blurb says', () => {
    const camera = scene.camera!;
    const back = quatRotate(camera.orientation, [0, 0, 1]);
    const up = quatRotate(camera.orientation, [0, 1, 0]);
    const right = quatRotate(camera.orientation, [1, 0, 0]);
    // The camera stands on the -z side (ours: +z is away from us), +y (north) is up, and +x (east) is to the left.
    expect([back[2], up[1], right[0]].map((x) => Math.round(x * 1e12) / 1e12)).toEqual([-1, 1, -1]);
    // A star with inclination below 90 degrees goes round counterclockwise on the sky, north through east (S12, 33.6 degrees); above, clockwise (S2, 134.7).
    const { world } = start(scene);
    for (const [id, sign] of [['s12', 1], ['s2', -1]] as const) {
      const r = relative(world, at(world, id), 0);
      // Position angle from north (+y) through east (+x): atan2(x, y); its rate has the sign of x' y - x y'.
      expect(Math.sign(r.vel[0] * r.pos[1] - r.pos[0] * r.vel[1]), id).toBe(sign);
    }
    expect(camera.distance / AU).toBe(10_000);
  });

  it('start on 4 December 2026, with S2 seven and a half years from its next closest approach, in 2034', () => {
    const { world, integrator } = start(scene);
    const hole = 0;
    const s2 = at(world, 's2');
    const mu = world.mass[hole]! + world.mass[s2]!;
    const start0 = tabled(world, s2, hole);
    const el = elementsFromState(start0.pos, start0.vel, mu);
    const a = semiMajorAxis(el);
    const period = 2 * Math.PI * Math.sqrt((a * a * a) / mu);
    // What the conversion is for: the same numbers read as the hole's own coordinates would be
    // an orbit that runs fast by 6 M / a of its period (plan T07, src/physics/orbits/hole.ts):
    // for S2 about a day and a half in each turn.
    expect((((6 * world.mass[hole]!) / a) * period) / (YEAR / 365.25)).toBeCloseTo(1.44, 1);
    // "S2 goes round in about 16 years, about 25 seconds here." Gillessen et al. 2017, table 3, give 16.00 +/- 0.02 years (plan T09's table).
    expect(period / YEAR).toBeCloseTo(16.0, 1);
    expect((period / YEAR) / S_STARS[0]!.period!.value).toBeCloseTo(1, 2);
    expect(((period / YEAR) * YEAR_S) / def('s-stars').warp).toBeCloseTo(25.3, 1);

    const e0 = eccentricityVector(start0.pos, start0.vel, mu);
    let closest = Infinity;
    let when = 0;
    for (let k = 1; k <= 4000; k++) {
      integrator.step((k * period) / 4000);
      const d = norm(relative(world, s2, hole).pos);
      if (d < closest) {
        closest = d;
        when = world.t;
      }
    }
    const year = decimalYear(START_JD) + when / YEAR;
    // The table's closest approach, 2018.3789, plus one period.
    expect(year).toBeCloseTo(S_STARS[0]!.tPeri.value + period / YEAR, 1);
    expect(Math.floor(year)).toBe(2034);
    expect(closest / periapsisDistance(el)).toBeCloseTo(1, 2);

    // After one whole orbit the ellipse has turned in its own plane, the way the star goes
    // round. First post-Newtonian order gives 6 pi G M / (c^2 a (1 - e^2)) per orbit: 12.2
    // arcminutes with these elements (plan T07's `periapsisAdvancePerOrbit`, checked there
    // against Mercury's 42.98 arcseconds a century; plan T07 quotes 12.1 arcminutes as measured
    // for S2 by the GRAVITY Collaboration in 2020, a paper this plan did not read).
    const after = tabled(world, s2, hole);
    const e1 = eccentricityVector(after.pos, after.vel, mu);
    const h = cross(after.pos, after.vel);
    const turned = Math.atan2(dot(cross(e0, e1), scale(h, 1 / norm(h))), dot(e0, e1));
    const expected = periapsisAdvancePerOrbit(a, el.e, mu);
    console.log(`S2: period ${(period / YEAR).toFixed(3)} years, closest approach ${year.toFixed(2)} at ${(closest / AU).toFixed(1)} au (${(closest / world.mass[hole]!).toFixed(0)} gravitational radii); orbit turned ${(turned / ARCMIN).toFixed(2)} arcminutes in one orbit, formula ${(expected / ARCMIN).toFixed(2)}`);
    expect(expected / ARCMIN).toBeCloseTo(12.2, 1);
    // Measured on 2026-12-04 (Rev 2, the stars on the hole's geodesics): 12.20 against 12.20.
    expect(turned / expected).toBeGreaterThan(0.995);
    expect(turned / expected).toBeLessThan(1.005);
    // "About a fifth of a degree each orbit."
    expect(turned / DEG).toBeCloseTo(0.2, 2);
    expect(allFinite(world)).toBe(true);
  });

  it('have a hole without spin, because a made-up spin would show: the placeholder 0.5 changes S2\'s turning by about half a percent', () => {
    /** How far S2's ellipse turns in one Kepler period, over the first-order formula, in a given scene. */
    const turningOverFormula = (given: Scene): number => {
      const { world, integrator } = start(given);
      const s2 = at(world, 's2');
      const mu = world.mass[0]! + world.mass[s2]!;
      const before = tabled(world, s2, 0);
      const el = elementsFromState(before.pos, before.vel, mu);
      const a = semiMajorAxis(el);
      integrator.step(2 * Math.PI * Math.sqrt((a * a * a) / mu));
      const after = tabled(world, s2, 0);
      const e0 = eccentricityVector(before.pos, before.vel, mu);
      const e1 = eccentricityVector(after.pos, after.vel, mu);
      const h = cross(after.pos, after.vel);
      return Math.atan2(dot(cross(e0, e1), scale(h, 1 / norm(h))), dot(e0, e1)) / periapsisAdvancePerOrbit(a, el.e, mu);
    };
    const spun: Scene = { ...scene, bodies: scene.bodies.map((b) => (b.kind === 'blackhole' ? { ...b, chi: [0, 0, ILLUSTRATIVE_SPIN] as const } : b)) };
    const none = turningOverFormula(scene);
    const some = turningOverFormula(spun);
    // Measured on 2026-12-04: 1.000 without spin, 0.994 with 0.5 along the line of sight. The
    // stars are on the exact Kerr geodesics, which carry the dragging of space by the spin. For
    // scale only (a textbook first-order rate, quoted from memory): 8 pi chi (M / p)^(3/2) times
    // the cosine of the angle between spin and orbit is 2e-5 radians here, 0.6 percent of the
    // 3.5e-3 the orbit turns by.
    console.log(`S2's turning over the formula: ${none.toFixed(4)} with no spin, ${some.toFixed(4)} with a spin of ${ILLUSTRATIVE_SPIN} along the line of sight`);
    expect(Math.abs(none - 1)).toBeLessThan(0.002);
    expect(Math.abs(some - none)).toBeGreaterThan(0.003);
    expect(Math.abs(some - none)).toBeLessThan(0.008);
  });
});

describe('the close orbit', () => {
  const M = CLOSE_ORBIT.holeMass;

  /** Run a scene of a hole and a dwarf, looking every quarter of a gravitational time, and list the turning points of the Kerr-Schild radius. */
  function turningPoints(scene: Scene, orbits: number): { peri: number[]; apo: number[]; periTimes: number[]; periPos: Vec3[]; periAxis: Vec3[] } {
    const { world, integrator } = start(scene);
    const hole = at(world, 'hole');
    const dwarf = at(world, 'dwarf');
    const holeBody = scene.bodies[0]!;
    const a = holeBody.kind === 'blackhole' ? holeBody.chi[2] * M : 0;
    const look = (): { r: number; pos: Vec3; axis: Vec3 } => {
      const s = relative(world, dwarf, hole);
      return { r: holeRadius(s.pos[0], s.pos[1], s.pos[2], M, a), pos: s.pos, axis: cross(s.pos, s.vel) };
    };
    const first = look();
    const out = { peri: [first.r], apo: [] as number[], periTimes: [0], periPos: [first.pos], periAxis: [first.axis] };
    const dt = 0.25 * M;
    let twoAgo = first;
    let oneAgo = first;
    for (let k = 1; out.peri.length <= orbits && k < 4e6; k++) {
      integrator.step(k * dt);
      const now = look();
      if (oneAgo.r < twoAgo.r && oneAgo.r <= now.r) {
        out.peri.push(oneAgo.r);
        out.periTimes.push(world.t - dt);
        out.periPos.push(oneAgo.pos);
        out.periAxis.push(oneAgo.axis);
      }
      if (oneAgo.r > twoAgo.r && oneAgo.r >= now.r) out.apo.push(oneAgo.r);
      twoAgo = oneAgo;
      oneAgo = now;
    }
    expect(allFinite(world)).toBe(true);
    return out;
  }

  it('is a white dwarf of plan T09\'s table at the closest point of its orbit round a hole of a million solar masses', () => {
    const scene = buildCloseOrbit();
    const [hole, dwarf] = scene.bodies as [Scene['bodies'][number], StarBody];
    const type = STAR_TYPES.find((t) => t.id === 'white-dwarf')!;
    expect(hole).toMatchObject({ kind: 'blackhole', mass: 1e6, chi: [0, 0, 0.9], disk: null, pos: [0, 0, 0], vel: [0, 0, 0] });
    expect(dwarf).toMatchObject({ kind: 'star', mass: inSimUnits(type.mass), radius: inSimUnits(type.radius), teff: type.teff.value, polytrope: type.polytrope, type: 'white-dwarf' });
    // Light enough to move on the hole's geodesics (below a thousandth of its mass, the contract's rule).
    expect(dwarf.mass / hole.mass).toBeLessThan(1e-3);
    // On the equator at Kerr-Schild radius 10 M, moving at right angles to the line to the hole, tilted 30 degrees out of the equator.
    expect(holeRadius(dwarf.pos[0], dwarf.pos[1], dwarf.pos[2], M, 0.9 * M) / M).toBeCloseTo(10, 12);
    expect(dot(dwarf.pos, dwarf.vel)).toBe(0);
    expect(Math.atan2(dwarf.vel[2], dwarf.vel[1]) / DEG).toBeCloseTo(30, 12);
    // "About 10 gravitational radii or 15 million km": one gravitational radius of a million solar masses is 1.4766 million km.
    expect((10 * M * SIM_LENGTH_M) / 1e9).toBeCloseTo(14.8, 1);
    expect(scene.view.overlays).toMatchObject({ orbitPaths: false, trails: true, spinAxis: true, isco: true });
  });

  it('starts at the speed that, round a hole without spin, turns the orbit at 10 and at 40 gravitational radii', () => {
    const v = periapsisSpeed(10, 40);
    // Newton would ask for sqrt(1.6 / 10) = 0.4 of light speed at the closest point of that ellipse; relativity asks for less.
    expect(v).toBeGreaterThan(0.36);
    expect(v).toBeLessThan(0.4);
    // Far from the hole the two agree: at 1e4 and 4e4 the Newtonian speed, to a part in a thousand.
    expect(periapsisSpeed(1e4, 4e4) / Math.sqrt(1.6 / 1e4)).toBeCloseTo(1, 3);
    expect(() => periapsisSpeed(3, 4)).toThrow();
    // The same scene with the spin taken away and the orbit laid flat: plan T07's geodesic law,
    // which knows nothing of the formula in `periapsisSpeed`, must turn it at 10 M and 40 M.
    const scene = buildCloseOrbit();
    const flat: Scene = {
      ...scene,
      bodies: [
        { ...scene.bodies[0]!, chi: [0, 0, 0] } as Scene['bodies'][number],
        // A millionth of the dwarf's mass, so that the hole is not tugged about: the formula is for a body of no weight.
        { ...scene.bodies[1]!, mass: 1e-6 * scene.bodies[1]!.mass, pos: [10 * M, 0, 0], vel: [0, v, 0] },
      ],
    };
    const t = turningPoints(flat, 5);
    console.log(`without spin: closest ${t.peri.map((x) => (x / M).toFixed(6)).join(' ')}; farthest ${t.apo.map((x) => (x / M).toFixed(6)).join(' ')}`);
    for (const r of t.peri) expect(r / M).toBeCloseTo(10, 4);
    for (const r of t.apo) expect(r / M).toBeCloseTo(40, 4);
  });

  it('never closes: a rosette of about 67 degrees a loop, in a plane the spin drags round by about 11', () => {
    const t = turningPoints(buildCloseOrbit(), 30);
    const loops = t.peri.length - 1;
    const loopTime = (t.periTimes[loops]! - t.periTimes[0]!) / loops;
    // The angle from one closest point to the next, beyond a whole turn.
    const advance: number[] = [];
    // How far the orbit's axis has gone round the spin axis from one closest point to the next.
    const dragged: number[] = [];
    const tilt: number[] = [];
    for (let k = 1; k <= loops; k++) {
      advance.push(Math.acos(dot(t.periPos[k - 1]!, t.periPos[k]!) / (norm(t.periPos[k - 1]!) * norm(t.periPos[k]!))) / DEG);
      let d = (Math.atan2(t.periAxis[k]![1], t.periAxis[k]![0]) - Math.atan2(t.periAxis[k - 1]![1], t.periAxis[k - 1]![0])) / DEG;
      if (d < -180) d += 360;
      if (d > 180) d -= 360;
      dragged.push(d);
      tilt.push(Math.acos(t.periAxis[k]![2] / norm(t.periAxis[k]!)) / DEG);
    }
    const mean = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
    console.log(`close orbit, ${loops} loops: closest ${(Math.min(...t.peri) / M).toFixed(4)} to ${(Math.max(...t.peri) / M).toFixed(4)} M, farthest ${(Math.min(...t.apo) / M).toFixed(3)} to ${(Math.max(...t.apo) / M).toFixed(3)} M, a loop every ${(loopTime / M).toFixed(1)} M = ${((loopTime * SIM_TIME_S) / 60).toFixed(1)} minutes; closest point advances ${mean(advance).toFixed(2)} degrees a loop (${Math.min(...advance).toFixed(2)} to ${Math.max(...advance).toFixed(2)}); plane dragged ${mean(dragged).toFixed(2)} degrees a loop (${Math.min(...dragged).toFixed(2)} to ${Math.max(...dragged).toFixed(2)}); tilt ${Math.min(...tilt).toFixed(2)} to ${Math.max(...tilt).toFixed(2)} degrees`);
    // The closest point stays where the scene put it: the starting point is a turning point of the orbit, spin or no spin.
    for (const r of t.peri) expect(r / M).toBeCloseTo(10, 2);
    // "Swings out to about 38": with the spin and the tilt, not the 40 the starting speed would reach round a hole without spin.
    for (const r of t.apo) expect(r / M).toBeCloseTo(37.84, 1);
    // "Each loop takes a little over an hour, about 8 seconds here."
    expect((loopTime * SIM_TIME_S) / 60).toBeCloseTo(68, 0);
    expect((loopTime * SIM_TIME_S) / def('precessing-orbit').warp).toBeCloseTo(8.2, 1);
    // "About 67 degrees further round each loop." For scale: the first-order formula 6 pi M / p
    // (plan T07's `periapsisAdvancePerOrbit`) gives 67.5 degrees for an orbit of the designed
    // size, semi-latus rectum 16 M, round a hole without spin. This close in, and with spin, that
    // formula is a yardstick only; the number asserted is what the geodesic law gives.
    expect(mean(advance)).toBeCloseTo(67, 0);
    // "Drags the tilted plane round the spin axis by about 11 degrees a loop", always the way
    // the hole spins. For scale: the first-order (Lense-Thirring) rate 4 pi chi / p^(3/2) is
    // 10.1 degrees a loop here (a textbook result, quoted from memory, used only as a yardstick).
    for (const d of dragged) expect(d).toBeGreaterThan(5);
    expect(mean(dragged)).toBeCloseTo(11, 0);
    const blurb = def('precessing-orbit').blurb;
    for (const said of ['swings out to about 38', 'a little over an hour, about 8 seconds here', 'about 67 degrees further round', 'by about 11 degrees a loop', 'spins at 0.9 of the most a hole can']) expect(blurb).toContain(said);
    // The tilt itself holds: between 30 and 31.2 degrees at every closest point.
    for (const x of tilt) {
      expect(x).toBeGreaterThan(29.9);
      expect(x).toBeLessThan(31.5);
    }
  });
});
