// T10 Rev 5: the scenes of other planetary systems and of the moons, run headless for as long as
// a visitor would watch them, and longer. Each test prints what it measured; the outcomes the
// scenes' texts state ("in this build's test ...") are asserted here. Run with
// `npm run check:task -- T10 --slow`.
import { describe, expect, it } from 'vitest';
import { type Scene } from '../../src/contracts/scene';
import { type World } from '../../src/contracts/sim';
import { SIM_TIME_S } from '../../src/contracts/units';
import { AU, DAY, YEAR } from '../../src/scenarios/helpers';
import { GALILEAN, buildJupiterMoonsHole, buildSolarSystemMoons } from '../../src/scenarios/moons';
import { buildKepler16, buildKepler16Hole, buildTrappist, buildTrappistHole, buildWasp12 } from '../../src/scenarios/planetary';
import { scenarios } from '../../src/scenarios/scenarios';
import { allFinite, at, distance, energyAbout, energyOf, orbitAbout, start } from './run';
import { semiMajorAxis } from '../../src/physics/orbits';

interface Run {
  readonly world: World;
  readonly drift: number;
  readonly steps: number;
  readonly ms: number;
  /** The nearest any two bodies came, in units of the sum of their radii (holes: their horizon, 2 M). */
  readonly nearest: number;
  readonly nearestPair: string;
}

/** Runs a scene for `span` in `pieces` equal pieces, watching how near any two bodies come. */
function run(scene: Scene, span: number, pieces: number): Run {
  const { world, integrator } = start(scene);
  const e0 = energyOf(world);
  const t0 = performance.now();
  let steps = 0;
  let nearest = Infinity;
  let nearestPair = '';
  const reach = (i: number): number => (world.meta[i]!.kind === 'blackhole' ? 2 * world.mass[i]! : world.radius[i]!);
  for (let k = 1; k <= pieces; k++) {
    steps += integrator.step((k * span) / pieces);
    for (let i = 0; i < world.count; i++) {
      for (let j = i + 1; j < world.count; j++) {
        const r = distance(world, i, j) / (reach(i) + reach(j));
        if (r < nearest) {
          nearest = r;
          nearestPair = `${world.meta[i]!.id} and ${world.meta[j]!.id}`;
        }
      }
    }
  }
  return { world, drift: (energyOf(world) - e0) / e0, steps, ms: performance.now() - t0, nearest, nearestPair };
}

/** Whom a body belongs to at the end: 'star' if bound to `home` and not held by the hole, 'hole' if bound to the hole and nearer it, else 'free'. */
function owner(world: World, id: string, home: string, hole: string): 'home' | 'hole' | 'free' {
  const i = at(world, id);
  const h = at(world, hole);
  const s = at(world, home);
  if (energyAbout(world, i, h) < 0 && distance(world, i, h) < distance(world, i, s)) return 'hole';
  return energyAbout(world, i, s) < 0 ? 'home' : 'free';
}

const warpOf = (id: string): number => scenarios.find((s) => s.id === id)!.warp;
const report = (name: string, r: Run, span: number, extra: string): void => {
  console.log(`${name}: ${r.steps} steps in ${r.ms.toFixed(0)} ms (${(r.ms / 10 / ((span * SIM_TIME_S) / warpOf(name))).toFixed(2)} percent of one core while the scene runs at its warp); energy ${r.drift.toExponential(1)}; nearest pair ${r.nearestPair} at ${r.nearest.toExponential(2)} times their radii; ${extra}`);
};

const TRAPPIST_PLANETS = ['b', 'c', 'd', 'e', 'f', 'g', 'h'].map((l) => `trappist-1${l}`);

describe('other planetary systems over the time a visitor watches', () => {
  it('TRAPPIST-1, a year: every planet keeps its orbit, the energy at rounding level', () => {
    const scene = buildTrappist();
    const first = TRAPPIST_PLANETS.map((id) => semiMajorAxis(orbitAbout(start(scene).world, at(start(scene).world, id), 0)));
    const r = run(scene, YEAR, 4000);
    const last = TRAPPIST_PLANETS.map((id) => semiMajorAxis(orbitAbout(r.world, at(r.world, id), 0)));
    const worst = Math.max(...first.map((a, i) => Math.abs(last[i]! / a - 1)));
    report('trappist-1', r, YEAR, `largest change of a semi-major axis about the star ${worst.toExponential(1)}`);
    // The planets tug on each other (that is how they were weighed), so the osculating orbits
    // breathe; none may drift off. Agol et al. 2021 find the eccentricities all below about 0.01.
    expect(worst).toBeLessThan(0.01);
    expect(Math.abs(r.drift)).toBeLessThan(1e-10);
    expect(r.nearest).toBeGreaterThan(5);
    expect(allFinite(r.world)).toBe(true);
  });

  it('TRAPPIST-1 with the passing hole, 60 days: the five inner planets stay, g and h are torn away (as the blurb says)', () => {
    const r = run(buildTrappistHole(), 60 * DAY, 3000);
    const fate = TRAPPIST_PLANETS.map((id) => owner(r.world, id, 'trappist-1', 'trappist-1-hole'));
    report('trappist-1-black-hole', r, 60 * DAY, `planets b to h: ${fate.join(', ')}; hole now ${(distance(r.world, at(r.world, 'trappist-1'), at(r.world, 'trappist-1-hole')) / AU).toFixed(2)} au from the star`);
    expect(fate.slice(0, 5)).toEqual(['home', 'home', 'home', 'home', 'home']);
    expect(fate[5]).not.toBe('home');
    expect(fate[6]).not.toBe('home');
    expect(Math.abs(r.drift)).toBeLessThan(1e-8);
    // No two bodies touched, so nothing the worker would merge or swallow was skipped here.
    expect(r.nearest).toBeGreaterThan(3);
    expect(allFinite(r.world)).toBe(true);
  });

  it('WASP-12 b, a year: the orbit keeps its period, with no tides to shrink it', () => {
    const scene = buildWasp12();
    const r = run(scene, YEAR, 2000);
    const a = semiMajorAxis(orbitAbout(r.world, at(r.world, 'wasp-12b'), at(r.world, 'wasp-12')));
    report('wasp-12', r, YEAR, `semi-major axis ${(a / AU).toFixed(6)} au`);
    expect(a / AU).toBeCloseTo(0.0234, 4);
    expect(Math.abs(r.drift)).toBeLessThan(1e-10);
    expect(r.nearest).toBeGreaterThan(2);
  });

  it('Kepler-16, ten years: the planet keeps circling both stars', () => {
    const r = run(buildKepler16(), 10 * YEAR, 4000);
    const w = r.world;
    const a = at(w, 'kepler-16a');
    const b = at(w, 'kepler-16b-star');
    const p = at(w, 'kepler-16b');
    // The planet's orbit about the pair's centre of mass, as if the pair were one star.
    const stars = { pos: [0, 0, 0], vel: [0, 0, 0] };
    for (const i of [a, b]) for (let d = 0; d < 3; d++) {
      stars.pos[d]! += (w.mass[i]! * w.pos[3 * i + d]!) / (w.mass[a]! + w.mass[b]!);
      stars.vel[d]! += (w.mass[i]! * w.vel[3 * i + d]!) / (w.mass[a]! + w.mass[b]!);
    }
    const rp: [number, number, number] = [w.pos[3 * p]! - stars.pos[0]!, w.pos[3 * p + 1]! - stars.pos[1]!, w.pos[3 * p + 2]! - stars.pos[2]!];
    const rv: [number, number, number] = [w.vel[3 * p]! - stars.vel[0]!, w.vel[3 * p + 1]! - stars.vel[1]!, w.vel[3 * p + 2]! - stars.vel[2]!];
    const mu = w.mass[a]! + w.mass[b]! + w.mass[p]!;
    const v2 = rv[0] * rv[0] + rv[1] * rv[1] + rv[2] * rv[2];
    const aPlanet = 1 / (2 / Math.hypot(...rp) - v2 / mu);
    report('kepler-16', r, 10 * YEAR, `planet's semi-major axis about the pair ${(aPlanet / AU).toFixed(4)} au`);
    // Doyle et al. 2011, table 1: 0.7048 au; their own two-million-year run finds no large change.
    expect(Math.abs(aPlanet / AU - 0.7048)).toBeLessThan(0.02);
    expect(energyAbout(w, a, b)).toBeLessThan(0);
    expect(Math.abs(r.drift)).toBeLessThan(1e-9);
    expect(r.nearest).toBeGreaterThan(5);
  });

  it('Kepler-16 with the passing hole, two years: the stars hold on, the planet goes off with the hole (as the blurb says)', () => {
    const r = run(buildKepler16Hole(), 2 * YEAR, 3000);
    const fate = owner(r.world, 'kepler-16b', 'kepler-16a', 'kepler-16-hole');
    const pair = energyAbout(r.world, at(r.world, 'kepler-16a'), at(r.world, 'kepler-16b-star'));
    report('kepler-16-black-hole', r, 2 * YEAR, `planet: ${fate}; stars bound to each other: ${pair < 0}`);
    expect(fate).toBe('hole');
    expect(pair).toBeLessThan(0);
    expect(Math.abs(r.drift)).toBeLessThan(1e-7);
    expect(r.nearest).toBeGreaterThan(3);
    expect(allFinite(r.world)).toBe(true);
  });
});

describe('the solar system with its larger moons', () => {
  it('a year: every moon keeps its planet, and the cost of following Io is measured', () => {
    const r = run(buildSolarSystemMoons(), YEAR, 3000);
    const moons = ['moon', ...GALILEAN, 'titan', 'rhea', 'iapetus', 'dione'];
    const planetOf: Record<string, string> = { moon: 'earth', titan: 'saturn', rhea: 'saturn', iapetus: 'saturn', dione: 'saturn' };
    const kept = moons.filter((m) => energyAbout(r.world, at(r.world, m), at(r.world, planetOf[m] ?? 'jupiter')) < 0);
    const perStep = r.ms / r.steps;
    const stepsPerSecond = r.steps / (YEAR * SIM_TIME_S);
    report('solar-system-moons', r, YEAR, `moons kept: ${kept.length} of ${moons.length}; ${perStep.toFixed(3)} ms a step; at the other solar-system scenes' warp of 1e7 the worker would need ${(stepsPerSecond * 1e7 * perStep).toFixed(0)} ms a wall second`);
    expect(kept).toEqual(moons);
    expect(Math.abs(r.drift)).toBeLessThan(1e-10);
    expect(r.nearest).toBeGreaterThan(1.5);
    expect(allFinite(r.world)).toBe(true);
  });

  it('Jupiter\'s moons with the passing hole, 60 days: Io stays, Europa, Ganymede and Callisto are torn away (as the blurb says)', () => {
    const r = run(buildJupiterMoonsHole(), 60 * DAY, 3000);
    const fate = GALILEAN.map((id) => owner(r.world, id, 'jupiter', 'jupiter-moons-hole'));
    report('jupiter-moons-black-hole', r, 60 * DAY, `Io, Europa, Ganymede, Callisto: ${fate.join(', ')}; Jupiter still the Sun's: ${energyAbout(r.world, at(r.world, 'jupiter'), at(r.world, 'sun')) < 0}`);
    expect(fate[0]).toBe('home');
    for (const f of fate.slice(1)) expect(f).not.toBe('home');
    expect(energyAbout(r.world, at(r.world, 'jupiter'), at(r.world, 'sun'))).toBeLessThan(0);
    expect(Math.abs(r.drift)).toBeLessThan(1e-8);
    expect(r.nearest).toBeGreaterThan(1.5);
    expect(allFinite(r.world)).toBe(true);
  });
});
