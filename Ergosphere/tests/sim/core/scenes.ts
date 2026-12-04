// Small scenes and helpers for the tests of the simulation core (plan T08).
//
// The one thing to know before changing anything: every scene here goes through the core's own
// door (`load`), so it must be a valid scene: ids unique, speeds below light, radii positive.
// Numbers are sim units (G = c = 1, solar masses), so a mass is also a length and a time.
import { type Vec3 } from '../../../src/contracts/math';
import { emptyScene, type BlackHoleBody, type Body, type PlanetBody, type ProbeBody, type Scene, type StarBody } from '../../../src/contracts/scene';
import { type SimEvent, type SimSnapshot } from '../../../src/contracts/sim';
import { SimCore, type SimCoreOptions } from '../../../src/sim/core/core';

export const hole = (id: string, mass: number, pos: Vec3 = [0, 0, 0], vel: Vec3 = [0, 0, 0], chi: Vec3 = [0, 0, 0]): BlackHoleBody =>
  ({ kind: 'blackhole', id, name: id, mass, pos, vel, chi, disk: null });

export const star = (id: string, mass: number, pos: Vec3, vel: Vec3 = [0, 0, 0], radius = 1): StarBody =>
  ({ kind: 'star', id, name: id, mass, pos, vel, radius, teff: 5772, polytrope: 3 });

export const planet = (id: string, mass: number, pos: Vec3, vel: Vec3 = [0, 0, 0], radius = 1e-3): PlanetBody =>
  ({ kind: 'planet', id, name: id, mass, pos, vel, radius });

export const probe = (id: string, pos: Vec3, vel: Vec3 = [0, 0, 0], piloted = false): ProbeBody =>
  ({ kind: 'probe', id, name: id, mass: 0, pos, vel, tau: 0, piloted });

export function sceneOf(bodies: readonly Body[], t = 0): Scene {
  return { ...emptyScene('Test'), t, bodies };
}

/**
 * A star of one solar mass and a planet on an orbit of eccentricity 0.5 with its closest
 * approach at 1e8 sim lengths (about one astronomical unit), centre of mass at rest.
 */
export const TWO_BODY = (() => {
  const m1 = 1;
  const m2 = 1e-3;
  const rp = 1e8;
  const e = 0.5;
  const a = rp / (1 - e);
  // Vis-viva at periapsis: v^2 = G (m1 + m2) (1 + e) / rp.
  const v = Math.sqrt(((m1 + m2) * (1 + e)) / rp);
  const period = 2 * Math.PI * Math.sqrt((a * a * a) / (m1 + m2));
  const f1 = -m2 / (m1 + m2);
  const f2 = m1 / (m1 + m2);
  const scene = sceneOf([
    star('sun', m1, [f1 * rp, 0, 0], [0, f1 * v, 0], 471),
    planet('world', m2, [f2 * rp, 0, 0], [0, f2 * v, 0], 4.3),
  ]);
  return { scene, period };
})();

/** A core with a scene loaded. */
export function coreWith(scene: Scene, opts: SimCoreOptions = {}): SimCore {
  const core = new SimCore(opts);
  core.handle({ type: 'load', scene });
  return core;
}

/** Advance with no time limit and return the snapshot. */
export function run(core: SimCore, until: number): SimSnapshot {
  return core.handle({ type: 'advance', until, budgetMs: Infinity }) as SimSnapshot;
}

/** Advance in `slices` equal parts and gather every event on the way. */
export function runGathering(core: SimCore, until: number, slices = 50): { last: SimSnapshot; events: SimEvent[] } {
  const events: SimEvent[] = [];
  const t0 = core.world.t;
  let last = run(core, t0);
  events.push(...last.events);
  for (let k = 1; k <= slices; k++) {
    last = run(core, t0 + ((until - t0) * k) / slices);
    events.push(...last.events);
  }
  return { last, events };
}

/** A clock that moves on by `tickMs` every time it is read: time passes only when the core looks. */
export function tickingClock(tickMs: number): () => number {
  let t = 0;
  return () => (t += tickMs);
}
