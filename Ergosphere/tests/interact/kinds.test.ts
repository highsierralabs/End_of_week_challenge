// What can be thrown, and the notes that say what the tool approximates (plan T20): the bodies
// are the data tables' own, and every number the notes quote is recomputed here.
import { describe, expect, it } from 'vitest';
import { type PhysicsNote } from '../../src/contracts/notes';
import { validateScene, type Body } from '../../src/contracts/scene';
import { AU_M, SIM_LENGTH_M } from '../../src/contracts/units';
import { KNOWN_HOLES } from '../../src/data/blackholes';
import { PLANET_TYPES, planet } from '../../src/data/solarsystem';
import { STAR_TYPES } from '../../src/data/stars';
import { inSimUnits } from '../../src/data/types';
import {
  DEFAULT_CHOICE, DEFAULT_CLOUD, HOLE_PICKS, THROW_GROUPS, choiceFromSelected, cleanChoice, defaultChoice, describeChoice, makeThrown, specFromBody, specOf,
  type ThrowChoice,
} from '../../src/interact/kinds';
import { PREDICTED_PATH_NOTE, WHY_MISS_NOTE, WORKING_PLANE_NOTE, notes } from '../../src/interact/notes';
import { MAX_OTHERS } from '../../src/interact/predict';
import { DRAG_CIRCULAR_PX } from '../../src/interact/speed';
import { kerrHole } from '../../src/physics/kerr/field';
import { captureImpactParameter, circularOrbit, photonOrbitImpact } from '../../src/physics/kerr/radii';
import { notes as registered } from '../../src/registry/notes';
import { hole, star, viewsOf } from './fixtures';

const sceneWith = (body: Body): unknown => ({ v: 1, name: 'x', t: 0, bodies: [body], focus: null, camera: null, view: validateScene({ bodies: [] }).scene.view, observer: validateScene({ bodies: [] }).scene.observer });

describe('what can be thrown', () => {
  it('a star of every type in the table, with the table\'s own numbers', () => {
    for (const type of STAR_TYPES) {
      const spec = specOf({ kind: 'star', type: type.id });
      expect(spec.mass).toBe(inSimUnits(type.mass));
      expect(spec.radius).toBe(inSimUnits(type.radius));
      expect(spec.polytrope).toBe(type.polytrope);
      const body = makeThrown(spec, [], [1e9, 0, 0], [0, 0.01, 0], [0, 0, 1]);
      expect(body).toMatchObject({ kind: 'star', id: 'star-1', name: type.name, teff: type.teff.value, polytrope: type.polytrope, type: type.id });
      expect(validateScene(sceneWith(body)).repairs).toEqual([]);
    }
    expect(DEFAULT_CHOICE).toEqual({ kind: 'star', type: 'g-dwarf' });
    // An id that is not in the table falls back to the Sun-like star, never to nothing.
    expect(specOf({ kind: 'star', type: 'no-such' }).name).toBe(specOf(DEFAULT_CHOICE).name);
  });

  it('a planet of every type, with the mass of the planet alone: a thrown Earth carries no Moon', () => {
    for (const type of PLANET_TYPES) {
      const spec = specOf({ kind: 'planet', type: type.id });
      const row = planet(type.modelledOn);
      expect(spec.mass).toBe(inSimUnits(row.gmBody ?? row.gm));
      const body = makeThrown(spec, [], [1e9, 0, 0], [0, 0.01, 0], [0, 0, 1]);
      expect(body).toMatchObject({ kind: 'planet', color: type.color });
      expect(validateScene(sceneWith(body)).repairs).toEqual([]);
    }
    const earth = planet('earth');
    expect(earth.gmBody).toBeDefined();
    // The Earth alone is lighter than the Earth with the Moon by the Moon's share, about 1.2 percent.
    const alone = specOf({ kind: 'planet', type: 'earth-like' }).mass;
    expect(alone).toBeLessThan(inSimUnits(earth.gm));
    expect(1 - alone / inSimUnits(earth.gm)).toBeCloseTo(0.0122, 3);
  });

  it('a black hole spinning about the working plane\'s normal, or a copy of the selected one', () => {
    const spec = specOf({ kind: 'blackhole', mass: 1e4, spin: 0.6 });
    const axis = [0.6, 0, 0.8] as const;
    const body = makeThrown(spec, [], [1e9, 0, 0], [0, 0.01, 0], axis);
    expect(body.kind === 'blackhole' && body.chi.map((c) => Math.round(c * 1e12) / 1e12)).toEqual([0.36, 0, 0.48]);
    expect(body).toMatchObject({ kind: 'blackhole', disk: null, mass: 1e4, id: 'hole-1' });
    expect(validateScene(sceneWith(body)).repairs).toEqual([]);

    const selected = viewsOf([hole('m87', 6.5e9, [0, 0, 0], [0, 0, 0], [0.1, 0.2, 0.9])])[0]!;
    const copy = choiceFromSelected(selected)!;
    expect(copy).toMatchObject({ kind: 'blackhole', mass: 6.5e9, chi: [0.1, 0.2, 0.9] });
    const copied = makeThrown(specOf(copy), [selected], [1e15, 0, 0], [0, 0, 0], [0, 0, 1]);
    expect(copied).toMatchObject({ id: 'hole-1', chi: [0.1, 0.2, 0.9] });
    expect(choiceFromSelected(viewsOf([star('s', 1, 4.7e5, [0, 0, 0])])[0]!)).toBeNull();
    expect(choiceFromSelected(null)).toBeNull();
  });

  it('quick picks from the catalog: Cygnus X-1 and Sagittarius A*, and a round number between', () => {
    const mass = (id: string): number => inSimUnits(KNOWN_HOLES.find((h) => h.id === id)!.mass);
    expect(HOLE_PICKS.map((p) => p.id)).toEqual(['stellar', 'intermediate', 'supermassive']);
    expect(HOLE_PICKS[0]!.mass).toBe(mass('cygnus-x-1'));
    expect(HOLE_PICKS[2]!.mass).toBe(mass('sgr-a-star'));
    expect(HOLE_PICKS[1]!.basis).toMatch(/chosen for this build/);
    expect(HOLE_PICKS[0]!.mass).toBeLessThan(HOLE_PICKS[1]!.mass);
    expect(HOLE_PICKS[1]!.mass).toBeLessThan(HOLE_PICKS[2]!.mass);
  });

  it('a gas cloud and a probe, and numbers held inside what a scene allows', () => {
    const cloud = makeThrown(specOf({ kind: 'cloud', ...DEFAULT_CLOUD }), [], [1e12, 0, 0], [0, 0, 0], [0, 0, 1]);
    expect(cloud).toMatchObject({ kind: 'cloud', id: 'cloud-1', radius: DEFAULT_CLOUD.radius, temperature: 1e4 });
    expect(validateScene(sceneWith(cloud)).repairs).toEqual([]);
    // The starting cloud: a diameter of 100 au.
    expect((2 * DEFAULT_CLOUD.radius * SIM_LENGTH_M) / AU_M).toBeCloseTo(100, 9);
    expect(describeChoice({ kind: 'cloud', ...DEFAULT_CLOUD })).toMatch(/chosen for this build/);
    const probe = makeThrown(specOf({ kind: 'probe' }), [], [1e9, 0, 0], [0, 0.1, 0], [0, 0, 1]);
    expect(probe).toMatchObject({ kind: 'probe', mass: 0, tau: 0, piloted: false });
    expect(validateScene(sceneWith(probe)).repairs).toEqual([]);

    expect(cleanChoice({ kind: 'blackhole', mass: -5, spin: 3 })).toMatchObject({ mass: 1e-12, spin: 0.998 });
    expect(cleanChoice({ kind: 'blackhole', mass: NaN, spin: NaN })).toMatchObject({ mass: HOLE_PICKS[0]!.mass, spin: 0 });
    expect(cleanChoice({ kind: 'cloud', mass: 1e99, radius: 0, temperature: -1 })).toMatchObject({ mass: 1e12, radius: 1e-6, temperature: 1 });
  });

  it('gives a new body an id and a name no body of the scene has', () => {
    const taken = [{ id: 'star-1', name: 'Sun-like star (G)' }, { id: 'star-2', name: 'Sun-like star (G) 2' }];
    const body = makeThrown(specOf(DEFAULT_CHOICE), taken, [1e9, 0, 0], [0, 0, 0], [0, 0, 1]);
    expect(body.id).toBe('star-3');
    expect(body.name).toBe('Sun-like star (G) 3');
  });

  it('has a first choice and a line of description for every group', () => {
    for (const g of THROW_GROUPS) {
      const choice: ThrowChoice = defaultChoice(g.id);
      expect(choice.kind).toBe(g.id);
      expect(describeChoice(choice).length).toBeGreaterThanOrEqual(20);
      expect(specOf(choice).kind).toBe(g.id);
    }
  });

  it('reads a body of the scene back as a spec, for the select tool', () => {
    const [h, s] = viewsOf([hole('h', 50, [0, 0, 0], [0, 0, 0], [0, 0, 0.5]), { id: 's', kind: 'star', name: 's', mass: 0.16, pos: [1e6, 0, 0], vel: [0, 0, 0], radius: 9e4, teff: 3060, polytrope: 1.5 }]);
    expect(specFromBody(h!)).toMatchObject({ kind: 'blackhole', mass: 50, radius: 0 });
    expect(specFromBody(s!)).toMatchObject({ kind: 'star', mass: 0.16, radius: 9e4, polytrope: 1.5 });
  });
});

describe('the notes', () => {
  const byId = (id: string): PhysicsNote => notes.find((n) => n.id === id)!;

  it('are three, well formed, and found by the registry', () => {
    expect(notes.map((n) => n.id)).toEqual([WHY_MISS_NOTE, PREDICTED_PATH_NOTE, WORKING_PLANE_NOTE]);
    for (const n of notes) {
      expect(registered.some((r) => r.id === n.id)).toBe(true);
      expect(n.title.length).toBeGreaterThan(10);
      expect(n.body.split('\n\n').length).toBeGreaterThanOrEqual(3);
      expect(n.approximations.length).toBeGreaterThanOrEqual(2);
      expect(n.sources.length).toBeGreaterThanOrEqual(1);
      for (const s of n.sources) expect(Boolean(s.doi ?? s.arxiv ?? s.url)).toBe(true);
      // Plain text: no markup beyond the two forms the notes panel knows.
      expect(n.body).not.toMatch(/[<>]/);
      expect(['motion', 'overlays']).toContain(n.feature);
    }
  });

  it('quote numbers that the build\'s own functions give', () => {
    const none = kerrHole(1, 0);
    const why = byId(WHY_MISS_NOTE).body;
    // "an angular momentum of 4": the marginally bound orbit (Bardeen, Press and Teukolsky
    // 1972, eq. 2.13 at the radius of eq. 2.19), from plan T02's function.
    expect(why).toMatch(/angular momentum of 4 in units of the hole's mass/);
    expect(Math.abs(circularOrbit(4, none, 1).lz)).toBeCloseTo(4, 12);
    // "within about 4 / v gravitational radii ... At a thousandth of light speed ... about 4,000".
    expect(why).toMatch(/about 4 \/ v gravitational radii/);
    expect(why).toMatch(/about 4,000 gravitational radii/);
    const b = captureImpactParameter(0.001, none, 1);
    expect(b / 4000).toBeCloseTo(1, 3);
    // "For Sagittarius A* this is about 170 au".
    expect(why).toMatch(/about 170 au/);
    const sgr = inSimUnits(KNOWN_HOLES.find((h) => h.id === 'sgr-a-star')!.mass);
    const au = (b * sgr * SIM_LENGTH_M) / AU_M;
    expect(Math.round(au / 10) * 10).toBe(170);
    // "Light itself ... about 5.2 gravitational radii".
    expect(why).toMatch(/about 5\.2 gravitational radii/);
    expect(Math.abs(photonOrbitImpact(none, 1))).toBeCloseTo(5.2, 1);
    // "On a circular orbit 100 gravitational radii out its angular momentum is about 10, two and a half times the limit".
    expect(why).toMatch(/is about 10, two and a half times the limit/);
    const l100 = Math.abs(circularOrbit(100, none, 1).lz);
    expect(Math.round(l100)).toBe(10);
    expect(l100 / 4).toBeCloseTo(2.5, 1);
  });

  it('agree with the code about the speed scale and the bodies that are counted', () => {
    expect(byId(WORKING_PLANE_NOTE).body).toMatch(new RegExp(`a drag of ${DRAG_CIRCULAR_PX} pixels is the speed of a circular orbit`));
    expect(MAX_OTHERS).toBe(8);
    expect(byId(PREDICTED_PATH_NOTE).body).toMatch(/only the eight with the strongest pull/);
    expect(byId(PREDICTED_PATH_NOTE).body).toMatch(/predicted, ignoring the motion of other bodies/);
    expect(byId(PREDICTED_PATH_NOTE).approximations.join(' ')).toMatch(/at most eight/);
  });
});
