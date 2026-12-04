// The visualizer's palettes. Each is a complete mood: a night background, the colour of the glow
// along the horizon, two main hues, an accent for the brightest hits and a glow for lines and
// haze. Scenes take every colour from here, so a palette change recolours any scene.
//
// Before changing: a song stores its palette as an index (VizFrame.palette), so append new
// palettes at the end and never reorder or remove one, or saved songs change colour.

import { type VizPalette } from '../contracts';

type Rgb = readonly [number, number, number];

function pal(id: string, label: string, background: Rgb, horizon: Rgb, primary: Rgb, secondary: Rgb, accent: Rgb, glow: Rgb): VizPalette {
  return Object.freeze({ id, label, background, horizon, primary, secondary, accent, glow });
}

export const PALETTES: readonly VizPalette[] = Object.freeze([
  pal('dusk', 'Dusk', [0.06, 0.02, 0.12], [0.95, 0.26, 0.52], [1.0, 0.2, 0.68], [1.0, 0.52, 0.14], [1.0, 0.86, 0.36], [0.3, 0.82, 1.0]),
  pal('deep-sea', 'Deep sea', [0.01, 0.03, 0.09], [0.12, 0.42, 0.72], [0.1, 0.88, 1.0], [0.56, 0.32, 1.0], [0.72, 1.0, 0.96], [0.22, 0.58, 1.0]),
  pal('ember', 'Ember', [0.07, 0.015, 0.01], [0.88, 0.24, 0.06], [1.0, 0.26, 0.1], [1.0, 0.64, 0.12], [1.0, 0.92, 0.6], [1.0, 0.42, 0.18]),
  pal('mint', 'Mint and pink', [0.02, 0.03, 0.11], [0.26, 0.32, 0.7], [0.36, 1.0, 0.76], [1.0, 0.44, 0.76], [0.98, 0.96, 0.72], [0.48, 0.74, 1.0]),
  pal('amber', 'Amber', [0.05, 0.025, 0.0], [0.6, 0.3, 0.03], [1.0, 0.6, 0.1], [0.82, 0.38, 0.05], [1.0, 0.86, 0.5], [1.0, 0.52, 0.08]),
  pal('ice', 'Ice', [0.01, 0.02, 0.06], [0.36, 0.56, 0.86], [0.7, 0.9, 1.0], [0.26, 0.44, 1.0], [0.96, 0.98, 1.0], [0.5, 0.76, 1.0]),
  pal('ultraviolet', 'Ultraviolet', [0.035, 0.0, 0.07], [0.46, 0.12, 0.76], [0.72, 0.28, 1.0], [0.22, 1.0, 0.5], [1.0, 0.3, 0.58], [0.56, 0.46, 1.0]),
  pal('lagoon', 'Lagoon', [0.01, 0.05, 0.065], [0.95, 0.46, 0.26], [0.16, 0.86, 0.8], [1.0, 0.4, 0.32], [1.0, 0.82, 0.52], [0.3, 0.96, 0.86]),
]);

/** The palette for a song's palette index; any number (negative, fractional, huge, NaN) wraps to a valid one. */
export function paletteForSong(index: number): VizPalette {
  const n = PALETTES.length;
  const i = Number.isFinite(index) ? Math.floor(index) : 0;
  return PALETTES[((i % n) + n) % n]!;
}
