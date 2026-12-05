// The predicted path against the simulation itself (plan T20's check): for two bodies the
// prediction must be the worker's answer, and with other bodies moving it must be inside what
// its label admits to.
import { describe, expect, it } from 'vitest';
import { norm, sub, type Vec3 } from '../../src/contracts/math';
import { type Body } from '../../src/contracts/scene';
import { OFF_POS, indexOfBody, vecOf } from '../../src/contracts/sim';
import { R_SUN_M, SIM_LENGTH_M } from '../../src/contracts/units';
import { tidalRadius } from '../../src/physics/tidal/tidal';
import { MAX_OTHERS, createPredictor, predictionSpan, type Prediction } from '../../src/interact/predict';
import { coreWith, run } from '../sim/core/scenes';
import { AU, SGR_MASS, hole, planetBody, sceneOf, star, viewsOf } from './fixtures';

const R_SUN = R_SUN_M / SIM_LENGTH_M;

/**
 * The worst distance between the predicted path and the worker's, relative to the reference
 * body, over the whole path, as a fraction of `scale`. The worker is advanced to each predicted
 * point's own time (every `stride`-th point), which it reaches exactly.
 */
function worstDifference(scene: readonly Body[], thrown: Body, refId: string, p: Prediction, scale: number, stride: number): number {
  const core = coreWith(sceneOf(scene));
  core.handle({ type: 'addBody', body: thrown });
  let worst = 0;
  for (let k = stride; k < p.count; k += stride) {
    const snap = run(core, p.times[k]!);
    const a = vecOf(snap, indexOfBody(snap, thrown.id), OFF_POS);
    const b = vecOf(snap, indexOfBody(snap, refId), OFF_POS);
    const predicted: Vec3 = [p.points[3 * k]!, p.points[3 * k + 1]!, p.points[3 * k + 2]!];
    worst = Math.max(worst, norm(sub(sub(a, b), predicted)) / scale);
  }
  return worst;
}

describe('the predicted path, two bodies', () => {
  it('agrees with the worker to 1e-6 over one orbit of a star about Sagittarius A*, on the hole\'s geodesics', () => {
    const r0 = 400 * SGR_MASS;
    const v = 0.8 * Math.sqrt(SGR_MASS / r0);
    const scene = [hole('sgr', SGR_MASS)];
    const thrown = star('new', 1, R_SUN, [r0, 0, 0], [0, v, 0]);
    const p = createPredictor().predict({ bodies: viewsOf(scene), thrown, refId: 'sgr' });
    expect(p.end).toBe('time');
    expect(p.refId).toBe('sgr');
    // The path covers more than one whole orbit: it comes back to where it began.
    const span = predictionSpan(r0, v, SGR_MASS + 1);
    expect(span.bound).toBe(true);
    expect(p.span).toBeCloseTo(span.span, 6);
    const worst = worstDifference(scene, thrown, 'sgr', p, r0, 5);
    console.log(`star about Sgr A*: ${p.count} points, ${p.steps} steps, worst difference ${worst.toExponential(2)} of the starting distance`);
    expect(worst).toBeLessThan(1e-6);
    // It is an eccentric orbit that this test follows, not a circle.
    expect(p.periapsis).not.toBeNull();
    expect(p.periapsis! / r0).toBeLessThan(0.5);
  });

  it('agrees with the worker to 1e-6 for two bodies of comparable mass, where both move', () => {
    // A hole of 30 solar masses thrown round one of 60: the heavier one recoils.
    const r0 = 5e4;
    const mu = 90;
    const v = 1.1 * Math.sqrt(mu / r0);
    const scene = [hole('big', 60)];
    const thrown = hole('new', 30, [r0, 0, 0], [0, v, 0]);
    const p = createPredictor().predict({ bodies: viewsOf(scene), thrown, refId: 'big' });
    expect(p.end).toBe('time');
    const worst = worstDifference(scene, thrown, 'big', p, r0, 5);
    console.log(`30 about 60 solar masses: ${p.count} points, worst difference ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(1e-6);
  });

  it('agrees with the worker to 1e-6 for a planet thrown round a star, a Kepler orbit', () => {
    const scene = [star('sun', 1, R_SUN, [0, 0, 0])];
    const v = 1.2 * Math.sqrt((1 + 9.5e-4) / AU);
    const thrown = planetBody('new', 9.5e-4, 48000, [AU, 0, 0], [0, v, 0]);
    const p = createPredictor().predict({ bodies: viewsOf(scene), thrown, refId: 'sun' });
    const worst = worstDifference(scene, thrown, 'sun', p, AU, 5);
    console.log(`planet about a star: ${p.count} points, worst difference ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(1e-6);
  });

  it('gives the same path twice, and the same from a predictor that was used for something else', () => {
    const scene = viewsOf([hole('sgr', SGR_MASS)]);
    const thrown = star('new', 1, R_SUN, [300 * SGR_MASS, 0, 0], [0, 0.03, 0.004]);
    const one = createPredictor();
    const a = one.predict({ bodies: scene, thrown, refId: 'sgr' });
    one.predict({ bodies: viewsOf([star('sun', 1, R_SUN, [0, 0, 0])]), thrown: planetBody('p', 1e-6, 4000, [AU, 0, 0], [0, 1e-4, 0]), refId: 'sun' });
    const b = one.predict({ bodies: scene, thrown, refId: 'sgr' });
    const c = createPredictor().predict({ bodies: scene, thrown, refId: 'sgr' });
    expect(Array.from(b.points)).toEqual(Array.from(a.points));
    expect(Array.from(c.points)).toEqual(Array.from(a.points));
    expect(b.end).toBe(a.end);
  });
});

describe('the predicted path, other bodies moving', () => {
  it('stays within its label: a planet about a star with a Jupiter going round, off by under a thousandth of the orbit', () => {
    // The Sun, a planet of Jupiter's mass on a circle at 5.2 au, and an Earth thrown onto a
    // circle at 1 au. The prediction freezes the Jupiter where it is; the worker moves it a
    // twelfth of the way round in the year the path covers. The Jupiter's whole pull on the
    // Earth is about 1e-5 of the Sun's (mass ratio 1e-3 over distance ratio squared, 4.2^2 to
    // 6.2^2), so freezing it can cost a few times 1e-5 of the orbit's size in one orbit.
    const mJ = 9.5e-4;
    const scene = [
      star('sun', 1, R_SUN, [0, 0, 0]),
      planetBody('jupiter', mJ, 48000, [0, 5.2 * AU, 0], [-Math.sqrt((1 + mJ) / (5.2 * AU)), 0, 0]),
    ];
    const thrown = planetBody('new', 3e-6, 4300, [AU, 0, 0], [0, Math.sqrt(1 / AU), 0]);
    const p = createPredictor().predict({ bodies: viewsOf(scene), thrown, refId: 'sun' });
    expect(p.counted).toEqual(['jupiter']);
    const worst = worstDifference(scene, thrown, 'sun', p, AU, 5);
    console.log(`with a Jupiter moving: worst difference ${worst.toExponential(2)} of the orbit's radius`);
    expect(worst).toBeLessThan(1e-3);
    // And it is a real approximation: not the worker's answer to rounding.
    expect(worst).toBeGreaterThan(1e-9);
  });

  it('counts only the strongest pulls at the starting point', () => {
    const scene: Body[] = [hole('sgr', SGR_MASS)];
    for (let i = 0; i < 20; i++) scene.push(star(`s${i}`, 1, R_SUN, [(i + 2) * 1e10, 0, 0]));
    const thrown = star('new', 1, R_SUN, [1e10, 5e9, 0], [0, 0.005, 0]);
    const p = createPredictor().predict({ bodies: viewsOf(scene), thrown, refId: 'sgr' }, { maxSteps: 50 });
    expect(p.counted.length).toBe(MAX_OTHERS);
    expect(p.counted).toContain('s0');
    expect(p.counted).not.toContain('s19');
  });
});

describe('the predicted path, how it ends', () => {
  const sgr = viewsOf([hole('sgr', SGR_MASS)]);

  it('ends at the horizon for a star thrown straight at the hole, and marks the tidal radius on the way', () => {
    const r0 = 60 * SGR_MASS;
    const thrown = star('new', 1, R_SUN, [r0, 0, 0], [-0.1, 0, 0]);
    const p = createPredictor().predict({ bodies: sgr, thrown, refId: 'sgr' });
    expect(p.end).toBe('captured');
    const horizon = p.markers.find((m) => m.kind === 'horizon')!;
    expect(horizon.bodyId).toBe('sgr');
    // The horizon of a hole without spin is at 2 M (architecture.md section 5.1); the path
    // stops at the first sample inside it.
    expect(horizon.distance).toBeLessThan(2 * SGR_MASS);
    expect(horizon.distance).toBeGreaterThan(1 * SGR_MASS);
    const tidal = p.markers.find((m) => m.kind === 'tidal')!;
    // Plan T21's tidal radius for the Sun and Sagittarius A*: R* (M / m*)^(1/3), about 18 M.
    const rt = tidalRadius(SGR_MASS, 1, R_SUN);
    expect(rt / SGR_MASS).toBeGreaterThan(8);
    expect(rt / SGR_MASS).toBeLessThan(20);
    expect(tidal.distance).toBeLessThan(rt);
    expect(tidal.distance).toBeGreaterThan(0.7 * rt);
    expect(tidal.t).toBeLessThan(horizon.t);
    expect(p.periapsis).toBeNull();
  });

  it('ends when an unbound throw has left, and marks its closest approach', () => {
    const r0 = 200 * SGR_MASS;
    const vEsc = Math.sqrt((2 * SGR_MASS) / r0);
    const s = Math.SQRT1_2;
    const thrown = star('new', 1, R_SUN, [r0, 0, 0], [-1.5 * vEsc * s, 1.5 * vEsc * s, 0]);
    const p = createPredictor().predict({ bodies: sgr, thrown, refId: 'sgr' });
    expect(p.end).toBe('left');
    expect(p.periapsis).not.toBeNull();
    expect(p.periapsis!).toBeLessThan(r0);
    expect(p.closest).toBeCloseTo(p.periapsis!, -8);
    const last: Vec3 = [p.points[3 * (p.count - 1)]!, p.points[3 * (p.count - 1) + 1]!, p.points[3 * (p.count - 1) + 2]!];
    expect(norm(last)).toBeGreaterThan(6 * r0);
  });

  it('ends at a star\'s surface for a planet thrown into it', () => {
    const sun = viewsOf([star('sun', 1, R_SUN, [0, 0, 0])]);
    const thrown = planetBody('new', 3e-6, 4300, [0.2 * AU, 0, 0], [-1e-4, 0, 0]);
    const p = createPredictor().predict({ bodies: sun, thrown, refId: 'sun' });
    expect(p.end).toBe('collision');
    const hit = p.markers.find((m) => m.kind === 'collision')!;
    expect(hit.bodyId).toBe('sun');
    expect(hit.distance).toBeLessThan(R_SUN + 4300);
  });

  it('stops at its step limit and says so, and never returns a number that is not finite', () => {
    const thrown = star('new', 1, R_SUN, [400 * SGR_MASS, 0, 0], [0, 0.03, 0]);
    const p = createPredictor().predict({ bodies: sgr, thrown, refId: 'sgr' }, { maxSteps: 7 });
    expect(p.end).toBe('steps');
    expect(p.steps).toBe(7);
    expect(p.count).toBe(1 + 7 * 4);
    expect(Array.from(p.points).every(Number.isFinite)).toBe(true);
    expect(Array.from(p.times).every((t, i, a) => i === 0 || t > a[i - 1]!)).toBe(true);
  });

  it('keeps to a time budget when it has a clock', () => {
    let t = 0;
    const clock = (): number => (t += 1);
    const thrown = star('new', 1, R_SUN, [400 * SGR_MASS, 0, 0], [0, 0.03, 0]);
    const p = createPredictor(clock).predict({ bodies: sgr, thrown, refId: 'sgr' }, { budgetMs: 5 });
    expect(p.end).toBe('budget');
    expect(p.steps).toBeLessThan(10);
    expect(p.count).toBeGreaterThan(1);
  });

  it('is a straight line when nothing pulls on the body', () => {
    const p = createPredictor().predict({ bodies: [], thrown: star('new', 1, R_SUN, [5, 6, 7], [0.1, 0, 0]), refId: null });
    expect(p.end).toBe('none');
    expect(p.refId).toBeNull();
    expect(p.count).toBe(2);
  });
});
