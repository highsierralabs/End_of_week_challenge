// The editors' hold timers: a long press that deletes a note, a press that keeps cycling a drum
// step's velocity and playing it. They belong to the gesture that started them, so they must die
// with it: when the gesture ends, when the editor shows another clip, and when the editor goes
// away (a tab change on a phone while a finger still rests on the grid).
//
// Before changing it: `clear` cancels what is pending and keeps the set usable; `dispose` (on
// unmount) also makes every later `set` a no-op, so a callback already running cannot schedule
// itself again. A callback checks nothing itself: it simply never runs after either call.

export interface HoldTimers {
  /** Run `fn` after `ms` unless cleared or disposed first. */
  set(fn: () => void, ms: number): void;
  /** Cancel every pending callback. */
  clear(): void;
  /** Cancel every pending callback and refuse new ones. */
  dispose(): void;
  readonly pending: number;
}

export function createHoldTimers(): HoldTimers {
  const live = new Set<ReturnType<typeof setTimeout>>();
  let dead = false;
  return {
    set(fn, ms) {
      if (dead) return;
      const id = setTimeout(() => {
        live.delete(id);
        if (!dead) fn();
      }, ms);
      live.add(id);
    },
    clear() {
      for (const id of live) clearTimeout(id);
      live.clear();
    },
    dispose() {
      dead = true;
      this.clear();
    },
    get pending() {
      return live.size;
    },
  };
}
