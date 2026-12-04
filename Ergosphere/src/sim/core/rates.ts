// The systems' extra first-order state, joined into the one set the integrator carries
// (plan T08 Rev 2; `SimSystem.rates`, contract change CCR-4). A system such as the probe's
// declares `rates`: an array of its own, how much of it is live, and its time derivative. The
// integrator advances all of them on its own substeps, to its own order, beside the bodies.
//
// The one thing to know before changing anything: there are two copies of every number, and who
// holds the truth alternates. Inside a step the joined array is the integrator's: it writes a
// trial value there at each substep, and `toSystems` copies it out so that a system's hooks read
// that value from their own array. Between steps each system's own array is the truth:
// `fromSystems` copies it in, so a system may reset or resize its state in `afterStep` or on a
// command, and the integrator sees the change and starts afresh. The layout (who sits where) is
// fixed by `fromSystems` and never changes inside a step. Nothing here allocates after creation.
import { type SimSystem, type World } from '../../contracts/sim';
import type { RateSet } from '../../physics/nbody/index';

/** A system the core is hosting. `dead` is set when one of its hooks threw. */
export interface LiveSystem {
  readonly id: string;
  readonly system: SimSystem;
  dead: boolean;
}

export interface SystemRates {
  /** What the integrator is given as its extra state. */
  readonly set: RateSet;
  /** The joined values out to each system's own array. */
  toSystems(): void;
  /**
   * Each system's own array into the joined one, with the layout redone from every `size`. True
   * when a size or a value was not what the joined array held: the integrator must start afresh.
   */
  fromSystems(world: World): boolean;
}

export function createSystemRates(systems: readonly LiveSystem[], disable: (system: LiveSystem, error: unknown) => void): SystemRates {
  const members = systems.filter((s) => !s.dead && s.system.rates !== undefined);
  const parts = members.map((s) => s.system.rates!);
  const state = new Float64Array(parts.reduce((sum, p) => sum + p.state.length, 0));
  const offsets = new Int32Array(members.length);
  const sizes = new Int32Array(members.length);
  // A system writes its derivatives from index 0; they are copied to its place in the joined array.
  const scratch = parts.map((p) => new Float64Array(p.state.length));
  let total = 0;

  const set: RateSet = {
    state,
    size: () => total,
    rate(world: World, out: Float64Array): void {
      for (let k = 0; k < members.length; k++) {
        const size = sizes[k]!;
        if (size === 0) continue;
        const o = offsets[k]!;
        const s = members[k]!;
        if (!s.dead) {
          try {
            const own = scratch[k]!;
            parts[k]!.rate(world, own);
            // No NaN may leave: a rate that is not a number holds its value still.
            for (let i = 0; i < size; i++) out[o + i] = Number.isFinite(own[i]) ? own[i]! : 0;
            continue;
          } catch (e) {
            disable(s, e);
          }
        }
        // A system switched off in the middle of a step keeps its place until the layout is redone.
        out.fill(0, o, o + size);
      }
    },
  };

  return {
    set,

    toSystems(): void {
      for (let k = 0; k < members.length; k++) {
        if (members[k]!.dead) continue;
        const own = parts[k]!.state;
        const o = offsets[k]!;
        const size = sizes[k]!;
        for (let i = 0; i < size; i++) own[i] = state[o + i]!;
      }
    },

    fromSystems(world: World): boolean {
      let changed = false;
      let o = 0;
      for (let k = 0; k < members.length; k++) {
        const s = members[k]!;
        const own = parts[k]!.state;
        let size = 0;
        if (!s.dead) {
          try {
            const asked = Math.floor(parts[k]!.size(world));
            size = asked > 0 ? Math.min(asked, own.length) : 0;
          } catch (e) {
            disable(s, e);
          }
        }
        if (size !== sizes[k] || o !== offsets[k]) changed = true;
        offsets[k] = o;
        sizes[k] = size;
        for (let i = 0; i < size; i++) {
          const v = Number.isFinite(own[i]) ? own[i]! : 0;
          if (state[o + i] !== v) changed = true;
          state[o + i] = v;
        }
        o += size;
      }
      total = o;
      return changed;
    },
  };
}
