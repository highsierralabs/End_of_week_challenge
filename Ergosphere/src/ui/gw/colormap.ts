// The colour map of the spectrogram (plan T27): dark indigo through magenta and amber to pale
// yellow, with lightness rising in even steps, so brightness reads as amplitude for every
// visitor, with any colour vision, and in a greyscale print. No DOM.
//
// The one thing to know before changing anything: the map is built, not typed in. Each entry
// has a lightness on an even ramp in the OKLab space (Ottosson 2020, "A perceptual color space
// for image processing", bottosson.github.io/posts/oklab), a hue that turns from indigo to
// yellow, and the most chroma up to a gentle arc that the sRGB screen can show at that
// lightness. Chroma is reduced to stay in gamut, never lightness, so the even ramp survives;
// tests/ui/gw/colormap.test.ts checks the CIE lightness of every entry.

/** OKLab to linear sRGB (Ottosson 2020, the conversion's second matrix and cube). */
export function oklabToLinearSrgb(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** The sRGB transfer function (IEC 61966-2-1): linear light to the 0..1 value a screen takes. */
export function encodeSrgb(x: number): number {
  const v = Math.min(1, Math.max(0, x));
  return v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
}

const inGamut = (rgb: readonly number[]): boolean => rgb.every((c) => c >= -1e-6 && c <= 1 + 1e-6);

/** Entries of the map. */
export const COLORMAP_SIZE = 256;

/** Lightness at the dark and the bright end, OKLab L. */
const L_LOW = 0.16;
const L_HIGH = 0.97;

/** The colour at `t` in 0..1 as linear sRGB, in gamut. */
export function colormapLinear(t: number): [number, number, number] {
  const u = Math.min(1, Math.max(0, t));
  const L = L_LOW + (L_HIGH - L_LOW) * u;
  const hue = ((280 + 185 * u) * Math.PI) / 180;
  let chroma = 0.05 + 0.13 * Math.sin(Math.PI * 0.92 * u);
  let rgb = oklabToLinearSrgb(L, chroma * Math.cos(hue), chroma * Math.sin(hue));
  // Halve the step towards grey until the colour is one a screen can show.
  let lo = 0;
  let hi = chroma;
  if (!inGamut(rgb)) {
    for (let i = 0; i < 30; i++) {
      chroma = 0.5 * (lo + hi);
      rgb = oklabToLinearSrgb(L, chroma * Math.cos(hue), chroma * Math.sin(hue));
      if (inGamut(rgb)) lo = chroma;
      else hi = chroma;
    }
    rgb = oklabToLinearSrgb(L, lo * Math.cos(hue), lo * Math.sin(hue));
  }
  return [Math.min(1, Math.max(0, rgb[0])), Math.min(1, Math.max(0, rgb[1])), Math.min(1, Math.max(0, rgb[2]))];
}

/** The map as RGBA bytes, `COLORMAP_SIZE` entries, made once on first use. */
let table: Uint8ClampedArray | null = null;
export function colormapTable(): Uint8ClampedArray {
  if (table) return table;
  const t = new Uint8ClampedArray(COLORMAP_SIZE * 4);
  for (let i = 0; i < COLORMAP_SIZE; i++) {
    const rgb = colormapLinear(i / (COLORMAP_SIZE - 1));
    t[4 * i] = Math.round(255 * encodeSrgb(rgb[0]));
    t[4 * i + 1] = Math.round(255 * encodeSrgb(rgb[1]));
    t[4 * i + 2] = Math.round(255 * encodeSrgb(rgb[2]));
    t[4 * i + 3] = 255;
  }
  table = t;
  return t;
}

/** A CSS colour for `t` in 0..1 (the legend's gradient stops). */
export function colormapCss(t: number): string {
  const tab = colormapTable();
  const i = 4 * Math.round(Math.min(1, Math.max(0, t)) * (COLORMAP_SIZE - 1));
  return `rgb(${tab[i]} ${tab[i + 1]} ${tab[i + 2]})`;
}
