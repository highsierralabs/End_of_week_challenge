// Live values for the editor's controls (plan T15): a value worked out from the snapshot that
// tells its readers only when it really changed, and the "pause while I edit" rule. No page.
//
// The one thing to know before changing anything: a snapshot arrives every frame, and a control
// that re-rendered on each would make the panel cost a frame's worth of work sixty times a
// second for numbers that did not move. So every control is handed a `Readable` from `derive`,
// which compares the new value with the old (by content for vectors and lists) and stays silent
// when they are equal. `derive` takes the contract's `Readable`, not a signal, so it works with
// whatever the app shell passes.
import { type Vec3 } from '../../contracts/math';
import { type Readable } from '../../contracts/ui';

/**
 * `fn` of `source`, as a `Readable` that keeps its previous value (the same object) while
 * `same` says nothing changed. Reading is lazy and cached per source value; `subscribe` calls
 * its listener once at once, as a signal does, and then only on a real change.
 */
export function derive<S, T>(source: Readable<S>, fn: (value: S) => T, same: (a: T, b: T) => boolean = Object.is): Readable<T> {
  let cached: { from: S; value: T } | null = null;
  const read = (): T => {
    const from = source.peek();
    if (cached && Object.is(cached.from, from)) return cached.value;
    const next = fn(from);
    const value = cached && same(cached.value, next) ? cached.value : next;
    cached = { from, value };
    return value;
  };
  return {
    get value(): T { return read(); },
    peek: read,
    subscribe(listener) {
      let last = read();
      listener(last);
      return source.subscribe(() => {
        const next = read();
        if (Object.is(next, last)) return;
        last = next;
        listener(next);
      });
    },
  };
}

/** A `Readable` that never changes. */
export function constant<T>(value: T): Readable<T> {
  return { value, peek: () => value, subscribe(listener) { listener(value); return () => undefined; } };
}

export const sameVec3 = (a: Vec3, b: Vec3): boolean => Object.is(a[0], b[0]) && Object.is(a[1], b[1]) && Object.is(a[2], b[2]);

/** Equality of two lists item by item. */
export function sameList<T>(same: (a: T, b: T) => boolean = Object.is): (a: readonly T[], b: readonly T[]) => boolean {
  return (a, b) => a.length === b.length && a.every((x, i) => same(x, b[i] as T));
}

const isPlain = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Equality of two values one level down: arrays item by item, plain objects key by key, the rest by identity. */
function sameField(x: unknown, y: unknown): boolean {
  if (Array.isArray(x) && Array.isArray(y)) return x.length === y.length && x.every((v, i) => Object.is(v, y[i]));
  if (isPlain(x) && isPlain(y)) {
    const keys = Object.keys(x);
    return keys.length === Object.keys(y).length && keys.every((k) => Object.is(x[k], y[k]));
  }
  return Object.is(x, y);
}

/**
 * Equality of two records by content: each field compared by `sameField`, so a vector or a
 * small object inside (a position, a disk) counts as equal when its numbers are. Null equals
 * only null.
 */
export function sameRecord<T extends object>(a: T | null, b: T | null): boolean {
  if (a === null || b === null) return a === b;
  const ka = Object.keys(a) as (keyof T)[];
  if (ka.length !== Object.keys(b).length) return false;
  return ka.every((k) => sameField(a[k], b[k]));
}

export interface EditPauseDeps {
  /** Whether "pause while I edit" is switched on. */
  enabled(): boolean;
  isPaused(): boolean;
  setPaused(paused: boolean): void;
  /** Milliseconds between the last control being left and time starting again. */
  delayMs?: number;
  setTimer?(fn: () => void, ms: number): unknown;
  clearTimer?(handle: unknown): void;
}

export interface EditPause {
  /** A control tells when the visitor starts (true) and stops (false) changing its value. */
  editing(on: boolean): void;
  /** The preference was switched off: give time back at once if this is what stopped it. */
  release(): void;
  dispose(): void;
}

/**
 * Pause while I edit: time stops when the visitor enters a field or starts a drag and starts
 * again a moment after they leave, but only if it was this rule that stopped it. Moving from
 * one field to the next is a blur and then a focus; the short delay keeps that from starting
 * and stopping time between the two.
 */
export function createEditPause(deps: EditPauseDeps): EditPause {
  const delay = deps.delayMs ?? 250;
  const setTimer = deps.setTimer ?? ((fn: () => void, ms: number): unknown => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((handle: unknown): void => clearTimeout(handle as ReturnType<typeof setTimeout>));
  let active = 0;
  let holding = false;
  let timer: unknown = null;

  const cancel = (): void => {
    if (timer !== null) { clearTimer(timer); timer = null; }
  };
  const resume = (): void => {
    cancel();
    if (!holding) return;
    holding = false;
    // If the visitor pressed play themselves meanwhile there is nothing to give back.
    if (deps.isPaused()) deps.setPaused(false);
  };

  return {
    editing(on) {
      if (on) {
        active++;
        cancel();
        if (!holding && deps.enabled() && !deps.isPaused()) {
          holding = true;
          deps.setPaused(true);
        }
        return;
      }
      active = Math.max(0, active - 1);
      if (active === 0 && holding) {
        cancel();
        timer = setTimer(() => { timer = null; if (active === 0) resume(); }, delay);
      }
    },
    release() {
      resume();
    },
    dispose() {
      active = 0;
      resume();
    },
  };
}
