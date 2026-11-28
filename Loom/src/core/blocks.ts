// Block weaves: a pattern drawn as a small grid of blocks (the profile draft) becomes a full
// threading and liftplan in a chosen structure. The same profile can be woven as overshot, summer
// and winter, or double weave, and comes out as the same picture in three different cloths.

import { type Draft, type Yarn, treadlesFor } from './draft';

export interface Profile {
  /** Warp units: the block each unit is threaded in (0 = A). */
  threading: number[];
  /** Threads per warp unit, per unit (overshot only; other structures have fixed units). */
  sizes?: number[];
  /** Weft units: the blocks where the pattern weft shows on the face. */
  treadling: number[][];
  /** Repeats of each weft unit (overshot: pattern picks; other structures: unit repeats). */
  heights?: number[];
}

export interface BlockYarns {
  warp: Yarn;
  /** The pattern weft (overshot, summer and winter) or the second layer (double weave). */
  pattern: Yarn;
  /** The ground weft: tabby for overshot and summer and winter, the first layer for double weave. */
  ground: Yarn;
  /** Double weave only: the second warp. */
  warp2?: Yarn;
}

export interface Built { draft: Draft; warning?: string }

function base(name: string, shafts: number, yarns: Yarn[], epc: number, ppc: number): Draft {
  return { name, shafts, treadles: 0, threading: [], tieup: [], treadling: [], yarns, warp: [], weft: [], epc, ppc };
}

/** Fill in tie-up and treadling from a liftplan, keeping the liftplan if a floor loom cannot do it. */
function finish(d: Draft, liftplan: number[][], maxTreadles = 12): Built {
  const t = treadlesFor(liftplan, maxTreadles);
  if (t) {
    d.tieup = t.tieup; d.treadling = t.treadling; d.treadles = t.tieup.length; delete d.liftplan;
    return { draft: d };
  }
  d.liftplan = liftplan; d.treadles = 0;
  return { draft: d, warning: `This needs more than ${maxTreadles} treadles, so it is written as a liftplan.` };
}

// ---------------------------------------------------------------------------------- overshot

/** The four overshot blocks on four shafts: A = 1-2, B = 2-3, C = 3-4, D = 4-1 (0-based here). */
export const OVERSHOT_BLOCKS: readonly (readonly [number, number])[] = [[0, 1], [1, 2], [2, 3], [3, 0]];

/**
 * Overshot threading from a profile: each unit alternates between its block's two shafts, always
 * taking next the shaft of the other parity, so odd and even shafts alternate all the way across
 * and the two tabby treadles (1-3 and 2-4) weave plain cloth under the pattern.
 */
export function overshotThreading(units: readonly number[], sizes?: readonly number[]): number[] {
  const out: number[] = [];
  units.forEach((b, u) => {
    const pair = OVERSHOT_BLOCKS[((b % 4) + 4) % 4]!;
    const n = sizes?.[u] ?? 4;
    for (let k = 0; k < n; k++) {
      const last = out.length ? out[out.length - 1]! : 1; // start on an even (0-based odd) shaft
      const wantOdd = last % 2 === 0;
      out.push(pair[0] % 2 === (wantOdd ? 1 : 0) ? pair[0] : pair[1]);
    }
  });
  return out;
}

/**
 * Overshot: a tabby ground with a heavier pattern weft that floats over the blocks it shows.
 * Rising shed: pattern treadle for block X lifts the two shafts not in X, so the pattern weft
 * passes over X's ends; tabby treadles lift 1-3 and 2-4. Every pattern pick is followed by a
 * tabby pick, alternating a and b. One block shows per pattern pick.
 */
export function overshot(name: string, p: Profile, y: BlockYarns, epc = 9.5, ppc = 12): Built {
  const yarns = [y.warp, y.ground, y.pattern];
  const d = base(name, 4, yarns, epc, ppc);
  d.threading = overshotThreading(p.threading, p.sizes);
  d.warp = d.threading.map(() => 0);
  const lift: number[][] = [];
  let tabby = 0;
  p.treadling.forEach((blocks, u) => {
    const b = blocks[0] ?? 0;
    const pair = OVERSHOT_BLOCKS[((b % 4) + 4) % 4]!;
    const raise = [0, 1, 2, 3].filter((s) => s !== pair[0] && s !== pair[1]);
    const n = p.heights?.[u] ?? 4;
    for (let k = 0; k < n; k++) {
      lift.push(raise); d.weft.push(2);
      lift.push(tabby === 0 ? [0, 2] : [1, 3]); d.weft.push(1);
      tabby ^= 1;
    }
  });
  return finish(d, lift);
}

/** Overshot "as drawn in" (tromp as writ): the treadling follows the threading's blocks, so the motifs come out square along a diagonal. */
export function asDrawnIn(p: Profile): Profile {
  return { ...p, treadling: p.threading.map((b) => [b]), heights: p.threading.map((_, u) => p.sizes?.[u] ?? 4) };
}

// ------------------------------------------------------------------------- summer and winter

/**
 * Summer and winter: tie-down shafts 1 and 2, one pattern shaft per block, units threaded
 * 1-p-2-p. Tabby a lifts 1 and 2; tabby b lifts every pattern shaft. A pattern pick lifts one
 * tie-down and the pattern shafts of the blocks that do NOT show, so in a showing block the weft
 * floats over three ends and is tied down by the fourth. Woven in pairs: x, y, y, x with tabby
 * between. Floats are never longer than three ends, whatever the pattern.
 */
export function summerAndWinter(name: string, p: Profile, y: BlockYarns, epc = 10, ppc = 14): Built {
  const blocks = Math.max(1, ...p.threading.map((b) => b + 1));
  const shafts = 2 + blocks;
  const yarns = [y.warp, y.ground, y.pattern];
  const d = base(name, shafts, yarns, epc, ppc);
  for (const b of p.threading) d.threading.push(0, 2 + b, 1, 2 + b);
  d.warp = d.threading.map(() => 0);
  const lift: number[][] = [];
  const allPattern = Array.from({ length: blocks }, (_, b) => 2 + b);
  let tabby = 0;
  p.treadling.forEach((show, u) => {
    const background = allPattern.filter((s) => !show.includes(s - 2));
    const n = p.heights?.[u] ?? 1;
    for (let k = 0; k < n; k++) {
      for (const td of [0, 1, 1, 0]) {
        lift.push([td, ...background]); d.weft.push(2);
        lift.push(tabby === 0 ? [0, 1] : allPattern); d.weft.push(1);
        tabby ^= 1;
      }
    }
  });
  return finish(d, lift);
}

// ------------------------------------------------------------------------------- double weave

/**
 * Two layers on four shafts: the first layer's ends on shafts 1 and 3, the second's on 2 and 4.
 * A first-layer pick lifts one of 1 or 3; a second-layer pick lifts both of them, and one of 2 or 4.
 * `form` picks the order and the shuttles: two shuttles give two cloths; one shuttle alternating
 * layers gives a tube; one shuttle going top, bottom, bottom, top gives cloth woven double width.
 */
export function doubleCloth(name: string, form: 'two' | 'tube' | 'width', y: BlockYarns, ends = 96, picksCount = 96, epc = 12, ppc = 12): Draft {
  const warp2 = y.warp2 ?? y.warp;
  const yarns = [y.warp, warp2, y.ground, y.pattern];
  const d = base(name, 4, yarns, epc, ppc);
  for (let e = 0; e < ends; e++) { d.threading.push(e % 4); d.warp.push(e % 2 === 0 ? 0 : 1); }
  const T = (k: number) => [k === 0 ? 0 : 2];
  const B = (k: number) => [0, 2, k === 0 ? 1 : 3];
  const order: [layer: 'T' | 'B', k: number][] = form === 'width'
    ? [['T', 0], ['B', 0], ['B', 1], ['T', 1]]
    : [['T', 0], ['B', 0], ['T', 1], ['B', 1]];
  const lift: number[][] = [];
  for (let p = 0; p < picksCount; p++) {
    const [layer, k] = order[p % 4]!;
    lift.push(layer === 'T' ? T(k) : B(k));
    d.weft.push(form === 'two' ? (layer === 'T' ? 2 : 3) : 2);
  }
  d.tieup = [T(0), B(0), T(1), B(1)];
  d.treadles = 4;
  d.treadling = lift.map((l) => [d.tieup.findIndex((t) => t.join() === l.join())]);
  return d;
}

/**
 * Block double weave: each block takes four shafts (block A 1-4, block B 5-8 ...), dark ends on
 * the block's first and third shaft, light on its second and fourth. In each block either the
 * dark cloth or the light cloth is on top, and the layers trade places where the pattern changes,
 * which locks them together into one cloth with two faces.
 */
export function blockDoubleWeave(name: string, p: Profile, y: BlockYarns, unitEnds = 8, epc = 12, ppc = 12): Built {
  const blocks = Math.max(1, ...p.threading.map((b) => b + 1));
  const warp2 = y.warp2 ?? y.pattern;
  const yarns = [y.warp, warp2, y.ground, y.pattern];
  const d = base(name, 4 * blocks, yarns, epc, ppc);
  for (const b of p.threading) for (let k = 0; k < unitEnds; k++) { d.threading.push(4 * b + (k % 4)); d.warp.push(k % 2 === 0 ? 0 : 1); }
  const lift: number[][] = [];
  p.treadling.forEach((darkTop, u) => {
    const n = (p.heights?.[u] ?? 2) * 4;
    for (let q = 0; q < n; q++) {
      const dark = q % 2 === 0, k = (q >> 1) % 2;
      const l: number[] = [];
      for (let b = 0; b < blocks; b++) {
        const o = 4 * b, top = darkTop.includes(b);
        if (dark) { if (top) l.push(o + 2 * k); else l.push(o + 1, o + 3, o + 2 * k); }
        else { if (top) l.push(o, o + 2, o + 1 + 2 * k); else l.push(o + 1 + 2 * k); }
      }
      lift.push(l.sort((a, b2) => a - b2));
      d.weft.push(dark ? 2 : 3);
    }
  });
  return finish(d, lift);
}
