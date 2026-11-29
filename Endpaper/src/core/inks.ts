// Inks, palettes and the colour arithmetic the rest of the app shares.

import { type Ink, type Palette, type Rgb } from './types';

/** The "ink" that is no ink: gall water, which opens a clear hole in the colour. */
export const INK_CLEAR = 255;

export function hex(rgb: string): Rgb {
  const n = parseInt(rgb.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function toHex(c: Rgb): string {
  return '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
}

export function srgbToLinear(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function linearToSrgb(c: number): number {
  const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
  return Math.min(255, Math.max(0, Math.round(v * 255)));
}

/** OKLab lightness, chroma and hue (hue as a fraction of the wheel) of an sRGB colour. */
export function oklch(rgb: Rgb): { l: number; c: number; h: number } {
  const r = srgbToLinear(rgb[0]);
  const g = srgbToLinear(rgb[1]);
  const b = srgbToLinear(rgb[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const h = Math.atan2(B, A) / (2 * Math.PI);
  return { l: L, c: Math.hypot(A, B), h: h < 0 ? h + 1 : h };
}

export interface NamedPalette extends Palette {
  readonly id: string;
  readonly title: string;
  /** One line on where the colours come from. */
  readonly note: string;
}

const ink = (name: string, rgb: string): Ink => ({ name, rgb: hex(rgb) });

/** Sets of colours for the bench. The first is what a new sheet starts with. */
export const PALETTES: readonly NamedPalette[] = [
  {
    id: 'bindery', title: 'Bindery',
    note: 'The red, blue, yellow and black of a bookbinder’s combed papers.',
    paper: hex('#f3ecdc'),
    inks: [ink('Vermilion', '#b8321f'), ink('Prussian blue', '#1d3557'), ink('Ochre', '#d6a437'),
      ink('Lampblack', '#1b1a19'), ink('Olive', '#6b6a32'), ink('Bone white', '#f4eedd')],
  },
  {
    id: 'ebru', title: 'Earth and indigo',
    note: 'Earth pigments and indigo, the colours of the Turkish bath.',
    paper: hex('#f1e9d6'),
    inks: [ink('Indigo', '#24406b'), ink('Red earth', '#99362a'), ink('Yellow earth', '#c89a3c'),
      ink('Tobacco', '#6a4a2c'), ink('Soot', '#1f1d1c'), ink('Sage', '#637a55'), ink('White', '#f5efe0')],
  },
  {
    id: 'peacock', title: 'Peacock',
    note: 'Teal, deep blue and gold.',
    paper: hex('#f2ecdd'),
    inks: [ink('Teal', '#0f6b70'), ink('Turquoise', '#3aa8a0'), ink('Midnight', '#1a2a5a'),
      ink('Gold', '#c9a03a'), ink('Crimson', '#9d1f33'), ink('Black', '#18181a')],
  },
  {
    id: 'sumi', title: 'Ink and water',
    note: 'Black ink, a grey wash and indigo: the colours of floating-ink paper.',
    paper: hex('#f4f0e6'),
    inks: [ink('Sumi', '#1a1a1e'), ink('Grey wash', '#7a7d80'), ink('Indigo', '#2c3b68'), ink('Pale wash', '#c9c8c0')],
  },
  {
    id: 'rose', title: 'Old rose',
    note: 'The soft colours of the Spanish papers: old rose, pale green and fawn.',
    paper: hex('#f3ecdc'),
    inks: [ink('Old rose', '#bf8480'), ink('Pale green', '#a4b48a'), ink('Fawn', '#b8996c'),
      ink('Brown', '#684a36'), ink('Slate', '#56667a'), ink('Cream', '#f2e8cf')],
  },
  {
    id: 'autumn', title: 'Autumn',
    note: 'Rust, mustard, plum and moss.',
    paper: hex('#f3ead8'),
    inks: [ink('Rust', '#a8431f'), ink('Mustard', '#d2a02b'), ink('Plum', '#5b2a4a'),
      ink('Moss', '#5d6b34'), ink('Cream', '#f1e3c2'), ink('Umber', '#3a2a22')],
  },
  {
    id: 'sherbet', title: 'Sherbet',
    note: 'Bright modern colours.',
    paper: hex('#faf6ee'),
    inks: [ink('Coral', '#f26b5b'), ink('Mint', '#7fcfb6'), ink('Lilac', '#b095e6'),
      ink('Lemon', '#f4d35e'), ink('Navy', '#1f2f5c'), ink('White', '#fbf8f1')],
  },
  {
    id: 'winter', title: 'Winter',
    note: 'Ice blues, pine and a berry red.',
    paper: hex('#f4f2ec'),
    inks: [ink('Ice', '#a9c8dc'), ink('Slate', '#3b5870'), ink('Pine', '#23463a'),
      ink('Berry', '#a3223a'), ink('Snow', '#fafaf6'), ink('Night', '#141c2e')],
  },
];

export function paletteById(id: string): NamedPalette {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0]!;
}

/** A plain copy that a piece can own and the visitor can edit. */
export function clonePalette(p: Palette): Palette {
  return { paper: [...p.paper] as unknown as Rgb, inks: p.inks.map((i) => ({ name: i.name, rgb: [...i.rgb] as unknown as Rgb })) };
}
