// The pattern book: drafts to put on the loom, from plain weave to coverlets. Each entry builds
// its draft from the structure's definition (structures.ts, blocks.ts), or from a draft printed
// in a public-domain weaving book (historical.ts), so nothing here is a picture of cloth.

import { type Draft, type Yarn } from './draft';
import { blockDoubleWeave, doubleCloth, overshot, asDrawnIn, summerAndWinter, type Profile } from './blocks';
import { inOrder, mirror, point, repeat, satinTieup, straight, treadleOrder, twillTieup } from './structures';
import { yarn } from './yarns';
import { HISTORICAL } from './historical';

export const FAMILIES = ['Plain and twill', 'Satin', 'Colour and weave', 'Overshot', 'Summer and winter', 'Lace', 'Double weave'] as const;
export type Family = (typeof FAMILIES)[number];

export interface Entry {
  id: string;
  family: Family;
  name: string;
  /** One or two sentences for the pattern book. */
  blurb: string;
  /** Where the draft comes from, if it is a historical one. */
  source?: string;
  make: () => Draft;
}

function draft(name: string, shafts: number, threading: number[], tieup: number[][], treadling: number[][], yarns: Yarn[], warp: number[], weft: number[], epc: number, ppc: number, notes?: string): Draft {
  return { name, notes, shafts, treadles: tieup.length, threading, tieup, treadling, yarns, warp, weft, epc, ppc };
}
const fill = (n: number, v: number) => Array.from({ length: n }, () => v);
const order = (seq: number[], n: number) => repeat(seq, n);

const ENDS = 192;

export const LIBRARY: Entry[] = [
  {
    id: 'plain', family: 'Plain and twill', name: 'Plain weave',
    blurb: 'Over one, under one: the oldest cloth and the firmest. Two shafts are enough; the two treadles are pressed in turn.',
    make: () => draft('Plain weave', 2, straight(2, ENDS), [[0], [1]], inOrder(2, 64), [yarn('cotton', 'natural'), yarn('cotton', 'madder')], fill(ENDS, 0), fill(64, 1), 9, 9),
  },
  {
    id: 'basket', family: 'Plain and twill', name: 'Basket weave',
    blurb: 'Plain weave with the threads in pairs: two over, two under. Softer and more open than plain weave.',
    make: () => draft('Basket weave', 4, straight(4, ENDS), [[0, 1], [2, 3]], treadleOrder([0, 0, 1, 1], 64), [yarn('cotton', 'natural'), yarn('cotton', 'indigo')], fill(ENDS, 0), fill(64, 1), 10, 10),
  },
  {
    id: 'twill22', family: 'Plain and twill', name: '2/2 twill',
    blurb: 'Each pick lifts the same pair of shafts as the last, moved over by one, so the crossings step sideways and draw a diagonal. Two over, two under.',
    make: () => draft('2/2 twill', 4, straight(4, ENDS), twillTieup(2, 2), inOrder(4, 64), [yarn('wool', 'indigo'), yarn('wool', 'natural')], fill(ENDS, 0), fill(64, 1), 7, 7),
  },
  {
    id: 'denim', family: 'Plain and twill', name: 'Denim (3/1 twill)',
    blurb: 'A warp-faced twill: three shafts of four go up every pick, so the indigo warp covers the face and the white weft shows on the back.',
    make: () => draft('Denim (3/1 twill)', 4, straight(4, ENDS), twillTieup(3, 1), inOrder(4, 64), [yarn('cotton', 'denim'), yarn('cotton', 'bleached')], fill(ENDS, 0), fill(64, 1), 12, 9),
  },
  {
    id: 'herringbone', family: 'Plain and twill', name: 'Herringbone',
    blurb: 'A 2/2 twill whose threading turns back on itself with a skip, so the diagonal reverses with a clean break.',
    make: () => {
      const unit = [...repeat([0, 1, 2, 3], 16), ...repeat([1, 0, 3, 2], 16)];
      return draft('Herringbone', 4, repeat(unit, ENDS), twillTieup(2, 2), inOrder(4, 64), [yarn('wool', 'grey'), yarn('wool', 'black')], fill(ENDS, 0), fill(64, 1), 7, 7);
    },
  },
  {
    id: 'diamond', family: 'Plain and twill', name: 'Point twill diamonds',
    blurb: 'Threaded in a point (1 2 3 4 3 2 1) and treadled the same way, the twill turns at every point in both directions and closes into diamonds.',
    make: () => {
      const th = point(4, ENDS);
      return draft('Point twill diamonds', 4, th, twillTieup(2, 2), treadleOrder(mirror([0, 1, 2, 3]), 72), [yarn('wool', 'indigo'), yarn('wool', 'natural')], fill(ENDS, 0), fill(72, 1), 7, 7);
    },
  },
  {
    id: 'rosepath', family: 'Plain and twill', name: 'Rosepath',
    blurb: 'A Scandinavian point twill threading, 1 2 3 4 1 4 3 2. Treadled as it is threaded, small four-petalled figures appear.',
    make: () => {
      const th = repeat([0, 1, 2, 3, 0, 3, 2, 1], ENDS);
      return draft('Rosepath', 4, th, twillTieup(2, 2), treadleOrder([0, 1, 2, 3, 0, 3, 2, 1], 64), [yarn('linen', 'flax'), yarn('wool', 'madder')], fill(ENDS, 0), fill(64, 1), 8, 8);
    },
  },
  {
    id: 'satin5', family: 'Satin', name: 'Five-shaft satin',
    blurb: 'Each end goes under one pick in five, and the places where it does are scattered, never touching, so the face is smooth floats of warp that catch the light.',
    make: () => draft('Five-shaft satin', 5, straight(5, ENDS + 8), satinTieup(5, 2), inOrder(5, 60), [yarn('silk', 'plum'), yarn('silk', 'rose')], fill(ENDS + 8, 0), fill(60, 1), 20, 16),
  },
  {
    id: 'satin8', family: 'Satin', name: 'Eight-shaft satin',
    blurb: 'Eight shafts, a move of three. Longer floats than the five-shaft satin, and a smoother face.',
    make: () => draft('Eight-shaft satin', 8, straight(8, ENDS + 8), satinTieup(8, 3), inOrder(8, 64), [yarn('silk', 'teal'), yarn('silk', 'natural')], fill(ENDS + 8, 0), fill(64, 1), 22, 18),
  },
  {
    id: 'houndstooth', family: 'Colour and weave', name: 'Houndstooth',
    blurb: 'A plain 2/2 twill with four dark and four light threads in both warp and weft. The structure is only diagonals; the colour order turns them into hooked checks.',
    make: () => draft('Houndstooth', 4, straight(4, ENDS), twillTieup(2, 2), inOrder(4, 64), [yarn('wool', 'black'), yarn('wool', 'bleached')], order([0, 0, 0, 0, 1, 1, 1, 1], ENDS), order([0, 0, 0, 0, 1, 1, 1, 1], 64), 7, 7),
  },
  {
    id: 'logcabin', family: 'Colour and weave', name: 'Log cabin',
    blurb: 'Plain weave, with dark and light alternating, and the order swapped every few threads. Where it swaps, lines run the other way.',
    make: () => {
      const unit = [...repeat([0, 1], 8), ...repeat([1, 0], 8)];
      return draft('Log cabin', 2, straight(2, ENDS), [[0], [1]], inOrder(2, 64), [yarn('cotton', 'indigo'), yarn('cotton', 'natural')], repeat(unit, ENDS), repeat(unit, 64), 9, 9);
    },
  },
  ...HISTORICAL,
  {
    id: 'monksbelt', family: 'Overshot', name: "Monk's belt",
    blurb: 'Overshot on two opposite blocks, 1-2 and 3-4, so a block of pattern and a block of plain cloth always face each other. Woven as drawn in.',
    make: () => {
      const p: Profile = { threading: [0, 2, 0, 2, 0, 2, 0, 2, 0], sizes: [2, 2, 2, 6, 10, 6, 2, 2, 2], treadling: [] };
      const units = Math.ceil(ENDS / 34);
      const big: Profile = { threading: [], sizes: [], treadling: [] };
      for (let k = 0; k < units; k++) { big.threading.push(...p.threading); big.sizes!.push(...p.sizes!); }
      const t = asDrawnIn(p);
      big.treadling = t.treadling; big.heights = t.heights;
      return overshot("Monk's belt", big, { warp: yarn('cotton', 'natural'), ground: yarn('cotton', 'natural'), pattern: yarn('heavyWool', 'madder') }).draft;
    },
  },
  {
    id: 'sw-snowflake', family: 'Summer and winter', name: 'Summer and winter blocks',
    blurb: 'Every fourth end ties the pattern weft down, so the floats are never longer than three, whatever the design. One face is dark where the other is light: summer on one side, winter on the other.',
    make: () => {
      const th = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1];
      const rows = th.map((b) => [b]);
      const prof: Profile = { threading: repeat(th, 48), treadling: [...rows, ...rows], heights: fill(24, 1) };
      return summerAndWinter('Summer and winter blocks', prof, { warp: yarn('cotton', 'natural'), ground: yarn('cotton', 'natural'), pattern: yarn('wool', 'indigo') }).draft;
    },
  },
  {
    id: 'dw-two', family: 'Double weave', name: 'Two cloths at once',
    blurb: 'Two layers on four shafts, each its own plain weave: the dark layer on shafts 1 and 3 with the dark shuttle, the light layer under it. Lift one off and there is another.',
    make: () => doubleCloth('Two cloths at once', 'two', { warp: yarn('cotton', 'indigo'), warp2: yarn('cotton', 'natural'), ground: yarn('cotton', 'indigo'), pattern: yarn('cotton', 'natural') }, ENDS, 96),
  },
  {
    id: 'dw-tube', family: 'Double weave', name: 'A tube',
    blurb: 'The same two layers with one shuttle going round them: top, bottom, top, bottom. The weft joins the layers at both selvedges.',
    make: () => doubleCloth('A tube', 'tube', { warp: yarn('cotton', 'madder'), warp2: yarn('cotton', 'madder'), ground: yarn('cotton', 'weld'), pattern: yarn('cotton', 'weld') }, ENDS, 96),
  },
  {
    id: 'dw-width', family: 'Double weave', name: 'Double width',
    blurb: 'One shuttle, top, bottom, bottom, top: the layers are joined at one selvedge only, and off the loom the cloth opens out to twice the width of the loom.',
    make: () => doubleCloth('Double width', 'width', { warp: yarn('wool', 'green'), warp2: yarn('wool', 'green'), ground: yarn('wool', 'natural'), pattern: yarn('wool', 'natural') }, ENDS, 96),
  },
  {
    id: 'dw-blocks', family: 'Double weave', name: 'Double weave squares',
    blurb: 'Eight shafts, two blocks. In each block one colour is on top and the other underneath, and where they trade places the two cloths are locked into one.',
    make: () => {
      const prof: Profile = { threading: repeat([0, 1], 24), treadling: repeat([[0], [1]], 8), heights: fill(8, 2) };
      return blockDoubleWeave('Double weave squares', prof, { warp: yarn('cotton', 'indigo'), warp2: yarn('cotton', 'natural'), ground: yarn('cotton', 'indigo'), pattern: yarn('cotton', 'natural') }).draft;
    },
  },
];

export function entry(id: string): Entry | undefined {
  return LIBRARY.find((e) => e.id === id);
}
