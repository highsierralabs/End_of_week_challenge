// Signal fixtures use the same bounded block interface as the engine. Keep the render length
// independent of the block size so fractional final blocks are exercised.
import { MAX_BLOCK } from '../../../src/contracts/dsp';
import { TAU } from '../../../src/dsp/core';

export const SR = 48000;
export function blocks(length: number, run: (from: number, to: number) => void, step = MAX_BLOCK): void {
  for (let from = 0; from < length; from += step) run(from, Math.min(length, from + step));
}
export function sine(length: number, hz: number, amp = 1, sr = SR): Float32Array {
  return Float32Array.from({ length }, (_, i) => amp * Math.sin(TAU * i * hz / sr));
}
export function impulse(length: number, amp = 1): Float32Array {
  const x = new Float32Array(length);
  x[0] = amp;
  return x;
}
interface Wet {
  process(l: Float32Array, r: Float32Array, outL: Float32Array, outR: Float32Array, from: number, to: number): void;
}
export function wet(fx: Wet, l: Float32Array, r = l): [Float32Array, Float32Array] {
  const left = new Float32Array(l.length);
  const right = new Float32Array(l.length);
  blocks(l.length, (a, b) => fx.process(l, r, left, right, a, b));
  return [left, right];
}
export function correlation(x: Float32Array, y: Float32Array): number {
  let xy = 0;
  let xx = 0;
  let yy = 0;
  for (let i = 0; i < x.length; i++) {
    xy += x[i]! * y[i]!;
    xx += x[i]! ** 2;
    yy += y[i]! ** 2;
  }
  return xy / Math.sqrt(xx * yy);
}
