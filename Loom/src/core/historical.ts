// Drafts read from public-domain weaving books (historical-data.ts, generated from
// data-src/drafts.json). Both books write a sinking shed; Loom ties the blanks instead, the rule
// Atwater herself gives for looms that only lift (1928, p. 97), so a treadle lifts exactly the
// shafts the book's treadle would leave up.
//
// Threading: the books thread from their right-hand end. Loom's end 1 is on the weaver's left, so
// the book's first thread is put at the right and the draft reads the same way as the printed one.
//
// Treadling: where the book prints one, it is used as printed, with a tabby pick before each
// pattern pick (Atwater p. 113: tabby B, pattern, tabby A, pattern). Where the book says "as drawn
// in", each block is woven with one pattern pick fewer than the ends under it (Atwater p. 137),
// counting round the end of the repeat, so the blocks come out square along the diagonal.

import type { Entry } from './library';
import { type Draft, type Yarn } from './draft';
import { SOURCES, type HistoricalSource } from './historical-data';
import { yarn, type Dye } from './yarns';

export const SHAFTS = 4;

function src(id: string): HistoricalSource {
  const s = SOURCES.find((x) => x.id === id);
  if (!s) throw new Error(`no historical draft ${id}`);
  return s;
}

/** Rising-shed tie-up: each treadle lifts the shafts the book's treadle does not sink. 0-based. */
export function risingTieup(s: HistoricalSource): number[][] {
  return s.sink.map((sh) => [1, 2, 3, 4].filter((x) => !sh.includes(x)).map((x) => x - 1));
}

/** The treadle (index) whose sinking pair is the block {a, b}, 1-based shafts. */
function treadleForBlock(s: HistoricalSource, a: number, b: number): number {
  return s.sink.findIndex((sh) => sh.length === 2 && sh.includes(a) && sh.includes(b));
}

/**
 * The pattern treadling "as drawn in": consecutive threads (in threading order, wrapping round
 * the repeat) define a block by the pair of shafts they are on; runs of the same block are woven
 * with that block's treadle, once per pair (one fewer than the ends under the block).
 */
export function asDrawnInTreadling(s: HistoricalSource, extraPerBlock = 0): [number, number][] {
  const t = s.threads;
  const n = t.length;
  const blocks: number[] = [];
  for (let i = 0; i < n; i++) blocks.push(treadleForBlock(s, t[i]!, t[(i + 1) % n]!));
  // Rotate so the first run is not split by the wrap.
  let start = 0;
  if (blocks[0] === blocks[n - 1]) { while (start < n && blocks[start] === blocks[0]) start++; if (start === n) start = 0; }
  const out: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const b = blocks[(start + k) % n]!;
    const last = out[out.length - 1];
    if (last && last[0] === b) last[1]++; else out.push([b, 1]);
  }
  // Put the run holding the first thread first again, so the treadling starts where the book does.
  // With start > 0 that run wrapped round the end and was counted last.
  const rotated = start > 0 ? [out[out.length - 1]!, ...out.slice(0, -1)] : out;
  return rotated.map(([b, c]) => [b, c + extraPerBlock]);
}

/** The printed pattern treadling, as treadle indices and repeat counts. */
export function printedTreadling(s: HistoricalSource): [number, number][] {
  return (s.sequence ?? []).map(([label, times]) => [s.labels.indexOf(label), times]);
}

interface Look { warp: Yarn; tabby: Yarn; pattern: Yarn; epc: number; ppc: number }

function coverletLook(pattern: Dye): Look {
  return { warp: yarn('cotton', 'natural', 'Cotton 8/2, natural (warp)'), tabby: yarn('cotton', 'natural', 'Cotton 8/2, natural (tabby)'), pattern: yarn('heavyWool', pattern), epc: 10, ppc: 18 };
}

/** Build an overshot draft: threading repeated to about `target` ends, tabby between pattern picks. */
export function overshotFrom(s: HistoricalSource, look: Look, pattern: [number, number][], tabby: [number, number], target = 200): Draft {
  const reps = Math.max(1, Math.round(target / s.threads.length));
  const reading: number[] = [];
  for (let r = 0; r < reps; r++) reading.push(...s.threads);
  const threading = reading.map((x) => x - 1).reverse();
  const tieup = risingTieup(s);
  const treadling: number[][] = [];
  const weft: number[] = [];
  let k = 0;
  for (const [tr, times] of pattern) {
    for (let i = 0; i < times; i++) {
      treadling.push([k % 2 === 0 ? tabby[1] : tabby[0]]); weft.push(1);
      treadling.push([tr]); weft.push(2);
      k++;
    }
  }
  return {
    name: s.printedName.replace(/^No\.? ?\d+,? ?/, '').trim() || s.printedName,
    notes: `${s.printedName}. ${s.author}, ${s.title} (${s.year}), p. ${s.page}.`,
    shafts: SHAFTS, treadles: tieup.length, threading, tieup, treadling,
    yarns: [look.warp, look.tabby, look.pattern],
    warp: threading.map(() => 0), weft, epc: look.epc, ppc: look.ppc,
  };
}

function cite(s: HistoricalSource): string {
  return `${s.author}, ${s.title}, ${s.year}, ${s.figure.replace(/ \(\d+\)$/, '')}, p. ${s.page}.`;
}

const A = (id: string) => src(id);
const ATWATER_TABBY: [number, number] = [4, 5]; // treadles A and B

export const HISTORICAL: Entry[] = [
  {
    id: 'honeysuckle', family: 'Overshot', name: 'Honeysuckle',
    blurb: 'Atwater\'s worked example of overshot, treadled exactly as she prints it: a tabby pick, then a pattern pick on the block\'s treadle, round and round.',
    source: cite(A('atwater-1928-06-honeysuckle')),
    make: () => overshotFrom(A('atwater-1928-06-honeysuckle'), coverletLook('indigo'), printedTreadling(A('atwater-1928-06-honeysuckle')), ATWATER_TABBY),
  },
  {
    id: 'whigrose', family: 'Overshot', name: 'Whig Rose, or Methodist Wheel',
    blurb: 'One of the best-known coverlet patterns, woven "rose fashion" from Atwater\'s printed treadling: a small rose, a large rose, a small rose. The print repeats "1, 3 times" at the start, probably a misprint, and Loom weaves it as printed.',
    source: cite(A('atwater-1928-91-whig-rose')),
    make: () => overshotFrom(A('atwater-1928-91-whig-rose'), coverletLook('madder'), printedTreadling(A('atwater-1928-91-whig-rose')), ATWATER_TABBY),
  },
  {
    id: 'lily', family: 'Overshot', name: 'Lily of the Valley',
    blurb: 'Also called Rose in the Wilderness and Bonaparte\'s March: 302 ends, "a very plain pattern indeed, but many handsome old coverlets were woven on this treadling". Woven as drawn in.',
    source: cite(A('atwater-1928-20-lily-of-the-valley-bonapartes-march')),
    make: () => overshotFrom(A('atwater-1928-20-lily-of-the-valley-bonapartes-march'), coverletLook('indigo'), asDrawnInTreadling(A('atwater-1928-20-lily-of-the-valley-bonapartes-march')), ATWATER_TABBY, 300),
  },
  {
    id: 'chariot', family: 'Overshot', name: 'Single Chariot-Wheels, Small',
    blurb: 'A small wheel pattern, "used alone for small work and in combination with tables for coverlets". Woven as drawn in.',
    source: cite(A('atwater-1928-65-single-chariot-wheels-small')),
    make: () => overshotFrom(A('atwater-1928-65-single-chariot-wheels-small'), coverletLook('madder'), asDrawnInTreadling(A('atwater-1928-65-single-chariot-wheels-small')), ATWATER_TABBY),
  },
  {
    id: 'butternut', family: 'Overshot', name: 'Butternut',
    blurb: '"An excellent pattern for small work", 36 ends to the repeat. Woven as drawn in.',
    source: cite(A('atwater-1928-08-butternut')),
    make: () => overshotFrom(A('atwater-1928-08-butternut'), coverletLook('walnut'), asDrawnInTreadling(A('atwater-1928-08-butternut')), ATWATER_TABBY),
  },
  {
    id: 'turkeyfoot', family: 'Overshot', name: 'Turkey-Foot',
    blurb: 'A pattern "on opposites": blocks 1-2 and 3-4, then 2-3 and 1-4, each treadled six times as Atwater prints it.',
    source: cite(A('atwater-1928-03-turkey-foot')),
    make: () => overshotFrom(A('atwater-1928-03-turkey-foot'), coverletLook('rust'), printedTreadling(A('atwater-1928-03-turkey-foot')), ATWATER_TABBY),
  },
  {
    id: 'monksbelt', family: 'Overshot', name: "Monk's Belt",
    blurb: 'Overshot on two opposite blocks only, 1-2 and 3-4, so pattern and plain cloth always face each other. Atwater prints no treadling for it; Loom weaves it as drawn in.',
    source: cite(A('atwater-1928-121-monks-belt')),
    make: () => overshotFrom(A('atwater-1928-121-monks-belt'), coverletLook('madder'), asDrawnInTreadling(A('atwater-1928-121-monks-belt')), ATWATER_TABBY),
  },
  {
    id: 'bigdiamond', family: 'Overshot', name: 'The Big Diamond',
    blurb: 'From Worst\'s Colonial patterns. He writes plain weave on shafts 1-2 against 3-4, not 1-3 against 2-4, and Loom keeps his notation and his tie-up. His text gives a repeat of 168 ends; 130 are drawn, and those are what is threaded here.',
    source: cite(A('worst-1918-big-diamond')),
    make: () => {
      const s = A('worst-1918-big-diamond');
      // Worst weaves each block as many times as there are threads in it (p. 62).
      return overshotFrom(s, coverletLook('indigo'), asDrawnInTreadling(s, 1), [s.labels.indexOf('right_middle_tabby'), s.labels.indexOf('left_middle_tabby')], 260);
    },
  },
  {
    id: 'goose-eye', family: 'Plain and twill', name: 'Goose-Eye (Atwater No. 291)',
    blurb: 'A point twill threading treadled "as drawn in", 1 2 3 4 1 2 3 4 1 2 3 2 1 4 3 2 1 4 3 2, as Atwater prints it: the diagonals close into eyes. One shuttle, no tabby.',
    source: cite(A('atwater-1928-291-herringbone-goose-eye')),
    make: () => twill291('goose-eye'),
  },
  {
    id: 'herring291', family: 'Plain and twill', name: 'Herring-Bone (Atwater No. 291)',
    blurb: 'The same threading treadled 1 2 3 4 over and over: the twill only turns across the cloth, and makes herringbone.',
    source: cite(A('atwater-1928-291-herringbone-goose-eye')),
    make: () => twill291('herring-bone'),
  },
];

/**
 * Two lace-like weaves from Atwater (1928), read from Diagrams 44 and 46. Their sinking tie-ups
 * are turned into lifts by tying the blanks, which on a loom that only lifts opens the very same
 * sheds (four shafts: sinking 1 and 2 leaves 3 and 4 up).
 */
function atwaterSmall(kind: 'mso' | 'huck'): Draft {
  // Threadings as read from the right, 1-based shafts.
  const unit = kind === 'mso' ? [1, 2, 1, 2, 3, 4, 3, 4, 1, 3, 1, 3, 2, 4, 2, 4] : [1, 2, 1, 2, 1, 3, 4, 3, 4, 3];
  const sink = kind === 'mso' ? [[1, 2], [3, 4], [2, 4], [1, 3]] : [[3], [1, 4], [1], [2, 3]];
  // M's and O's: treadles 1 and 3 alternately for eight shots, then 5 and 6 (here 1, 2, then 3, 4).
  // Huck: 2, 1, 2, 1, 2; 4, 3, 4, 3, 4 (here 0-based).
  const order = kind === 'mso' ? [0, 1, 0, 1, 0, 1, 0, 1, 2, 3, 2, 3, 2, 3, 2, 3] : [1, 0, 1, 0, 1, 3, 2, 3, 2, 3];
  const reading: number[] = [];
  const reps = Math.round(200 / unit.length);
  for (let r = 0; r < reps; r++) reading.push(...unit);
  const threading = reading.map((x) => x - 1).reverse();
  const tieup = sink.map((sh) => [1, 2, 3, 4].filter((x) => !sh.includes(x)).map((x) => x - 1));
  const P = order.length * Math.ceil(80 / order.length);
  const treadling = Array.from({ length: P }, (_, i) => [order[i % order.length]!]);
  return {
    name: kind === 'mso' ? "M's and O's" : 'Huck',
    notes: `${kind === 'mso' ? "Ms and Os, No. 251, Diagram 44, p. 256; treadling p. 255" : 'Huck, No. 272, Diagram 46, p. 266; treadling p. 265'}. Mary Meigs Atwater, The Shuttle-Craft Book of American Hand-Weaving (1928).`,
    shafts: 4, treadles: 4, threading, tieup, treadling,
    yarns: [yarn('linen', kind === 'mso' ? 'bleached' : 'flax'), yarn('linen', kind === 'mso' ? 'bleached' : 'flax')],
    warp: threading.map(() => 0), weft: treadling.map(() => 1), epc: 9, ppc: 9,
  };
}

HISTORICAL.push(
  {
    id: 'mso', family: 'Lace', name: "M's and O's",
    blurb: 'Linen in two figures of eight threads, woven with one shuttle and no tabby: where the threads pair up they pull together, and the cloth shows the letters\' blocks in texture alone.',
    source: 'Mary Meigs Atwater, The Shuttle-Craft Book of American Hand-Weaving, 1928, No. 251, Diagram 44, p. 256; treadling p. 255.',
    make: () => atwaterSmall('mso'),
  },
  {
    id: 'huck', family: 'Lace', name: 'Huck',
    blurb: 'Huckaback, the towel weave: blocks of five ends, a special tie-up, and floats of five that lie on alternate picks over plain weave. Atwater calls the old spelling "hookabag".',
    source: 'Mary Meigs Atwater, The Shuttle-Craft Book of American Hand-Weaving, 1928, No. 272, Diagram 46, p. 266; treadling p. 265.',
    make: () => atwaterSmall('huck'),
  },
);

function twill291(variant: 'goose-eye' | 'herring-bone'): Draft {
  const s = A('atwater-1928-291-herringbone-goose-eye');
  const reps = 9;
  const reading: number[] = [];
  for (let r = 0; r < reps; r++) reading.push(...s.threads);
  const threading = reading.map((x) => x - 1).reverse();
  const tieup = risingTieup(s).slice(0, 4);
  const order = s.variants![variant]!.map((t) => t - 1);
  const P = order.length * Math.ceil(80 / order.length);
  const treadling = Array.from({ length: P }, (_, i) => [order[i % order.length]!]);
  return {
    name: variant === 'goose-eye' ? 'Goose-Eye' : 'Herring-Bone',
    notes: `${s.printedName}. ${s.author}, ${s.title} (${s.year}), p. ${s.page}.`,
    shafts: 4, treadles: 4, threading, tieup, treadling,
    yarns: [yarn('wool', 'natural'), yarn('wool', variant === 'goose-eye' ? 'indigo' : 'walnut')],
    warp: threading.map(() => 0), weft: treadling.map(() => 1), epc: 7, ppc: 7,
  };
}
