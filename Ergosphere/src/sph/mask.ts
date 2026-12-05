// The marks that take particles out of the gas at the next drift (plan T22): the particles of a
// core that has been turned back into a point star. Pure bookkeeping over the mask texture's
// data, tested in Node; the caller uploads `data` when `dirty` says so.
//
// The one thing to know before changing anything: marks are added by readbacks, which land at
// any moment, also between the drift of a substep and its end. So marks are only ever added (two
// cores in one readback keep both), a drift records which marks it applied, and only the end of
// that same substep clears them, and only if nothing was marked since (Rev 2, 2026-12-05, review
// finding 3). Applying a mark twice is harmless: the drift leaves a dead particle as it is.

/** What a drift applied: whether the mask was on, and the generation of marks it saw. */
export interface MaskUse {
  readonly apply: boolean;
  readonly generation: number;
}

export interface RemovalMask {
  /** Four floats per texel; x is 1 for a particle to remove. */
  readonly data: Float32Array;
  /** True while some mark waits for a drift. */
  readonly active: boolean;
  /** True when `data` changed since the last `uploaded()`. */
  readonly dirty: boolean;
  /** Mark texels `first + i` for which `flags[i]` is set (i below `count`). */
  mark(first: number, count: number, flags: ArrayLike<number>): void;
  /** Drop the marks of texels that were given back (a freed pool). */
  clearRange(first: number, count: number): void;
  /** A drift is about to run: whether it should apply the mask, and what it saw. */
  beginDrift(): MaskUse;
  /** The substep whose drift returned `use` is finished: its marks have been applied. */
  finish(use: MaskUse): void;
  uploaded(): void;
  reset(): void;
}

export function createRemovalMask(texels: number): RemovalMask {
  const data = new Float32Array(4 * texels);
  let marks = 0;
  let generation = 0;
  let dirty = false;

  const recount = (): void => {
    marks = 0;
    for (let i = 0; i < texels; i++) if (data[4 * i]! > 0.5) marks++;
  };

  return {
    data,
    get active() {
      return marks > 0;
    },
    get dirty() {
      return dirty;
    },
    mark(first, count, flags) {
      let added = false;
      for (let i = 0; i < count && first + i < texels; i++) {
        if (!flags[i]) continue;
        if (!(data[4 * (first + i)]! > 0.5)) {
          data[4 * (first + i)] = 1;
          marks++;
          added = true;
        }
      }
      if (added) {
        generation++;
        dirty = true;
      }
    },
    clearRange(first, count) {
      let changed = false;
      for (let i = first; i < first + count && i < texels; i++) {
        if (data[4 * i]! > 0.5) changed = true;
        data[4 * i] = 0;
      }
      if (changed) {
        recount();
        generation++;
        dirty = true;
      }
    },
    beginDrift() {
      return { apply: marks > 0, generation };
    },
    finish(use) {
      // Only marks the drift saw, and only when none came after: a later mark keeps the whole
      // mask for the next drift (applying the older marks again does nothing).
      if (!use.apply || use.generation !== generation) return;
      data.fill(0);
      marks = 0;
      generation++;
      dirty = true;
    },
    uploaded() {
      dirty = false;
    },
    reset() {
      data.fill(0);
      marks = 0;
      generation++;
      dirty = true;
    },
  };
}
