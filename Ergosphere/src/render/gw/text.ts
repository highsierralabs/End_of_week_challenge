// The words printed beside the wave displays (plan T26): the exaggeration factor, the grid's
// scale and what the colours mean. Pure, so the tests can read exactly what a visitor reads.
//
// The one thing to know before changing anything: the factor is printed from the same rounded
// number the shaders are given (scale.ts), never formatted from another copy. Text is plain and
// in sentence case; numbers that are estimates say "about", and the factor, which is exact, does
// not.
import { RING_RADIUS } from './geometry';
import { AU_M, LIGHT_YEAR_M, SIM_LENGTH_M } from '../../contracts/units';

const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/** A whole number with thousands separators: 12,000. */
function grouped(n: number): string {
  const s = String(Math.round(n));
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Two significant figures, as text: 0.31, 4.2, 37, 1,200. */
function sig2(x: number): string {
  if (!(x > 0) || !Number.isFinite(x)) return '0';
  if (x >= 100) {
    const p = 10 ** (Math.floor(Math.log10(x)) - 1);
    return grouped(Math.round(x / p) * p);
  }
  const digits = Math.max(0, 1 - Math.floor(Math.log10(x)));
  return x.toFixed(digits);
}

/** A factor as printed: grouped digits below a million, else "3.1 × 10¹⁹". */
export function factorText(x: number): string {
  if (!(x > 0) || !Number.isFinite(x)) return '0';
  if (x < 1e6) return sig2(x);
  const p = Math.floor(Math.log10(x));
  let m = x / 10 ** p;
  let e = p;
  if (Math.round(m * 10) >= 100) {
    m /= 10;
    e += 1;
  }
  const exp = String(e)
    .split('')
    .map((c) => (c === '-' ? '⁻' : SUPERSCRIPT[Number(c)]!))
    .join('');
  return `${(Math.round(m * 10) / 10).toFixed(1)} × 10${exp}`;
}

/** A length given in sim units as a visitor reads it: kilometres, astronomical units or light years. */
export function lengthText(sim: number): string {
  const m = sim * SIM_LENGTH_M;
  if (!(m > 0) || !Number.isFinite(m)) return '0 km';
  if (m < 1e3) return `${sig2(m)} m`;
  if (m < 0.01 * AU_M) return `${sig2(m / 1e3)} km`;
  if (m < 0.1 * LIGHT_YEAR_M) return `${sig2(m / AU_M)} au`;
  return `${sig2(m / LIGHT_YEAR_M)} light years`;
}

/** Rev (visitor QA 3): below this picture height or width, CSS pixels (a phone held sideways is about 412 tall), the label is compact: fewer, shorter lines in a smaller type. */
export const LABEL_COMPACT_BELOW: { readonly height: number; readonly width: number } = { height: 560, width: 700 };

/** True when a picture of these CSS pixels takes the compact label. */
export function compactLabel(cssWidth: number, cssHeight: number): boolean {
  return cssHeight < LABEL_COMPACT_BELOW.height || cssWidth < LABEL_COMPACT_BELOW.width;
}

/** What the label shows this frame. */
export interface WaveLabelInput {
  readonly grid: boolean;
  readonly gridStyle: 'planes' | 'lattice';
  readonly slice: boolean;
  readonly sliceScalar: 'plus' | 'power';
  /** False when there is no wave history or nothing radiating to draw. */
  readonly active: boolean;
  readonly exaggeration: number;
  readonly manual: boolean;
  /** Sim units. */
  readonly spacing: number;
  readonly wavelength: number;
  /** Rev (visitor QA 3): a small picture (a phone held sideways): fewer, shorter lines, the same numbers. */
  readonly compact?: boolean;
}

/** The label's lines, first line the most important. Empty when both displays are off. */
export function labelLines(input: WaveLabelInput): string[] {
  if (!input.grid && !input.slice) return [];
  if (!input.active) return [input.compact ? 'Waves: nothing is radiating yet.' : 'Gravitational waves: nothing in this scene is radiating yet.'];
  if (input.compact) {
    const short: string[] = [];
    if (input.grid) {
      const shape = input.gridStyle === 'lattice' ? `rings ${lengthText(input.spacing * 2 * RING_RADIUS)} across` : `lines ${lengthText(input.spacing)} apart`;
      short.push(`Grid: strain ${factorText(input.exaggeration)} times larger${input.manual ? ' (yours)' : ''}, ${shape}.`);
    }
    if (input.slice) short.push(input.sliceScalar === 'power' ? 'Slice: brighter where more energy flows.' : 'Slice: orange stretched, blue squeezed.');
    return short;
  }
  const lines: string[] = [];
  if (input.grid) {
    lines.push(`Wave grid: strain drawn ${factorText(input.exaggeration)} times larger than it is${input.manual ? ' (your setting)' : ''}.`);
    const shape = input.gridStyle === 'lattice' ? `Rings ${lengthText(input.spacing * 2 * RING_RADIUS)} across` : `Grid lines ${lengthText(input.spacing)} apart`;
    lines.push(`${shape}, wavelength about ${lengthText(input.wavelength)}.`);
  }
  if (input.slice) {
    lines.push(
      input.sliceScalar === 'power'
        ? "Slice through the orbit's axis: brighter where the wave carries more energy, not exaggerated."
        : 'Slice: orange stretched, blue squeezed across the line from the source, strain times distance.',
    );
  }
  lines.push('Illustration of the far-field formula: faded within half a wavelength, where it fails.');
  return lines;
}
