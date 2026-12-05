// The Roche scene (plan T34): it builds and validates, every number its text quotes is the
// scene's, and run through the real core with the Roche system it tears Jupiter apart where and
// about when the blurb says.
import { describe, expect, it } from 'vitest';
import { validateScene } from '../../../../src/contracts/scene';
import { indexOfBody, type SimSnapshot } from '../../../../src/contracts/sim';
import { DAY_S, fromSim } from '../../../../src/contracts/units';
import { horizonRadius } from '../../../../src/physics/kerr/radii';
import { ROCHE_FLUID } from '../../../../src/physics/tidal/index';
import { DAY } from '../../../../src/scenarios/helpers';
import { SimCore } from '../../../../src/sim/core/core';
import { ROCHE_SYSTEM_ID, type RocheExtra } from '../../../../src/sim/systems/roche/protocol';
import { JUPITER_TEARING_HOLE, TEARING_HOLE_ID, buildJupiterTorn, jupiterTidalRadius, scenarios } from '../../../../src/sim/systems/roche/scenarios';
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
