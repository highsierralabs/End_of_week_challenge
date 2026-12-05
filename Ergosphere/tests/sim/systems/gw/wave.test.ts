// The wave system on the real core (plan T25's checks): the history of a circular binary is a
// clean sinusoid at twice the orbital frequency with the textbook amplitude, an eccentric one
// is right sample by sample, the grid follows the fastest orbit that matters, and the payload
// is what the displays expect.
import { describe, expect, it } from 'vitest';
import { GW_STRIDE, sampleQ2, strainAt } from '../../../../src/contracts/gw';
import { type Scene } from '../../../../src/contracts/scene';
import { OFF_POS, OFF_VEL, vecOf, type SimSnapshot } from '../../../../src/contracts/sim';
import { SimCore } from '../../../../src/sim/core/core';
import { GW_CAPACITY, GW_SAMPLES_PER_ORBIT, waveSystemDef } from '../../../../src/sim/systems/gw/engine';
import { GW_SYSTEM_ID, isGwExtra, type GwExtra } from '../../../../src/sim/systems/gw/wire';
import { planet, run, sceneOf, star } from '../../core/scenes';

function waveCore(scene: Scene): SimCore {
  const core = new SimCore({ systems: [waveSystemDef] });
  core.handle({ type: 'load', scene });
  return core;
}

function gwOf(snap: SimSnapshot): GwExtra {
  const g = snap.extras[GW_SYSTEM_ID];
  if (!isGwExtra(g)) throw new Error('no wave history in the snapshot');
  return g;
}

/** Two stars on a Kepler orbit in the x-y plane, starting at the closest point on the x axis, centre of mass at rest. */
function binary(m1: number, m2: number, periapsis: number, e = 0): { scene: Scene; period: number; omega: number; a: number } {
  const m = m1 + m2;
  const a = periapsis / (1 - e);
  const v = Math.sqrt((m * (1 + e)) / periapsis);
  const omega = Math.sqrt(m / (a * a * a));
  const f1 = m2 / m;
  const f2 = -m1 / m;
  const scene = sceneOf([
    star('one', m1, [f1 * periapsis, 0, 0], [0, f1 * v, 0], 1e3),
    star('two', m2, [f2 * periapsis, 0, 0], [0, f2 * v, 0], 1e3),
  ]);
  return { scene, period: (2 * Math.PI) / omega, omega, a };
}

/** Advance in `slices` equal parts to `until`. */
function runSliced(core: SimCore, until: number, slices: number): SimSnapshot {
  const t0 = core.world.t;
  let snap = run(core, t0);
  for (let k = 1; k <= slices; k++) snap = run(core, t0 + ((until - t0) * k) / slices);
  return snap;
}

describe('wave history: a circular binary', () => {
  const m1 = 2;
  const m2 = 1;
  const r = 1e8;
  const { scene, period, omega } = binary(m1, m2, r);
  const mu = (m1 * m2) / (m1 + m2);
  // The amplitude of the rotating quadrupole, 2 mu (M Omega)^(2/3): plan T24's `amplitudeAt`
  // is defined by it ("the strain face-on at distance D is 2 A / D"), and for a Kepler orbit it
  // is 2 mu r^2 Omega^2.
  const amplitude = 2 * mu * Math.pow((m1 + m2) * omega, 2 / 3);

  it('is a clean sinusoid at twice the orbital frequency with that amplitude', () => {
    const core = waveCore(scene);
    const g = gwOf(runSliced(core, 3 * period, 30));
    // 64 samples an orbit, from the first step on.
    expect(Math.abs(g.dt / (period / GW_SAMPLES_PER_ORBIT) - 1)).toBeLessThan(1e-6);
    expect(g.t0).toBe(0);
    expect(g.count).toBeGreaterThanOrEqual(3 * GW_SAMPLES_PER_ORBIT);
    expect(g.count).toBeLessThanOrEqual(3 * GW_SAMPLES_PER_ORBIT + 1);
    expect(g.q2.length).toBe(g.count * GW_STRIDE);
    let worst = 0;
    for (let k = 0; k < g.count; k++) {
      const phase = 2 * omega * (g.t0 + k * g.dt);
      // d2/dt2 of mu r^2 (cos^2, cos sin, sin^2): -A cos 2phi, -A sin 2phi, +A cos 2phi.
      const want = [-amplitude * Math.cos(phase), -amplitude * Math.sin(phase), 0, amplitude * Math.cos(phase), 0, 0];
      for (let c = 0; c < GW_STRIDE; c++) worst = Math.max(worst, Math.abs(g.q2[k * GW_STRIDE + c]! - want[c]!) / amplitude);
    }
    console.log(`circular binary: worst sample error ${worst.toExponential(2)} of the amplitude over ${g.count} samples`);
    // The post-Newtonian terms are on at this separation, of relative size M / r = 3e-8: they
    // turn the orbit that much faster than Kepler's, which over three orbits (38 radians of
    // wave phase) is a few millionths. The samples are stored in single precision, 6e-8.
    expect(worst).toBeLessThan(2e-5);
  });

  it('gives the textbook strain 4 Mc^(5/3) (pi f)^(2/3) / D through the contract\'s reader', () => {
    const core = waveCore(scene);
    const g = gwOf(runSliced(core, 2 * period, 20));
    // The same formula plan T24's tests hold the quadrupole functions to (h_ij = (2 / D) Q2_ij,
    // Blanchet's equation 2 with G = c = 1, for a circular orbit): pi f is the orbital Omega.
    const distance = 1e20;
    const chirp = Math.pow(m1 * m2, 0.6) / Math.pow(m1 + m2, 0.2);
    const textbook = (4 * Math.pow(chirp, 5 / 3) * Math.pow(omega, 2 / 3)) / distance;
    let plus = 0;
    let cross = 0;
    let edge = 0;
    for (let t = 0.5 * period; t < 1.5 * period; t += period / 997) {
      const faceOn = strainAt(g, { distance, inclination: 0, azimuth: 0 }, t);
      plus = Math.max(plus, Math.abs(faceOn.plus));
      cross = Math.max(cross, Math.abs(faceOn.cross));
      edge = Math.max(edge, Math.abs(strainAt(g, { distance, inclination: Math.PI / 2, azimuth: 0 }, t).plus));
    }
    // Read by straight lines between 32 samples a cycle: within half a percent.
    expect(Math.abs(plus / textbook - 1)).toBeLessThan(5e-3);
    expect(Math.abs(cross / textbook - 1)).toBeLessThan(5e-3);
    // Edge on, (1 + cos^2 i) / 2 = 1/2.
    expect(Math.abs(edge / textbook - 0.5)).toBeLessThan(5e-3);
  });

  it('reports Peters\' power and twice the orbital frequency', () => {
    const core = waveCore(scene);
    const g = gwOf(runSliced(core, 1.5 * period, 15));
    // (32/5) mu^2 M^3 / r^5 for a circular orbit (Peters and Mathews 1963; plan T07's
    // petersDaDt, from Weisberg and Huang 2016 equation 22, is this power over the orbit's
    // energy, and plan T24's tests hold `radiatedPower` to it).
    const peters = (6.4 * mu * mu * (m1 + m2) ** 3) / r ** 5;
    console.log(`circular binary: reported power over Peters' ${(g.power / peters).toFixed(5)}`);
    expect(Math.abs(g.power / peters - 1)).toBeLessThan(5e-3);
    expect(Math.abs(g.waveOmega / (2 * omega) - 1)).toBeLessThan(1e-6);
  });

  it('is taken about the barycentre, wherever that is and however it moves', () => {
    // The same binary far from the origin and drifting: the history must not change.
    const still = gwOf(runSliced(waveCore(scene), period, 10));
    const shift = [3e9, -2e9, 1e9] as const;
    const drift = [1e-3, 2e-3, -5e-4] as const;
    const moved = sceneOf(scene.bodies.map((b) => ({ ...b, pos: [b.pos[0] + shift[0], b.pos[1] + shift[1], b.pos[2] + shift[2]], vel: [b.vel[0] + drift[0], b.vel[1] + drift[1], b.vel[2] + drift[2]] })));
    const g = gwOf(runSliced(waveCore(moved), period, 10));
    expect(g.count).toBe(still.count);
    let worst = 0;
    for (let i = 0; i < g.q2.length; i++) worst = Math.max(worst, Math.abs(g.q2[i]! - still.q2[i]!) / amplitude);
    // Positions 30 times the orbit's size from the origin cost that much of the 16 digits.
    expect(worst).toBeLessThan(1e-5);
    // The origin handed out is the barycentre now.
    for (let c = 0; c < 3; c++) expect(g.origin[c]).toBeCloseTo(shift[c]! + drift[c]! * period, 3);
  });
});

describe('wave history: any orbit', () => {
  it('matches the quadrupole formula sample by sample round an eccentric orbit', () => {
    const m1 = 1;
    const m2 = 0.4;
    const { scene, period } = binary(m1, m2, 1e8, 0.6);
    const g = gwOf(runSliced(waveCore(scene), 1.25 * period, 9));
    // An independent look: a second core stopped exactly at a sample's time, and Newton's
    // acceleration there (the post-Newtonian part is 1e-8 of it).
    const mu = (m1 * m2) / (m1 + m2);
    const probe = waveCore(scene);
    let worst = 0;
    let scale = 0;
    for (let k = 0; k < g.count; k++) scale = Math.max(scale, Math.abs(g.q2[k * GW_STRIDE]!));
    let checked = 0;
    for (let k = 3; k < g.count; k += 7) {
      const snap = run(probe, g.t0 + k * g.dt);
      const x = vecOf(snap, 0, OFF_POS).map((v, c) => v - vecOf(snap, 1, OFF_POS)[c]!);
      const v = vecOf(snap, 0, OFF_VEL).map((u, c) => u - vecOf(snap, 1, OFF_VEL)[c]!);
      const d = Math.hypot(x[0]!, x[1]!, x[2]!);
      const a = x.map((xi) => (-(m1 + m2) * xi) / d ** 3);
      const want = [
        2 * mu * (a[0]! * x[0]! + v[0]! * v[0]!),
        mu * (a[0]! * x[1]! + a[1]! * x[0]! + 2 * v[0]! * v[1]!),
        0,
        2 * mu * (a[1]! * x[1]! + v[1]! * v[1]!),
        0,
        0,
      ];
      for (let c = 0; c < GW_STRIDE; c++) worst = Math.max(worst, Math.abs(g.q2[k * GW_STRIDE + c]! - want[c]!) / scale);
      checked++;
    }
    console.log(`eccentric binary (e = 0.6): worst error ${worst.toExponential(2)} of the peak over ${checked} samples`);
    expect(checked).toBeGreaterThan(8);
    expect(worst).toBeLessThan(1e-5);
  });

  it('holds zeros, never NaN, for a body alone', () => {
    const core = waveCore(sceneOf([star('alone', 1, [5, 5, 5], [0.01, 0, 0])]));
    const g = gwOf(runSliced(core, 1e6, 5));
    expect(g.count).toBeGreaterThan(0);
    expect(g.count).toBeLessThanOrEqual(GW_CAPACITY);
    expect(g.q2.every((v) => v === 0)).toBe(true);
    expect(g.power).toBe(0);
    expect(g.waveOmega).toBe(0);
    // An empty scene, too: the clock moves and there is nothing to record.
    const empty = waveCore(sceneOf([]));
    const none = gwOf(runSliced(empty, 1e6, 3));
    expect(none.count).toBe(0);
    expect(Number.isFinite(none.dt) && none.dt > 0).toBe(true);
  });

  it('gives the same history for the same commands', () => {
    const { scene, period } = binary(1, 0.4, 1e8, 0.6);
    const a = gwOf(runSliced(waveCore(scene), 2.2 * period, 13));
    const b = gwOf(runSliced(waveCore(scene), 2.2 * period, 13));
    expect(a.count).toBe(b.count);
    expect(a.dt).toBe(b.dt);
    expect(Array.from(a.q2)).toEqual(Array.from(b.q2));
  });
});

describe('wave history: the grid follows the fastest orbit that matters', () => {
  it('refines at once when a faster pair appears, keeping the power, and coarsens only when the fast part has aged out', () => {
    const wide = binary(1, 1, 1e9);
    const core = waveCore(wide.scene);
    const before = gwOf(runSliced(core, 1.5 * wide.period, 12));
    expect(Math.abs(before.dt / (wide.period / GW_SAMPLES_PER_ORBIT) - 1)).toBeLessThan(1e-6);
    // A second pair, far off, twenty times faster: Kepler's law gives its separation.
    const fastPeriod = wide.period / 20;
    const sep = Math.cbrt((fastPeriod / (2 * Math.PI)) ** 2);
    const v = Math.sqrt(1 / sep) / 2;
    core.handle({ type: 'addBody', body: star('three', 0.5, [5e10 + sep / 2, 0, 0], [0, v, 0], 1e3) });
    core.handle({ type: 'addBody', body: star('four', 0.5, [5e10 - sep / 2, 0, 0], [0, -v, 0], 1e3) });
    const tAdded = core.world.t;
    const after = gwOf(runSliced(core, tAdded + 0.05 * wide.period, 2));
    expect(after.epoch).toBeGreaterThan(before.epoch);
    expect(Math.abs(after.dt / (fastPeriod / GW_SAMPLES_PER_ORBIT) - 1)).toBeLessThan(1e-6);
    // Everything the old grid held is still there (it fits), and still carries its power.
    expect(after.t0).toBeLessThanOrEqual(before.t0 + after.dt);
    const meanSquare = (g: GwExtra, from: number, to: number): number => {
      const s: number[] = [];
      let sum = 0;
      let n = 0;
      for (let t = from; t <= to; t += wide.period / 1000) {
        if (!sampleQ2(g, t, s)) continue;
        for (let c = 0; c < GW_STRIDE; c++) sum += s[c]! * s[c]!;
        n++;
      }
      return sum / n;
    };
    // Compared up to the old grid's last sample: after it the scene is a different one.
    const last = before.t0 + (before.count - 1) * before.dt;
    const ratio = meanSquare(after, 0.2 * wide.period, last) / meanSquare(before, 0.2 * wide.period, last);
    console.log(`regrid in the system, 20 times finer: power ratio ${ratio.toFixed(5)}`);
    expect(Math.abs(ratio - 1)).toBeLessThan(0.01);

    // The fast pair goes. One slow orbit later the fine grid is kept: its history is not yet stale.
    core.handle({ type: 'removeBody', id: 'three' });
    core.handle({ type: 'removeBody', id: 'four' });
    const tRemoved = core.world.t;
    const kept = gwOf(runSliced(core, tRemoved + wide.period, 8));
    expect(kept.dt).toBe(after.dt);
    // The ring spans 4096 fine samples, 3.2 slow orbits. After that the slow grid returns.
    const back = gwOf(runSliced(core, tRemoved + 3.6 * wide.period, 20));
    expect(back.dt).toBeGreaterThan(10 * after.dt);
    expect(back.dt).toBeLessThanOrEqual((wide.period / GW_SAMPLES_PER_ORBIT) * 1.001);
  });

  it('is not set by a fast pair too faint to matter', () => {
    const { scene, period } = binary(1, 1, 1e8);
    // A moon of a billionth of a solar mass close round the first star: its orbit is 180 times
    // faster, and its share of the radiated power about 1e-10.
    const one = scene.bodies[0]!;
    const d = 2e6;
    const moon = planet('moon', 1e-9, [one.pos[0] + d, 0, 0], [0, one.vel[1] + Math.sqrt(1 / d), 0], 1);
    const core = waveCore(sceneOf([...scene.bodies, moon]));
    const g = gwOf(runSliced(core, 0.3 * period, 4));
    expect(Math.abs(g.dt / (period / GW_SAMPLES_PER_ORBIT) - 1)).toBeLessThan(1e-6);
  });
});

describe('wave history: the payload', () => {
  it('is the contract\'s history, sent again unchanged while nothing moves, and says how much is new', () => {
    const { scene, period } = binary(2, 1, 1e8);
    const core = waveCore(scene);
    const first = run(core, 0);
    const g0 = gwOf(first);
    expect(g0.count).toBe(0);
    const g1 = gwOf(run(core, 0.5 * period));
    // What the state store (plan T13) asks of `extras.gw` before it takes it as the history.
    expect(typeof g1.dt === 'number' && typeof g1.t0 === 'number' && typeof g1.count === 'number' && g1.q2 instanceof Float32Array && Array.isArray(g1.origin)).toBe(true);
    expect(g1.capacity).toBe(GW_CAPACITY);
    expect(g1.appended).toBe(g1.count);
    // Paused: the very same object, so "did it change" is one comparison.
    expect(gwOf(run(core, 0.5 * period))).toBe(g1);
    const g2 = gwOf(run(core, 0.75 * period));
    expect(g2).not.toBe(g1);
    expect(g2.epoch).toBe(g1.epoch);
    expect(g2.appended).toBe(g2.count - g1.count);
    expect(g2.appended).toBeGreaterThan(0);
    // The old samples are the same numbers; the earlier payload was not written over.
    expect(Array.from(g2.q2.subarray(0, g1.q2.length))).toEqual(Array.from(g1.q2));
    // It crosses a message port.
    const copy = structuredClone(g2);
    expect(copy.count).toBe(g2.count);
    expect(Array.from(copy.q2)).toEqual(Array.from(g2.q2));
  });

  it('keeps only the newest samples once the ring is full', () => {
    const { scene, period } = binary(2, 1, 1e8);
    const core = waveCore(scene);
    const orbits = GW_CAPACITY / GW_SAMPLES_PER_ORBIT + 3;
    const g = gwOf(runSliced(core, orbits * period, 40));
    expect(g.count).toBe(GW_CAPACITY);
    expect(g.t0 + (g.count - 1) * g.dt).toBeLessThanOrEqual(orbits * period);
    expect(g.t0 + g.count * g.dt).toBeGreaterThan(orbits * period);
    expect(g.t0).toBeGreaterThan(2.9 * period);
  });
});
