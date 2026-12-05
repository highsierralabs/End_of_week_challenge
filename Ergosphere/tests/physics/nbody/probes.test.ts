// A probe is a test body (plan T07, Rev 5): it falls in every field and pulls on nothing,
// whatever mass the scene gives it. Each force law is checked on its own and together.
import { describe, expect, it } from 'vitest';
import { diagnostics, kerrGeodesic, newton, pnPairs, standardForces, type Force } from '../../../src/physics/nbody';
import { geodesicAccel } from '../../../src/physics/kerr/geodesic';
import { kerrHole } from '../../../src/physics/kerr/field';
import { makeWorld } from './world';

function accel(forces: readonly Force[], world: ReturnType<typeof makeWorld>): Float64Array {
  const out = new Float64Array(3 * world.count);
  for (const f of forces) f.accel(world, out);
  return out;
}

describe('a probe with mass', () => {
  it('does not pull a planet under Newton\'s law, and is pulled as before', () => {
    // Codex review repro: a unit-mass probe 1e6 from a stationary unit planet accelerated the
    // planet at 9.99991e-13 (that is m / d^2 = 1e-12, less the far geodesic band's share).
    const w = makeWorld([
      { kind: 'planet', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0] },
      { kind: 'probe', mass: 1, pos: [1e6, 0, 0], vel: [0, 0, 0] },
    ]);
    const a = accel([newton()], w);
    console.log(`planet pulled by probe: ${Math.hypot(a[0]!, a[1]!, a[2]!).toExponential(6)}; probe pulled by planet: ${a[3]!.toExponential(6)}`);
    expect([a[0], a[1], a[2]]).toEqual([0, 0, 0]);
    // Newton: the probe falls towards the planet at m / d^2.
    expect(a[3]! / -1e-12).toBeCloseTo(1, 12);
  });

  it('gives a hole no reaction under the geodesic law and moves on the hole\'s own geodesic', () => {
    // A probe of 1 solar mass next to a hole of 10: as a body it would be far too heavy to be a
    // test body (LIGHT_RATIO), but a probe is one at any mass.
    const pos: [number, number, number] = [30, 4, -2];
    const vel: [number, number, number] = [-0.05, 0.15, 0.01];
    const w = makeWorld([
      { kind: 'blackhole', mass: 10, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0.7] },
      { kind: 'probe', mass: 1, pos, vel },
    ]);
    const a = accel(standardForces(), w);
    expect([a[0], a[1], a[2]]).toEqual([0, 0, 0]);
    // The probe's acceleration is the geodesic one of the hole alone (plan T02), not of the pair.
    const g = geodesicAccel(pos, vel, kerrHole(10, 0.7));
    for (let c = 0; c < 3; c++) expect(a[3 + c]! / g[c]!).toBeCloseTo(1, 12);
    const only = accel([kerrGeodesic()], w);
    expect([only[0], only[1], only[2]]).toEqual([0, 0, 0]);
  });

  it('gives no post-Newtonian reaction either, and takes the test-body limit of the corrections', () => {
    // Two compact stars would get post-Newtonian pair terms; a probe in the pair takes the whole
    // correction with nu = 0 and its partner none (Blanchet, Living Rev. Relativ., eq 357, with
    // m2 -> 0).
    const w = makeWorld([
      { kind: 'star', mass: 1, pos: [0, 0, 0], vel: [0, 0, 0] },
      { kind: 'probe', mass: 1, pos: [20, 0, 0], vel: [0, 0.2, 0] },
    ]);
    const a = accel([pnPairs()], w);
    expect([a[0], a[1], a[2]]).toEqual([0, 0, 0]);
    expect(Math.hypot(a[3]!, a[4]!, a[5]!)).toBeGreaterThan(0);
  });

  it('is left out of the conserved totals', () => {
    const w = makeWorld([
      { kind: 'planet', mass: 2, pos: [0, 0, 0], vel: [0, 0.1, 0] },
      { kind: 'probe', mass: 1, pos: [10, 0, 0], vel: [0, 0.3, 0] },
    ]);
    const d = diagnostics(w);
    expect(d.momentum).toEqual([0, 0.2, 0]);
    expect(d.energy).toBeCloseTo(0.5 * 2 * 0.01, 15);
  });
});
