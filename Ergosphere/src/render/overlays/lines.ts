// The overlay's line builder (plan T16): polylines given in three dimensions (relative to the
// camera) or straight in pixels are cut to the picture, projected and turned into one screen
// segment per piece, each carrying how far along its line it starts, so the shader can draw a
// dash pattern that runs unbroken round a ring. Pure: no GL. Float64 until the last write.
//
// The one thing to know before changing anything: projection happens here on the CPU and not in
// the vertex shader because a dash pattern is measured along the line ON SCREEN, and only a
// loop that walks the polyline in order can add that up. Cutting a piece to the picture must
// not reset the running length, or dashes would jump as a ring crosses the edge of the screen.
import { type FlatView } from '../bodies/view';

/** How far beyond the picture's edge a line is kept, as a fraction of its half size, so wide lines do not pop at the edge. */
export const CLIP_MARGIN = 1.1;

/** One screen segment per instance; the arrays grow when a frame needs more room. */
export class LineBatch {
  /** x0, y0, x1, y1 in device pixels from the bottom left. */
  seg: Float32Array;
  /** Running length at the start and at the end (device pixels), and opacity at the start and at the end. */
  run: Float32Array;
  /** Red, green, blue (as the target takes them) and the dash style's number. */
  look: Float32Array;
  /** Half the width in device pixels. */
  wide: Float32Array;
  count = 0;

  private view: FlatView | null = null;
  private red = 1;
  private green = 1;
  private blue = 1;
  private alpha = 1;
  private style = 0;
  private half = 0.75;

  // The pen: where the current polyline has got to.
  private has = false;
  private px = 0;
  private py = 0;
  private pz = 0;
  private pf = 1;
  private length = 0;
  private flat = false;

  constructor(capacity = 2048) {
    this.seg = new Float32Array(capacity * 4);
    this.run = new Float32Array(capacity * 4);
    this.look = new Float32Array(capacity * 4);
    this.wide = new Float32Array(capacity);
  }

  /** Start a frame: forget every segment and take the camera the 3D polylines are projected with. */
  reset(view: FlatView): void {
    this.view = view;
    this.count = 0;
    this.has = false;
  }

  /** Colour (0 to 1 as the target takes it), opacity, dash style and half width in device pixels of what follows. */
  pen(red: number, green: number, blue: number, alpha: number, style: number, halfWidth: number): void {
    this.red = red;
    this.green = green;
    this.blue = blue;
    this.alpha = alpha;
    this.style = style;
    this.half = halfWidth;
  }

  private grow(): void {
    const bigger = (old: Float32Array): Float32Array => {
      const next = new Float32Array(old.length * 2);
      next.set(old);
      return next;
    };
    this.seg = bigger(this.seg);
    this.run = bigger(this.run);
    this.look = bigger(this.look);
    this.wide = bigger(this.wide);
  }

  private push(x0: number, y0: number, x1: number, y1: number, run0: number, run1: number, f0: number, f1: number): void {
    if (!Number.isFinite(x0 + y0 + x1 + y1)) return;
    if (this.count >= this.wide.length) this.grow();
    const o = this.count * 4;
    this.seg[o] = x0;
    this.seg[o + 1] = y0;
    this.seg[o + 2] = x1;
    this.seg[o + 3] = y1;
    this.run[o] = run0;
    this.run[o + 1] = run1;
    this.run[o + 2] = this.alpha * f0;
    this.run[o + 3] = this.alpha * f1;
    this.look[o] = this.red;
    this.look[o + 1] = this.green;
    this.look[o + 2] = this.blue;
    this.look[o + 3] = this.style;
    this.wide[this.count] = this.half;
    this.count++;
  }

  /** Begin a polyline at a point relative to the camera (render units). `fade` multiplies the opacity there. */
  moveTo(x: number, y: number, z: number, fade = 1): void {
    this.has = true;
    this.flat = false;
    this.px = x;
    this.py = y;
    this.pz = z;
    this.pf = fade;
    this.length = 0;
  }

  /**
   * Continue the polyline to a point relative to the camera. The piece is cut to the part
   * inside the picture (a little more, see `CLIP_MARGIN`); the running length grows by what is
   * drawn.
   */
  lineTo(x: number, y: number, z: number, fade = 1): void {
    const v = this.view;
    if (!this.has || this.flat || !v) {
      this.moveTo(x, y, z, fade);
      return;
    }
    // View coordinates of both ends: visible where |xv| <= m w and |yv| <= m w.
    const ax = (this.px * v.rx + this.py * v.ry + this.pz * v.rz) / v.tanX;
    const ay = (this.px * v.ux + this.py * v.uy + this.pz * v.uz) / v.tanY;
    const aw = (this.px * v.fx + this.py * v.fy + this.pz * v.fz) * CLIP_MARGIN;
    const bx = (x * v.rx + y * v.ry + z * v.rz) / v.tanX;
    const by = (x * v.ux + y * v.uy + z * v.uz) / v.tanY;
    const bw = (x * v.fx + y * v.fy + z * v.fz) * CLIP_MARGIN;
    const f0 = this.pf;
    this.px = x;
    this.py = y;
    this.pz = z;
    this.pf = fade;

    // Liang-Barsky against the four side planes; together they also keep w positive.
    let t0 = 0;
    let t1 = 1;
    for (let k = 0; k < 4; k++) {
      const da = k === 0 ? aw - ax : k === 1 ? aw + ax : k === 2 ? aw - ay : aw + ay;
      const db = k === 0 ? bw - bx : k === 1 ? bw + bx : k === 2 ? bw - by : bw + by;
      if (da < 0 && db < 0) return;
      if (da < 0) t0 = Math.max(t0, da / (da - db));
      else if (db < 0) t1 = Math.min(t1, da / (da - db));
    }
    if (!(t0 < t1)) return;
    const w0 = (aw + (bw - aw) * t0) / CLIP_MARGIN;
    const w1 = (aw + (bw - aw) * t1) / CLIP_MARGIN;
    if (!(w0 > 0) || !(w1 > 0)) return;
    const x0 = ((ax + (bx - ax) * t0) / w0) * 0.5 + 0.5;
    const y0 = ((ay + (by - ay) * t0) / w0) * 0.5 + 0.5;
    const x1 = ((ax + (bx - ax) * t1) / w1) * 0.5 + 0.5;
    const y1 = ((ay + (by - ay) * t1) / w1) * 0.5 + 0.5;
    const sx0 = x0 * v.width;
    const sy0 = y0 * v.height;
    const sx1 = x1 * v.width;
    const sy1 = y1 * v.height;
    const len = Math.hypot(sx1 - sx0, sy1 - sy0);
    if (!(len > 0)) return;
    this.push(sx0, sy0, sx1, sy1, this.length, this.length + len, f0 + (fade - f0) * t0, f0 + (fade - f0) * t1);
    this.length += len;
  }

  /** Begin a polyline at a point of the picture, in device pixels from the bottom left. */
  moveTo2(x: number, y: number): void {
    this.has = true;
    this.flat = true;
    this.px = x;
    this.py = y;
    this.pf = 1;
    this.length = 0;
  }

  /** Continue a polyline in the picture. Nothing is cut: the GPU drops what is off screen. */
  lineTo2(x: number, y: number): void {
    if (!this.has || !this.flat) {
      this.moveTo2(x, y);
      return;
    }
    const len = Math.hypot(x - this.px, y - this.py);
    if (len > 0) {
      this.push(this.px, this.py, x, y, this.length, this.length + len, 1, 1);
      this.length += len;
    }
    this.px = x;
    this.py = y;
  }

  /** A circle in the picture: centre and radius in device pixels. */
  circle2(x: number, y: number, radius: number, pieces = 32): void {
    if (!(radius > 0)) return;
    this.moveTo2(x + radius, y);
    for (let i = 1; i <= pieces; i++) {
      const a = (2 * Math.PI * (i % pieces)) / pieces;
      this.lineTo2(x + radius * Math.cos(a), y + radius * Math.sin(a));
    }
  }
}

/** Numbers per dash style in the shader's table: six running edges, the period, and one spare. */
export const DASH_SLOTS = 8;

/**
 * Write a dash pattern (lengths of dash, gap, dash, gap... in pixels; empty for a solid line)
 * into the shader's table at `style`: the running sums of the lengths, padded with the period.
 * A pattern of more than six lengths is cut to six; an odd count gets a gap of zero.
 */
export function writeDash(table: Float32Array, style: number, pattern: readonly number[], scale: number): void {
  const o = style * DASH_SLOTS;
  let sum = 0;
  let last = 0;
  for (let i = 0; i < 6; i++) {
    if (i < pattern.length) {
      sum += Math.max(0, pattern[i]!) * scale;
      last = i;
    }
    table[o + i] = sum;
  }
  // Slots after the pattern's end hold the period, which the shader reads as "no more dashes".
  for (let i = last + 1; i < 6; i++) table[o + i] = sum;
  table[o + 6] = pattern.length > 0 ? sum : 0;
  table[o + 7] = 0;
}

/**
 * How much of a dashed line is drawn at running length `run`: 1 on a dash, 0 in a gap, with
 * half a pixel of softening at each end. The twin of the shader's `dashCover`, for tests.
 */
export function dashCover(table: ArrayLike<number>, style: number, run: number): number {
  const o = style * DASH_SLOTS;
  const period = table[o + 6]!;
  if (!(period > 0)) return 1;
  const m = run - period * Math.floor(run / period);
  let cover = 0;
  for (let i = 0; i < 3; i++) {
    const start = i === 0 ? 0 : table[o + 2 * i - 1]!;
    const end = table[o + 2 * i]!;
    if (!(end > start)) continue;
    cover = Math.max(cover, Math.min(1, Math.max(0, Math.min(m - start, end - m) + 0.5)));
    cover = Math.max(cover, Math.min(1, Math.max(0, Math.min(m - period - start, end - (m - period)) + 0.5)));
  }
  return cover;
}
