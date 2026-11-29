// The pattern book: traditional papers written down as the gestures that make them, in the
// order a marbler performs them. A recipe is played on the bench by the same code that handles
// the visitor's own hands, so a visitor can take over half way through one.

import {
  SPANISH_LAY, TRAY_MARGIN, type CombGesture, type Gesture, type Lay, type Sheet, type StrokeGesture,
} from './gestures';
import { INK_CLEAR } from './inks';
import { makeRng, type Rng } from './rng';

export type ToolKind = 'whisk' | 'brush' | 'dropper' | 'stylus' | 'rake' | 'comb' | 'bouquet' | 'breath';

export interface Step {
  readonly gesture: Gesture;
  readonly tool: ToolKind;
  /** What the marbler is doing, for the caption under the tray. */
  readonly note: string;
  /** Seconds to wait after the gesture before the next. */
  readonly rest?: number;
}

export interface Recipe {
  readonly id: string;
  readonly title: string;
  /** Other names the paper goes by. */
  readonly aka?: string;
  readonly blurb: string;
  /** Id of the palette it is usually shown in (src/core/inks.ts). */
  readonly palette: string;
  /** How the sheet is laid, when the paper depends on it. */
  readonly lay?: Lay;
  steps(sheet: Sheet, seed: number): Step[];
}

/** One caption for the whole run of rings, so the line under the tray does not flicker. */
const RINGS = 'Ink, then the other brush, ring inside ring';

const DOWN = Math.PI / 2;
const UP = -Math.PI / 2;
const RIGHT = 0;
const LEFT = Math.PI;

/** How many teeth, `spacing` apart, it takes to span the tray across a direction of travel. */
export function teethAcross(sheet: Sheet, angle: number, spacing: number): number {
  const extent = Math.abs(Math.sin(angle)) * sheet.w + Math.abs(Math.cos(angle)) * sheet.h + 2 * TRAY_MARGIN + 0.3;
  return Math.ceil(extent / spacing) + 1;
}

/** A comb or rake pass straight across the whole tray. */
export function pass(sheet: Sheet, angle: number, spacing: number, o: { offset?: number; drag: number; lambda: number }): CombGesture {
  return {
    kind: 'comb', tines: teethAcross(sheet, angle, spacing), spacing, lambda: o.lambda, drag: o.drag,
    angle, offset: o.offset ?? 0,
  };
}

const whisk = (ink: number, count: number, size: number, rng: Rng, note: string, rest = 0.5): Step => ({
  tool: 'whisk', note, rest,
  gesture: { kind: 'scatter', ink, count, size, seed: rng.int(1 << 30) },
});

/** Colour thrown in several rounds: each round squeezes the ones before it into veins. */
function stones(sheet: Sheet, rng: Rng, rounds: readonly { ink: number; name: string; count: number; size: number }[]): Step[] {
  const area = (sheet.w + 2 * TRAY_MARGIN) * (sheet.h + 2 * TRAY_MARGIN) / 1.9;
  return rounds.map((r) => whisk(r.ink, Math.round(r.count * area), r.size, rng, `Throwing ${r.name}`));
}

/** Rake lines drawn to and fro: every other line runs the other way. */
function getGel(sheet: Sheet, along: 'length' | 'width', spacing: number, drag: number, lambda: number, what: string): Step[] {
  const [a, b] = along === 'length' ? [DOWN, UP] : [RIGHT, LEFT];
  const names = along === 'length' ? ['down the tray', 'and back up'] : ['across', 'and back'];
  return [
    { tool: 'rake', note: `${what}, ${names[0]}`, rest: 0.25, gesture: pass(sheet, a, 2 * spacing, { drag, lambda }) },
    // Seen from the other direction the teeth are laid out the other way round, so the same
    // half-space shift puts the return lines between the first ones.
    { tool: 'rake', note: `${what}, ${names[1]}`, rest: 0.4, gesture: pass(sheet, b, 2 * spacing, { drag, lambda, offset: spacing }) },
  ];
}

const BINDERY = { red: 0, blue: 1, ochre: 2, black: 3, olive: 4, white: 5 } as const;
const EARTH = { indigo: 0, red: 1, yellow: 2, tobacco: 3, soot: 4, sage: 5, white: 6 } as const;
const PEACOCK = { teal: 0, turquoise: 1, midnight: 2, gold: 3, crimson: 4, black: 5 } as const;
const SUMI = { sumi: 0, grey: 1, indigo: 2, pale: 3 } as const;
const AUTUMN = { rust: 0, mustard: 1, plum: 2, moss: 3, cream: 4, umber: 5 } as const;
const SHERBET = { coral: 0, mint: 1, lilac: 2, lemon: 3, navy: 4, white: 5 } as const;
const WINTER = { ice: 0, slate: 1, pine: 2, berry: 3, snow: 4, night: 5 } as const;
const ROSE = { rose: 0, green: 1, fawn: 2, brown: 3, slate: 4, cream: 5 } as const;

function binderyStones(sheet: Sheet, rng: Rng): Step[] {
  return stones(sheet, rng, [
    { ink: BINDERY.black, name: 'lampblack', count: 70, size: 0.05 },
    { ink: BINDERY.blue, name: 'Prussian blue', count: 80, size: 0.046 },
    { ink: BINDERY.red, name: 'vermilion', count: 90, size: 0.044 },
    { ink: BINDERY.ochre, name: 'ochre', count: 80, size: 0.038 },
    { ink: BINDERY.white, name: 'white', count: 60, size: 0.026 },
  ]);
}

/** Rake to and fro both ways, then the fine comb once: what turns stones into a nonpareil. */
function combed(sheet: Sheet): Step[] {
  return [
    ...getGel(sheet, 'length', 0.1, 0.17, 0.024, 'The rake'),
    ...getGel(sheet, 'width', 0.06, 0.13, 0.017, 'A closer rake'),
    {
      tool: 'comb', note: 'The comb, once down the tray', rest: 0.6,
      gesture: pass(sheet, DOWN, 0.028, { drag: 0.075, lambda: 0.0095 }),
    },
  ];
}

function nonpareilSteps(sheet: Sheet, rng: Rng): Step[] {
  return [...binderyStones(sheet, rng), ...combed(sheet)];
}

/** A rake path that snakes from side to side while it is drawn down the tray. */
function snakePath(sheet: Sheet, x: number, amplitude: number, wavelength: number): number[] {
  const path: number[] = [];
  const y0 = -TRAY_MARGIN - 0.12;
  const y1 = sheet.h + TRAY_MARGIN + 0.12;
  const n = Math.ceil((y1 - y0) / 0.01);
  for (let i = 0; i <= n; i++) {
    const y = y0 + (y1 - y0) * i / n;
    path.push(x + amplitude * Math.sin(2 * Math.PI * y / wavelength), y);
  }
  return path;
}

export const RECIPES: readonly Recipe[] = [
  {
    id: 'stone', title: 'Stone', aka: 'Turkish; battal',
    blurb: 'Colour thrown from a brush and nothing more, black first. Every colour that lands pushes the earlier ones into veins.',
    palette: 'ebru',
    steps: (sheet, seed) => stones(sheet, makeRng(seed), [
      { ink: EARTH.soot, name: 'soot black', count: 60, size: 0.052 },
      { ink: EARTH.indigo, name: 'indigo', count: 80, size: 0.05 },
      { ink: EARTH.red, name: 'red earth', count: 85, size: 0.046 },
      { ink: EARTH.yellow, name: 'yellow earth', count: 80, size: 0.042 },
      { ink: EARTH.sage, name: 'sage green', count: 60, size: 0.036 },
      { ink: EARTH.white, name: 'white', count: 50, size: 0.028 },
    ]),
  },
  {
    id: 'vein', title: 'Italian vein', aka: 'hair vein',
    blurb: 'A stone pattern finished with a fine rain of gall water over the whole bath, which drives the colour into a net of hair veins.',
    palette: 'bindery',
    steps: (sheet, seed) => {
      const rng = makeRng(seed);
      const area = (sheet.w + 2 * TRAY_MARGIN) * (sheet.h + 2 * TRAY_MARGIN) / 1.9;
      return [
        ...stones(sheet, rng, [
          { ink: BINDERY.black, name: 'lampblack', count: 50, size: 0.05 },
          { ink: BINDERY.red, name: 'vermilion', count: 70, size: 0.048 },
          { ink: BINDERY.blue, name: 'Prussian blue', count: 70, size: 0.046 },
          { ink: BINDERY.ochre, name: 'ochre', count: 60, size: 0.04 },
        ]),
        whisk(INK_CLEAR, Math.round(420 * area), 0.03, rng, 'Gall water, sprinkled fine', 0.3),
        whisk(INK_CLEAR, Math.round(300 * area), 0.024, rng, 'And again', 0.6),
      ];
    },
  },
  {
    id: 'getgel', title: 'Gel-git', aka: 'come and go; get-gel',
    blurb: 'Turkish for back and forth. Over the stones a rake is drawn the length of the tray and back, then across and back, each return between the lines of the pass before.',
    palette: 'bindery',
    steps: (sheet, seed) => {
      const rng = makeRng(seed);
      return [
        ...binderyStones(sheet, rng),
        ...getGel(sheet, 'length', 0.1, 0.2, 0.024, 'The rake'),
        ...getGel(sheet, 'width', 0.075, 0.17, 0.02, 'The rake'),
      ];
    },
  },
  {
    id: 'nonpareil', title: 'Nonpareil', aka: 'combed; taraklı',
    blurb: 'Gel-git, then a fine comb pulled once through it, across the last strokes: rows of small arches.',
    palette: 'bindery',
    steps: (sheet, seed) => nonpareilSteps(sheet, makeRng(seed)),
  },
  {
    id: 'bouquet', title: 'Bouquet', aka: 'peacock',
    blurb: 'A nonpareil finished with a comb of two staggered rows of teeth, drawn down the tray in loose waves, which fans the arches into plumes.',
    palette: 'peacock',
    steps: (sheet, seed) => {
      const rng = makeRng(seed);
      const base = stones(sheet, rng, [
        { ink: PEACOCK.black, name: 'black', count: 60, size: 0.05 },
        { ink: PEACOCK.midnight, name: 'midnight blue', count: 80, size: 0.048 },
        { ink: PEACOCK.teal, name: 'teal', count: 85, size: 0.046 },
        { ink: PEACOCK.gold, name: 'gold', count: 70, size: 0.04 },
        { ink: PEACOCK.turquoise, name: 'turquoise', count: 70, size: 0.036 },
        { ink: PEACOCK.crimson, name: 'crimson', count: 50, size: 0.03 },
      ]);
      const spacing = 0.13;
      const tines = Math.ceil((sheet.w + 2 * TRAY_MARGIN + 0.2) / spacing) + 1;
      const snake: StrokeGesture = {
        kind: 'stroke', tines, spacing, lambda: 0.018, strength: 1, barAngle: 0, doubleRow: 0.065, endless: true,
        path: snakePath(sheet, sheet.w / 2, 0.036, 0.16),
      };
      return [
        ...base,
        ...combed(sheet),
        { tool: 'bouquet', note: 'The bouquet comb, snaked down the tray', rest: 0.6, gesture: snake },
      ];
    },
  },
  {
    id: 'curl', title: 'French curl', aka: 'snail',
    blurb: 'Rows of whorls over a ground of stones, each made by circling a stylus. The Turkish nightingale’s nest is its cousin.',
    palette: 'autumn',
    steps: (sheet, seed) => {
      const rng = makeRng(seed);
      const steps = stones(sheet, rng, [
        { ink: AUTUMN.umber, name: 'umber', count: 60, size: 0.05 },
        { ink: AUTUMN.plum, name: 'plum', count: 75, size: 0.048 },
        { ink: AUTUMN.rust, name: 'rust', count: 85, size: 0.046 },
        { ink: AUTUMN.mustard, name: 'mustard', count: 75, size: 0.04 },
        { ink: AUTUMN.moss, name: 'moss', count: 55, size: 0.034 },
        { ink: AUTUMN.cream, name: 'cream', count: 55, size: 0.028 },
      ]);
      const pitch = 0.2;
      const cols = Math.round(sheet.w / pitch);
      const rows = Math.round(sheet.h / pitch);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          steps.push({
            tool: 'stylus', note: r === 0 && c === 0 ? 'The stylus, circled, row by row' : 'The stylus, circled', rest: 0.05,
            gesture: {
              kind: 'swirl', x: (c + 0.5) * sheet.w / cols, y: (r + 0.5) * sheet.h / rows,
              theta: 2.6 * Math.PI, lambda: 0.03, ring: 0.022,
            },
          });
        }
      }
      return steps;
    },
  },
  {
    id: 'hearts', title: 'Hearts', aka: 'after the hatip papers',
    blurb: 'Drops set one inside another on a pale ground, then a stylus drawn through each row: every ring it crosses folds into a heart. Nested drops shaped with a needle are the way of the Turkish hatip papers.',
    palette: 'sherbet',
    steps: (sheet, seed) => {
      const rng = makeRng(seed);
      const steps = stones(sheet, rng, [
        { ink: SHERBET.navy, name: 'navy', count: 50, size: 0.05 },
        { ink: SHERBET.white, name: 'white', count: 130, size: 0.05 },
        { ink: SHERBET.mint, name: 'mint', count: 50, size: 0.03 },
      ]);
      const cols = sheet.w > sheet.h ? 5 : 3;
      const rows = sheet.w > sheet.h ? 3 : 5;
      const inks = [SHERBET.coral, SHERBET.lemon, SHERBET.lilac, SHERBET.coral];
      const names = ['coral', 'lemon', 'lilac', 'coral'];
      for (let ring = 0; ring < inks.length; ring++) {
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            steps.push({
              tool: 'dropper', rest: 0.02,
              note: ring === 0 ? `A drop of ${names[ring]}` : `Then ${names[ring]}, inside the last`,
              gesture: {
                kind: 'drop', ink: inks[ring]!, x: (c + 0.5) * sheet.w / cols, y: (r + 0.42) * sheet.h / rows,
                r: [0.062, 0.05, 0.038, 0.024][ring]!,
              },
            });
          }
        }
      }
      for (let c = 0; c < cols; c++) {
        const x = (c + 0.5) * sheet.w / cols;
        steps.push({
          tool: 'stylus', note: 'The stylus, straight down through the middles', rest: 0.2,
          gesture: {
            kind: 'stroke', tines: 1, spacing: 1, lambda: 0.02, strength: 1, barAngle: 0,
            path: [x, -TRAY_MARGIN, x, sheet.h + TRAY_MARGIN],
          },
        });
      }
      return steps;
    },
  },
  {
    id: 'shawl', title: 'Shawl', aka: 'şal',
    blurb: 'Gel-git, then rows of large S-curves drawn through it with the stylus, each row from the other side.',
    palette: 'ebru',
    steps: (sheet, seed) => {
      const rng = makeRng(seed);
      const steps = [
        ...stones(sheet, rng, [
          { ink: EARTH.soot, name: 'soot black', count: 60, size: 0.05 },
          { ink: EARTH.indigo, name: 'indigo', count: 85, size: 0.048 },
          { ink: EARTH.yellow, name: 'yellow earth', count: 85, size: 0.044 },
          { ink: EARTH.red, name: 'red earth', count: 75, size: 0.04 },
          { ink: EARTH.white, name: 'white', count: 60, size: 0.028 },
        ]),
        ...getGel(sheet, 'width', 0.1, 0.17, 0.024, 'The rake'),
        ...getGel(sheet, 'length', 0.075, 0.12, 0.02, 'The rake'),
      ];
      const lines = Math.round(sheet.h / 0.26);
      for (let i = 0; i < lines; i++) {
        const y = (i + 0.5) * sheet.h / lines;
        const path: number[] = [];
        const dir = i % 2 === 0 ? 1 : -1;
        const n = 90;
        for (let k = 0; k <= n; k++) {
          const t = k / n;
          const x = dir > 0 ? -TRAY_MARGIN + t * (sheet.w + 2 * TRAY_MARGIN) : sheet.w + TRAY_MARGIN - t * (sheet.w + 2 * TRAY_MARGIN);
          path.push(x, y + 0.085 * Math.sin(2 * Math.PI * x / 0.42));
        }
        steps.push({
          tool: 'stylus', note: 'The stylus, in wide curves', rest: 0.2,
          gesture: { kind: 'stroke', tines: 1, spacing: 1, lambda: 0.032, strength: 1, barAngle: 0, path },
        });
      }
      return steps;
    },
  },
  {
    id: 'suminagashi', title: 'Suminagashi', aka: 'floating ink',
    blurb: 'Japanese: ink floating. A brush of ink and a brush that only pushes ink away are touched to still water in turn until the rings fill the tray. Then a breath across them.',
    palette: 'sumi',
    steps: (sheet, seed) => {
      const rng = makeRng(seed);
      const steps: Step[] = [];
      const centres: [number, number][] = sheet.w > sheet.h
        ? [[sheet.w * 0.3, sheet.h * 0.45], [sheet.w * 0.72, sheet.h * 0.58]]
        : [[sheet.w * 0.45, sheet.h * 0.3], [sheet.w * 0.58, sheet.h * 0.72]];
      const rings = 34;
      for (let i = 0; i < rings; i++) {
        for (const [ci, c] of centres.entries()) {
          const ink = i % 5 === 3 ? SUMI.indigo : i % 3 === 1 ? SUMI.grey : SUMI.sumi;
          steps.push({
            tool: 'brush', note: i === 0 && ci === 0 ? 'A brush of ink touches the water' : RINGS, rest: 0.03,
            gesture: { kind: 'drop', ink, x: c[0] + rng.range(-0.004, 0.004), y: c[1] + rng.range(-0.004, 0.004), r: rng.range(0.034, 0.054) },
          });
          steps.push({
            tool: 'brush', note: i === 0 && ci === 0 ? 'Then a brush that pushes the ink away, inside it' : RINGS, rest: 0.03,
            gesture: { kind: 'drop', ink: INK_CLEAR, x: c[0] + rng.range(-0.004, 0.004), y: c[1] + rng.range(-0.004, 0.004), r: rng.range(0.05, 0.078) },
          });
        }
      }
      steps.push({ tool: 'breath', note: 'A breath across the water', rest: 0.5, gesture: { kind: 'breath', amp: 0.03, scale: 0.34, seed: rng.range(0, 40) } });
      steps.push({ tool: 'breath', note: 'And another', rest: 0.5, gesture: { kind: 'breath', amp: 0.022, scale: 0.19, seed: rng.range(0, 40) } });
      steps.push({ tool: 'breath', note: 'A fan, gently', rest: 0.8, gesture: { kind: 'breath', amp: 0.012, scale: 0.09, seed: rng.range(0, 40) } });
      return steps;
    },
  },
  {
    id: 'spanish', title: 'Spanish wave', aka: 'Wellen; ombré droit',
    blurb: 'An ordinary stone pattern in soft colours. The art is in the laying: the sheet goes down corner first, rocked to and fro, and takes the colour in bands of light and shade that look like folds in cloth.',
    palette: 'rose',
    lay: SPANISH_LAY,
    steps: (sheet, seed) => stones(sheet, makeRng(seed), [
      { ink: ROSE.brown, name: 'brown', count: 60, size: 0.05 },
      { ink: ROSE.slate, name: 'slate', count: 60, size: 0.048 },
      { ink: ROSE.rose, name: 'old rose', count: 95, size: 0.05 },
      { ink: ROSE.green, name: 'pale green', count: 85, size: 0.046 },
      { ink: ROSE.fawn, name: 'fawn', count: 80, size: 0.042 },
      { ink: ROSE.cream, name: 'cream', count: 50, size: 0.03 },
    ]),
  },
  {
    id: 'frost', title: 'Frost', aka: 'this page’s own',
    blurb: 'Not a traditional paper: a cold palette raked one way only, combed on the slant and bent by one wide rake.',
    palette: 'winter',
    steps: (sheet, seed) => {
      const rng = makeRng(seed);
      return [
        ...stones(sheet, rng, [
          { ink: WINTER.night, name: 'night blue', count: 60, size: 0.05 },
          { ink: WINTER.slate, name: 'slate', count: 80, size: 0.048 },
          { ink: WINTER.pine, name: 'pine', count: 60, size: 0.044 },
          { ink: WINTER.ice, name: 'ice blue', count: 90, size: 0.042 },
          { ink: WINTER.berry, name: 'berry', count: 40, size: 0.03 },
          { ink: WINTER.snow, name: 'snow white', count: 80, size: 0.03 },
        ]),
        ...getGel(sheet, 'width', 0.07, 0.16, 0.018, 'The rake'),
        { tool: 'comb', note: 'The comb, on the slant', rest: 0.4, gesture: pass(sheet, DOWN + 0.5, 0.03, { drag: 0.08, lambda: 0.01 }) },
        { tool: 'rake', note: 'One wide rake back up, to bend the arches', rest: 0.6, gesture: pass(sheet, UP + 0.5, 0.22, { drag: 0.1, lambda: 0.05 }) },
      ];
    },
  },
];

export function recipeById(id: string): Recipe {
  return RECIPES.find((r) => r.id === id) ?? RECIPES[0]!;
}
