// What the lens pass uploads for one disk, and the Float64 twins of the shader's flux and
// temperature functions (the `disk` chunk in disk.glsl.ts).
//
// The one thing to know before changing anything: the shader never sees a watt or a metre. The
// CPU works out, in Float64, the spin-dependent constants of the Page-Thorne formula and the
// temperature of the hottest ring; the shader evaluates only the flux relative to its peak, a
// number between 0 and 1, and takes its fourth root. `diskParamsInto` fixes the order of the
// floats, and DISK_PARAM_FLOATS, the GLSL in disk.glsl.ts and the lens pass must agree on it.
import { type DiskSpec, type HoleParams } from '../../contracts/physics';
import { diskSpin, displayPeakKelvin, fluxPeak, pageThorneRoots, pageThorneShape, peakTemperature } from './flux';
import { DISK_MODULATION_AMOUNT } from './modulation';
import { orbitIscoRadius } from './orbit';

export interface DiskShaderParams {
  /** Spin a/M of the hole, 0 to SPIN_MAX. */
  readonly spin: number;
  /** Inner edge, the innermost stable orbit, in units of M. */
  readonly inner: number;
  /** Outer edge in units of M (never inside the inner edge). */
  readonly outer: number;
  /** `x0, x1, x2, x3` of Page and Thorne (1974) eq. 15: sqrt(r/M) of the inner edge and the three roots. */
  readonly roots: readonly [number, number, number, number];
  /** The three logarithm weights of eq. 15n, then 1 over the flux shape at the disk's hottest ring. */
  readonly coef: readonly [number, number, number, number];
  /** The temperature the hottest ring is drawn at, in kelvin: `displayKelvin`, or the true one. */
  readonly shownPeakKelvin: number;
  /** The temperature the hottest ring really has, in kelvin. */
  readonly truePeakKelvin: number;
  /** Strength of the decorative pattern: 0 in true-colour mode. */
  readonly modulation: number;
}

/** Floats per disk in the packed form: spin, inner, outer, shown peak kelvin, roots (4), coef (4), modulation, 3 unused. */
export const DISK_PARAM_FLOATS = 16;

/** The pattern is decoration, so it is off whenever the visitor asked for true colour. */
export function diskModulationAmount(spec: DiskSpec): number {
  return spec.displayKelvin === null ? 0 : DISK_MODULATION_AMOUNT;
}

/** Everything the `disk` chunk needs to draw this hole's disk. */
export function diskShaderParams(spec: DiskSpec, hole: HoleParams): DiskShaderParams {
  const spin = diskSpin(hole);
  const k = pageThorneRoots(spin);
  const inner = orbitIscoRadius(spin);
  const outer = Number.isFinite(spec.outer) ? Math.max(spec.outer, inner) : inner;
  // The hottest ring of this disk: the natural peak, or the outer edge of a disk cut off inside it.
  const hottest = pageThorneShape(Math.min(fluxPeak(spin).radius, outer), spin, k);
  const truePeakKelvin = peakTemperature(spec, hole);
  // The display view moves with the accretion rate as the fourth root (Rev 3, `displayPeakKelvin`).
  const shown = spec.displayKelvin === null ? truePeakKelvin : displayPeakKelvin(spec, hole);
  return {
    spin,
    inner,
    outer,
    roots: [k.x0, k.x1, k.x2, k.x3],
    coef: [k.c1, k.c2, k.c3, hottest > 0 ? 1 / hottest : 0],
    shownPeakKelvin: Number.isFinite(shown) && shown > 0 ? shown : 0,
    truePeakKelvin,
    modulation: diskModulationAmount(spec),
  };
}

/** Write the params as DISK_PARAM_FLOATS floats at `offset`, in the order the lens pass uploads them. */
export function diskParamsInto(out: Float32Array | number[], offset: number, p: DiskShaderParams): void {
  out[offset] = p.spin;
  out[offset + 1] = p.inner;
  out[offset + 2] = p.outer;
  out[offset + 3] = p.shownPeakKelvin;
  for (let i = 0; i < 4; i++) {
    out[offset + 4 + i] = p.roots[i]!;
    out[offset + 8 + i] = p.coef[i]!;
  }
  out[offset + 12] = p.modulation;
  out[offset + 13] = 0;
  out[offset + 14] = 0;
  out[offset + 15] = 0;
}

/**
 * The disk's flux at radius `r` (units of M) as a fraction of its peak, 0 to 1: the Float64
 * twin of the GLSL `pageThorneFluxNorm`, written with the same operations in the same order.
 * Zero inside the inner edge. It does not look at the outer edge: the lens pass decides where
 * the disk ends.
 */
export function pageThorneFluxNorm(r: number, a: number, roots: readonly [number, number, number, number], coef: readonly [number, number, number, number]): number {
  const x = Math.sqrt(Math.max(r, 0));
  const x0 = roots[0];
  if (!(x0 > 0) || !(x > x0)) return 0;
  // The floors are the shader's: they only matter for a malformed set of roots.
  const ratio = (root: number): number => Math.max((x - root) / Math.max(x0 - root, 1e-6), 1e-6);
  const q = x - x0 - 1.5 * a * Math.log(x / x0) - coef[0] * Math.log(ratio(roots[1])) - coef[1] * Math.log(ratio(roots[2])) - coef[2] * Math.log(ratio(roots[3]));
  const x2 = x * x;
  const f = (q * coef[3]) / Math.max(x2 * x2 * (x2 * x - 3 * x + 2 * a), 1e-6);
  return f > 0 ? Math.min(f, 1) : 0;
}

/**
 * The temperature a ring is drawn at, from its flux relative to the peak: the fourth root, as
 * for any blackbody surface, times the temperature shown at the peak. Twin of the GLSL function.
 */
export function diskTemperatureShown(fluxNorm: number, shownPeakKelvin: number): number {
  // Written so that a NaN flux gives 0, as the shader's comparison does.
  return shownPeakKelvin * Math.sqrt(Math.sqrt(fluxNorm > 0 ? Math.min(fluxNorm, 4) : 0));
}
