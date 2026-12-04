// Speed report (plan T04, Checks: speed): milliseconds to render 10 s of a busy pattern with the
// gated room, printed, not asserted beyond "faster than real time", because timings depend on the
// machine and on what else is running.
// Before changing anything here, know that the number goes into the plan's Decision log; keep the
// pattern (machine.test.ts, busyPattern) the same so it stays comparable.

import { describe, expect, it } from 'vitest';
import { SR, busyPattern, machine, play } from './helpers';

describe('speed', () => {
  it('prints ms for 10 s of a busy pattern', () => {
    const hits = busyPattern(5);
    play(machine(), 10, hits); // warm up the JIT
    const t0 = performance.now();
    const s = play(machine(), 10, hits);
    const ms = performance.now() - t0;
    const t1 = performance.now();
    play(machine({ 'room.level': -60 }), 10, hits);
    const dryMs = performance.now() - t1;
    console.log(`speed: drums, 10 s of a busy pattern at ${SR} Hz: ${ms.toFixed(1)} ms with the room, ${dryMs.toFixed(1)} ms without (${((ms / 10000) * 100).toFixed(2)}% of real time)`);
    expect(s.l.length).toBe(10 * SR);
    expect(ms).toBeLessThan(10000);
  });
});
