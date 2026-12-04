// Low-frequency oscillator for modulation: sine, triangle, saw, square and sample-and-hold random.
// Before changing anything here, know that LFO shapes are deliberately naive (not band-limited):
// they modulate parameters, they are not heard directly, and their phase alignment (every shape
// starts at 0 or at the start of its cycle at phase 0) is what tempo-synced patches assume.
// `render` is the block form of `next` and must give the same numbers.

import { TAU } from './math';
import { type Rng } from './rng';

export type LfoShape = 'sine' | 'triangle' | 'saw' | 'square' | 'random';

const SINE = 0;
const TRIANGLE = 1;
const SAW = 2;
const SQUARE = 3;
const RANDOM = 4;

export class Lfo {
  private readonly sampleRate: number;
  private readonly rng: Rng;
  private p = 0;
  private dt = 0;
  private shapeId = SINE;
  private held = 0;
  /** One draw at a time lands here, so a draw inside `render` boxes no number. */
  private readonly draw = new Float64Array(1);

  constructor(sampleRate: number, rng: Rng) {
    this.sampleRate = sampleRate;
    this.rng = rng;
    this.held = rng.bipolar();
  }

  /** Rate in Hz, clamped to 0 .. a quarter of the sample rate. */
  setRate(hz: number): void {
    const dt = hz / this.sampleRate;
    this.dt = dt > 0 ? (dt < 0.25 ? dt : 0.25) : 0;
  }

  setShape(shape: LfoShape): void {
    this.shapeId = shape === 'sine' ? SINE : shape === 'triangle' ? TRIANGLE : shape === 'saw' ? SAW : shape === 'square' ? SQUARE : RANDOM;
  }

  /** Restart at `phase` cycles; the random shape draws a new value. */
  reset(phase = 0): void {
    this.p = phase - Math.floor(phase);
    this.held = this.rng.bipolar();
  }

  get phase(): number {
    return this.p;
  }

  /**
   * -1..1. Sine and triangle start at 0 rising; saw rises from -1 to 1; square is +1 for the
   * first half cycle; random holds one value per cycle.
   */
  next(): number {
    const p = this.p;
    let y: number;
    switch (this.shapeId) {
      case SINE:
        y = Math.sin(TAU * p);
        break;
      case TRIANGLE:
        y = p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
        break;
      case SAW:
        y = 2 * p - 1;
        break;
      case SQUARE:
        y = p < 0.5 ? 1 : -1;
        break;
      default:
        y = this.held;
    }
    let np = p + this.dt;
    if (np >= 1) {
      np -= 1;
      this.held = this.rng.bipolar();
    }
    this.p = np;
    return y;
  }

  /** Write the next to - from values into out[from, to): the same numbers as next() would return. */
  render(out: Float32Array | Float64Array, from: number, to: number): void {
    const shape = this.shapeId;
    const dt = this.dt;
    let p = this.p;
    let held = this.held;
    for (let i = from; i < to; i++) {
      let y: number;
      if (shape === SINE) y = Math.sin(TAU * p);
      else if (shape === TRIANGLE) y = p < 0.25 ? 4 * p : p < 0.75 ? 2 - 4 * p : 4 * p - 4;
      else if (shape === SAW) y = 2 * p - 1;
      else if (shape === SQUARE) y = p < 0.5 ? 1 : -1;
      else y = held;
      out[i] = y;
      let np = p + dt;
      if (np >= 1) {
        np -= 1;
        this.rng.fillBipolar(this.draw, 0, 1);
        held = this.draw[0]!;
      }
      p = np;
    }
    this.p = p;
    this.held = held;
  }
}
