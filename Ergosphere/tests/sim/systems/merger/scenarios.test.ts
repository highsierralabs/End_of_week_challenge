// The merging pairs of the catalog as a visitor meets them (plan T25): each is in the registry,
// builds the same valid scene every time, and starts where its texts say it does. What only a
// run to the merger shows is in scenarios.slow.test.ts.
import { describe, expect, it } from 'vitest';
import { mat3MulVec, quatRotate } from '../../../../src/contracts/math';
import { raDecToDir } from '../../../../src/render/sky/cubemap';
import { SKY_TO_SIM } from '../../../../src/render/sky/frame';
import { validateScene, type BlackHoleBody, type Body, type Scene } from '../../../../src/contracts/scene';
import { AU_M, C_M_S, DAY_S, PARSEC_M, SIM_LENGTH_M, SIM_TIME_S } from '../../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../../src/data/blackholes';
import { PLANETS } from '../../../../src/data/solarsystem';
import { handOverReason } from '../../../../src/physics/merger/index';
import { scenarios as registered } from '../../../../src/registry/scenarios';
import { systems as registeredSystems } from '../../../../src/registry/systems';
import { MERGER_SYSTEM_ID } from '../../../../src/sim/core/core';
import { GW_SYSTEM_ID } from '../../../../src/sim/systems/gw/wire';
import { scenarios } from '../../../../src/sim/systems/merger/scenarios';
import { spinCircularOmega } from '../../../../src/physics/nbody/index';
import { CAMERA_WAVELENGTHS, GW150914_ORBITS, GW190412_INCLINATION, GW190412_ORBITS, gw190412Pair, KICK_SPIN, KICK_START_ANGLE, PLANET_RADII, PRECESSION, SKY_FIELDS, START_ORBITS, THIRD_RADII, orbitAxis, orbitalPeriod, predictedRemnant, startOf, startWavelength } from '../../../../src/sim/systems/merger/scenes';

const DEG_RAD = Math.PI / 180;
import { MERGER_ID } from '../../../../src/sim/systems/merger/wire';

const KM = 1e3 / SIM_LENGTH_M;
const KM_S = 1e3 / C_M_S;
const byId = (id: string): Scene => scenarios.find((s) => s.id === id)!.build();
const holes = (scene: Scene): BlackHoleBody[] => scene.bodies.filter((b): b is BlackHoleBody => b.kind === 'blackhole');
const apart = (a: Body, b: Body): number => Math.hypot(a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]);
const reach = (b: Body): number => (b.kind === 'blackhole' ? 2 * b.mass : 'radius' in b ? b.radius : 0);

describe('the merger scenarios', () => {
  it('are eight, each with its own id, found by the registry beside the systems they need', () => {
    expect(scenarios.map((s) => s.id)).toEqual(['gw150914', 'gw190412', 'merger-giants', 'merger-ten-to-one', 'merger-superkick', 'merger-precession', 'merger-planet', 'merger-three-holes']);
    // `collect` throws on a repeated id, so reaching here means no other plan uses one of these.
    const ids = new Set(registered.map((s) => s.id));
    for (const s of scenarios) expect(ids.has(s.id), s.id).toBe(true);
    const systems = registeredSystems.map((s) => s.id);
    expect(MERGER_ID).toBe(MERGER_SYSTEM_ID);
    for (const s of scenarios) {
      expect(s.needs).toEqual([MERGER_ID, GW_SYSTEM_ID]);
      for (const need of s.needs) expect(systems).toContain(need);
      expect(s.group).toBe('merger');
    }
    expect([...scenarios].sort((a, b) => a.order - b.order).map((s) => s.id)).toEqual(scenarios.map((s) => s.id));
  });

  it('each build the same valid scene every time, as plain JSON', () => {
    for (const def of scenarios) {
      const scene = def.build();
      const checked = validateScene(scene);
      expect(checked.repairs, def.id).toEqual([]);
      expect(checked.scene, def.id).toEqual(scene);
      expect(JSON.parse(JSON.stringify(scene)), def.id).toEqual(scene);
      expect(def.build(), def.id).toEqual(scene);
      // Not even a negative zero, which JSON would turn into a plain one.
      for (const b of scene.bodies) for (const x of [...b.pos, ...b.vel]) expect(Object.is(x, -0), `${def.id} ${b.id}`).toBe(false);
    }
  });

  it('each start with the pair a few orbits before the model takes over, centre of mass at rest, camera on the first hole', () => {
    for (const def of scenarios) {
      const scene = def.build();
      const [a, b] = holes(scene) as [BlackHoleBody, BlackHoleBody];
      expect(a.id, def.id).toBe('primary');
      expect(b.id, def.id).toBe('secondary');
      expect(a.mass, def.id).toBeGreaterThanOrEqual(b.mass);
      // Placed by the simulation's own run: four orbits from hand-over (GW150914 three), and not
      // there yet. The precessing pair starts on a circle 20 M apart instead (its own test below).
      if (def.id !== 'merger-precession') {
        const orbits = def.id === 'gw150914' ? GW150914_ORBITS : def.id === 'gw190412' ? GW190412_ORBITS : START_ORBITS;
        // GW190412 (Rev 5) is placed with its spin in the laws of motion.
        const placed = def.id === 'gw190412' ? startOf(a.mass, b.mass, orbits, a.chi) : startOf(a.mass, b.mass, orbits);
        expect(placed.exact, def.id).toBe(true);
        expect(Math.abs(placed.orbits - orbits), def.id).toBeLessThan(0.2);
        expect(apart(a, b), def.id).toBeCloseTo(placed.separation, 6);
      }
      const rel = { pos: [a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]] as const, vel: [a.vel[0] - b.vel[0], a.vel[1] - b.vel[1], a.vel[2] - b.vel[2]] as const };
      expect(handOverReason({ m1: a.mass, m2: b.mass, chi1: a.chi, chi2: b.chi, ...rel }), def.id).toBeNull();
      // Everything together is at rest about the origin.
      let mass = 0;
      const p = [0, 0, 0];
      const x = [0, 0, 0];
      for (const body of scene.bodies) {
        mass += body.mass;
        for (let c = 0; c < 3; c++) {
          p[c]! += body.mass * body.vel[c]!;
          x[c]! += body.mass * body.pos[c]!;
        }
      }
      // The planet's scene keeps the pair, not the planet too, at the origin: the planet is a millionth of a millionth of the mass.
      for (let c = 0; c < 3; c++) {
        expect(Math.abs(p[c]!) / mass, def.id).toBeLessThan(1e-9);
        expect(Math.abs(x[c]!) / mass, def.id).toBeLessThan(1e-6 * apart(a, b));
      }
      // Camera and focus.
      expect(scene.focus, def.id).toBe('primary');
      const camera = scene.camera!;
      expect(camera.target, def.id).toBe('primary');
      expect(camera.rig, def.id).toBe('orbit');
      expect(camera.distance, def.id).toBeGreaterThan(3 * reach(a));
      expect(camera.distance, def.id).toBeGreaterThan(2 * apart(a, b));
      expect(Math.hypot(...camera.orientation), def.id).toBeCloseTo(1, 12);
      expect(quatRotate(camera.orientation, [0, 1, 0])[2], def.id).toBeGreaterThan(-1e-12);
      expect(scene.t, def.id).toBe(0);
      for (let i = 0; i < scene.bodies.length; i++) {
        expect(Math.hypot(...scene.bodies[i]!.vel), def.id).toBeLessThan(0.5);
        for (let j = i + 1; j < scene.bodies.length; j++) expect(apart(scene.bodies[i]!, scene.bodies[j]!), def.id).toBeGreaterThan(1.5 * (reach(scene.bodies[i]!) + reach(scene.bodies[j]!)));
      }
    }
  });

  it('each look through a rich star field, far enough out to see the waves leave, with the wave grid and slice on (Rev 3)', () => {
    // The fields' directions in the simulation's axes are plan T05's: SKY_TO_SIM applied to the
    // equatorial J2000 direction of the RA and Dec given (Hipparcos is in that frame).
    for (const [name, field] of Object.entries(SKY_FIELDS)) {
      const want = mat3MulVec(SKY_TO_SIM, raDecToDir(field.ra * DEG_RAD, field.dec * DEG_RAD));
      for (let c = 0; c < 3; c++) expect(Math.abs(field.sim[c]! - want[c]!), name).toBeLessThan(1e-5);
    }
    for (const def of scenarios) {
      const scene = def.build();
      const camera = scene.camera!;
      // The camera looks along -back, the image of its own +z: towards one of the fields.
      const back = quatRotate(camera.orientation, [0, 0, 1]);
      const along = Math.max(...Object.values(SKY_FIELDS).map((f) => -(back[0] * f.sim[0] + back[1] * f.sim[1] + back[2] * f.sim[2])));
      // (The fields are written to seven digits, so not quite unit vectors.)
      expect(along, def.id).toBeGreaterThan(1 - 1e-6);
      const [a, b] = holes(scene) as [BlackHoleBody, BlackHoleBody];
      expect(camera.distance, def.id).toBeGreaterThanOrEqual(CAMERA_WAVELENGTHS * startWavelength(a, b) * (1 - 1e-12));
      expect(scene.view.waves.grid, def.id).toBe(true);
      expect(scene.view.waves.slice, def.id).toBe(true);
      // Automatic exaggeration: the wave display chooses it and prints it (plan T26).
      expect(scene.view.waves.exaggeration, def.id).toBeNull();
    }
  });

  it('each have texts fit to show and a warp on the time bar\'s ladder at which the wait is short', () => {
    for (const def of scenarios) {
      for (const text of [def.title, def.caption, def.blurb]) {
        expect(text.trim(), def.id).toBe(text);
        expect(text, def.id).not.toMatch(/[<>\n\t]|\*\*|undefined|NaN|\s{2}/);
      }
      expect(def.title.length, def.id).toBeGreaterThan(3);
      expect(def.title.length, def.id).toBeLessThanOrEqual(48);
      expect(def.title[0], def.id).toMatch(/[A-Z]/);
      expect(def.caption.length, def.id).toBeLessThanOrEqual(120);
      expect(def.caption, def.id).toMatch(/\.$/);
      expect(def.blurb.length, def.id).toBeGreaterThan(150);
      expect(def.blurb.length, def.id).toBeLessThanOrEqual(1500);
      expect(def.blurb, def.id).toMatch(/\.$/);
      expect(['1', '2', '5'], def.id).toContain(def.warp.toExponential().charAt(0));
      expect(def.warp.toExponential().length, def.id).toBeLessThanOrEqual(5);
      // The simulated orbits before the model takes over pass in 5 to 40 seconds of a visit (the
      // precessing pair's wait is measured in scenarios.slow.test.ts: it is not placed by `startOf`).
      if (def.id === 'merger-precession') continue;
      const [a, b] = holes(def.build()) as [BlackHoleBody, BlackHoleBody];
      const placed = def.id === 'gw190412' ? startOf(a.mass, b.mass, GW190412_ORBITS, a.chi) : startOf(a.mass, b.mass, def.id === 'gw150914' ? GW150914_ORBITS : START_ORBITS);
      const wait = (placed.timeToHandOver * SIM_TIME_S) / def.warp;
      // GW190412 (Rev 5) waits about 4.4 s: its merger must come within 20 s of a visit, and the
      // model's part of it already takes about 12.7 s at the warp of 0.05.
      expect(wait, def.id).toBeGreaterThan(def.id === 'gw190412' ? 4 : 5);
      expect(wait, def.id).toBeLessThan(40);
    }
  });
});

describe('what the texts say about the start', () => {
  it('GW150914: the catalogued masses and distance, 1,300 km apart, nine orbits a second, and the published remnant', () => {
    const def = scenarios.find((s) => s.id === 'gw150914')!;
    const scene = def.build();
    const [a, b] = holes(scene) as [BlackHoleBody, BlackHoleBody];
    const record = KNOWN_HOLES.find((h) => h.id === 'gw150914')!;
    // GWTC-1 (Abbott et al. 2019), table III, as plan T09's table holds it: 35.6 and 30.6 solar masses, 440 Mpc.
    expect(a.mass).toBe(35.6);
    expect(b.mass).toBe(30.6);
    expect(def.caption).toContain('about 36 and 31 solar masses');
    expect(Math.round(a.mass)).toBe(36);
    expect(Math.round(b.mass)).toBe(31);
    expect(scene.observer.distance * SIM_LENGTH_M).toBeCloseTo(440e6 * PARSEC_M, -12);
    expect(def.knownHole).toBe('gw150914');
    // "about 1,300 km apart, circling each other nine times a second".
    expect(def.blurb).toContain('about 1,300 km apart');
    expect(Math.abs(apart(a, b) / KM - 1300)).toBeLessThan(60);
    expect(def.blurb).toContain('nine times a second');
    expect(Math.abs(1 / (orbitalPeriod(scene) * SIM_TIME_S) - 9)).toBeLessThan(0.5);
    // "Time is slowed twenty times" (Rev 3: was fifty; the merger now comes about 19 s into a visit).
    expect(def.blurb).toContain('Time is slowed twenty times');
    expect(1 / def.warp).toBe(20);
    // "about 63 solar masses, spinning at about 0.68 ... about 3 solar masses of energy": the
    // fits' values, inside the published 90 percent intervals of the same table.
    const rem = predictedRemnant(scene);
    const published = record.merger!;
    const inside = (value: number, m: { value: number; plus?: number; minus?: number }): boolean => value <= m.value + (m.plus ?? 0) && value >= m.value - (m.minus ?? 0);
    expect(inside(rem.mass, published.remnant.mass)).toBe(true);
    expect(inside(rem.spin, published.remnant.spin)).toBe(true);
    expect(inside(rem.radiated, published.radiatedEnergy!)).toBe(true);
    expect(Math.round(rem.mass)).toBe(63);
    expect(rem.spin).toBeCloseTo(0.68, 2);
    expect(Math.round(rem.radiated)).toBe(3);
    expect(a.chi).toEqual([0, 0, 0]);
    expect(b.chi).toEqual([0, 0, 0]);
  });

  it('GW190412 (Rev 5): the catalogued masses, spin and distance, the spin\'s tilt from the effective spin, the observer off the axis', () => {
    const def = scenarios.find((s) => s.id === 'gw190412')!;
    const scene = def.build();
    const [a, b] = holes(scene) as [BlackHoleBody, BlackHoleBody];
    const record = KNOWN_HOLES.find((h) => h.id === 'gw190412')!;
    const m = record.merger!;
    // Abbott et al. 2020 (GW190412), table II, combined column, as plan T09's table holds it:
    // 30.1 and 8.3 solar masses, primary spin 0.44, effective spin 0.25, 740 Mpc.
    expect(a.mass).toBe(m.primary.mass.value);
    expect(b.mass).toBe(m.secondary.mass.value);
    expect([a.mass, b.mass]).toEqual([30.1, 8.3]);
    expect(def.caption).toContain('about 30 and 8 solar masses');
    expect(scene.observer.distance * SIM_LENGTH_M).toBeCloseTo(740e6 * PARSEC_M, -12);
    expect(def.knownHole).toBe('gw190412');
    // The spin: 0.44 long, and along the orbit's axis (+z) the part the effective spin asks for
    // with the small hole's spin left at zero: chi_eff = m1 chi1_z / (m1 + m2).
    expect(Math.hypot(...a.chi)).toBeCloseTo(0.44, 12);
    expect((a.mass * a.chi[2]) / (a.mass + b.mass)).toBeCloseTo(0.25, 12);
    expect(b.chi).toEqual([0, 0, 0]);
    const tilt = (gw190412Pair().tilt1 * 180) / Math.PI;
    expect(def.blurb).toContain('tilted about 44 degrees');
    expect(Math.round(tilt)).toBe(44);
    // The observer 60 degrees off the axis (our choice; the (3,3) mode is strongest near 55).
    expect(scene.observer.inclination).toBeCloseTo(GW190412_INCLINATION, 15);
    expect(def.blurb).toContain('60 degrees off the orbit\'s axis');
    // Start: "about 760 km apart, circling about ... times a second", placed with the spin in the laws.
    const placed = startOf(a.mass, b.mass, GW190412_ORBITS, a.chi);
    expect(placed.exact).toBe(true);
    expect(Math.abs(placed.orbits - GW190412_ORBITS)).toBeLessThan(0.2);
    expect(apart(a, b)).toBeCloseTo(placed.separation, 6);
    const perSecond = 1 / (orbitalPeriod(scene) * SIM_TIME_S);
    console.log(`gw190412: ${(apart(a, b) / KM).toFixed(0)} km apart, ${perSecond.toFixed(2)} orbits a second, tilt ${tilt.toFixed(2)} deg`);
    expect(def.blurb).toContain('about 760 km apart');
    expect(Math.abs(apart(a, b) / KM - 760)).toBeLessThan(25);
    expect(def.blurb).toContain('about 15 times a second');
    expect(Math.abs(perSecond - 15)).toBeLessThan(0.75);
    expect(def.blurb).toContain('three and a half orbits before');
    expect(GW190412_ORBITS).toBe(3.5);
    expect(def.blurb).toContain('Time is slowed twenty times');
    expect(1 / def.warp).toBe(20);
    // The remnant the fits give from the start, inside the published intervals (the run in
    // scenarios.slow.test.ts checks the one it ends with).
    const rem = predictedRemnant(scene);
    const inside = (value: number, q: { value: number; plus?: number; minus?: number }): boolean => value <= q.value + (q.plus ?? 0) && value >= q.value - (q.minus ?? 0);
    expect(inside(rem.mass, m.remnant.mass)).toBe(true);
    expect(inside(rem.spin, m.remnant.spin)).toBe(true);
    expect(def.blurb).toContain('about 37 solar masses');
  });

  it('two giants: Sagittarius A*\'s mass each, a little over an astronomical unit apart, four hours to an orbit', () => {
    const def = scenarios.find((s) => s.id === 'merger-giants')!;
    const scene = def.build();
    const [a, b] = holes(scene) as [BlackHoleBody, BlackHoleBody];
    const sgr = KNOWN_HOLES.find((h) => h.id === 'sgr-a-star')!;
    expect(a.mass).toBe(sgr.mass.value);
    expect(b.mass).toBe(a.mass);
    expect(Math.abs(a.mass / 4.3e6 - 1)).toBeLessThan(0.02);
    const au = (apart(a, b) * SIM_LENGTH_M) / AU_M;
    expect(au).toBeGreaterThan(1.02);
    expect(au).toBeLessThan(1.3);
    expect(Math.abs((orbitalPeriod(scene) * SIM_TIME_S) / 3600 - 4)).toBeLessThan(0.4);
    expect(def.warp).toBe(2000);
    // "About 400,000 solar masses of energy leave as waves."
    expect(Math.abs(predictedRemnant(scene).radiated / 4e5 - 1)).toBeLessThan(0.06);
  });

  it('ten to one: a slow remnant, under one percent radiated, about 60 km/s, and flagged', () => {
    const scene = byId('merger-ten-to-one');
    const [a, b] = holes(scene) as [BlackHoleBody, BlackHoleBody];
    expect([a.mass, b.mass]).toEqual([50, 5]);
    const rem = predictedRemnant(scene);
    expect(rem.spin).toBeCloseTo(0.26, 2);
    expect(rem.radiated / 55).toBeLessThan(0.01);
    expect(rem.radiated / 55).toBeGreaterThan(0.005);
    // Without spins the size of the kick does not depend on where in the orbit the pair is.
    expect(Math.abs(rem.kickSpeed / KM_S - 60)).toBeLessThan(5);
    expect(rem.outsideCalibration).toBe(true);
    // "against almost five percent for equal holes".
    expect(predictedRemnant(byId('merger-three-holes')).radiatedFraction).toBeCloseTo(0.048, 3);
  });

  it('superkick: equal masses, spins of 0.9 in the plane and opposite', () => {
    const scene = byId('merger-superkick');
    const [a, b] = holes(scene) as [BlackHoleBody, BlackHoleBody];
    expect(a.mass).toBe(30);
    expect(b.mass).toBe(30);
    expect(Math.hypot(...a.chi)).toBeCloseTo(KICK_SPIN, 12);
    expect(KICK_SPIN).toBe(0.9);
    expect(a.chi[2]).toBe(0);
    for (let c = 0; c < 3; c++) expect(a.chi[c]! + b.chi[c]!).toBe(0);
    // "starts the spins along the line between the holes" (Rev 3).
    const line = [a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]];
    expect(Math.abs(a.chi[0] * line[1]! - a.chi[1] * line[0]!) / (KICK_SPIN * Math.hypot(...line))).toBeLessThan(1e-12);
    expect(KICK_START_ANGLE).toBe(0);
    // At the best phase the fit gives chi V11 = 0.9 x 3677.76 km/s (Gerosa and Kesden 2016,
    // equations 44 to 47, with Lousto and Zlochower's coefficient): the "about 3,300 km/s" of
    // the text is within a few percent of it. The slow test measures what the run gives.
    expect(Math.abs((KICK_SPIN * 3677.76) / 3300 - 1)).toBeLessThan(0.05);
    // One percent of the speed of light.
    expect((3300 * KM_S) * 100).toBeCloseTo(1.1, 1);
  });

  it('precessing spins: 30 and 20 solar masses, spins 0.9 at 60 degrees and 0.8 in the plane, on a circle 20 M (about 1,500 km) apart, seven orbits a second', () => {
    const def = scenarios.find((s) => s.id === 'merger-precession')!;
    const scene = def.build();
    const [a, b] = holes(scene) as [BlackHoleBody, BlackHoleBody];
    expect([a.mass, b.mass]).toEqual([30, 20]);
    expect([PRECESSION.m1, PRECESSION.m2]).toEqual([30, 20]);
    const axis = orbitAxis(scene);
    expect(axis[2]).toBeCloseTo(1, 12);
    const tiltOf = (chi: readonly number[]): number => Math.acos((chi[0]! * axis[0] + chi[1]! * axis[1] + chi[2]! * axis[2]) / Math.hypot(...chi)) * 180 / Math.PI;
    expect(Math.hypot(...a.chi)).toBeCloseTo(0.9, 12);
    expect(tiltOf(a.chi)).toBeCloseTo(60, 9);
    expect(Math.hypot(...b.chi)).toBeCloseTo(0.8, 12);
    expect(tiltOf(b.chi)).toBeCloseTo(90, 9);
    expect(def.blurb).toContain('tilted 60 degrees');
    // 20 total masses apart: 1,000 solar masses' gravitational radii, 1,477 km.
    expect(apart(a, b) / 50).toBeCloseTo(PRECESSION.radii, 9);
    expect(PRECESSION.radii).toBe(20);
    expect(def.blurb).toContain('about 1,500 km apart');
    expect(Math.abs(apart(a, b) / KM - 1500)).toBeLessThan(40);
    // On the circle of plan T07's spinCircularOmega (Kidder 1995, equation 4.5): velocity at
    // right angles to the line, at r omega.
    const rel = [a.vel[0] - b.vel[0], a.vel[1] - b.vel[1], a.vel[2] - b.vel[2]];
    const line = [a.pos[0] - b.pos[0], a.pos[1] - b.pos[1], a.pos[2] - b.pos[2]];
    expect(Math.abs(rel[0]! * line[0]! + rel[1]! * line[1]! + rel[2]! * line[2]!)).toBeLessThan(1e-12);
    const omega = spinCircularOmega(30, 20, a.chi, b.chi, [0, 0, 1], 1000);
    expect(Math.hypot(...rel) / (1000 * omega)).toBeCloseTo(1, 12);
    // "seven orbits a second", and "Time is slowed ten times".
    expect(def.blurb).toContain('seven orbits a second');
    expect(Math.abs(1 / (orbitalPeriod(scene) * SIM_TIME_S) - 7)).toBeLessThan(0.5);
    expect(def.blurb).toContain('Time is slowed ten times');
    expect(def.warp).toBe(0.1);
    // The waves are heard from 60 degrees off the starting axis.
    expect(scene.observer.inclination).toBeCloseTo(PRECESSION.inclination, 12);
  });

  it('planet: an Earth on a circle three times as far out as Neptune, with a year of about 110 days', () => {
    const scene = byId('merger-planet');
    const [a, b] = holes(scene) as [BlackHoleBody, BlackHoleBody];
    const planet = scene.bodies.find((x) => x.kind === 'planet')!;
    const total = a.mass + b.mass;
    const r = Math.hypot(...planet.pos);
    expect(r / total).toBeCloseTo(PLANET_RADII, 9);
    // Neptune's semi-major axis in plan T09's table (JPL's approximate elements): 30.07 au.
    const neptune = PLANETS.find((p) => p.id === 'neptune')!.elements.a.at;
    const ratio = (r * SIM_LENGTH_M) / AU_M / neptune;
    expect(ratio).toBeGreaterThan(2.8);
    expect(ratio).toBeLessThan(3.4);
    // A circle round the pair's whole mass: v^2 r = M, and the velocity at right angles to the radius.
    const v2 = planet.vel[0] ** 2 + planet.vel[1] ** 2 + planet.vel[2] ** 2;
    expect((v2 * r) / total).toBeCloseTo(1, 9);
    expect(Math.abs(planet.pos[0] * planet.vel[0] + planet.pos[1] * planet.vel[1])).toBeLessThan(1e-12 * r);
    const year = (2 * Math.PI * Math.sqrt(r ** 3 / total) * SIM_TIME_S) / DAY_S;
    expect(Math.abs(year - 110)).toBeLessThan(6);
    // It is an Earth, and far outside the distance at which the pair's tide would pull it apart
    // (its radius times the cube root of twice the mass ratio, the Roche distance of a fluid body's order).
    expect(planet.mass).toBeCloseTo(3.0035e-6, 9);
    const roche = ('radius' in planet ? planet.radius : 0) * Math.cbrt((2 * total) / planet.mass);
    expect(r).toBeGreaterThan(50 * roche);
    // "less time than the planet takes to move a hundredth of the way round": the pair's last orbit against the planet's year.
    expect(orbitalPeriod(scene) * SIM_TIME_S).toBeLessThan(0.01 * year * DAY_S);
  });

  it('three holes: a third of 20 solar masses on a circle about four times as wide as the pair', () => {
    const scene = byId('merger-three-holes');
    const [a, b, c] = holes(scene) as [BlackHoleBody, BlackHoleBody, BlackHoleBody];
    expect([a.mass, b.mass, c.mass]).toEqual([30, 30, 20]);
    expect(c.id).toBe('third');
    const centre = [(a.pos[0] + b.pos[0]) / 2, (a.pos[1] + b.pos[1]) / 2, (a.pos[2] + b.pos[2]) / 2];
    const out = Math.hypot(c.pos[0] - centre[0]!, c.pos[1] - centre[1]!, c.pos[2] - centre[2]!);
    expect(out / 60).toBeCloseTo(THIRD_RADII, 9);
    const ratio = out / apart(a, b);
    expect(ratio).toBeGreaterThan(3.5);
    expect(ratio).toBeLessThan(5);
  });
});
