// The Roche scene (plan T34): it builds and validates, every number its text quotes is the
// scene's, and run through the real core with the Roche system it tears Jupiter apart where and
// about when the blurb says.
import { describe, expect, it } from 'vitest';
import { validateScene } from '../../../../src/contracts/scene';
import { indexOfBody, type SimSnapshot } from '../../../../src/contracts/sim';
import { DAY_S, fromSim } from '../../../../src/contracts/units';
import { horizonRadius } from '../../../../src/physics/kerr/radii';
import { ROCHE_FLUID } from '../../../../src/physics/tidal/index';
import { AU, DAY } from '../../../../src/scenarios/helpers';
import { SimCore } from '../../../../src/sim/core/core';
import { ROCHE_SYSTEM_ID, type RocheExtra } from '../../../../src/sim/systems/roche/protocol';
import { JUPITER_TEARING_HOLE, JUPITER_VIEW, TEARING_HOLE_ID, buildJupiterTorn, debrisHeading, jupiterTidalRadius, scenarios } from '../../../../src/sim/systems/roche/scenarios';
import { systems } from '../../../../src/sim/systems/roche/system';

const def = scenarios[0]!;
const scene = buildJupiterTorn();
const jupiter = scene.bodies.find((b) => b.id === 'jupiter') as { mass: number; radius: number };
const rt = jupiterTidalRadius(jupiter);
const text = `${def.caption} ${def.blurb}`;
const millionKm = (x: number): string => (fromSim(x, 'km') / 1e6).toFixed(1);

describe('A black hole tears Jupiter apart', () => {
  it('builds a valid scene that needs the Roche system', () => {
    const v = validateScene(scene);
    expect(v.repairs).toEqual([]);
    expect(def.needs).toEqual(['roche']);
    expect(scene.bodies.some((b) => b.id === TEARING_HOLE_ID)).toBe(true);
    expect(def.build()).toEqual(scene);
  });

  it('quotes the scene\'s own numbers', () => {
    expect(text).toContain('ten solar masses');
    expect(JUPITER_TEARING_HOLE.mass).toBe(10);
    // Horizon of a hole of 10 solar masses without spin: 2 M = 29.5 km, about 60 km across.
    expect(Math.round(2 * fromSim(horizonRadius({ mass: 10, a: 0 }), 'km') / 10) * 10).toBe(60);
    expect(text).toContain('about 60 km across');
    expect(text).toContain(`${JUPITER_TEARING_HOLE.speedKmPerS} km/s`);
    expect(text).toContain(`about ${millionKm(JUPITER_TEARING_HOLE.periapsisOfTidal * rt)} million km from Jupiter's centre`);
    expect(text).toContain(`about ${millionKm(ROCHE_FLUID * rt)} million km out`);
    expect(text).toContain(`At about ${millionKm(rt)} million km`);
    expect(text).toContain('two days after the start');
    expect(JUPITER_TEARING_HOLE.daysToPass).toBe(2);
    expect(text).toContain(`about ${Math.round((JUPITER_TEARING_HOLE.daysToPass * DAY_S) / def.warp)} seconds at this speed`);
  });

  it('tears Jupiter at its tidal radius, shortly before the closest approach', () => {
    const core = new SimCore({ systems });
    core.handle({ type: 'load', scene });
    let snap: SimSnapshot | null = null;
    const dt = 0.02 * DAY;
    for (let t = dt; t < 2.5 * DAY; t += dt) {
      snap = core.handle({ type: 'advance', until: t, budgetMs: Infinity }) as SimSnapshot;
      if (indexOfBody(snap, 'jupiter') < 0) break;
    }
    expect(indexOfBody(snap!, 'jupiter')).toBe(-1);
    const torn = (snap!.extras[ROCHE_SYSTEM_ID] as RocheExtra).disruptions[0]!;
    console.log(`torn at ${(torn.t / DAY).toFixed(3)} days, ${millionKm(torn.distance)} million km, ${(torn.distance / rt).toFixed(3)} tidal radii`);
    expect(torn.primaryId).toBe(TEARING_HOLE_ID);
    expect(torn.rigidity).toBe('fluid');
    expect(torn.distance / rt).toBeGreaterThan(0.93);
    expect(torn.distance / rt).toBeLessThanOrEqual(1);
    // Within a few hours before the closest approach at two days.
    expect(torn.t / DAY).toBeGreaterThan(1.8);
    expect(torn.t / DAY).toBeLessThan(2);
  });
});

describe('the opening view (polish rev 2026-12-05)', () => {
  it('looks ahead of the hole along the way Jupiter leaves it, from an AU away', () => {
    const scene = buildJupiterTorn();
    const hole = scene.bodies.find((b) => b.id === TEARING_HOLE_ID)!;
    const jupiter = scene.bodies.find((b) => b.id === 'jupiter')!;
    const heading = debrisHeading(hole, jupiter);
    expect(Math.hypot(...heading)).toBeCloseTo(1, 12);
    const cam = scene.camera!;
    expect(cam.distance / AU).toBeCloseTo(JUPITER_VIEW.distanceAu, 12);
    for (let k = 0; k < 3; k++) expect(cam.offset[k]! / AU).toBeCloseTo(heading[k]! * JUPITER_VIEW.leadAu, 12);
    // In the plane of the encounter: at right angles to the orbit's normal r x v.
    const r = [0, 1, 2].map((k) => jupiter.pos[k]! - hole.pos[k]!);
    const v = [0, 1, 2].map((k) => jupiter.vel[k]! - hole.vel[k]!);
    const n = [r[1]! * v[2]! - r[2]! * v[1]!, r[2]! * v[0]! - r[0]! * v[2]!, r[0]! * v[1]! - r[1]! * v[0]!];
    expect(Math.abs(n[0]! * heading[0] + n[1]! * heading[1] + n[2]! * heading[2]) / Math.hypot(n[0]!, n[1]!, n[2]!)).toBeLessThan(1e-9);
  });
});
