// Knowing when nothing the lens stage reads has changed, so that the picture can refine: the
// pipeline then raises the lens resolution and averages frames whose sample positions are
// shifted by a fraction of a pixel (plan T06, "still-frame accumulation"). Pure and Float64.
//
// The one thing to know before changing anything: an average of frames is only right while
// every one of them shows the same thing. So the test here is exact equality of everything the
// lens stage is given, number for number, and anything new that the lens stage starts to read
// must be added to `observe`, or its changes will smear into the picture for half a second.
import { type CameraState, type RenderFrame } from '../../contracts/render';
import { BODY_STRIDE, type SimSnapshot } from '../../contracts/sim';

/** Frames averaged before the lens stage stops being drawn until something changes. */
export const ACCUM_FRAMES = 32;

function halton(index: number, base: number): number {
  let f = 1;
  let r = 0;
  let i = index;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

/**
 * The sub-pixel shift of the `index`-th frame of an accumulation, in lens texels, each
 * component in [-0.5, 0.5), written into `out`. Frame 0 is not shifted, so the first still
 * frame is the same picture as the last moving one and the hit distances it wrote can be kept.
 * The rest follow the Halton sequence in bases 2 and 3 (Halton 1960, Numerische Mathematik 2,
 * 84), which covers the pixel evenly however early the accumulation is cut short.
 */
export function jitterAt(index: number, out: Float32Array | number[]): void {
  if (!(index >= 1)) {
    out[0] = 0;
    out[1] = 0;
    return;
  }
  out[0] = halton(index, 2) - 0.5;
  out[1] = halton(index, 3) - 0.5;
}

/** Numbers of the key that do not come from the snapshot's state. */
const HEAD = 48;

/** Remembers what the lens stage was given last frame and says whether this frame is the same. */
export class StillTracker {
  private last = new Float64Array(HEAD + 16 * BODY_STRIDE);
  private next = new Float64Array(HEAD + 16 * BODY_STRIDE);
  private lastLength = -1;
  private readonly refs: unknown[] = [];

  /** Forget the last frame: the next `observe` answers false. */
  reset(): void {
    this.lastLength = -1;
  }

  /**
   * True when the camera, the bodies, the frame of reference, the size and the given extra
   * numbers and objects are all exactly what they were at the previous call. `numbers` are
   * compared by value (budget values, the sphere list); `objects` by identity (the view
   * settings and the sky, which are replaced, never changed in place).
   */
  observe(snapshot: SimSnapshot, camera: CameraState, frame: RenderFrame, width: number, height: number, numbers: ArrayLike<number>, objects: readonly unknown[]): boolean {
    const bodies = Math.min(snapshot.n * BODY_STRIDE, snapshot.state.length);
    const length = HEAD + numbers.length + bodies;
    if (this.next.length < length) {
      // Grows only when the scene does; never in a steady frame loop.
      this.next = new Float64Array(length * 2);
      const kept = this.last;
      this.last = new Float64Array(length * 2);
      this.last.set(kept);
    }
    const k = this.next;
    let at = 0;
    k[at++] = camera.pos[0];
    k[at++] = camera.pos[1];
    k[at++] = camera.pos[2];
    for (let i = 0; i < 4; i++) k[at++] = camera.u[i]!;
    for (let leg = 0; leg < 4; leg++) for (let i = 0; i < 4; i++) k[at++] = camera.tetrad[leg]![i]!;
    k[at++] = camera.fovY;
    k[at++] = camera.moving ? 1 : 0;
    k[at++] = snapshot.t;
    k[at++] = snapshot.rev;
    k[at++] = snapshot.n;
    k[at++] = frame.origin[0];
    k[at++] = frame.origin[1];
    k[at++] = frame.origin[2];
    k[at++] = frame.unit;
    k[at++] = width;
    k[at++] = height;
    k[at++] = numbers.length;
    while (at < HEAD) k[at++] = 0;
    for (let i = 0; i < numbers.length; i++) k[at++] = numbers[i]!;
    const state = snapshot.state;
    for (let i = 0; i < bodies; i++) k[at++] = state[i]!;

    let same = this.lastLength === length && this.refs.length === objects.length;
    if (same) {
      const p = this.last;
      // NaN is never equal to itself, so a scene with a NaN in it is never still: no harm.
      for (let i = 0; i < length; i++) {
        if (p[i] !== k[i]) {
          same = false;
          break;
        }
      }
    }
    if (same) {
      for (let i = 0; i < objects.length; i++) {
        if (this.refs[i] !== objects[i]) {
          same = false;
          break;
        }
      }
    }
    this.refs.length = objects.length;
    for (let i = 0; i < objects.length; i++) this.refs[i] = objects[i];
    this.next = this.last;
    this.last = k;
    this.lastLength = length;
    return same;
  }
}
