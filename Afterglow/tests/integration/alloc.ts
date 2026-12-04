// Shared by the alloc-*.slow.test.ts files: how much the young generation grows per 128-frame
// block while some audio code runs, measured so that the figure can be trusted.
//
// Each alloc file measures one thing only and vitest runs each file in its own worker, so the
// code under test has seen one set of types since it started. That matters: an earlier
// measurement that swapped instrument types inside one process gave figures that could not all
// be true (removing a part raised the reading), most likely because optimized code had been
// thrown away and numbers were being boxed.
//
// The reading is new-space growth between a forced collection and the end of a short window.
// It is exact only if no collection ran inside the window, so collections are counted and a
// window that had one is thrown away and tried again.
import { PerformanceObserver } from 'node:perf_hooks';
import { getHeapSpaceStatistics, setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';

setFlagsFromString('--expose-gc');
const gc = runInNewContext('gc') as () => void;
const newSpace = (): number => getHeapSpaceStatistics().find((s) => s.space_name === 'new_space')!.space_used_size;

let collections = 0;
const observer = new PerformanceObserver((list) => { collections += list.getEntries().length; });
observer.observe({ entryTypes: ['gc'] });
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

export interface AllocReading {
  /** Median bytes per block over the clean windows. */
  median: number;
  min: number;
  max: number;
  /** Windows kept (no collection inside) and windows thrown away. */
  clean: number;
  dirty: number;
  /** Blocks per window finally used (shortened when the code allocates heavily). */
  blocks: number;
}

/**
 * Run `block(i)` for `warm` blocks, then measure `windows` windows of `blocks` blocks each.
 * `block` must do everything one audio block does (events, then process).
 */
export async function measureAlloc(block: (i: number) => void, opts: { warm?: number; blocks?: number; windows?: number } = {}): Promise<AllocReading> {
  const warm = opts.warm ?? 30000;
  let blocks = opts.blocks ?? 3000;
  const windows = opts.windows ?? 7;
  let i = 0;
  for (; i < warm; i++) block(i);
  let readings: number[] = [];
  let dirty = 0;
  for (let attempt = 0; readings.length < windows && attempt < windows * 12; attempt++) {
    // Code that allocates a lot fills new space before a long window ends. Three windows spoiled
    // in a row: shorten the window and start again, so heavy allocation is still measured.
    if (dirty >= 3 && readings.length === 0 && blocks > 16) {
      blocks = Math.max(16, blocks >> 2);
      dirty = 0;
      readings = [];
    }
    gc();
    await settle(); // let the observer report the forced collection before the window opens
    const seen = collections;
    const before = newSpace();
    const end = i + blocks;
    for (; i < end; i++) block(i);
    const grown = newSpace() - before;
    await settle();
    if (collections !== seen) { dirty++; continue; }
    readings.push(grown / blocks);
  }
  readings.sort((a, b) => a - b);
  const pick = (q: number): number => (readings.length ? readings[Math.min(readings.length - 1, Math.floor(q * readings.length))]! : Number.NaN);
  return { median: pick(0.5), min: readings[0] ?? Number.NaN, max: readings[readings.length - 1] ?? Number.NaN, clean: readings.length, dirty, blocks };
}

export function line(label: string, r: AllocReading, note = ''): string {
  const f = (x: number): string => x.toFixed(2).padStart(9);
  return `${label.padEnd(34)} ${f(r.median)} B/block  (min ${f(r.min).trim()}, max ${f(r.max).trim()}; ${r.clean} clean windows of ${r.blocks} blocks, ${r.dirty} discarded)${note ? '  ' + note : ''}`;
}
