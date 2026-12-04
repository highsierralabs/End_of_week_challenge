// The long runs of plan T07's Checks: a thousand eccentric orbits, a century of the outer solar
// system, and whether stepping allocates. Run with `npm run check:task -- T07 --slow`; each test
// prints what it measured.
import { Session } from 'node:inspector';
import { describe, expect, it } from 'vitest';
import { type World } from '../../../src/contracts/sim';
import { DAY_S, SIM_TIME_S } from '../../../src/contracts/units';
import { PLANETS, planetState } from '../../../src/data/solarsystem';
import { inSimUnits } from '../../../src/data/types';
import { createIntegrator, newton, standardForces } from '../../../src/physics/nbody';
import { elementsFromState, meanFromTrue, orbitalPeriod, stateFromElements } from '../../../src/physics/orbits';
import { makeWorld, newtonianEnergy, pairWorld, relPos, relVel, type TestBody } from './world';

describe('IAS15 over long times', () => {
  it('keeps energy to 1e-12 and phase to 1e-8 rad over 1,000 periods at eccentricity 0.9', () => {
    // Plan T07, Checks. The exact answer is Kepler's: after 1,000 periods the body is back at
    // periapsis. Rein and Spiegel 2015 (section 3.2, "Brouwer's law"): with only rounding left,
    // the energy error grows as the square root of the number of steps and the phase error as
    // its 3/2 power.
    const mu = 1.3;
    const world = pairWorld({ mass: 1 }, { mass: 0.3 }, stateFromElements({ p: 0.19, e: 0.9, inc: 0, node: 0, argp: 0, nu: 0 }, mu));
    const integrator = createIntegrator(world, [newton()]);
    const e0 = newtonianEnergy(world);
    integrator.step(1000 * orbitalPeriod(1, mu));
    const energyError = Math.abs((newtonianEnergy(world) - e0) / e0);
    const el = elementsFromState(relPos(world, 1, 0), relVel(world, 1, 0), mu);
    let phase = meanFromTrue(el.nu, el.e);
    phase -= 2 * Math.PI * Math.round(phase / (2 * Math.PI));
    console.log(`1,000 periods at e = 0.9: relative energy error ${energyError.toExponential(2)}, phase error ${phase.toExponential(2)} rad, ${integrator.steps} steps (${(integrator.steps / 1000).toFixed(0)} per orbit), ${integrator.rejected} rejected, ${(integrator.evaluations / integrator.steps).toFixed(1)} force evaluations per step`);
    expect(energyError).toBeLessThan(1e-12);
    expect(Math.abs(phase)).toBeLessThan(1e-8);
  });

  it('keeps the energy of the outer solar system at rounding level for a century, with Jupiter where JPL\'s elements put it', () => {
    // The system of Rein and Spiegel's tests (their section 4.1): the Sun, Jupiter, Saturn,
    // Uranus, Neptune and Pluto, here from 1950 to 2050, inside the range the elements are
    // given for. Start and end are both T09's `planetState` (JPL, "Approximate Positions of the
    // Planets"). That page gives the formulae's error for Jupiter between 1800 and 2050 as 400
    // arcseconds in longitude (ssd.jpl.nasa.gov/planets/approx_pos.html, read 2026-12-04). A
    // start made from mean elements is itself off by that much in position and by as much again
    // in speed, so after eight orbits the integrated planet can only be expected within a few
    // times the figure: half a degree is asserted, and the measured difference is printed. The
    // sharp version of this check, from exact starting values, is in solar.test.ts.
    const ids = ['jupiter', 'saturn', 'uranus', 'neptune', 'pluto'] as const;
    const jd0 = 2433282.5;
    const jd1 = jd0 + 36525;
    const build = (): World => {
      const bodies: TestBody[] = [{ kind: 'star', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0] }];
      for (const id of ids) {
        const s = planetState(id, jd0);
        bodies.push({ kind: 'planet', mass: inSimUnits(PLANETS.find((p) => p.id === id)!.gm), pos: [s.pos[0], s.pos[1], s.pos[2]], vel: [s.vel[0], s.vel[1], s.vel[2]] });
      }
      return makeWorld(bodies);
    };
    const span = (36525 * DAY_S) / SIM_TIME_S;

    // Energy: Newtonian gravity alone has an exactly conserved energy to measure against.
    const newtonian = build();
    const e0 = newtonianEnergy(newtonian);
    const first = createIntegrator(newtonian, [newton()]);
    first.step(span);
    const energyError = Math.abs((newtonianEnergy(newtonian) - e0) / e0);

    // Position: all three laws, as the app runs it.
    const world = build();
    const second = createIntegrator(world, standardForces());
    second.step(span);
    const expected = planetState('jupiter', jd1);
    const got = relPos(world, 1, 0);
    const cos = (got[0] * expected.pos[0] + got[1] * expected.pos[1] + got[2] * expected.pos[2]) / (Math.hypot(...got) * Math.hypot(...expected.pos));
    const arcsec = (Math.acos(Math.min(1, cos)) * 648000) / Math.PI;
    console.log(`outer solar system, 100 years: relative energy error ${energyError.toExponential(2)} in ${first.steps} steps; Jupiter ${arcsec.toFixed(0)} arcseconds from the position its elements give (their stated accuracy: 400)`);
    expect(energyError).toBeLessThan(1e-14);
    expect(arcsec).toBeLessThan(1800);
  });
});

describe('stepping', () => {
  it('allocates nothing after warm-up', async () => {
    // Plan T07, Checks: "No allocation in `step` after warm-up (heap growth test, slow suite)".
    // Heap size by itself is too blunt (the test runner allocates all the time), so V8's
    // sampling heap profiler is asked which call sites allocated while `step` ran, and what is
    // counted is everything allocated beneath `step`. One allocation per force evaluation would
    // be thousands of bytes per step; a few tens, which is what is seen, is the profiler's own
    // granularity and one-off work of the engine. Three worlds: planets round a star with the
    // post-Newtonian weight saturated; the same with every pair inside the weight's blend band,
    // where weights.ts calls the contract's `lawWeights` (which builds an object: this checks
    // that the engine optimises it away); and probes on geodesics round a spinning hole.
    const planets = (scale: number): World => {
      const bodies: TestBody[] = [{ kind: 'star', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0] }];
      for (let k = 1; k <= 8; k++) {
        const r = scale * (1 + 0.3 * k);
        const v = Math.sqrt(1 / r);
        const phase = 1.7 * k;
        bodies.push({ kind: 'planet', mass: 1e-5 * k, pos: [r * Math.cos(phase), r * Math.sin(phase), 0], vel: [-v * Math.sin(phase), v * Math.cos(phase), 0] });
      }
      return makeWorld(bodies);
    };
    const probes = (): World => {
      const bodies: TestBody[] = [{ kind: 'blackhole', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0.3, 0, 0.6] }];
      for (let k = 1; k <= 8; k++) {
        const r = 10 + 200 * k;
        const v = Math.sqrt(1 / r);
        bodies.push({ kind: 'probe', mass: 0, pos: [r, 0, 0.1 * r], vel: [0, v, 0] });
      }
      return makeWorld(bodies);
    };
    const cases: [string, World, number][] = [
      ['weights saturated', planets(1e8), 2 * Math.PI * Math.sqrt(1e24)],
      ['weights in the blend band', planets(3e9), 2 * Math.PI * Math.sqrt(27e27)],
      ['geodesics of a spinning hole', probes(), 2 * Math.PI * Math.sqrt(210 ** 3)],
    ];
    const session = new Session();
    session.connect();
    const post = <T>(method: string, params?: object): Promise<T> => new Promise((resolve, reject) => {
      (session.post as (m: string, p: object | undefined, cb: (err: Error | null, result: T) => void) => void)(method, params, (err, result) => (err ? reject(err) : resolve(result)));
    });
    interface Node { callFrame: { functionName: string; url: string }; selfSize: number; children: Node[] }
    try {
      for (const [name, world, period] of cases) {
        const integrator = createIntegrator(world, standardForces());
        integrator.step(20 * period);
        const stepsBefore = integrator.steps;
        await post('HeapProfiler.startSampling', { samplingInterval: 128 });
        integrator.step(world.t + 60 * period);
        const { profile } = await post<{ profile: { head: Node } }>('HeapProfiler.stopSampling');
        let bytes = 0;
        const walk = (node: Node, underStep: boolean): void => {
          const inside = underStep || (node.callFrame.functionName === 'step' && node.callFrame.url.includes('ias15'));
          if (inside) bytes += node.selfSize;
          for (const child of node.children) walk(child, inside);
        };
        walk(profile.head, false);
        const steps = integrator.steps - stepsBefore;
        console.log(`allocation while stepping, ${name}: ${(bytes / steps).toFixed(1)} bytes per step over ${steps} steps (${(integrator.evaluations / integrator.steps).toFixed(1)} force evaluations per step)`);
        expect(steps).toBeGreaterThan(500);
        expect(bytes / steps).toBeLessThan(256);
      }
    } finally {
      session.disconnect();
    }
  });
});
