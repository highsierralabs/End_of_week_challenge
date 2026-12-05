// Which heavy body sits in which uniform slot of the fluid's passes (plan T22): holes in the
// kerr chunk's arrays, other bodies in the fluid's own. Pure bookkeeping, tested in Node.
//
// The one thing to know before changing anything: a particle that dies in a body is written with
// that body's slot number (passes.glsl.ts), and the death is counted only when a readback of the
// textures is reduced, a few substeps later. So a slot whose body has left the set is not given
// to another body until a readback requested after it left has been counted; until then
// `attribution()` still names the body that left, with its last known state, and the deaths in
// the slot are credited to it (Rev 2, 2026-12-05, review finding 5). A body that wants a slot
// while every slot is held this way waits, unfelt by the gas, for at most a few frames.

export interface SlotTable<T> {
  /** The body id in each slot now, or null. */
  readonly ids: readonly (string | null)[];
  /** Keep ids in the slots they have, give new ids the slots that are free, and make each occupant's value with `make`. */
  assign(ids: readonly string[], make: (id: string, slot: number) => T): void;
  /** Per slot: the occupant's value, or, for a slot held after its body left, that body's last value; null otherwise. */
  attribution(): readonly (T | null)[];
  /** A readback is being requested: its number. */
  requested(): number;
  /** The readback with this number has been reduced and its deaths counted. */
  counted(readback: number): void;
  reset(): void;
}

export function createSlotTable<T>(size: number): SlotTable<T> {
  const ids: (string | null)[] = new Array<string | null>(size).fill(null);
  const values: (T | null)[] = new Array<T | null>(size).fill(null);
  /** For a slot whose body left: the number of readbacks requested by then; -1 when free or occupied. */
  const vacated: number[] = new Array<number>(size).fill(-1);
  let requests = 0;
  let countedUpTo = 0;

  const free = (k: number): boolean => ids[k] === null && (vacated[k]! < 0 || countedUpTo > vacated[k]!);

  return {
    ids,
    assign(wanted, make) {
      for (let k = 0; k < size; k++) {
        if (ids[k] !== null && !wanted.includes(ids[k]!)) {
          ids[k] = null;
          vacated[k] = requests;
        }
      }
      for (const id of wanted) {
        if (ids.includes(id)) continue;
        let slot = -1;
        for (let k = 0; k < size && slot < 0; k++) if (free(k)) slot = k;
        if (slot < 0) continue;
        ids[slot] = id;
        vacated[slot] = -1;
      }
      for (let k = 0; k < size; k++) {
        if (ids[k] !== null) values[k] = make(ids[k]!, k);
        else if (free(k)) {
          values[k] = null;
          vacated[k] = -1;
        }
      }
    },
    attribution() {
      return values;
    },
    requested() {
      return ++requests;
    },
    counted(readback) {
      if (readback > countedUpTo) countedUpTo = readback;
    },
    reset() {
      ids.fill(null);
      values.fill(null);
      vacated.fill(-1);
    },
  };
}
