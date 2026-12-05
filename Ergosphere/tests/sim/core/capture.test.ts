// What a hole gains when it swallows a light body in an unusual state (plan T08, Rev 4): a state
// faster than light, which the metric functions cannot turn into a momentum, and a valid state of
// negative energy inside a spinning hole's ergosphere, which really does make the hole lighter.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { type SimEvent, type World } from '../../../src/contracts/sim';
import { kerrHole } from '../../../src/physics/kerr/field';
import { constantsOfMotion, momentumFromVelocity, properTimeRate } from '../../../src/physics/kerr/geodesic';
import { horizonRadius } from '../../../src/physics/kerr/radii';
import { collide, swallow } from '../../../src/sim/core/absorb';
import { createWorld } from '../../../src/sim/core/world';
import { coreWith, hole, planet, probe, run, sceneOf } from './scenes';

function worldOf(...bodies: Parameters<World['addBody']>[0][]): World {
  const w = createWorld();
  for (const b of bodies) w.addBody(b);
  return w;
}

/** Horizon area over 8 pi, M^2 + sqrt(M^4 - J^2), of a hole of mass `m` and spin `chi`. */
const area = (m: number, chi: number): number => m * m * (1 + Math.sqrt(1 - chi * chi));

describe('capture states the geodesic constants cannot describe', () => {
  it('rejects a faster-than-light capture state: the hole takes the rest mass, and a notice says so', () => {
    // Codex review repro: a unit hole without spin, a 1e-6 planet at r = 1.99 M (inside the
    // horizon at 2 M) moving at (-0.3, 0.9, 0). There 1 - v^2 - 2H (1 + l.v)^2 =
    // 0.1 - 2 (1/1.99)(0.49) < 0: not slower than light. Before Rev 4 the momentum's floor of
    // 1e-300 made E = 2.9648e149 and the hole 2.9648e143 solar masses after one step.
    const pos: Vec3 = [1.99, 0, 0];
    const vel: Vec3 = [-0.3, 0.9, 0];
    expect(properTimeRate(pos, vel, kerrHole(1, 0))).toBe(0);
    const core = coreWith(sceneOf([hole('h', 1), planet('rock', 1e-6, pos, vel)]));
    const snap = run(core, 1e-3);
    const events: SimEvent[] = [...snap.events];
    console.log(`invalid capture: hole mass after = ${core.world.mass[0]!.toPrecision(12)}, events ${events.map((e) => e.type).join(',')}`);
    expect(core.world.count).toBe(1);
    expect(core.world.mass[0]).toBeCloseTo(1 + 1e-6, 15);
    expect(events.map((e) => e.type)).toEqual(['notice', 'capture']);
    const notice = events[0] as Extract<SimEvent, { type: 'notice' }>;
    expect(notice.reason).toContain('speed of light');
    expect((events[1] as Extract<SimEvent, { type: 'capture' }>).mass).toBeCloseTo(1e-6, 18);
    for (const x of snap.state) expect(Number.isFinite(x)).toBe(true);
  });

  it('applies a negative Killing energy with its sign: Penrose-process infall makes the hole lighter', () => {
    // A unit hole with chi = 0.99 along z; a 1e-6 planet at (1.7, 0, 0) in Kerr-Schild
    // coordinates, r = 1.38 M on the equator, inside the ergosphere (r < 2 M) and outside the
    // horizon (r+ = 1.141 M), moving against the spin at (-0.4, -0.1, 0). That velocity is
    // slower than light there (dtau/dt = 0.229) and has E = -0.266, L_z = -5.34 (plan T02's
    // constants). Negative-energy timelike states exist only inside the ergosphere (Penrose
    // 1969; Bardeen, Press and Teukolsky 1972, ApJ 178, 347, section IV), and swallowing one
    // changes the hole by dM = E dm, dJ = L dm. Before Rev 4 the hole gained +1e-6 instead.
    const kerr = kerrHole(1, 0.99);
    const pos: Vec3 = [1.7, 0, 0];
    const vel: Vec3 = [-0.4, -0.1, 0];
    const m = 1e-6;
    expect(properTimeRate(pos, vel, kerr)).toBeGreaterThan(0.2);
    const k = constantsOfMotion(pos, momentumFromVelocity(pos, vel, kerr), kerr);
    expect(k.energy).toBeLessThan(-0.2);
    expect(k.mu2).toBeCloseTo(1, 9);
    const w = worldOf(hole('h', 1, [0, 0, 0], [0, 0, 0], [0, 0, 0.99]), planet('rock', m, pos, vel));
    const notices: string[] = [];
    const gained = swallow(w, 0, 1, (r) => notices.push(r));
    console.log(`Penrose capture: E = ${k.energy.toFixed(6)}, L_z = ${k.lz.toFixed(6)}, hole mass change = ${gained.toExponential(6)}`);
    expect(notices).toEqual([]);
    expect(gained / m).toBeCloseTo(k.energy, 12);
    expect(w.mass[0]).toBeCloseTo(1 + m * k.energy, 15);
    expect(w.mass[0]).toBeLessThan(1);
    const jz = w.chi[2]! * w.mass[0]! * w.mass[0]!;
    expect((jz - 0.99) / m).toBeCloseTo(k.lz, 9);
    // Christodoulou 1970 (Phys. Rev. Lett. 25, 1596): E - Omega_H L_z >= 0 for a body that
    // reaches the horizon, so the area, and the irreducible mass, does not fall.
    const omegaH = 0.99 / (2 * horizonRadius(kerr));
    expect(k.energy - omegaH * k.lz).toBeGreaterThan(0);
    expect(area(w.mass[0]!, w.chi[2]!)).toBeGreaterThan(area(1, 0.99));
  });
});

describe('a probe with mass (plan T07 Rev 5: its mass is cosmetic)', () => {
  it('brings a hole nothing when swallowed, and moves nothing it hits', () => {
    const w = worldOf(hole('h', 10, [0, 0, 0], [0, 0, 0], [0, 0, 0.5]), { ...probe('p', [15, 0, 0], [0, 0.3, 0]), mass: 1 });
    expect(swallow(w, 0, 1)).toBe(0);
    expect(w.mass[0]).toBe(10);
    expect(Array.from(w.vel.subarray(0, 3))).toEqual([0, 0, 0]);
    expect(Array.from(w.pos.subarray(0, 3))).toEqual([0, 0, 0]);
    expect(w.chi[2]).toBe(0.5);

    const v = worldOf(planet('rock', 1e-6, [0, 0, 0], [0, 0, 0], 1), { ...probe('q', [0.5, 0, 0], [0.2, 0, 0]), mass: 1 });
    collide(v, 0, 1);
    expect(v.mass[0]).toBe(1e-6);
    expect(Array.from(v.vel.subarray(0, 3))).toEqual([0, 0, 0]);
  });

  it('is the body removed when it runs into a planet, even when its stored mass is larger', () => {
    const core = coreWith(sceneOf([planet('rock', 1e-6, [0, 0, 0], [0, 0, 0], 1), { ...probe('q', [3, 0, 0], [-0.5, 0, 0]), mass: 1 }]));
    const snap = run(core, 10);
    expect(snap.events).toContainEqual(expect.objectContaining({ type: 'collision', survivorId: 'rock', absorbedId: 'q' }));
    expect(core.world.count).toBe(1);
    expect(core.world.mass[0]).toBe(1e-6);
  });
});
