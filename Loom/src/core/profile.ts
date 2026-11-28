// Draw a picture in squares; Loom finds the blocks and writes it as a cloth.
//
// A profile is a small grid: each column a unit of warp, each row a unit of weft, a square filled
// where the pattern should show. Columns that are filled in exactly the same rows can be threaded
// alike, so they are one block; the number of different columns is the number of blocks the
// pattern needs. Each structure has its own price in shafts for a block and its own rules.

import { type Draft, type Yarn } from './draft';
import { blockDoubleWeave, overshot, summerAndWinter, type Profile } from './blocks';

export type Structure = 'overshot' | 'summer-winter' | 'double';

export interface Blocks {
  /** Block of each column (0 = A), in order of first appearance. */
  columns: number[];
  /** Blocks showing in each row. */
  rows: number[][];
  count: number;
}

export function findBlocks(grid: boolean[][]): Blocks {
  const R = grid.length, C = grid[0]?.length ?? 0;
  const key = (c: number) => grid.map((row) => (row[c] ? '1' : '0')).join('');
  const ids = new Map<string, number>();
  const columns: number[] = [];
  for (let c = 0; c < C; c++) {
    const k = key(c);
    if (!ids.has(k)) ids.set(k, ids.size);
    columns.push(ids.get(k)!);
  }
  const rows: number[][] = [];
  for (let r = 0; r < R; r++) {
    const set = new Set<number>();
    for (let c = 0; c < C; c++) if (grid[r]![c]) set.add(columns[c]!);
    rows.push([...set].sort((a, b) => a - b));
  }
  return { columns, rows, count: ids.size };
}

export interface Plan { structure: Structure; ok: boolean; shafts: number; why: string }

/** What each structure would need for these blocks, and whether it can weave them at all. */
export function plan(b: Blocks, s: Structure): Plan {
  const blocks = (n: number) => `${n} block${n === 1 ? '' : 's'}`;
  if (b.rows.every((r) => r.length === 0)) return { structure: s, ok: false, shafts: 0, why: 'Fill some squares first: an empty picture has no pattern to weave.' };
  if (s === 'overshot') {
    const multi = b.rows.findIndex((r) => r.length > 1);
    if (b.count > 4) return { structure: s, ok: false, shafts: 4, why: `Overshot on four shafts has four blocks; this picture needs ${b.count}.` };
    if (multi >= 0) return { structure: s, ok: false, shafts: 4, why: `Overshot shows one block per pattern pick; row ${multi + 1} asks for ${b.rows[multi]!.length} at once.` };
    // An empty row is woven on a block the picture does not use; with all four in use there is none.
    const empty = b.rows.findIndex((r) => r.length === 0);
    if (empty >= 0 && b.count >= 4) return { structure: s, ok: false, shafts: 4, why: `Row ${empty + 1} shows no pattern, which overshot weaves on a block the picture does not use; all four are in use.` };
    return { structure: s, ok: true, shafts: 4, why: `Four shafts for ${blocks(b.count)}: each block is a pair of neighbouring shafts, and neighbouring blocks share a shaft, so their edges show half-tones.` };
  }
  if (s === 'summer-winter') {
    const shafts = 2 + b.count;
    if (shafts > 24) return { structure: s, ok: false, shafts, why: `Summer and winter needs two shafts plus one per block: ${shafts}, more than the loom has.` };
    return { structure: s, ok: true, shafts, why: `${shafts} shafts: two tie-down shafts and one for each of ${b.count === 1 ? 'the one block' : `the ${b.count} blocks`}. Any blocks can show together.` };
  }
  const shafts = 4 * b.count;
  if (shafts > 24) return { structure: s, ok: false, shafts, why: `Double weave needs four shafts per block: ${shafts}, more than the loom has (six blocks at most).` };
  return { structure: s, ok: true, shafts, why: `${shafts} shafts: four for each of ${b.count === 1 ? 'the one block' : `the ${b.count} blocks`}. Each square is one colour's cloth on top of the other's.` };
}

export interface ProfileYarns { light: Yarn; dark: Yarn; tabby: Yarn }

/**
 * Weave the picture: `repeatX` and `repeatY` copies of it across and along. Each square is about
 * a centimetre: six ends of overshot, two units of summer and winter, eight ends of double weave.
 */
export function weaveProfile(grid: boolean[][], s: Structure, y: ProfileYarns, name = 'Your blocks', repeatX = 2, repeatY = 2): { draft: Draft | null; plan: Plan } {
  const b = findBlocks(grid);
  const p = plan(b, s);
  if (!p.ok) return { draft: null, plan: p };
  const th: number[] = [], tr: number[][] = [];
  for (let k = 0; k < repeatX; k++) th.push(...b.columns);
  for (let k = 0; k < repeatY; k++) tr.push(...b.rows);
  let draft: Draft;
  if (s === 'overshot') {
    const prof: Profile = { threading: th, sizes: th.map(() => 6), treadling: tr.map((r) => r.length ? r : []), heights: tr.map(() => 5) };
    // A row with no block showing is woven as a block that is not in the picture: there is none
    // on four shafts, so it gets the block opposite the first one (its own background).
    const used = new Set(b.columns);
    const spare = [0, 1, 2, 3].find((k) => !used.has(k))!; // plan() refused the picture if there is none
    prof.treadling = prof.treadling.map((r) => (r.length ? r : [spare]));
    draft = overshot(name, prof, { warp: y.tabby, ground: y.tabby, pattern: y.dark }, 10, 18).draft;
  } else if (s === 'summer-winter') {
    const prof: Profile = { threading: th.flatMap((c) => [c, c]), treadling: tr, heights: tr.map(() => 2) };
    draft = summerAndWinter(name, prof, { warp: y.tabby, ground: y.tabby, pattern: y.dark }, 10, 20).draft;
  } else {
    const prof: Profile = { threading: th, treadling: tr, heights: tr.map(() => 2) };
    draft = blockDoubleWeave(name, prof, { warp: y.dark, warp2: y.light, ground: y.dark, pattern: y.light }, 8, 14, 14).draft;
  }
  draft.name = name;
  return { draft, plan: p };
}

/** A starting picture: a small cross in a frame, symmetrical, four blocks. */
export function samplePicture(): boolean[][] {
  const t = [
    '10000001',
    '01011010',
    '00111100',
    '01111110',
    '01111110',
    '00111100',
    '01011010',
    '10000001',
  ];
  return t.map((r) => [...r].map((c) => c === '1'));
}
