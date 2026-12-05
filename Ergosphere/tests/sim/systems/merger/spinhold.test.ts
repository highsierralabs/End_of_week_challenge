// The spins of a held pair inside every force evaluation (plan T25 Rev 4, plan T07 Rev 7; Codex
// review of 2026-12-05, finding 2). While the merger model holds a pair, the two holes are drawn
// on its illustrative path, and the spin system must not turn their spins from that drawn
// motion: before the fix the integrator went on precessing them inside each step from the
// shrinking separation, the core copied each trial spin into `world.chi` before the forces ran,
// and the merger put the hand-over spins back only after the accepted step. A third body's force
// read the trial values (seen as large as 1e298). Here a test system reads `world.chi` inside
// every force evaluation, which is what a force sees, not what a snapshot shows.
//
// The one thing to know before changing anything: the instrument is a system of order 600, after
// the merger (500), so in the afterStep at which the merger takes the pair over, `world.chi`
// already holds the accepted spins the merger copied as its hand-over values.
import { describe, expect, it } from 'vitest';
import { type Scene } from '../../../../src/contracts/scene';
import { type SimSnapshot, type SimSystemDef, type World } from '../../../../src/contracts/sim';
import { SimCore } from '../../../../src/sim/core/core';
import { waveSystemDef } from '../../../../src/sim/systems/gw/engine';
import { createMergerSystem, mergerSystemDef, type MergerSystem } from '../../../../src/sim/systems/merger/engine';
import { buildPrecession, buildSuperkick } from '../../../../src/sim/systems/merger/scenes';
import { systems as spinSystems } from '../../../../src/sim/systems/spin/system';
import { mergerOf } from './scenes';

interface Probe {
  /** Force evaluations seen while the pair was held. */
  evaluations: number;
  /** The largest |chi - chi at hand-over| of either held hole inside a force evaluation. */
  worst: number;
  handedOver: boolean;
}

/** Runs `scene` with the spin, merger and wave systems and an instrument, until the remnant is made. */
export function spinsInsideForces(scene: Scene, ids: readonly [string, string]): Probe {
  let merger: MergerSystem | null = null;
  const def: SimSystemDef = { ...mergerSystemDef, create: (world) => (merger = createMergerSystem(world)) };
  const probe: Probe = { evaluations: 0, worst: 0, handedOver: false };
  const at = new Float64Array(6);
  let wasHeld = false;
  const instrument: SimSystemDef = {
    id: 'spin-instrument',
    order: 600,
    create: () => ({
      afterStep(world: World): void {
        const held = merger !== null && merger.held > 0;
        if (held && !wasHeld) {
          // The merger has just taken the pair over in this same afterStep: these are its spins.
          probe.handedOver = true;
          for (let s = 0; s < 2; s++) {
            const i = world.indexOf(ids[s]!);
            if (i < 0) throw new Error(`no body ${ids[s]!} at hand-over`);
            for (let c = 0; c < 3; c++) at[3 * s + c] = world.chi[3 * i + c]!;
          }
        }
        wasHeld = held;
      },
      accel(world: World): void {
        if (!wasHeld || merger === null || merger.held === 0) return;
        probe.evaluations++;
        for (let s = 0; s < 2; s++) {
          const i = world.indexOf(ids[s]!);
          if (i < 0) throw new Error(`no body ${ids[s]!} while held`);
          const d = Math.hypot(world.chi[3 * i]! - at[3 * s]!, world.chi[3 * i + 1]! - at[3 * s + 1]!, world.chi[3 * i + 2]! - at[3 * s + 2]!);
          // NaN counts as the worst there is.
          probe.worst = Number.isFinite(d) ? Math.max(probe.worst, d) : Infinity;
        }
      },
    }),
  };
  const core = new SimCore({ systems: [spinSystems[0]!, def, waveSystemDef, instrument] });
  core.handle({ type: 'load', scene });
  // Slices of the app's size at its default warp; the pair merges within a few orbits.
  for (let k = 0; k < 20000; k++) {
    const snap = core.handle({ type: 'advance', until: core.world.t + 600, budgetMs: Infinity }) as SimSnapshot;
    if (mergerOf(snap).last !== null) break;
  }
  expect(core.disabled).toEqual([]);
  return probe;
}

describe('the spins of a held pair inside the force evaluations', () => {
  it('stay at the hand-over values in every evaluation (Superkick)', () => {
    const p = spinsInsideForces(buildSuperkick(), ['primary', 'secondary']);
    console.log(`Superkick: ${p.evaluations} force evaluations while held; largest spin change inside them ${p.worst.toExponential(3)}`);
    expect(p.handedOver).toBe(true);
    expect(p.evaluations).toBeGreaterThan(100);
    // Exactly: the spin system gives a held hole no spin rate, so the integrator's trial spins are its start values.
    expect(p.worst).toBe(0);
  });

  it('stay at the hand-over values in every evaluation (Precessing spins)', () => {
    const p = spinsInsideForces(buildPrecession(), ['primary', 'secondary']);
    console.log(`Precessing spins: ${p.evaluations} force evaluations while held; largest spin change inside them ${p.worst.toExponential(3)}`);
    expect(p.handedOver).toBe(true);
    expect(p.evaluations).toBeGreaterThan(100);
    expect(p.worst).toBe(0);
  });
});
