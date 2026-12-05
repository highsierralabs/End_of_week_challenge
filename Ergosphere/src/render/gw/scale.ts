// How big the wave displays are and how much they exaggerate (plan T26): the wavelength read off
// the history, the grid's spacing chosen from it with hysteresis, the inner radius inside which
// the far-field formula does not hold, and the exaggeration factor. Pure: no DOM, no clock (the
// caller passes the wall time step), so the tests can drive it.
//
// The one thing to know before changing anything: the exaggeration printed on screen must be
// the factor applied. `stepScales` rounds the factor to two significant figures BEFORE it is
// handed to the shaders and to the label, so the two cannot differ. Lengths here are sim units
// (Float64) and are kept between frames; nothing in render units is.
import { GW_STRIDE, type GwHistory } from '../../contracts/gw';
import { traceFreeNorm } from './field';

/**
 * Grid cells from the source to the edge of the grid (Rev 3: 6, was 10). At a quarter wavelength
 * a cell, the grid reaches one and a half wavelengths out: three crests of the ripple in view,
 * and the camera, usually a wavelength or two away, outside the grid rather than inside it.
 */
export const GRID_HALF_CELLS = 6;
/** Grid spacing as a fraction of the wavelength: four cells to a wave, so a crest and a trough each cover two. */
export const SPACING_PER_WAVELENGTH = 0.25;
/**
 * The displays start to fade in at this many wavelengths from the source and are whole at
 * `FAR_FIELD_FULL`. The formula is the far-field one, good where r is much larger than
 * wavelength / (2 pi), about 0.16 wavelengths; inside that the true field is not a wave at all.
 */
export const FAR_FIELD_START = 0.25;
export const FAR_FIELD_FULL = 0.5;
/** The automatic exaggeration makes the strain shown at `FAR_FIELD_FULL` this large: squares stretch and squeeze by about a quarter. */
export const SHOWN_STRAIN = 0.25;
/** Spacing is re-chosen when the wavelength has moved this factor away from the one it was chosen for. */
export const SPACING_HYSTERESIS = 1.5;
/** Time constant of the automatic gliding, wall seconds. */
export const GLIDE_SECONDS = 1.2;
/** With reduced motion the exaggeration changes only in steps, when it is this factor off. */
export const STEP_RATIO = 2;
/** Displacements are capped at this many grid spacings, so an absurd manual factor cannot throw lines across the screen. */
export const MAX_SHIFT_CELLS = 1.5;

/** Two significant figures: what is printed and what is applied. */
export function roundSig2(x: number): number {
  if (!(x > 0) || !Number.isFinite(x)) return 0;
  const p = Math.floor(Math.log10(x)) - 1;
  const m = Math.round(x / 10 ** p);
  // 10 ** p for negative p is inexact; dividing by 10 ** -p keeps 0.0031 as 0.0031.
  return p >= 0 ? m * 10 ** p : m / 10 ** -p;
}

/**
 * Angular frequency of the wave now, radians per sim time. The wave system's own `waveOmega`
 * when the history carries one (plan T25); otherwise `|Qddd| / |Qdd|` from the last two samples,
 * exact for a circular orbit, whose trace-free Qdd keeps its size and turns at the wave's rate.
 */
export function waveOmegaOf(history: GwHistory): number {
  const given = (history as { waveOmega?: unknown }).waveOmega;
  if (typeof given === 'number' && given > 0 && Number.isFinite(given)) return given;
  const n = Math.floor(history.count);
  if (n < 2 || !(history.dt > 0)) return 0;
  const q = history.q2;
  const a = (n - 2) * GW_STRIDE;
  const b = (n - 1) * GW_STRIDE;
  if (q.length < b + GW_STRIDE) return 0;
  const size = traceFreeNorm(q[b]!, q[b + 1]!, q[b + 2]!, q[b + 3]!, q[b + 4]!, q[b + 5]!);
  const change = traceFreeNorm(q[b]! - q[a]!, q[b + 1]! - q[a + 1]!, q[b + 2]! - q[a + 2]!, q[b + 3]! - q[a + 3]!, q[b + 4]! - q[a + 4]!, q[b + 5]! - q[a + 5]!);
  if (!(size > 0)) return 0;
  // A chord of angle w dt has length 2 sin(w dt / 2) times the radius.
  const s = Math.min(1, change / (2 * size));
  const w = (2 * Math.asin(s)) / history.dt;
  return Number.isFinite(w) && w > 0 ? w : 0;
}

/**
 * The largest trace-free Qdd (sim units) among the samples whose light is on the displays now:
 * emitted between `rNear` and `rFar` sim lengths of light travel ago.
 */
export function peakQdd(history: GwHistory, time: number, rNear: number, rFar: number): number {
  const n = Math.floor(history.count);
  if (n < 1 || !(history.dt > 0)) return 0;
  const q = history.q2;
  const lo = Math.max(0, Math.floor((time - rFar - history.t0) / history.dt));
  const hi = Math.min(n - 1, Math.ceil((time - rNear - history.t0) / history.dt));
  let peak = 0;
  for (let k = lo; k <= hi; k++) {
    const o = k * GW_STRIDE;
    if (o + GW_STRIDE > q.length) break;
    const s = traceFreeNorm(q[o]!, q[o + 1]!, q[o + 2]!, q[o + 3]!, q[o + 4]!, q[o + 5]!);
    if (s > peak && Number.isFinite(s)) peak = s;
  }
  return peak;
}

/**
 * The factor that makes the strain at `rFull` (sim lengths) look like `SHOWN_STRAIN`: the
 * strain there is at most `2 |Qdd| / rFull` (the projection only removes parts), and a square
 * is displaced by half the strain times its size, so the factor is `2 SHOWN_STRAIN / h`.
 */
export function autoExaggeration(qddPeak: number, rFull: number): number {
  if (!(qddPeak > 0) || !(rFull > 0)) return 0;
  const h = (2 * qddPeak) / rFull;
  const e = (2 * SHOWN_STRAIN) / h;
  return Number.isFinite(e) ? e : 0;
}

/** What `stepScales` keeps between frames. Sim units. */
export interface WaveScales {
  /** Wavelength the spacing was last chosen for, and the spacing now (it glides to the chosen one). */
  chosenWavelength: number;
  spacing: number;
  spacingGoal: number;
  /** The exaggeration as it glides (unrounded), and the rounded one that is applied and printed. */
  gliding: number;
  exaggeration: number;
  /** True when the visitor set the factor. */
  manual: boolean;
}

export function createScales(): WaveScales {
  return { chosenWavelength: 0, spacing: 0, spacingGoal: 0, gliding: 0, exaggeration: 0, manual: false };
}

function glide(from: number, to: number, dt: number): number {
  if (!(from > 0)) return to;
  const k = Math.min(1, Math.max(0, dt / GLIDE_SECONDS));
  return from * (to / from) ** k;
}

/**
 * One frame of the automatic scaling. `wavelength` and `qddPeak` are this frame's (sim units),
 * `manual` the visitor's factor or null, `dt` the wall seconds since the last frame and
 * `reduced` true for reduced motion: then nothing glides, the values step.
 */
export function stepScales(s: WaveScales, wavelength: number, qddPeak: number, manual: number | null, dt: number, reduced: boolean): WaveScales {
  if (wavelength > 0 && Number.isFinite(wavelength)) {
    const ratio = s.chosenWavelength > 0 ? wavelength / s.chosenWavelength : Infinity;
    if (!(ratio < SPACING_HYSTERESIS && ratio > 1 / SPACING_HYSTERESIS)) {
      s.chosenWavelength = wavelength;
      s.spacingGoal = wavelength * SPACING_PER_WAVELENGTH;
      if (!(s.spacing > 0)) s.spacing = s.spacingGoal;
    }
    s.spacing = reduced ? s.spacingGoal : glide(s.spacing, s.spacingGoal, dt);
  }
  if (manual !== null && manual > 0 && Number.isFinite(manual)) {
    s.manual = true;
    s.gliding = manual;
    s.exaggeration = manual;
    return s;
  }
  s.manual = false;
  // The radius where the displays are whole, from the spacing in force (not the goal), so the
  // factor follows what is on screen.
  const rFull = (s.spacing / SPACING_PER_WAVELENGTH) * FAR_FIELD_FULL;
  const goal = autoExaggeration(qddPeak, rFull);
  if (goal > 0) {
    if (reduced) {
      const r = s.gliding > 0 ? goal / s.gliding : Infinity;
      if (!(r < STEP_RATIO && r > 1 / STEP_RATIO)) s.gliding = goal;
    } else {
      s.gliding = glide(s.gliding, goal, dt);
    }
  }
  s.exaggeration = roundSig2(s.gliding);
  return s;
}

/** The radii of the displays for the spacing in force, sim units. */
export function radiiOf(spacing: number): { start: number; full: number; outer: number; wavelength: number } {
  const wavelength = spacing / SPACING_PER_WAVELENGTH;
  return { start: wavelength * FAR_FIELD_START, full: wavelength * FAR_FIELD_FULL, outer: spacing * GRID_HALF_CELLS, wavelength };
}
