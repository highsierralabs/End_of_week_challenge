// Shared by the solvability tests: what a run gave, and what a level must show across every way the
// game can name the telescopes (the counts depend on the name; see `namings` in analyst.ts).
import { expect } from 'vitest';
import type { DetectorSize, LevelDef } from '../../src/contracts';
import { levelSeed, type Setup } from './analyst';

export const seedsOf = (id: string): number[] => [levelSeed(id), ...[1, 2, 3].map((k) => levelSeed(`${id}:${k}`))];
export const pair = (a: string, b: string, size: DetectorSize): Setup => [[a, size], [b, size]];

export interface Run { days: number | null; detectorDays: number | null; correct: boolean; note: string }

/** One naming: the real seed right and within par; all four seeds right; at least two within par. */
export function expectSolved(l: LevelDef, runs: Run[], label = '', withinPar = true): void {
  const lines = runs.map((r, i) => `${l.id}${label} seed ${i === 0 ? 'real' : i}: ${r.days ?? '-'} days, ${r.detectorDays ?? '-'} detector-days (par ${l.parDetectorDays}), ${r.correct ? 'right' : 'WRONG'} ${r.note}`);
  console.log(lines.join('\n'));
  expect(runs[0]!.correct, lines.join('\n')).toBe(true);
  for (const r of runs) expect(r.correct, lines.join('\n')).toBe(true);
  // a worse telescope than the level's best may be slower than par: it only has to be right
  if (!withinPar) return;
  expect(runs[0]!.detectorDays!, lines.join('\n')).toBeLessThanOrEqual(l.parDetectorDays);
  expect(runs.filter((r) => r.detectorDays !== null && r.detectorDays <= l.parDetectorDays).length, lines.join('\n')).toBeGreaterThanOrEqual(2);
}

/**
 * Every naming must solve the level (see `expectSolved`), and par must be 1.3 to 2 times what the
 * analyst needs on the real seed under the slowest naming: neither slack nor tight.
 */
export function expectSolvedEverywhere(l: LevelDef, byNaming: { ids: string[]; result: Run[] }[], honest = true, withinPar = true): void {
  for (const { ids, result } of byNaming) expectSolved(l, result, ` (telescopes ${ids.join(',')})`, withinPar);
  if (!honest) return;
  const need = Math.max(...byNaming.map((n) => n.result[0]!.detectorDays!));
  const ratio = l.parDetectorDays / need;
  const message = `${l.id}: par ${l.parDetectorDays} over the slowest naming's need ${need} (${byNaming.map((n) => `${n.ids.join('')}: ${n.result[0]!.detectorDays}`).join(', ')})`;
  expect(ratio, message).toBeGreaterThanOrEqual(1.3);
  expect(ratio, message).toBeLessThanOrEqual(2);
}
