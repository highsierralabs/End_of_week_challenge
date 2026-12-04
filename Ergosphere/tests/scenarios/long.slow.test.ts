// The long runs of plan T10's scenes: a century of the solar system, the intruder long after it
// has gone, a century of the double star, two thousand years of the Kuiper-belt hole, a century
// of the S stars and three hundred loops of the close orbit. Run with
// `npm run check:task -- T10 --slow`; each test prints what it measured.
import { describe, expect, it } from 'vitest';
import { cross, norm } from '../../src/contracts/math';
import { type World } from '../../src/contracts/sim';
import { PLANETS } from '../../src/data/solarsystem';
import { S_STARS } from '../../src/data/sstars';
import { holeRadius } from '../../src/physics/nbody';
import { semiMajorAxis } from '../../src/physics/orbits';
import { AU, DEG, YEAR } from '../../src/scenarios/helpers';
import { CLOSE_ORBIT, buildCloseOrbit, buildSStars } from '../../src/scenarios/orbits';
import { buildIntruder, buildJupiterAsHole, buildKuiperHole, buildSolarSystem } from '../../src/scenarios/solar';
import { allFinite, at, distance, energyAbout, energyOf, jacobiOrbit, jacobiSemiMajorAxis, orbitAbout, relative, start } from './run';

const PLANET_IDS = PLANETS.map((p) => p.id);

/** The nearest any two bodies of the world are to each other now, in units of the sum of their masses (gravitational radii of the pair). */
function nearestPair(world: World): number {
  let nearest = Infinity;
  for (let i = 0; i < world.count; i++) for (let j = i + 1; j < world.count; j++) nearest = Math.min(nearest, distance(world, i, j) / (world.mass[i]! + world.mass[j]!));
  return nearest;
}

describe('the solar-system scenes over long times', () => {
  it('undisturbed, a century: every semi-major axis within 0.2 percent and the energy at rounding level', () => {
    const { world, integrator } = start(buildSolarSystem());
    const first = PLANET_IDS.map((id) => jacobiSemiMajorAxis(world, at(world, id)));
    const worst = PLANET_IDS.map(() => 0);
    const e0 = energyOf(world);
    const t0 = performance.now();
    let steps = 0;
    for (let k = 1; k <= 24_000; k++) {
      steps += integrator.step((k * 100 * YEAR) / 24_000);
      PLANET_IDS.forEach((id, p) => {
        worst[p] = Math.max(worst[p]!, Math.abs(jacobiSemiMajorAxis(world, at(world, id)) - first[p]!) / first[p]!);
      });
    }
    const drift = (energyOf(world) - e0) / e0;
    console.log(`solar system, 100 years: ${steps} steps in ${(performance.now() - t0).toFixed(0)} ms; energy ${drift.toExponential(1)}; largest departure of each semi-major axis: ${PLANET_IDS.map((id, p) => `${id} ${worst[p]!.toExponential(1)}`).join(', ')}`);
    // Plan T10 asks 0.1 percent over ten years (the ordinary test). Over a century Saturn's
    // long swing with Jupiter, which takes about nine centuries to come round, carries it further.
    for (const w of worst) expect(w).toBeLessThan(2e-3);
    expect(Math.abs(drift)).toBeLessThan(1e-10);
    expect(allFinite(world)).toBe(true);
  });

  it('the intruder, a century: the books still balance to 1e-8 long after it has gone', () => {
    const { world, integrator } = start(buildIntruder());
    const sun = at(world, 'sun');
    const hole = at(world, 'intruder');
    const e0 = energyOf(world);
    const t0 = performance.now();
    let steps = 0;
    let nearest = Infinity;
    for (let k = 1; k <= 2000; k++) {
      steps += integrator.step((k * 100 * YEAR) / 2000);
      nearest = Math.min(nearest, nearestPair(world));
    }
    const drift = (energyOf(world) - e0) / e0;
    const bound = PLANET_IDS.filter((id) => energyAbout(world, at(world, id), sun) < 0);
    console.log(`intruder, 100 years: ${steps} steps in ${(performance.now() - t0).toFixed(0)} ms; energy ${drift.toExponential(1)}; hole now ${(distance(world, hole, sun) / AU).toFixed(0)} au from the Sun; still the Sun's: ${bound.join(', ') || 'none'}; nearest any two bodies came, in gravitational radii of the pair: ${nearest.toExponential(1)}`);
    expect(Math.abs(drift)).toBeLessThan(1e-8);
    expect(allFinite(world)).toBe(true);
    // The Sun keeps its four inner planets (as the blurb says); the hole has left for good.
    expect(bound).toEqual(['mercury', 'venus', 'earth', 'mars']);
    expect(distance(world, hole, sun) / AU).toBeGreaterThan(500);
    // No capture or collision was skipped: nothing came within a million gravitational radii of anything.
    expect(nearest).toBeGreaterThan(1e6);
  });

  it('a hole in Jupiter\'s place, a century: Mercury, Venus and the Earth still circle the Sun', () => {
    const { world, integrator } = start(buildJupiterAsHole());
    const e0 = energyOf(world);
    const first = ['mercury', 'venus', 'earth'].map((id) => semiMajorAxis(orbitAbout(world, at(world, id), 0)));
    const t0 = performance.now();
    let steps = 0;
    let nearest = Infinity;
    for (let k = 1; k <= 2000; k++) {
      steps += integrator.step((k * 100 * YEAR) / 2000);
      nearest = Math.min(nearest, nearestPair(world));
    }
    const drift = (energyOf(world) - e0) / e0;
    const now = ['mercury', 'venus', 'earth'].map((id) => orbitAbout(world, at(world, id), 0));
    const others = ['mars', 'saturn', 'uranus', 'neptune', 'pluto'].map((id) => {
      const el = orbitAbout(world, at(world, id), 0);
      return `${id} ${el.e < 1 ? `${(semiMajorAxis(el) / AU).toFixed(1)} au, e ${el.e.toFixed(2)}` : 'unbound'}`;
    });
    console.log(`hole in Jupiter's place, 100 years: ${steps} steps in ${(performance.now() - t0).toFixed(0)} ms; energy ${drift.toExponential(1)}; about the Sun: mercury ${(semiMajorAxis(now[0]!) / AU).toFixed(3)} au e ${now[0]!.e.toFixed(3)}, venus ${(semiMajorAxis(now[1]!) / AU).toFixed(3)} au e ${now[1]!.e.toFixed(3)}, earth ${(semiMajorAxis(now[2]!) / AU).toFixed(3)} au e ${now[2]!.e.toFixed(3)}; the rest, as seen from the Sun alone: ${others.join('; ')}; nearest pair, gravitational radii: ${nearest.toExponential(1)}`);
    expect(Math.abs(drift)).toBeLessThan(1e-8);
    expect(allFinite(world)).toBe(true);
    // The blurb: "Mercury, Venus and the Earth are still circling the Sun a century later."
    now.forEach((el, p) => {
      expect(el.e).toBeLessThan(0.3);
      expect(Math.abs(semiMajorAxis(el) - first[p]!) / first[p]!).toBeLessThan(0.1);
    });
    expect(nearest).toBeGreaterThan(1e4);
  });

  it('a hole in the Kuiper belt, two thousand years: Neptune and Pluto pulled out of shape, Jupiter and Saturn not', () => {
    const { world, integrator } = start(buildKuiperHole());
    const e0 = energyOf(world);
    const ids = ['jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];
    const first = ids.map((id) => jacobiOrbit(world, at(world, id)));
    const largestE = ids.map((_, p) => first[p]!.e);
    const t0 = performance.now();
    let steps = 0;
    let nearest = Infinity;
    for (let k = 1; k <= 2000; k++) {
      steps += integrator.step((k * 2000 * YEAR) / 2000);
      nearest = Math.min(nearest, nearestPair(world));
      ids.forEach((id, p) => {
        largestE[p] = Math.max(largestE[p]!, jacobiOrbit(world, at(world, id)).e);
      });
    }
    const drift = (energyOf(world) - e0) / e0;
    const last = ids.map((id) => jacobiOrbit(world, at(world, id)));
    console.log(`hole in the Kuiper belt, 2,000 years: ${steps} steps in ${(performance.now() - t0).toFixed(0)} ms; energy ${drift.toExponential(1)}; ${ids.map((id, p) => `${id} a ${(semiMajorAxis(first[p]!) / AU).toFixed(2)} to ${last[p]!.e < 1 ? (semiMajorAxis(last[p]!) / AU).toFixed(2) : 'unbound'} au, e ${first[p]!.e.toFixed(3)} at the start, ${largestE[p]!.toFixed(3)} at most`).join('; ')}; nearest pair, gravitational radii: ${nearest.toExponential(1)}`);
    expect(Math.abs(drift)).toBeLessThan(1e-8);
    expect(allFinite(world)).toBe(true);
    // The blurb: Neptune and Pluto are pulled out of shape while Jupiter and Saturn barely notice.
    expect(largestE[3]!).toBeGreaterThan(0.1);
    expect(largestE[4]! - first[4]!.e).toBeGreaterThan(0.05);
    for (const p of [0, 1]) {
      expect(largestE[p]!).toBeLessThan(0.1);
      expect(Math.abs(semiMajorAxis(last[p]!) - semiMajorAxis(first[p]!)) / semiMajorAxis(first[p]!)).toBeLessThan(0.02);
    }
    expect(nearest).toBeGreaterThan(1e4);
  });
});

describe('the scenes of orbits over long times', () => {
  it('the S stars, a century: every star still on a bound orbit of its own size', () => {
    const { world, integrator } = start(buildSStars());
    const first = S_STARS.map((s) => orbitAbout(world, at(world, s.id), 0));
    const e0 = energyOf(world);
    const t0 = performance.now();
    let steps = 0;
    let closestM = Infinity;
    for (let k = 1; k <= 20_000; k++) {
      steps += integrator.step((k * 100 * YEAR) / 20_000);
      for (const s of S_STARS) closestM = Math.min(closestM, distance(world, at(world, s.id), 0) / world.mass[0]!);
    }
    const last = S_STARS.map((s) => orbitAbout(world, at(world, s.id), 0));
    const drift = (energyOf(world) - e0) / e0;
    const change = S_STARS.map((s, p) => `${s.id} ${((semiMajorAxis(last[p]!) - semiMajorAxis(first[p]!)) / semiMajorAxis(first[p]!)).toExponential(1)}`);
    console.log(`S stars, 100 years: ${steps} steps in ${(performance.now() - t0).toFixed(0)} ms; energy as the diagnostics count it ${drift.toExponential(1)}; closest any star came: ${closestM.toFixed(0)} gravitational radii; change of each semi-major axis: ${change.join(', ')}`);
    expect(allFinite(world)).toBe(true);
    S_STARS.forEach((s, p) => {
      expect(last[p]!.e, s.id).toBeLessThan(1);
      const change = Math.abs(semiMajorAxis(last[p]!) - semiMajorAxis(first[p]!)) / semiMajorAxis(first[p]!);
      // All eight keep the size of their orbits to a part in ten thousand; what is left is
      // where on the orbit the Kepler ellipse is read off (largest 9.5e-5, S29, measured
      // 2026-12-04). In the first version S14, which comes within 1,335 gravitational radii,
      // lost 0.64 percent here: it crossed a band where two laws of motion were blended.
      // Contract change CCR-6 removed the band; S14 now changes by 5e-6.
      expect(change, s.id).toBeLessThan(5e-4);
    });
    // Nothing came anywhere near the horizon: no capture was skipped.
    expect(closestM).toBeGreaterThan(1000);
    // Measured 6.8e-10 on 2026-12-04 (5.9e-4 in the first version, all of it S14's).
    expect(Math.abs(drift)).toBeLessThan(1e-7);
  });

  it('the close orbit, three hundred loops: the same closest and farthest points throughout, the plane carried all the way round', () => {
    const scene = buildCloseOrbit();
    const { world, integrator } = start(scene);
    const hole = at(world, 'hole');
    const dwarf = at(world, 'dwarf');
    const M = CLOSE_ORBIT.holeMass;
    const a = CLOSE_ORBIT.spin * M;
    const radius = (): number => {
      const r = relative(world, dwarf, hole).pos;
      return holeRadius(r[0], r[1], r[2], M, a);
    };
    const peri: number[] = [];
    const apo: number[] = [];
    let twoAgo = radius();
    let oneAgo = twoAgo;
    let turned = 0;
    let lastAzimuth = Math.atan2(cross(relative(world, dwarf, hole).pos, relative(world, dwarf, hole).vel)[1], cross(relative(world, dwarf, hole).pos, relative(world, dwarf, hole).vel)[0]);
    let tiltLo = Infinity;
    let tiltHi = 0;
    const t0 = performance.now();
    let steps = 0;
    const dt = 0.25 * M;
    for (let k = 1; peri.length < 300 && k < 4e6; k++) {
      steps += integrator.step(k * dt);
      const now = radius();
      if (oneAgo < twoAgo && oneAgo <= now) peri.push(oneAgo);
      if (oneAgo > twoAgo && oneAgo >= now) apo.push(oneAgo);
      twoAgo = oneAgo;
      oneAgo = now;
      const s = relative(world, dwarf, hole);
      const axis = cross(s.pos, s.vel);
      const azimuth = Math.atan2(axis[1], axis[0]);
      let d = azimuth - lastAzimuth;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      turned += d;
      lastAzimuth = azimuth;
      const tilt = Math.acos(axis[2] / norm(axis)) / DEG;
      tiltLo = Math.min(tiltLo, tilt);
      tiltHi = Math.max(tiltHi, tilt);
    }
    console.log(`close orbit, ${peri.length} loops: ${steps} steps in ${(performance.now() - t0).toFixed(0)} ms; closest ${(Math.min(...peri) / M).toFixed(4)} to ${(Math.max(...peri) / M).toFixed(4)} M; farthest ${(apo[0]! / M).toFixed(4)} M on the first loop, ${(apo[apo.length - 1]! / M).toFixed(4)} M on the last (${(((apo[apo.length - 1]! - apo[0]!) / M) / (apo.length - 1)).toExponential(1)} M a loop); plane carried ${(turned / DEG).toFixed(0)} degrees round the spin axis, ${(turned / DEG / peri.length).toFixed(2)} a loop; tilt ${tiltLo.toFixed(2)} to ${tiltHi.toFixed(2)} degrees`);
    expect(allFinite(world)).toBe(true);
    expect(peri.length).toBe(300);
    // Far outside the innermost stable orbit throughout: it neither plunges nor drifts. The
    // farthest point is 37.8407 M on the first loop and on the last (1e-9 M a loop, measured
    // 2026-12-04). In the first version it came in by 9e-5 M a loop, the dwarf's Newtonian pull
    // on the hole meeting the geodesic law; plan T07's Rev 2 moves the pair as one geodesic.
    for (const r of peri) expect(Math.abs(r / M - 10)).toBeLessThan(1e-3);
    for (const r of apo) expect(Math.abs(r / M - 37.8407)).toBeLessThan(1e-3);
    expect(Math.abs(apo[apo.length - 1]! - apo[0]!) / M / (apo.length - 1)).toBeLessThan(1e-6);
    // About 11 degrees a loop, always the way the hole spins: nine whole turns in 300 loops.
    expect(turned / DEG / peri.length).toBeGreaterThan(10);
    expect(turned / DEG / peri.length).toBeLessThan(12);
    expect(tiltLo).toBeGreaterThan(28.5);
    expect(tiltHi).toBeLessThan(31.5);
  });
});
