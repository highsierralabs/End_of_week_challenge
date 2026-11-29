// A piece is a list of gestures: what the marbler did, in order. Gestures are what is saved,
// undone and replayed; the operations the renderer runs (src/core/ops.ts) are worked out from
// them here, the same way every time.
//
// Units as in ops.ts: the sheet's shorter side is 1, x right, y down.

import {
  COMB_DONE, MAX_STROKE_TINES, combPullAtTine,
  type CombOp, type DropOp, type NoiseOp, type Op, type RowOp, type StrokeOp, type SwirlOp, type WaveOp,
} from './ops';
import { INK_CLEAR } from './inks';
import { hash2, makeRng } from './rng';
import { type Palette } from './types';

/** One drop from a dropper or the tip of a brush. */
export interface DropGesture {
  readonly kind: 'drop';
  readonly ink: number;
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

/** A loaded brush tapped or flicked: droplets scattered round (x, y). */
export interface SprinkleGesture {
  readonly kind: 'sprinkle';
  readonly ink: number;
  readonly x: number;
  readonly y: number;
  /** Droplets land within about this distance of (x, y). */
  readonly radius: number;
  readonly count: number;
  /** Typical radius of one droplet after spreading. */
  readonly size: number;
  readonly seed: number;
}

/** Colour thrown over the whole bath with a whisk: droplets everywhere, evenly but at random. */
export interface ScatterGesture {
  readonly kind: 'scatter';
  readonly ink: number;
  readonly count: number;
  readonly size: number;
  readonly seed: number;
}

/** A stylus (tines = 1) or a rake drawn along a path. */
export interface StrokeGesture {
  readonly kind: 'stroke';
  readonly tines: number;
  /** Distance between tines. */
  readonly spacing: number;
  /** Reach of one tine: about the radius of water it carries with it. */
  readonly lambda: number;
  readonly strength: number;
  /** Direction of the rake's bar, radians; ignored for a single stylus. */
  readonly barAngle: number;
  /** A second row of tines, set back and staggered by half a space: the bouquet comb. */
  readonly doubleRow?: number;
  /** The row of tines goes on right across the bath (`tines` then only sizes the picture of the tool). */
  readonly endless?: boolean;
  /** x0, y0, x1, y1, ... */
  readonly path: readonly number[];
}

/** A comb or rake pulled straight across the whole bath. */
export interface CombGesture {
  readonly kind: 'comb';
  readonly tines: number;
  readonly spacing: number;
  readonly lambda: number;
  /** How far the colour at a tooth is dragged. */
  readonly drag: number;
  /** Direction of travel, radians: 0 is left to right, pi/2 is top to bottom. */
  readonly angle: number;
  /** Where the first tooth crosses the line through the sheet's centre across the travel. */
  readonly offset: number;
}

export interface SwirlGesture {
  readonly kind: 'swirl';
  readonly x: number;
  readonly y: number;
  /** Radians; positive is clockwise on screen. */
  readonly theta: number;
  readonly lambda: number;
  readonly ring: number;
}

export interface BreathGesture {
  readonly kind: 'breath';
  readonly amp: number;
  readonly scale: number;
  readonly seed: number;
}

export interface WaveGesture {
  readonly kind: 'wave';
  readonly angle: number;
  readonly amp: number;
  readonly wavelength: number;
  readonly phase: number;
}

export type Gesture =
  | DropGesture | SprinkleGesture | ScatterGesture | StrokeGesture | CombGesture
  | SwirlGesture | BreathGesture | WaveGesture;

export interface Sheet {
  /** Width and height with the shorter side 1. */
  readonly w: number;
  readonly h: number;
}

/**
 * How the sheet was moved as it went down on the bath. Rocked to and fro along `angle` it
 * takes the colour up in bands, squeezed and stretched by turns: the Spanish wave. After
 * Jaffer, "Pigment Transport in Paint Marbling" (2019): paper at distance a along the laying
 * direction meets the bath at a + (amp / 2) sin(2 pi a / wavelength).
 */
export interface Lay {
  readonly amp: number;
  readonly wavelength: number;
  /** Direction the sheet is laid in, radians, in the print's own coordinates. */
  readonly angle: number;
}

/** A sheet rocked as it is laid from one corner: the bands run diagonally, as on the old papers. */
export const SPANISH_LAY: Lay = { amp: 0.0115, wavelength: 0.066, angle: Math.PI / 4 };

/** Everything needed to make the paper again. */
export interface Piece {
  readonly v: 1;
  readonly sheet: Sheet;
  readonly palette: Palette;
  readonly gestures: Gesture[];
  /** Absent when the sheet was laid still. */
  readonly lay?: Lay;
}

/** How far the bath extends beyond the sheet on every side. Colour lands there too. */
export const TRAY_MARGIN = 0.09;

/** Longest step of a freehand stroke, as a multiple of the tine's reach. */
export const STROKE_STEP = 0.7;

/**
 * Longest stretch of a stroke's path taken as one step. A path drawn by hand is laid down in
 * steps of STROKE_STEP reaches and then kept to four decimals; the allowance on top is that
 * rounding, so a saved path is never split differently from the way it was drawn.
 */
export function strokeSpan(lambda: number): number {
  return STROKE_STEP * lambda + 3e-4;
}

export const round4 = (v: number): number => Math.round(v * 1e4) / 1e4;

/**
 * A gesture with every measure kept to the four decimals a saved piece holds. The bench makes
 * its operations from gestures rounded this way, so that what is on screen is exactly what the
 * saved piece gives back.
 */
export function roundGesture<T extends Gesture>(g: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(g)) {
    if (typeof v === 'number') out[k] = Number.isInteger(v) ? v : round4(v);
    else if (Array.isArray(v)) out[k] = v.map((n: number) => round4(n));
    else out[k] = v;
  }
  return out as T;
}

/**
 * A drop's tint: how densely its pigment lies, 0..1 around 0.5. Decided by where the drop lands,
 * so that the same gesture always gives the same drop.
 */
export function tintOf(x: number, y: number): number {
  const h = hash2(Math.round(x * 65521), Math.round(y * 65521));
  return (h & 0xffff) / 0xffff;
}

function drop(ink: number, x: number, y: number, r: number): DropOp {
  return { kind: 'drop', ink, x, y, r, tint: tintOf(x, y) };
}

/** Resample a polyline to steps no longer than `step`. Returns x0, y0, x1, y1, ... */
export function resamplePath(path: readonly number[], step: number): number[] {
  const out: number[] = [];
  if (path.length < 2) return out;
  out.push(path[0]!, path[1]!);
  for (let i = 2; i + 1 < path.length; i += 2) {
    const ax = out[out.length - 2]!;
    const ay = out[out.length - 1]!;
    const bx = path[i]!;
    const by = path[i + 1]!;
    const d = Math.hypot(bx - ax, by - ay);
    if (d < 1e-9) continue;
    const n = Math.ceil(d / step);
    if (!(n <= MAX_PATH_STEPS)) throw new Error('A stroke is too long for its tine.');
    for (let k = 1; k <= n; k++) out.push(ax + (bx - ax) * k / n, ay + (by - ay) * k / n);
  }
  return out;
}

/** Most steps one stretch of a path may be cut into: far more than any real stroke needs. */
const MAX_PATH_STEPS = 50_000;

/**
 * Several tines side by side each feel the water the others carry. This is the factor that
 * makes the colour at an inner tine move exactly as far as the tine does.
 */
export function rakeStrength(tines: number, spacing: number, lambda: number): number {
  if (tines < 2) return 1;
  let sum = 1;
  const l2 = lambda * lambda;
  const reach = Math.floor((tines - 1) / 2);
  for (let m = 1; m <= reach; m++) {
    const d2 = m * m * spacing * spacing;
    sum += 2 * l2 * (l2 - d2) / ((l2 + d2) * (l2 + d2));
  }
  // Wide-set tines push a little water back between them; never let that flip or blow up.
  return 1 / Math.max(sum, 0.35);
}

/** Split a rake wider than one operation can carry into several side by side. */
function rakeGroups(tines: number): { first: number; count: number }[] {
  const groups: { first: number; count: number }[] = [];
  for (let first = 0; first < tines; first += MAX_STROKE_TINES) {
    groups.push({ first, count: Math.min(MAX_STROKE_TINES, tines - first) });
  }
  return groups;
}

/**
 * The same for a row of pins without end, moving at an angle to its bar: `mu` is the sine of
 * the angle between the bar and the direction of travel (1 when the rake is pulled square on).
 */
export function rowStrength(spacing: number, lambda: number, mu: number): number {
  let sum = 1;
  const l2 = lambda * lambda;
  for (let m = 1; m <= 400; m++) {
    const d2 = m * m * spacing * spacing;
    const term = 2 * (l2 / (l2 + d2) - 2 * l2 * d2 * mu * mu / ((l2 + d2) * (l2 + d2)));
    sum += term;
    if (Math.abs(term) < 1e-9) break;
  }
  return 1 / Math.max(sum, 0.35);
}

/** The operations of one step of a stroke gesture, from (ax, ay) to (bx, by). */
export function strokeStepOps(g: StrokeGesture, ax: number, ay: number, bx: number, by: number): (StrokeOp | RowOp)[] {
  const ops: (StrokeOp | RowOp)[] = [];
  const ux = Math.cos(g.barAngle);
  const uy = Math.sin(g.barAngle);
  const rows = g.doubleRow ? 2 : 1;
  if (g.endless) {
    const len = Math.hypot(bx - ax, by - ay);
    const mu = len > 1e-12 ? (-(by - ay) * ux + (bx - ax) * uy) / len : 1;
    const strength = g.strength * rowStrength(g.spacing, g.lambda, mu);
    for (let row = 0; row < rows; row++) {
      const back = row === 0 ? 0 : g.doubleRow!;
      const side = row === 0 ? 0 : 0.5 * g.spacing;
      const ox = ux * side + uy * back;
      const oy = uy * side - ux * back;
      ops.push({
        kind: 'row', ax: ax + ox, ay: ay + oy, bx: bx + ox, by: by + oy,
        lambda: g.lambda, strength, spacing: g.spacing, barAngle: g.barAngle,
      });
    }
    return ops;
  }
  const strength = g.strength * rakeStrength(g.tines, g.spacing, g.lambda);
  for (let row = 0; row < rows; row++) {
    // The second row trails the first along the bar's normal and sits half a space over.
    const back = row === 0 ? 0 : g.doubleRow!;
    const side = row === 0 ? 0 : 0.5 * g.spacing;
    for (const grp of rakeGroups(g.tines)) {
      const centre = (grp.first + 0.5 * (grp.count - 1)) - 0.5 * (g.tines - 1);
      const ox = ux * (centre * g.spacing + side) + uy * back;
      const oy = uy * (centre * g.spacing + side) - ux * back;
      ops.push({
        kind: 'stroke', ax: ax + ox, ay: ay + oy, bx: bx + ox, by: by + oy,
        lambda: g.lambda, strength, tines: grp.count, spacing: g.spacing, barAngle: g.barAngle,
      });
    }
  }
  return ops;
}

/** The operation of a straight comb pass over this sheet. */
export function combOp(g: CombGesture, sheet: Sheet): CombOp {
  const lx = Math.cos(g.angle);
  const ly = Math.sin(g.angle);
  // Teeth are laid out across the travel, centred on the sheet, shifted by `offset`.
  const cx = 0.5 * sheet.w;
  const cy = 0.5 * sheet.h;
  const half = 0.5 * (g.tines - 1) * g.spacing;
  const ax = cx - (-ly) * (half - g.offset);
  const ay = cy - lx * (half - g.offset);
  return {
    kind: 'comb', ax, ay, angle: g.angle,
    z: g.drag / combPullAtTine(g.spacing, g.lambda, g.tines),
    lambda: g.lambda, spacing: g.spacing, tines: g.tines,
    travel: COMB_DONE, soft: Math.max(3 * g.lambda, 0.02),
  };
}

/**
 * How far along its direction of travel a comb must go to cross the whole tray: the comb op's
 * `travel` runs from `from` to `to` while the pass is animated.
 */
export function combSpan(g: CombGesture, sheet: Sheet): { from: number; to: number } {
  const op = combOp(g, sheet);
  const lx = Math.cos(g.angle);
  const ly = Math.sin(g.angle);
  let lo = Infinity;
  let hi = -Infinity;
  for (const [x, y] of [[-TRAY_MARGIN, -TRAY_MARGIN], [sheet.w + TRAY_MARGIN, -TRAY_MARGIN],
    [-TRAY_MARGIN, sheet.h + TRAY_MARGIN], [sheet.w + TRAY_MARGIN, sheet.h + TRAY_MARGIN]] as const) {
    const a = (x - op.ax) * lx + (y - op.ay) * ly;
    lo = Math.min(lo, a);
    hi = Math.max(hi, a);
  }
  return { from: lo - op.soft, to: hi + op.soft };
}

/** Droplets of a sprinkle or a scatter, in the order they land. */
export function dropletsOf(g: SprinkleGesture | ScatterGesture, sheet: Sheet): DropOp[] {
  const rng = makeRng(g.seed);
  const out: DropOp[] = [];
  if (g.kind === 'scatter') {
    // Jittered grid, visited in random order: even cover, no visible rows.
    const w = sheet.w + 2 * TRAY_MARGIN;
    const h = sheet.h + 2 * TRAY_MARGIN;
    const cols = Math.max(1, Math.round(Math.sqrt(g.count * w / h)));
    const rows = Math.max(1, Math.ceil(g.count / cols));
    const cells: number[] = [];
    for (let i = 0; i < cols * rows; i++) cells.push(i);
    for (let i = cells.length - 1; i > 0; i--) {
      const j = rng.int(i + 1);
      const t = cells[i]!; cells[i] = cells[j]!; cells[j] = t;
    }
    for (let i = 0; i < g.count && i < cells.length; i++) {
      const c = cells[i]!;
      const x = -TRAY_MARGIN + ((c % cols) + rng.next()) * w / cols;
      const y = -TRAY_MARGIN + (Math.floor(c / cols) + rng.next()) * h / rows;
      out.push(drop(g.ink, x, y, g.size * Math.exp(0.38 * rng.normal())));
    }
    return out;
  }
  for (let i = 0; i < g.count; i++) {
    // Denser in the middle of the flick, thinning outward.
    const rad = g.radius * Math.sqrt(rng.next()) * (0.55 + 0.45 * rng.next());
    const ang = rng.range(0, 2 * Math.PI);
    out.push(drop(g.ink, g.x + rad * Math.cos(ang), g.y + rad * Math.sin(ang), g.size * Math.exp(0.42 * rng.normal())));
  }
  return out;
}

/** Every operation of one gesture, in order. */
export function expandGesture(g: Gesture, sheet: Sheet): Op[] {
  switch (g.kind) {
    case 'drop':
      return [drop(g.ink, g.x, g.y, g.r)];
    case 'sprinkle':
    case 'scatter':
      return dropletsOf(g, sheet);
    case 'stroke': {
      const pts = resamplePath(g.path, strokeSpan(g.lambda));
      const ops: Op[] = [];
      for (let i = 2; i + 1 < pts.length; i += 2) {
        ops.push(...strokeStepOps(g, pts[i - 2]!, pts[i - 1]!, pts[i]!, pts[i + 1]!));
      }
      return ops;
    }
    case 'comb':
      return [combOp(g, sheet)];
    case 'swirl': {
      const op: SwirlOp = { kind: 'swirl', x: g.x, y: g.y, theta: g.theta, lambda: g.lambda, ring: g.ring };
      return [op];
    }
    case 'breath': {
      const op: NoiseOp = { kind: 'noise', amp: g.amp, scale: g.scale, seed: g.seed };
      return [op];
    }
    case 'wave': {
      const op: WaveOp = { kind: 'wave', angle: g.angle, amp: g.amp, wavelength: g.wavelength, phase: g.phase };
      return [op];
    }
  }
}

/** Every operation of a piece. */
export function expandPiece(piece: Piece): Op[] {
  const ops: Op[] = [];
  for (const g of piece.gestures) ops.push(...expandGesture(g, piece.sheet));
  return ops;
}

/** A piece as compact JSON text: coordinates to four decimals. */
export function serializePiece(piece: Piece): string {
  return JSON.stringify(piece, (_k, v: unknown) => (typeof v === 'number' && !Number.isInteger(v) ? round4(v) : v));
}

const MAX_PIECE_WORK = 150_000;

const within = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const whole = (v: unknown, lo: number, hi: number): v is number => within(v, lo, hi) && Number.isInteger(v);

/**
 * Refuse a gesture the bench could not have made: wrong types, measures out of range, or so
 * fine that expanding it would never end. Returns roughly how many operations it comes to.
 */
function checkGesture(g: unknown, inks: number): number {
  const bad = (what: string): never => { throw new Error(`Unreadable ${what}.`); };
  if (!g || typeof g !== 'object') return bad('gesture');
  const q = g as Record<string, unknown>;
  const ink = (): void => { if (q.ink !== INK_CLEAR && !whole(q.ink, 0, inks - 1)) throw new Error('A gesture uses an ink the palette does not have.'); };
  const at = (): void => { if (!within(q.x, -4, 8) || !within(q.y, -4, 8)) bad('place'); };
  switch (q.kind) {
    case 'drop':
      ink(); at();
      if (!within(q.r, 1e-4, 2)) bad('drop');
      return 1;
    case 'sprinkle':
      ink(); at();
      if (!whole(q.count, 0, 5000) || !within(q.radius, 0, 4) || !within(q.size, 1e-4, 0.5) || !within(q.seed, -1e12, 1e12)) bad('sprinkle');
      return q.count as number;
    case 'scatter':
      ink();
      if (!whole(q.count, 0, 5000) || !within(q.size, 1e-4, 0.5) || !within(q.seed, -1e12, 1e12)) bad('scatter');
      return q.count as number;
    case 'stroke': {
      const path = q.path;
      if (!whole(q.tines, 1, 400) || !within(q.spacing, 0.002, 4) || !within(q.lambda, 0.002, 1) || !within(q.strength, 0, 4)
        || !within(q.barAngle, -100, 100) || (q.doubleRow !== undefined && !within(q.doubleRow, 0, 1))
        || (q.endless !== undefined && typeof q.endless !== 'boolean')
        || !Array.isArray(path) || path.length < 2 || path.length % 2 !== 0 || path.length > 40_000) return bad('stroke');
      let len = 0;
      for (let i = 0; i < path.length; i++) {
        if (!within(path[i], -4, 8)) bad('stroke');
        if (i >= 2 && i % 2 === 0) len += Math.hypot((path[i] as number) - (path[i - 2] as number), (path[i + 1] as number) - (path[i - 1] as number));
      }
      const rows = q.doubleRow ? 2 : 1;
      const perStep = q.endless ? rows : rows * Math.ceil((q.tines as number) / MAX_STROKE_TINES) * Math.min(q.tines as number, MAX_STROKE_TINES);
      return (len / strokeSpan(q.lambda as number) + path.length / 2) * perStep * 6;
    }
    case 'comb':
      if (!whole(q.tines, 1, 2000) || !within(q.spacing, 0.002, 4) || !within(q.lambda, 0.0005, 1) || !within(q.drag, -2, 2)
        || !within(q.angle, -100, 100) || !within(q.offset, -8, 8)) bad('comb');
      return 2;
    case 'swirl':
      at();
      if (!within(q.theta, -200, 200) || !within(q.lambda, 0.002, 2) || !within(q.ring, 0, 2)) bad('curl');
      return 1;
    case 'breath':
      if (!within(q.amp, 0, 0.2) || !within(q.scale, 0.02, 10) || !within(q.seed, -1e12, 1e12)) bad('breath');
      return 4;
    case 'wave':
      if (!within(q.angle, -100, 100) || !within(q.amp, 0, 0.5) || !within(q.wavelength, 0.01, 10) || !within(q.phase, -100, 100)) bad('wave');
      return 1;
    default:
      return bad('gesture');
  }
}

/** Read a piece back, refusing anything that is not one. */
export function parsePiece(text: string): Piece {
  let raw: Partial<Piece> | null;
  try {
    raw = JSON.parse(text) as Partial<Piece> | null;
  } catch {
    throw new Error('Not an Endpaper piece.');
  }
  if (!raw || raw.v !== 1 || !raw.sheet || !raw.palette || !Array.isArray(raw.gestures)) {
    throw new Error('Not an Endpaper piece.');
  }
  const { w, h } = raw.sheet;
  if (!(w >= 1 && h >= 1 && w <= 4 && h <= 4 && Math.min(w, h) === 1)) throw new Error('Unreadable sheet size.');
  if (!Array.isArray(raw.palette.inks) || raw.palette.inks.length < 1 || raw.palette.inks.length > 16) {
    throw new Error('Unreadable palette.');
  }
  const colour = (c: unknown): boolean => Array.isArray(c) && c.length === 3 && c.every((v) => whole(v, 0, 255));
  if (!colour(raw.palette.paper)) throw new Error('Unreadable paper colour.');
  for (const k of raw.palette.inks as unknown[]) {
    const ink = k as { name?: unknown; rgb?: unknown } | null;
    // Names go into files other programs read: plain text only, and not much of it.
    if (!ink || typeof ink.name !== 'string' || ink.name.length < 1 || ink.name.length > 40
      || /[\u0000-\u001f\u007f-\u009f\ufffe\uffff<>&"]/.test(ink.name) || !colour(ink.rgb)) throw new Error('Unreadable ink.');
  }
  if (raw.lay !== undefined) {
    const { amp, wavelength, angle } = raw.lay;
    // The sheet must never be moved backwards over colour it has already taken up.
    if (!(amp >= 0 && wavelength > 0.005 && Number.isFinite(angle) && Math.PI * amp / wavelength < 0.95)) throw new Error('Unreadable laying of the sheet.');
  }
  if (raw.gestures.length > 20_000) throw new Error('Too many gestures.');
  const inks = raw.palette.inks.length;
  let work = 0;
  for (const g of raw.gestures) {
    work += checkGesture(g, inks);
    // A piece that would take longer to draw than anyone would wait is refused, not attempted.
    if (work > MAX_PIECE_WORK) throw new Error('The piece is too large to draw.');
  }
  return raw as Piece;
}
