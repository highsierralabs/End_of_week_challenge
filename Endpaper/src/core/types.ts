// Shared plain-data types. Everything in src/core is pure and deterministic.

/** sRGB colour, each channel 0..255. */
export type Rgb = readonly [number, number, number];

/** One colour floated on the bath. A label value `i` in a LabelImage means `inks[i]`. */
export interface Ink {
  readonly name: string;
  readonly rgb: Rgb;
}

export interface Palette {
  /** The colour of the bare sheet, seen wherever no ink landed. */
  readonly paper: Rgb;
  readonly inks: readonly Ink[];
}

/** Label of a pixel that carries no ink: the bare paper shows. */
export const BARE = 255;
/** Label of a pixel outside the piece (masked away, for example outside a round coaster). */
export const OUTSIDE = 254;
/** Largest number of inks a piece may use; labels 0..MAX_INKS-1. */
export const MAX_INKS = 16;

/**
 * A finished pattern as one label per pixel: `data[y * width + x]` is an ink index, BARE or
 * OUTSIDE. Row 0 is the top of the sheet, x runs left to right. Pixels are square.
 */
export interface LabelImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}
