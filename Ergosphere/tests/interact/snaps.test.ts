// The snaps and the capture ring (plan T20's checks): a snapped throw is the orbit it says it
// is, and the ring is plan T02's critical impact parameter for the thrown speed.
import { describe, expect, it } from 'vitest';
import { add, cross, norm, normalize, scale, sub, type Vec3 } from '../../src/contracts/math';
import { R_SUN_M, SIM_LENGTH_M } from '../../src/contracts/units';
import { kerrHole } from '../../src/physics/kerr/field';
import { captureImpactParameter, circularOrbit, iscoRadius, marginallyBoundRadius, photonOrbitImpact } from '../../src/physics/kerr/radii';
import { elementsFromState, periapsisDistance } from '../../src/physics/orbits/kepler';
import { solveAim, summarize, readoutLines, FATE_WORDS, COMPARABLE_MEET } from '../../src/interact/aim';
import { fate } from '../../src/physics/tidal/tidal';
import { keepOutsideTidal } from '../../src/interact/tidal-start';
import { captureAim, criticalAngMom, orbitConstants } from '../../src/interact/capture';
import { specOf } from '../../src/interact/kinds';
import { createPredictor } from '../../src/interact/predict';
import { applySnap, geodesicAimAngle, keplerAimSin2, turningEnergy, type SnapInput } from '../../src/interact/snaps';
import { DRAG_CIRCULAR_PX } from '../../src/interact/speed';
import { AU, SGR_MASS, hole, star, viewsOf } from './fixtures';

const R_SUN = R_SUN_M / SIM_LENGTH_M;

/** A drag in the x-y plane from a point at distance `r` on a tilted line, about a mass `mu`. */
function input(over: Partial<SnapInput> = {}): SnapInput {
  const rel: Vec3 = [3e8, 4e8, 0];
  const mu = 1.5;
  return { rel, dir: normalize([-1, 0.2, 0]), speed: 4e-5, normal: [0, 0, 1], mu, circular: Math.sqrt(mu / norm(rel)), geodesic: false, periapsis: 1e8, ...over };
}

describe('snaps, by Kepler\'s laws', () => {
  it('circular gives eccentricity 0 to 1e-9, in the sense of the drag', () => {
    const i = input();
    const s = applySnap('circular', i);
    expect(s.applied).toBe('circular');
    const el = elementsFromState(i.rel, s.vel, i.mu);
    expect(el.e).toBeLessThan(1e-9);
    // This drag goes round with the working plane's normal; the opposite one goes against it.
    expect(cross(i.rel, s.vel)[2]).toBeGreaterThan(0);
    const other = applySnap('circular', input({ dir: normalize([1, -0.2, 0]) }));
    expect(cross(i.rel, other.vel)[2]).toBeLessThan(0);
    expect(elementsFromState(i.rel, other.vel, i.mu).e).toBeLessThan(1e-9);
    // With no drag at all it goes round with the normal.
    expect(cross(i.rel, applySnap('circular', input({ dir: null })).vel)[2]).toBeGreaterThan(0);
  });

  it('escape speed gives eccentricity 1 to 1e-9, whichever way the drag points', () => {
    for (const dir of [normalize([-1, 0.2, 0]), normalize([0.3, 1, 0]), normalize([1, -1, 0.4])] as Vec3[]) {
      const i = input({ dir });
      const s = applySnap('parabolic', i);
      expect(s.applied).toBe('parabolic');
      expect(Math.abs(elementsFromState(i.rel, s.vel, i.mu).e - 1)).toBeLessThan(1e-9);
      expect(norm(cross(s.vel, dir))).toBeLessThan(1e-18);
    }
  });

  it('closest approach gives the closest approach asked for, to 1e-9, at the drag\'s speed', () => {
    let tried = 0;
    for (const speed of [2e-5, 4e-5, 9e-5, 3e-4]) {
      for (const q of [1e7, 1e8, 4e8]) {
        const i = input({ speed, periapsis: q });
        const s = applySnap('periapsis', i);
        // The slowest throws cannot hold off as far out as the largest of these: those are refused.
        if (keplerAimSin2(norm(i.rel), speed, q, i.mu) > 1) {
          expect(s.applied).toBe('free');
          continue;
        }
        tried++;
        expect(s.applied).toBe('periapsis');
        expect(norm(s.vel)).toBeCloseTo(speed, 15);
        const el = elementsFromState(i.rel, s.vel, i.mu);
        expect(Math.abs(periapsisDistance(el) / q - 1)).toBeLessThan(1e-9);
        // Dragged inward, so it is on its way to that closest approach.
        expect(s.vel[0] * i.rel[0] + s.vel[1] * i.rel[1]).toBeLessThan(0);
      }
    }
    expect(tried).toBeGreaterThanOrEqual(9);
  });

  it('says so when no orbit at that speed has that closest approach', () => {
    // Far too slow to stay 4.9e8 out from 5e8: the body falls well inside.
    const slow = applySnap('periapsis', input({ speed: 1e-6, periapsis: 4.9e8 }));
    expect(slow.applied).toBe('free');
    expect(slow.note).toMatch(/cannot stay that far out/);
    expect(keplerAimSin2(5e8, 1e-6, 4.9e8, 1.5)).toBeGreaterThan(1);
    const inside = applySnap('periapsis', input({ periapsis: 6e8 }));
    expect(inside.applied).toBe('free');
    expect(inside.note).toMatch(/already inside/);
    const still = applySnap('periapsis', input({ speed: 0 }));
    expect(still.note).toMatch(/Drag to set a speed/);
  });

  it('head-on points at the centre at the drag\'s speed', () => {
    const i = input();
    const s = applySnap('head-on', i);
    expect(norm(cross(s.vel, i.rel))).toBeLessThan(1e-12);
    expect(s.vel[0]).toBeLessThan(0);
    expect(norm(s.vel)).toBeCloseTo(4e-5, 15);
  });

  it('free is the drag itself, and anything without a centre is free', () => {
    const i = input();
    expect(applySnap('free', i).vel).toEqual(scale(i.dir!, i.speed));
    expect(applySnap('circular', input({ mu: 0 })).applied).toBe('free');
    expect(applySnap('circular', input({ rel: [0, 0, 0] })).applied).toBe('free');
  });
});

describe('snaps, on a hole\'s geodesics', () => {
  const M = SGR_MASS;

  it('closest approach: the integrated throw turns round where it was asked to, to 1e-6', () => {
    const predictor = createPredictor();
    const bodies = viewsOf([hole('sgr', M)]);
    for (const [r0M, qM, factor] of [[200, 12, 0.9], [60, 8, 1.2], [1000, 30, 0.5], [40, 6.5, 1.0]] as const) {
      const r0 = r0M * M;
      const speed = factor * Math.sqrt(M / r0);
      const s = applySnap('periapsis', { rel: [r0, 0, 0], dir: normalize([-1, 0.1, 0]), speed, normal: [0, 0, 1], mu: M, circular: Math.sqrt(M / r0), geodesic: true, periapsis: qM * M });
      expect(s.applied).toBe('periapsis');
      expect(norm(s.vel)).toBeCloseTo(speed, 14);
      const p = predictor.predict({ bodies, thrown: { id: 'new', kind: 'probe', name: 'new', mass: 0, pos: [r0, 0, 0], vel: s.vel, tau: 0, piloted: false }, refId: 'sgr' });
      expect(p.periapsis).not.toBeNull();
      const got = p.periapsis! / M;
      console.log(`asked for ${qM} M from ${r0M} M at ${factor} of circular speed: the path turns at ${got.toFixed(7)} M`);
      expect(Math.abs(got / qM - 1)).toBeLessThan(1e-6);
      // Kepler's laws would have put this throw's closest approach somewhere else.
      const kepler = periapsisDistance(elementsFromState([r0, 0, 0], s.vel, M)) / M;
      expect(Math.abs(kepler / qM - 1)).toBeGreaterThan(0.01);
    }
  });

  it('refuses a closest approach that only a plunge reaches', () => {
    // From far away at escape speed nothing turns round inside 4 M, the marginally bound orbit
    // (Bardeen, Press and Teukolsky 1972, eq. 2.19 without spin).
    const r0 = 500 * M;
    const speed = Math.sqrt((2 * M) / r0);
    expect(marginallyBoundRadius(kerrHole(M, 0), 1) / M).toBeCloseTo(4, 12);
    expect(geodesicAimAngle(r0, speed, 3.9 * M, M, true)).toBeNull();
    expect(geodesicAimAngle(r0, speed, 4.3 * M, M, true)).not.toBeNull();
    const s = applySnap('periapsis', { rel: [r0, 0, 0], dir: [-1, 0, 0], speed, normal: [0, 0, 1], mu: M, circular: Math.sqrt(M / r0), geodesic: true, periapsis: 3 * M });
    expect(s.applied).toBe('free');
    expect(s.note).toMatch(/falls in/);
  });

  it('the least energy at a radius is that of rest there for no angular momentum, and of the circular orbit at its own angular momentum', () => {
    // A body at rest at radius r has energy sqrt(1 - 2M/r): the time-time part of
    // Schwarzschild's metric, which plan T02's momentum gives for zero velocity.
    expect(turningEnergy(10 * M, 0, M)).toBeCloseTo(Math.sqrt(1 - 0.2), 12);
    // A circular orbit is a turning point that stays one: its energy and angular momentum
    // from T02's `circularOrbit` (Bardeen, Press and Teukolsky 1972, eqs 2.12 and 2.13).
    const orbit = circularOrbit(10 * M, kerrHole(M, 0), 1);
    expect(turningEnergy(10 * M, orbit.lz, M) / orbit.energy).toBeCloseTo(1, 9);
    expect(turningEnergy(1.9 * M, 1, M)).toBe(Infinity);
  });
});

describe('the capture ring', () => {
  const none = kerrHole(1, 0);

  it('uses T02\'s critical impact parameter for an unbound body: L = b p', () => {
    for (const hole of [none, kerrHole(1, 0.9)]) {
      for (const sense of [1, -1] as const) {
        for (const vInf of [0.05, 0.3, 0.8, 0.99]) {
          const energy = 1 / Math.sqrt(1 - vInf * vInf);
          const b = captureImpactParameter(vInf, hole, sense);
          expect(criticalAngMom(energy, hole, sense) / (b * vInf * energy)).toBeCloseTo(1, 9);
        }
      }
    }
    // At light speed T02's impact parameter is the photon orbit's, 3 sqrt(3) M without spin
    // (Bardeen 1973, the shadow of a hole without spin; T02's own tests hold the number).
    expect(Math.abs(photonOrbitImpact(none, 1))).toBeCloseTo(3 * Math.sqrt(3), 9);
  });

  it('for a body at rest far away it is the marginally bound orbit\'s angular momentum, 4 M without spin', () => {
    // Bardeen, Press and Teukolsky 1972: eq. 2.13 at the radius of eq. 2.19 (4 M) gives L = 4 M.
    expect(criticalAngMom(1, none, 1)).toBeCloseTo(4, 9);
    // And it joins the unbound branch without a step.
    expect(criticalAngMom(1 + 1e-9, none, 1)).toBeCloseTo(4, 5);
    expect(criticalAngMom(1 - 1e-9, none, 1)).toBeCloseTo(4, 5);
  });

  it('for a bound body it is the unstable circular orbit of the same energy, and below the innermost stable orbit\'s energy nothing stays out', () => {
    for (const hole of [none, kerrHole(1, 0.7)]) {
      for (const sense of [1, -1] as const) {
        const rmb = marginallyBoundRadius(hole, sense);
        const isco = iscoRadius(hole, sense);
        const r = rmb + 0.4 * (isco - rmb);
        const orbit = circularOrbit(r, hole, sense);
        expect(criticalAngMom(orbit.energy, hole, sense) / Math.abs(orbit.lz)).toBeCloseTo(1, 9);
        expect(criticalAngMom(circularOrbit(isco, hole, sense).energy - 1e-6, hole, sense)).toBe(Infinity);
      }
    }
    // Without spin the innermost stable orbit, at 6 M, has energy sqrt(8/9) (eq. 2.12 there).
    expect(circularOrbit(6, none, 1).energy).toBeCloseTo(Math.sqrt(8 / 9), 12);
  });

  it('the ring equals T02\'s critical impact parameter for the thrown speed, from far away', () => {
    for (const chi of [[0, 0, 0], [0, 0, 0.9]] as Vec3[]) {
      for (const speed of [0.02, 0.2, 0.6]) {
        const r = 1e7;
        // Thrown towards the hole, a little to one side, in the hole's equator.
        const aim = captureAim([r, 0, 0], [-speed, 1e-9, 0], { mass: 1, chi })!;
        expect(aim.ring).not.toBeNull();
        const c = aim.constants;
        expect(c.vInf).not.toBeNull();
        const b = captureImpactParameter(c.vInf!, c.hole, c.sense);
        // At the ring the throw has exactly the critical angular momentum for its energy: check
        // the aim it implies, then the size. From 1e7 M the two differ by parts in a million.
        const phi = Math.asin(aim.ring! / r);
        const edge = orbitConstants([r, 0, 0], [-speed * Math.cos(phi), speed * Math.sin(phi), 0], { mass: 1, chi })!;
        expect(edge.angMom / criticalAngMom(edge.energy, c.hole, c.sense)).toBeCloseTo(1, 8);
        expect(edge.angMom / (captureImpactParameter(edge.vInf!, c.hole, c.sense) * edge.vInf! * edge.energy)).toBeCloseTo(1, 8);
        // The ring is a miss distance at the place of the throw, the impact parameter one far
        // away: they differ by the speed the body gains falling from there to here, a fraction
        // M / (r v^2) (half the square of the ratio of escape speed to speed).
        expect(Math.abs(aim.ring! / b - 1)).toBeLessThan(2 / (r * speed * speed) + 1e-6);
      }
    }
  });

  it('the ring is the dividing line: just inside it the integrated throw falls in, just outside it does not', () => {
    const M = SGR_MASS;
    const predictor = createPredictor();
    const bodies = viewsOf([hole('sgr', M)]);
    for (const [r0M, factor] of [[100, 0.6], [300, 1.6], [50, 1.0]] as const) {
      const r0 = r0M * M;
      const speed = factor * Math.sqrt(M / r0);
      const aim = captureAim([r0, 0, 0], [-speed, 0, 0], { mass: M, chi: [0, 0, 0] })!;
      expect(aim.captured).toBe(true);
      expect(aim.ring).not.toBeNull();
      const throwAt = (miss: number): string => {
        const phi = Math.asin(miss / r0);
        const vel: Vec3 = [-speed * Math.cos(phi), speed * Math.sin(phi), 0];
        return predictor.predict({ bodies, thrown: { id: 'new', kind: 'probe', name: 'new', mass: 0, pos: [r0, 0, 0], vel, tau: 0, piloted: false }, refId: 'sgr' }).end;
      };
      console.log(`from ${r0M} M at ${factor} of circular speed the ring is ${(aim.ring! / M).toFixed(4)} M`);
      expect(throwAt(0.99 * aim.ring!)).toBe('captured');
      expect(throwAt(1.01 * aim.ring!)).not.toBe('captured');
    }
  });

  it('knows which way a throw is going: outward and unbound escapes, outward and bound falls back (Rev 2)', () => {
    // Codex review repro: from r = 100 M straight out at 0.3 c, E = 1.04054 and L = 0, which the
    // first version called captured because 0 is below the critical angular momentum. With no
    // angular momentum there is no barrier, and outward with E > 1 there is no outer turning
    // point either (for E^2 > 1 the radial potential is positive all the way out: Bardeen,
    // Press and Teukolsky 1972, ApJ 178, 347, eq 2.10 with L = Q = 0), so it leaves.
    const hole1 = { mass: 1, chi: [0, 0, 0] as Vec3 };
    const out = captureAim([100, 0, 0], [0.3, 0, 0], hole1)!;
    console.log(`outward radial throw: E = ${out.constants.energy.toFixed(5)}, L = ${out.constants.angMom}, captured = ${out.captured}`);
    expect(out.constants.energy).toBeCloseTo(1.04054, 5);
    expect(out.constants.angMom).toBe(0);
    expect(out.captured).toBe(false);
    // The same throw inward falls straight in.
    expect(captureAim([100, 0, 0], [-0.3, 0, 0], hole1)!.captured).toBe(true);
    // Outward but bound (0.1 c from 100 M is below the escape speed, sqrt(2/100) = 0.141): it
    // turns round where E^2 = (1 - 2M/r) and then falls straight in.
    const slow = captureAim([100, 0, 0], [0.1, 0, 0], hole1)!;
    expect(slow.constants.energy).toBeLessThan(1);
    expect(slow.captured).toBe(true);
    // And the integrator agrees on both outward throws.
    const predictor = createPredictor();
    const bodies = viewsOf([hole('sgr', 1)]);
    const end = (v: Vec3): string => predictor.predict({ bodies, thrown: { id: 'new', kind: 'probe', name: 'new', mass: 0, pos: [100, 0, 0], vel: v, tau: 0, piloted: false }, refId: 'sgr' }).end;
    expect(end([0.3, 0, 0])).not.toBe('captured');
    expect(end([0.1, 0, 0])).toBe('captured');
  });

  it('uses the part of the spin along the throw\'s own axis, and goes against it for a retrograde throw', () => {
    const chi: Vec3 = [0, 0, 0.9];
    const pro = orbitConstants([50, 0, 0], [-0.1, 0.05, 0], { mass: 1, chi })!;
    const retro = orbitConstants([50, 0, 0], [-0.1, -0.05, 0], { mass: 1, chi })!;
    const polar = orbitConstants([50, 0, 0], [-0.1, 0, 0.05], { mass: 1, chi })!;
    expect(pro.sense).toBe(1);
    expect(retro.sense).toBe(-1);
    expect(pro.hole.a).toBeCloseTo(0.9, 12);
    // Over the pole the spin hardly counts (not exactly zero: the hole drags the body round).
    expect(Math.abs(polar.hole.a)).toBeLessThan(0.05);
    // Going against the spin a body is caught from farther out.
    expect(criticalAngMom(retro.energy, retro.hole, retro.sense)).toBeGreaterThan(criticalAngMom(pro.energy, pro.hole, pro.sense));
    expect(norm(sub(pro.axis, [0, 0, 1]))).toBeLessThan(1e-12);
    expect(norm(add(retro.axis, [0, 0, 1]))).toBeLessThan(1e-12);
  });
});

describe('a throw worked out', () => {
  const format = (value: number, dimension: string, digits = 3): string => `${value.toPrecision(digits)} ${dimension}`;
  const bodies = viewsOf([hole('Sagittarius A*', SGR_MASS)]);
  const sun = specOf({ kind: 'star', type: 'g-dwarf' });

  it('a press with no drag is a circular orbit about the body that pulls hardest there', () => {
    const aim = solveAim({ bodies, spec: sun, pos: [0, 80 * SGR_MASS, 0], dir: null, dragPx: 0, normal: [0, 0, 1], snap: 'head-on', periapsisM: 10 });
    expect(aim.centre?.id).toBe('Sagittarius A*');
    expect(aim.applied).toBe('circular');
    expect(aim.speed / aim.circular).toBeCloseTo(1, 12);
    expect(aim.speed / aim.escape).toBeCloseTo(Math.SQRT1_2, 6);
    expect(elementsFromState(aim.pos, aim.relVel, SGR_MASS + sun.mass).e).toBeLessThan(1e-9);
    expect(aim.geodesic).toBe(true);
    expect(aim.capture?.captured).toBe(false);
  });

  it('a drag of the circular length along the orbit is the circular speed; twice as long is twice as fast', () => {
    const pos: Vec3 = [80 * SGR_MASS, 0, 0];
    const one = solveAim({ bodies, spec: sun, pos, dir: [0, 1, 0], dragPx: DRAG_CIRCULAR_PX, normal: [0, 0, 1], snap: 'free', periapsisM: 10 });
    const two = solveAim({ bodies, spec: sun, pos, dir: [0, 1, 0], dragPx: 2 * DRAG_CIRCULAR_PX, normal: [0, 0, 1], snap: 'free', periapsisM: 10 });
    expect(one.speed / one.circular).toBeCloseTo(1, 12);
    expect(two.speed / one.speed).toBeCloseTo(2, 12);
    expect(one.vel).toEqual(one.relVel);
  });

  it('adds the velocity of the body gone round, and never passes light speed', () => {
    const moving = viewsOf([hole('h', SGR_MASS, [0, 0, 0], [0.01, 0, 0])]);
    const aim = solveAim({ bodies: moving, spec: sun, pos: [80 * SGR_MASS, 0, 0], dir: [0, 1, 0], dragPx: DRAG_CIRCULAR_PX, normal: [0, 0, 1], snap: 'free', periapsisM: 10 });
    expect(aim.vel[0]).toBeCloseTo(0.01, 12);
    expect(aim.vel[1]).toBeCloseTo(aim.circular, 12);
    const fast = solveAim({ bodies, spec: sun, pos: [8 * SGR_MASS, 0, 0], dir: [0, 1, 0], dragPx: 4000, normal: [0, 0, 1], snap: 'free', periapsisM: 10 });
    expect(fast.capped).toBe(true);
    expect(norm(fast.vel)).toBeLessThanOrEqual(0.99 + 1e-12);
  });

  it('with nothing in the scene a drag is a plain speed', () => {
    const aim = solveAim({ bodies: [], spec: sun, pos: [1, 2, 3], dir: [1, 0, 0], dragPx: 200, normal: [0, 0, 1], snap: 'circular', periapsisM: 10 });
    expect(aim.centre).toBeNull();
    expect(aim.speed).toBeCloseTo(0.2, 12);
    expect(aim.capture).toBeNull();
  });

  it('reads the fate of a star from the predicted path, and says what the read-out shows', () => {
    const predictor = createPredictor();
    const cases: [Vec3, string, RegExp][] = [
      // Straight in: Sagittarius A* is below the Sun's Hills mass, so the star is torn on the way.
      [[-0.1, 0, 0], 'captured', /Falls into Sagittarius A\*/],
      [[0, Math.sqrt(1 / 60), 0], 'orbit', /Stays in orbit/],
    ];
    for (const [v, outcome, words] of cases) {
      const pos: Vec3 = [60 * SGR_MASS, 0, 0];
      const dir = normalize(v);
      const px = (DRAG_CIRCULAR_PX * norm(v)) / Math.sqrt(1 / 60);
      const aim = solveAim({ bodies, spec: sun, pos, dir, dragPx: px, normal: [0, 0, 1], snap: 'free', periapsisM: 10 });
      const thrown = star('new', sun.mass, sun.radius, pos, aim.vel);
      const prediction = predictor.predict({ bodies, thrown, refId: 'Sagittarius A*' });
      const summary = summarize(aim, sun, prediction, bodies);
      expect(summary.outcome).toBe(outcome);
      const lines = readoutLines(aim, summary, format, 'star', null);
      expect(lines.join(' ')).toMatch(words);
      expect(lines[0]).toMatch(/^Speed /);
      expect(lines[1]).toMatch(/of circular speed, .* of escape speed/);
      if (outcome === 'captured') {
        // The worker's verdict is still `disrupted` (beta infinite); the read-out says what is seen
        // (Rev 7): the star falls straight in and no stream forms (T23 Rev 8).
        expect(summary.starFate).toBe('disrupted');
        expect(summary.starVerdict).toBe('plunge');
        expect(lines).toContain(FATE_WORDS.plunge);
        expect(lines).not.toContain(FATE_WORDS.disrupted);
        expect(summary.periapsis).toBeNull();
      } else {
        expect(summary.starFate).toBe('untouched');
        expect(summary.periapsisIsKepler).toBe(false);
      }
    }
  });

  it('judges a star as the tde system does: comparable masses, swallowed whole, torn apart, stripped (Rev 7)', () => {
    const predictor = createPredictor();
    /** A throw from `startM` gravitational radii out along x, with velocity `v` relative to the hole. */
    const judge = (holeMass: number, spec: typeof sun, startM: number, v: Vec3) => {
      const views = viewsOf([hole('H', holeMass)]);
      const pos: Vec3 = [startM * holeMass, 0, 0];
      const vc = Math.sqrt(1 / startM);
      const aim = solveAim({ bodies: views, spec, pos, dir: normalize(v), dragPx: (DRAG_CIRCULAR_PX * norm(v)) / vc, normal: [0, 0, 1], snap: 'free', periapsisM: 10 });
      const prediction = predictor.predict({ bodies: views, thrown: star('new', spec.mass, spec.radius, pos, aim.vel), refId: 'H' });
      const summary = summarize(aim, spec, prediction, views);
      return { summary, prediction, lines: readoutLines(aim, summary, format, 'star', null) };
    };
    // A star of 2 solar masses at a hole of 10: below T21's TIDAL_MASS_RATIO_MIN (10), so the worker
    // makes no gas (T22 Rev 7) and the read-out must not promise a disruption.
    const heavy = { ...sun, mass: 2 };
    const orbiting = judge(10, heavy, 2e6, [0, Math.sqrt(1 / 2e6), 0]);
    expect(orbiting.summary.starVerdict).toBe('comparable');
    expect(orbiting.summary.starFate).toBeNull();
    expect(orbiting.lines).toContain(FATE_WORDS.comparable);
    const meeting = judge(10, heavy, 2e6, [-0.01, 0, 0]);
    expect(['captured', 'collision']).toContain(meeting.summary.outcome);
    expect(meeting.lines).toContain(COMPARABLE_MEET);
    expect(meeting.lines.join(' ')).not.toMatch(/torn apart/);
    // No tidal marker on its path either: the worker applies no tides to it (Codex review: a
    // 20-solar-mass star by a 10-solar-mass hole was given one).
    expect(meeting.prediction?.markers.some((m) => m.kind === 'tidal') ?? false).toBe(false);
    const big = { ...sun, mass: 20, radius: 6 * sun.radius };
    const bigPath = judge(10, big, 1.2e6, [-0.002, 0, 0]);
    expect(bigPath.prediction?.markers.some((m) => m.kind === 'tidal') ?? false).toBe(false);
    // Placement: the Codex review's case, a 20-solar-mass star 2.000 stellar radii from a 10-solar-mass
    // hole, was moved to 2.381 radii with a warning; it is left where it was put.
    const place: Vec3 = [2 * big.radius, 0, 0];
    const kept = keepOutsideTidal(place, { kind: 'star', mass: big.mass, radius: big.radius }, viewsOf([hole('H', 10)]), [0, 0, 1]);
    expect(kept.point).toEqual(place);
    expect(kept.hole).toBeNull();
    // A Sun two of its radii out is still moved out to three tidal radii, about 6.5 (Rev 3).
    expect(keepOutsideTidal([2 * sun.radius, 0, 0], { kind: 'star', mass: 1, radius: sun.radius }, viewsOf([hole('H', 10)]), [0, 0, 1]).hole).toBe('H');
    // ...while a Sun at the same hole, thrown in, gets one (the tidal radius, about 1e5 M).
    expect(judge(10, sun, 3.2e5, [-0.0015, 1e-6, 0]).prediction?.markers.some((m) => m.kind === 'tidal')).toBe(true);
    // A Sun at a hole of 1e9: above its Hills mass (about 1e8 without spin, Hills 1975), swallowed whole.
    const giant = judge(1e9, sun, 60, [-0.1, 0, 0]);
    expect(giant.summary.starVerdict).toBe('swallowed-whole');
    expect(giant.lines).toContain(FATE_WORDS['swallowed-whole']);
    // Not a plunge, turning round: the verdict is T21's fate at the path's closest approach,
    // with the worker's arguments (the hole alone, polytrope 3 for a G dwarf, plunges false).
    // From 60 M at 0.05 c inward, these tangential speeds turn at about 8.6, 17 and 50 M (measured
    // here): with the Sun's tidal radius at Sagittarius A* about 18 M, disrupted, partial, untouched.
    const seen = new Set<string>();
    for (const tangential of [0.4, 0.5, 0.8]) {
      const pass = judge(SGR_MASS, sun, 60, [-0.05, tangential * Math.sqrt(2 / 60), 0]);
      expect(pass.summary.outcome).not.toBe('captured');
      const rp = pass.summary.periapsis!;
      const expected = fate({ mass: sun.mass, radius: sun.radius, polytrope: 3 }, kerrHole(SGR_MASS, 0), rp, 1, false);
      expect(pass.summary.starFate).toBe(expected);
      expect(pass.summary.starVerdict).toBe(expected);
      expect(pass.lines).toContain(FATE_WORDS[expected]);
      seen.add(expected);
    }
    expect([...seen].sort()).toEqual(['disrupted', 'partial', 'untouched']);
    // The Sun at a hole of exactly ten solar masses is still a tidal encounter (the line is inclusive).
    expect(judge(10, sun, 2e6, [0, Math.sqrt(1 / 2e6), 0]).summary.starVerdict).not.toBe('comparable');
    // ...and thrown nearly straight at it, it is torn apart, not swallowed whole: off the geodesics
    // the worker judges by Newton's orbit of the pair (finite beta), and the tidal radius, about
    // 1e5 M, is far outside the horizon. Seen in the app: a press-and-drag at the 10 solar-mass hole
    // said "swallowed whole" while the worker resolved the star as `disrupted` with beta 1.9e9.
    const stellar = judge(10, sun, 3.2e5, [-0.0015, 1e-6, 0]);
    expect(stellar.summary.starFate).toBe('disrupted');
    expect(stellar.summary.starVerdict).toBe('disrupted');
    expect(stellar.lines).toContain(FATE_WORDS.disrupted);
  });

  it('falls back on Kepler\'s closest approach, and says so, when there is no predicted path', () => {
    const far = viewsOf([star('Sun', 1, R_SUN, [0, 0, 0])]);
    const earth = specOf({ kind: 'planet', type: 'earth-like' });
    const aim = solveAim({ bodies: far, spec: earth, pos: [AU, 0, 0], dir: [0, 1, 0], dragPx: 0.5 * DRAG_CIRCULAR_PX, normal: [0, 0, 1], snap: 'free', periapsisM: 10 });
    const summary = summarize(aim, earth, null, far);
    expect(summary.periapsisIsKepler).toBe(true);
    // Half of circular speed at apoapsis: a = r / (2 - 1/4), so the closest approach is r / 7.
    expect(summary.periapsis! / AU).toBeCloseTo(1 / 7, 5);
    expect(readoutLines(aim, summary, format, 'planet', 'Mars').join(' ')).toMatch(/by Kepler's laws.*Moved out of Mars/);
  });
});
