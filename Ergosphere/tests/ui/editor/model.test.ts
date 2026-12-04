// The editor's arithmetic (plan T15): reading the snapshot, relative frames, the orbital-element
// form there and back through plan T07's functions, the quick actions, and where "add" puts a
// new body.
//
// The one thing to know before changing anything: the two promises of "add" are tested over
// many made-up scenes from a seeded generator, not one: the body is on a circular orbit with
// the speed of the law the simulation will move it by, and it is never inside a horizon.
import { describe, expect, it } from 'vitest';
import { add, createRng, cross, dot, norm, scale, sub, type Vec3 } from '../../../src/contracts/math';
import { GEODESIC_RANGE_M, LIGHT_RATIO, MAX_MASSIVE_BODIES, MAX_PROBES, SPIN_MAX } from '../../../src/contracts/physics';
import { C_M_S } from '../../../src/contracts/units';
import { PLANET_TYPES } from '../../../src/data/solarsystem';
import { STAR_TYPES } from '../../../src/data/stars';
import { kerrHole } from '../../../src/physics/kerr/field';
import { horizonRadius, iscoRadius } from '../../../src/physics/kerr/radii';
import { circularSpeedAboutHole, circularStateAboutHole } from '../../../src/physics/orbits/hole';
import { circularSpeed, elementsFromState, escapeSpeed, specificEnergy, stateFromElements } from '../../../src/physics/orbits/kepler';
import {
  type BodyView,
  type ElementForm,
  ECCENTRICITY_MAX,
  SPEED_MAX,
  addRefusal,
  bodiesOf,
  bodyOf,
  capSpeed,
  chiFromPolar,
  circularVelocity,
  copyOf,
  elementForm,
  escapeVelocity,
  extentOf,
  fromRelative,
  heldBodiesOf,
  holeSpec,
  mintId,
  newBody,
  orbitAxisAbout,
  placeNewBody,
  planetSpec,
  primaryOf,
  probeSpec,
  relativeTo,
  safeOrbitRadius,
  spinPolar,
  starSpec,
  starTypeMatching,
  stateOfElements,
  toBody,
  uniqueName,
  withElement,
} from '../../../src/ui/editor/model';
import { AU, M_EARTH, R_SUN, hole, planet, probe, rel, snap, star } from './fixtures';

const views = (...bodies: Parameters<typeof snap>): BodyView[] => bodiesOf(snap(...bodies));
const view = (id: string, ...bodies: Parameters<typeof snap>): BodyView => {
  const b = bodyOf(snap(...bodies), id);
  if (!b) throw new Error('missing');
  return b;
};

describe('reading the snapshot', () => {
  it('gives each body its numbers and its meta, and the scene form back', () => {
    const h = hole('h', 4.3e6, [0, 0.3, 0.4], [1, 2, 3], [0.01, 0, 0]);
    const s = star('s', [5, 6, 7], [0, 0.02, 0]);
    const all = views(h, s, probe('p', [9, 9, 9]));
    expect(all.map((b) => b.id)).toEqual(['h', 's', 'p']);
    expect(all[0]).toMatchObject({ kind: 'blackhole', mass: 4.3e6, pos: [1, 2, 3], vel: [0.01, 0, 0], chi: [0, 0.3, 0.4], disk: null });
    expect(all[1]).toMatchObject({ kind: 'star', radius: R_SUN, temperature: 5772, polytrope: 3 });
    expect(toBody(all[0]!)).toEqual(h);
    expect(toBody(all[1]!)).toEqual(s);
    expect(bodyOf(snap(h), 'nobody')).toBeNull();
    expect(bodyOf(null, 'h')).toBeNull();
    expect(bodiesOf(null)).toEqual([]);
  });

  it('leaves out a body that is resolved into gas, but still knows the worker holds it', () => {
    const s = snap(hole('h', 10), star('s', [100, 0, 0]));
    const ghosted = { ...s, meta: s.meta.map((m) => (m.id === 's' ? { ...m, ghost: true } : m)) };
    expect(bodiesOf(ghosted).map((b) => b.id)).toEqual(['h']);
    expect(heldBodiesOf(ghosted).map((b) => b.id)).toEqual(['h', 's']);
    expect(heldBodiesOf(null)).toEqual([]);
    // Ids, names and the limits are worked out over what is held.
    expect(newBody(starSpec(STAR_TYPES[0]!), heldBodiesOf(ghosted), null, null).id).not.toBe('s');
    const held = heldBodiesOf({ ...snap(star('star-1', [100, 0, 0])), meta: snap(star('star-1', [100, 0, 0])).meta.map((m) => ({ ...m, ghost: true })) });
    expect(newBody(starSpec(STAR_TYPES[0]!), held, null, null).id).toBe('star-2');
  });
});

describe('relative frames', () => {
  const a = { pos: [10, -4, 2] as Vec3, vel: [0.01, 0.02, -0.03] as Vec3 };
  const b = { pos: [3, 3, 3] as Vec3, vel: [0.001, 0, 0.004] as Vec3 };
  const c = { pos: [-7, 1, 0] as Vec3, vel: [0, -0.002, 0] as Vec3 };

  it('goes there and back', () => {
    const back = fromRelative(relativeTo(a, b), b);
    for (let i = 0; i < 3; i++) {
      expect(back.pos[i]).toBeCloseTo(a.pos[i]!, 12);
      expect(back.vel[i]).toBeCloseTo(a.vel[i]!, 14);
    }
    expect(relativeTo(a, null)).toEqual(a);
    expect(fromRelative(a, null)).toEqual(a);
  });

  it('composes: seen from C it is what is seen from B plus B seen from C', () => {
    const viaB = relativeTo(a, b);
    const bFromC = relativeTo(b, c);
    const direct = relativeTo(a, c);
    for (let i = 0; i < 3; i++) {
      expect(direct.pos[i]).toBeCloseTo(viaB.pos[i]! + bFromC.pos[i]!, 12);
      expect(direct.vel[i]).toBeCloseTo(viaB.vel[i]! + bFromC.vel[i]!, 12);
    }
  });

  it('an edit made relative to B lands where B is now, wherever B has moved to', () => {
    const typed = { pos: [1, 0, 0] as Vec3, vel: [0, 0.01, 0] as Vec3 };
    const later = { pos: add(b.pos, [50, 0, 0]), vel: b.vel };
    expect(fromRelative(typed, later).pos).toEqual([54, 3, 3]);
    expect(relativeTo(fromRelative(typed, later), later)).toEqual(typed);
  });
});

describe('the element form, through the orbit functions of plan T07', () => {
  const centre = { mass: 1, pos: [3, -2, 1] as Vec3, vel: [0.001, 0.002, 0] as Vec3 };
  const cases: readonly (readonly [string, number, number, number, number, number, number])[] = [
    // name, p, e, inc, node, argp, nu
    ['a tilted ellipse', 1.2 * AU, 0.3, 0.5, 1.1, 2.2, 0.7],
    ['a near circle', 5 * AU, 0.01, 1.2, 4, 0.3, 3],
    ['a stretched ellipse', 0.4 * AU, 0.9, 2.6, 0.2, 5.5, 2.9],
    ['a hyperbola', 2 * AU, 1.6, 0.9, 3.3, 1, -0.8],
  ];

  it.each(cases)('%s: elements to vectors and back', (_name, p, e, inc, node, argp, nu) => {
    const mass = M_EARTH;
    const state = stateOfElements({ p, e, inc, node, argp, nu }, centre, mass);
    // The same numbers T07 gives, moved into the scene's frame.
    const direct = stateFromElements({ p, e, inc, node, argp, nu }, centre.mass + mass);
    expect(state.pos).toEqual(add(centre.pos, direct.pos));
    expect(state.vel).toEqual(add(centre.vel, direct.vel));

    const form = elementForm({ mass, ...state }, centre);
    expect(form).not.toBeNull();
    const f = form as ElementForm;
    expect(f.bound).toBe(e < 1);
    expect(rel(f.q, p / (1 + e))).toBeLessThan(1e-9);
    if (e < 1) expect(rel(f.a, p / (1 - e * e))).toBeLessThan(1e-9);
    else expect(f.a).toBe(Infinity);
    expect(f.e).toBeCloseTo(e, 9);
    expect(f.inc).toBeCloseTo(inc, 9);
    expect(f.node).toBeCloseTo(node, 9);
    expect(f.argp).toBeCloseTo(argp, 8);
    expect(Math.cos(f.nu)).toBeCloseTo(Math.cos(nu), 8);
    expect(Math.sin(f.nu)).toBeCloseTo(Math.sin(nu), 8);

    // And back to the same position and velocity.
    const again = stateOfElements(withElement(f, 'inc', f.inc), centre, mass);
    for (let i = 0; i < 3; i++) {
      expect(rel(again.pos[i]!, state.pos[i]!)).toBeLessThan(1e-7);
      expect(Math.abs(again.vel[i]! - state.vel[i]!)).toBeLessThan(1e-11);
    }
  });

  it('changing one field changes that field and keeps the others', () => {
    const start = stateOfElements({ p: AU * (1 - 0.2 * 0.2), e: 0.2, inc: 0.4, node: 1, argp: 2, nu: 0.5 }, centre, M_EARTH);
    const f = elementForm({ mass: M_EARTH, ...start }, centre) as ElementForm;
    const after = (key: Parameters<typeof withElement>[1], value: number): ElementForm =>
      elementForm({ mass: M_EARTH, ...stateOfElements(withElement(f, key, value), centre, M_EARTH) }, centre) as ElementForm;

    const bigger = after('a', 2 * AU);
    expect(rel(bigger.a, 2 * AU)).toBeLessThan(1e-9);
    expect(bigger.e).toBeCloseTo(0.2, 9);
    expect(bigger.nu).toBeCloseTo(0.5, 8);

    // Eccentricity on a closed orbit keeps the semi-major axis.
    const rounder = after('e', 0.05);
    expect(rounder.e).toBeCloseTo(0.05, 9);
    expect(rel(rounder.a, f.a)).toBeLessThan(1e-9);

    // Opening the orbit keeps its closest approach, since an open orbit has no semi-major axis.
    const open = after('e', 1.5);
    expect(open.bound).toBe(false);
    expect(open.e).toBeCloseTo(1.5, 9);
    expect(rel(open.q, f.q)).toBeLessThan(1e-9);

    const tilted = after('inc', 1.3);
    expect(tilted.inc).toBeCloseTo(1.3, 9);
    expect(rel(tilted.a, f.a)).toBeLessThan(1e-9);
    expect(tilted.node).toBeCloseTo(1, 9);

    expect(after('nu', 2.5).nu).toBeCloseTo(2.5, 8);
    expect(after('node', 3).node).toBeCloseTo(3, 9);
    expect(after('argp', 4).argp).toBeCloseTo(4, 8);
  });

  it('refuses nonsense without making a NaN', () => {
    const start = stateOfElements({ p: AU, e: 0.2, inc: 0.4, node: 1, argp: 2, nu: 0.5 }, centre, M_EARTH);
    const f = elementForm({ mass: M_EARTH, ...start }, centre) as ElementForm;
    for (const [key, value] of [['a', -1], ['a', Number.NaN], ['q', 0], ['e', -3], ['e', 1e9], ['inc', 99], ['nu', Infinity]] as const) {
      const el = withElement(f, key, value);
      const s = stateOfElements(el, centre, M_EARTH);
      expect(el.p).toBeGreaterThan(0);
      expect(el.e).toBeGreaterThanOrEqual(0);
      expect(el.e).toBeLessThanOrEqual(ECCENTRICITY_MAX);
      expect([...s.pos, ...s.vel].every(Number.isFinite)).toBe(true);
    }
    // On an open orbit the phase stays inside the asymptotes, where the body can be.
    const open = withElement({ ...f, bound: false, a: Infinity, e: 2 }, 'nu', Math.PI);
    expect(Math.abs(open.nu)).toBeLessThan(Math.acos(-1 / 2));
  });

  it('says there is no orbit when there is none', () => {
    const at = { mass: 1e-6, pos: add(centre.pos, [AU, 0, 0]) as Vec3 };
    expect(elementForm({ ...at, vel: centre.vel }, centre)).toBeNull(); // at rest: falls straight in
    expect(elementForm({ ...at, vel: add(centre.vel, [0.01, 0, 0]) }, centre)).toBeNull(); // straight outward
    expect(elementForm({ mass: 1e-6, pos: centre.pos, vel: [0, 0.01, 0] }, centre)).toBeNull(); // at the centre
    expect(elementForm({ ...at, vel: [0, 0.01, 0] }, { ...centre, mass: 0 })).not.toBeNull(); // the body's own mass still makes a mu
    expect(elementForm({ mass: 0, pos: at.pos, vel: [0, 0.01, 0] }, { ...centre, mass: 0 })).toBeNull();
  });
});

describe('quick actions', () => {
  it('circularize: Newton’s circular speed, across the line to the centre, in the plane it already moves in', () => {
    const sun = view('sun', star('sun', [10, 20, 30], [0.001, 0, 0]));
    const body = { mass: M_EARTH, pos: add(sun.pos, [AU, 0, 0]) as Vec3, vel: add(sun.vel, [0.0001, 0.00003, 0.00004]) as Vec3 };
    const { vel, capped } = circularVelocity(body, sun);
    const v = sub(vel, sun.vel);
    const r = sub(body.pos, sun.pos);
    expect(capped).toBe(false);
    expect(rel(norm(v), circularSpeed(AU, 1 + M_EARTH))).toBeLessThan(1e-12);
    expect(Math.abs(dot(v, r)) / (norm(v) * norm(r))).toBeLessThan(1e-12);
    // The same sense and plane as before: the orbit's axis is unchanged.
    const before = cross(r, sub(body.vel, sun.vel));
    const after = cross(r, v);
    expect(dot(before, after) / (norm(before) * norm(after))).toBeCloseTo(1, 12);
    // The Earth's mean orbital speed, 29.78 km/s (NASA Earth fact sheet, "mean orbital velocity").
    expect((norm(v) * C_M_S) / 1e3).toBeCloseTo(29.78, 1);
    // It is a circle: eccentricity zero.
    expect(elementsFromState(r, v, 1 + M_EARTH).e).toBeLessThan(1e-9);
  });

  it('circularize from rest chooses the plane nearest the centre’s equator', () => {
    const sun = view('sun', star('sun', [0, 0, 0]));
    const { vel } = circularVelocity({ mass: 0, pos: [AU, 0, 0.2 * AU], vel: [0, 0, 0] }, sun);
    // Prograde about +z: moving towards +y from the +x side.
    expect(vel[1]).toBeGreaterThan(0);
    expect(Math.abs(vel[0])).toBeLessThan(1e-12);
    // Straight above the pole there is no nearest plane; any direction across the line will do.
    const polar = circularVelocity({ mass: 0, pos: [0, 0, AU], vel: [0, 0, 0] }, sun).vel;
    expect(Math.abs(polar[2])).toBeLessThan(1e-12);
    expect(rel(norm(polar), circularSpeed(AU, 1))).toBeLessThan(1e-12);
  });

  it('circularize about a spinning hole in its equatorial plane is the hole’s own circular orbit (plan T02)', () => {
    for (const chi of [[0, 0, 0.9], [0.3, -0.4, 0.5], [0, 0.6, 0]] as Vec3[]) {
      const h = view('h', hole('h', 1e6, chi, [5e6, 0, 0], [0.002, 0, 0]));
      const params = { mass: h.mass, chi: h.chi, pos: h.pos, vel: h.vel };
      for (const sense of [1, -1] as const) {
        const exact = circularStateAboutHole(params, 12e6, sense, 0.7);
        // Keep the place, forget the speed but not the sense it went round in.
        const nudge = add(h.vel, scale(sub(exact.vel, h.vel), 0.01));
        const { vel } = circularVelocity({ mass: 1, pos: exact.pos, vel: nudge }, h);
        for (let i = 0; i < 3; i++) expect(Math.abs(vel[i]! - exact.vel[i]!)).toBeLessThan(1e-12);
        expect(rel(norm(sub(vel, h.vel)), circularSpeedAboutHole(params, 12e6, sense))).toBeLessThan(1e-12);
      }
    }
  });

  it('circularize about a hole without spin is Newton’s speed, which is exact there', () => {
    // Bardeen, Press and Teukolsky 1972, eq 2.16 with a = 0: Omega = sqrt(M / r^3), so the
    // coordinate speed r Omega is sqrt(M / r).
    const h = view('h', hole('h', 10));
    const { vel } = circularVelocity({ mass: 0, pos: [200, 0, 0], vel: [0, 0, 0] }, h);
    expect(norm(vel)).toBeCloseTo(Math.sqrt(10 / 200), 14);
    expect(norm(vel)).toBeCloseTo(circularSpeedAboutHole({ mass: 10, chi: [0, 0, 0], pos: [0, 0, 0], vel: [0, 0, 0] }, 200), 14);
  });

  it('escape speed: Newton’s, along the way it is going, with zero orbital energy', () => {
    const sun = view('sun', star('sun', [1, 1, 1], [0, 0.001, 0]));
    const body = { mass: M_EARTH, pos: add(sun.pos, [0, AU, 0]) as Vec3, vel: add(sun.vel, [0.00003, 0.00004, 0]) as Vec3 };
    const { vel } = escapeVelocity(body, sun);
    const v = sub(vel, sun.vel);
    expect(rel(norm(v), escapeSpeed(AU, 1 + M_EARTH))).toBeLessThan(1e-12);
    expect(rel(norm(v), Math.SQRT2 * circularSpeed(AU, 1 + M_EARTH))).toBeLessThan(1e-12);
    expect(v[0]! / v[1]!).toBeCloseTo(0.75, 12);
    expect(Math.abs(specificEnergy(sub(body.pos, sun.pos), v, 1 + M_EARTH))).toBeLessThan(1e-20);
    // From rest it leaves along a circular orbit's direction.
    const fromRest = sub(escapeVelocity({ ...body, vel: sun.vel }, sun).vel, sun.vel);
    expect(Math.abs(dot(fromRest, sub(body.pos, sun.pos)))).toBeLessThan(1e-12 * AU);
  });

  it('holds any speed below light, and never gives a NaN', () => {
    const h = view('h', hole('h', 10));
    const close = circularVelocity({ mass: 0, pos: [10.2, 0, 0], vel: [0, 0, 0] }, h);
    expect(norm(close.vel)).toBeLessThanOrEqual(SPEED_MAX + 1e-15);
    const out = escapeVelocity({ mass: 0, pos: [15, 0, 0], vel: [0, 0.1, 0] }, h);
    expect(out.capped).toBe(true);
    expect(norm(out.vel)).toBeCloseTo(SPEED_MAX, 12);
    const onTop = circularVelocity({ mass: 0, pos: [0, 0, 0], vel: [0.5, 0, 0] }, h);
    expect(onTop.vel).toEqual([0, 0, 0]);
    expect(capSpeed([Number.NaN, 0, 0])).toEqual({ vel: [0, 0, 0], capped: true });
    expect(capSpeed([0.3, 0, 0])).toEqual({ vel: [0.3, 0, 0], capped: false });
  });
});

describe('spin as a size and an axis', () => {
  it('holds the size at the cap and keeps the axis when the size is zero', () => {
    expect(norm(chiFromPolar(5, 0.3, 1))).toBeCloseTo(SPIN_MAX, 14);
    expect(norm(chiFromPolar(-1, 0.3, 1))).toBe(0);
    expect(norm(chiFromPolar(Number.NaN, 0.3, 1))).toBe(0);
    const p = spinPolar(chiFromPolar(0.5, 0.3, 1));
    expect(p.size).toBeCloseTo(0.5, 14);
    expect(p.tilt).toBeCloseTo(0.3, 12);
    expect(p.turn).toBeCloseTo(1, 12);
    expect(spinPolar([0, 0, 0], { tilt: 0.3, turn: 1 })).toEqual({ size: 0, tilt: 0.3, turn: 1 });
    // A hole that never had spin gets its first spin about +z, the axis a new scene is laid out around.
    expect(spinPolar([0, 0, 0])).toEqual({ size: 0, tilt: 0, turn: 0 });
    expect(chiFromPolar(0.7, spinPolar([0, 0, 0]).tilt, spinPolar([0, 0, 0]).turn)).toEqual([0, 0, 0.7]);
  });

  it('finds the axis another body goes round about', () => {
    const h = { pos: [1, 1, 1] as Vec3, vel: [0, 0, 0] as Vec3 };
    const axis = orbitAxisAbout(h, { pos: [11, 1, 1], vel: [0, 0, -0.1] });
    expect(axis![0]).toBeCloseTo(0, 12);
    expect(axis![1]).toBeCloseTo(1, 12);
    expect(orbitAxisAbout(h, { pos: [11, 1, 1], vel: [0.1, 0, 0] })).toBeNull(); // straight outward
    expect(orbitAxisAbout(h, { pos: [11, 1, 1], vel: [0, 0, 0] })).toBeNull();
  });
});

describe('adding a body', () => {
  const sunType = STAR_TYPES.find((t) => t.id === 'g-dwarf')!;
  const earthType = PLANET_TYPES.find((t) => t.id === 'earth-like')!;

  it('puts a planet on a Kepler circle about the focused star, beside it as the camera sees it', () => {
    const bodies = views(star('sun', [0, 0, 0]), hole('far', 10, [0, 0, 0], [5000 * AU, 0, 0]));
    const camera = { pos: [0, -4 * AU, 0] as Vec3, right: [1, 0, 0] as Vec3 };
    const spec = planetSpec(earthType);
    const at = placeNewBody(spec, bodies, 'sun', camera);
    expect(at.centreId).toBe('sun');
    expect(at.relativistic).toBe(false);
    // A quarter of the camera's distance: one astronomical unit, on the camera's right.
    expect(rel(norm(at.pos), AU)).toBeLessThan(1e-12);
    expect(at.pos[0]! / AU).toBeCloseTo(1, 12);
    expect(Math.abs(at.pos[2]!)).toBeLessThan(1e-9);
    expect(rel(norm(at.vel), circularSpeed(AU, 1 + spec.mass))).toBeLessThan(1e-12);
    expect(Math.abs(dot(at.pos, at.vel))).toBeLessThan(1e-12 * AU);
    expect(elementsFromState(at.pos, at.vel, 1 + spec.mass).e).toBeLessThan(1e-9);
    // The Earth's mean orbital speed again: 29.78 km/s (NASA Earth fact sheet).
    expect((norm(at.vel) * C_M_S) / 1e3).toBeCloseTo(29.78, 1);
  });

  it('puts a light body near a hole on the hole’s own circular orbit, outside the innermost stable one', () => {
    for (const chi of [[0, 0, 0], [0, 0, 0.9], [0.5, 0.5, 0.5]] as Vec3[]) {
      const bodies = views(hole('h', 1e6, chi, [3e6, 0, 0], [0.001, 0, 0]));
      const h = bodies[0]!;
      const at = placeNewBody(probeSpec(), bodies, 'h', null);
      const k = kerrHole(1e6, Math.min(norm(chi), 1));
      expect(at.relativistic).toBe(true);
      expect(at.radius).toBeGreaterThanOrEqual(1.5 * iscoRadius(k, 1));
      expect(at.radius).toBeLessThan(GEODESIC_RANGE_M * 1e6);
      const params = { mass: h.mass, chi: h.chi, pos: h.pos, vel: h.vel };
      expect(rel(norm(sub(at.vel, h.vel)), circularSpeedAboutHole(params, at.radius, 1))).toBeLessThan(1e-12);
      // In the hole's equatorial plane, moving across the line to it.
      const r = sub(at.pos, h.pos);
      if (norm(chi) > 0) expect(Math.abs(dot(r, chi)) / (norm(r) * norm(chi))).toBeLessThan(1e-12);
      expect(Math.abs(dot(r, sub(at.vel, h.vel))) / (norm(r) * norm(at.vel))).toBeLessThan(1e-9);
    }
  });

  it('uses the pair’s Kepler orbit for a body that is not light', () => {
    const bodies = views(hole('h', 10));
    const spec = holeSpec();
    expect(spec.mass).toBeGreaterThan(LIGHT_RATIO * 10);
    const at = placeNewBody(spec, bodies, 'h', null);
    expect(at.relativistic).toBe(false);
    expect(rel(norm(at.vel), circularSpeed(norm(at.pos), 10 + spec.mass))).toBeLessThan(1e-12);
    // Two holes start several times their combined size apart.
    expect(norm(at.pos)).toBeGreaterThanOrEqual(10 * (10 + spec.mass));
  });

  it('orbits the heaviest body when nothing is focused, and sits at rest in an empty scene', () => {
    const bodies = views(star('small', [9 * AU, 0, 0], [0, 0, 0], 0.5), star('big', [0, 0, 0], [0, 0, 0], 20));
    expect(placeNewBody(probeSpec(), bodies, null, null).centreId).toBe('big');
    expect(placeNewBody(probeSpec(), bodies, 'gone', null).centreId).toBe('big');
    expect(placeNewBody(probeSpec(), bodies, 'small', null).centreId).toBe('small');
    expect(placeNewBody(probeSpec(), [], null, null)).toMatchObject({ pos: [0, 0, 0], vel: [0, 0, 0], centreId: null });
    // Probes have no mass and cannot be orbited.
    expect(placeNewBody(probeSpec(), views(probe('p', [1, 2, 3])), 'p', null).centreId).toBeNull();
  });

  it('is never inside a horizon, on top of another body or closer than the safe radius, over many scenes', () => {
    const rng = createRng(20261204);
    const between = (lo: number, hi: number): number => lo + (hi - lo) * rng.next();
    const direction = (): Vec3 => {
      const v: Vec3 = [between(-1, 1), between(-1, 1), between(-1, 1)];
      return scale(v, 1 / Math.max(norm(v), 1e-9));
    };
    const specs = [holeSpec(), starSpec(sunType), planetSpec(earthType), probeSpec()];
    let placed = 0;
    for (let trial = 0; trial < 300; trial++) {
      const mass = 10 ** between(0, 9);
      const centre = hole('c', mass, scale(direction(), between(0, SPIN_MAX)), scale(direction(), between(0, 1e4) * mass), scale(direction(), between(0, 0.01)));
      const others = Array.from({ length: Math.floor(between(0, 6)) }, (_, i) => {
        const pos = add(centre.pos, scale(direction(), 10 ** between(0.5, 4) * mass));
        return i % 2 === 0 ? hole(`h${i}`, 10 ** between(0, 9), scale(direction(), between(0, SPIN_MAX)), pos) : star(`s${i}`, pos);
      });
      const bodies = views(centre, ...others);
      const camera = rng.next() < 0.3 ? null : { pos: add(centre.pos, scale(direction(), 10 ** between(0, 6) * mass)), right: direction() };
      const spec = specs[trial % specs.length]!;
      const at = placeNewBody(spec, bodies, 'c', camera);
      expect([...at.pos, ...at.vel].every(Number.isFinite)).toBe(true);
      expect(norm(at.vel)).toBeLessThanOrEqual(SPEED_MAX + 1e-12);
      expect(at.centreId).toBe('c');
      expect(norm(sub(at.pos, centre.pos))).toBeGreaterThanOrEqual(safeOrbitRadius(bodies[0]!, spec) * (1 - 1e-12));
      for (const b of bodies) {
        const d = norm(sub(at.pos, b.pos));
        const own = spec.kind === 'blackhole' ? 2 * spec.mass : spec.radius;
        if (b.kind === 'blackhole') expect(d).toBeGreaterThan(horizonRadius(kerrHole(b.mass, Math.min(norm(b.chi), 1))) + own);
        else expect(d).toBeGreaterThan(extentOf(b) + own);
      }
      placed++;
    }
    expect(placed).toBe(300);
  });

  it('gives a new body an id and a name nothing else has, and the kind it was asked for', () => {
    const bodies = views(hole('hole-1', 10), star('star-1', [1e6, 0, 0]), star('star-3', [2e6, 0, 0]));
    const named = bodies.map((b) => (b.id === 'star-1' ? { ...b, name: sunType.name } : b));
    const made = newBody(starSpec(sunType), named, 'hole-1', null);
    expect(made.id).toBe('star-2');
    expect(made.name).toBe(`${sunType.name} 2`);
    expect(made).toMatchObject({ kind: 'star', type: 'g-dwarf', polytrope: 3, teff: sunType.teff.value });
    expect(newBody(probeSpec(), bodies, null, null)).toMatchObject({ kind: 'probe', mass: 0, tau: 0, piloted: false });
    expect(newBody(holeSpec(), bodies, null, null)).toMatchObject({ kind: 'blackhole', chi: [0, 0, 0], disk: null, id: 'hole-2' });
    expect(mintId('planet', new Set())).toBe('planet-1');
    expect(uniqueName('  ', new Set())).toBe('Body');
    expect(uniqueName('x'.repeat(200), new Set()).length).toBeLessThanOrEqual(80);
  });

  it('says why no more can be added at the scene’s limits', () => {
    const massive = Array.from({ length: MAX_MASSIVE_BODIES }, () => ({ kind: 'star' as const }));
    const probes = Array.from({ length: MAX_PROBES }, () => ({ kind: 'probe' as const }));
    expect(addRefusal('star', massive)).toMatch(/at most 64/);
    expect(addRefusal('probe', massive)).toBeNull();
    expect(addRefusal('probe', probes)).toMatch(/at most 256/);
    expect(addRefusal('blackhole', probes)).toBeNull();
    expect(addRefusal('planet', massive.slice(1))).toBeNull();
  });

  it('knows a star type by its three numbers and forgets it once one is changed', () => {
    const s = starSpec(sunType);
    expect(starTypeMatching(STAR_TYPES, s.mass, s.radius, s.teff ?? 0)?.id).toBe('g-dwarf');
    expect(starTypeMatching(STAR_TYPES, s.mass * 1.01, s.radius, s.teff ?? 0)).toBeNull();
    expect(starTypeMatching(STAR_TYPES, s.mass, s.radius, null)).toBeNull();
  });
});

describe('copying a body', () => {
  it('puts the copy further round the same orbit, with the same shape', () => {
    const sun = star('sun', [3, 3, 3], [0.001, 0, 0]);
    const start = stateFromElements({ p: AU, e: 0.3, inc: 0.6, node: 1, argp: 2, nu: 0.4 }, 1 + M_EARTH);
    const earth = planet('planet-1', add(sun.pos, start.pos), add(sun.vel, start.vel));
    const bodies = views(sun, earth);
    const copy = copyOf(bodies[1]!, bodies);
    expect(copy.id).toBe('planet-2');
    expect(copy.name).toBe('planet-1 copy');
    expect(copy.kind).toBe('planet');
    const before = elementsFromState(start.pos, start.vel, 1 + M_EARTH);
    const after = elementsFromState(sub(copy.pos, sun.pos), sub(copy.vel, sun.vel), 1 + M_EARTH);
    expect(rel(after.p, before.p)).toBeLessThan(1e-9);
    expect(after.e).toBeCloseTo(before.e, 9);
    expect(after.inc).toBeCloseTo(before.inc, 9);
    expect(norm(sub(copy.pos, earth.pos))).toBeGreaterThan(0.1 * AU);
  });

  it('sets a copy with nothing to orbit to one side, moving alike', () => {
    const lone = views(hole('hole-1', 10, [0, 0, 0.5], [0, 0, 0], [0.01, 0, 0]));
    const copy = copyOf(lone[0]!, lone);
    expect(norm(sub(copy.pos, lone[0]!.pos))).toBeGreaterThanOrEqual(4 * extentOf(lone[0]!));
    expect(copy.vel).toEqual([0.01, 0, 0]);
    expect(copy).toMatchObject({ kind: 'blackhole', chi: [0, 0, 0.5], id: 'hole-2' });
    expect(primaryOf(lone[0]!, lone)).toBeNull();
  });

  it('a body goes round the heavier thing that pulls hardest on it, never a lighter one', () => {
    const bodies = views(hole('h', 1e6), star('near', [1000 * AU, 0, 0]), planet('p', [1000 * AU + 0.01 * AU, 0, 0]), star('twin', [2000 * AU, 0, 0]));
    const by = (id: string) => bodies.find((b) => b.id === id)!;
    // The planet is so close to the star that the star out-pulls the far heavier hole.
    expect(primaryOf(by('p'), bodies)?.id).toBe('near');
    expect(primaryOf(by('near'), bodies)?.id).toBe('h');
    // Two stars of one mass may each be the other's; the hole goes round nothing here.
    expect(primaryOf(by('twin'), bodies)?.id).toBe('h');
    expect(primaryOf(by('h'), bodies)).toBeNull();
    const pair = views(hole('a', 30, [0, 0, 0], [-100, 0, 0]), hole('b', 30, [0, 0, 0], [100, 0, 0]));
    expect(primaryOf(pair[0]!, pair)?.id).toBe('b');
    expect(primaryOf(pair[1]!, pair)?.id).toBe('a');
  });
});
