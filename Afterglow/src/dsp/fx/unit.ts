// Common control ramps and the additive send interface. Sleep timing counts samples across calls,
// so splitting a block at a note or automation event cannot cut a tail short.
import { MAX_BLOCK } from '../../contracts/dsp';
import { clampParam, type ParamSpec } from '../../contracts/params';
import { Smoother } from '../core';
import * as math from '../core/math';

// Bind hot numeric helpers once so processing loops can inline calls across module boundaries.
const { clamp, TAU } = math;

const FLOAT_MAX = 3.4028234663852886e38;
export function finite(x: number): number {
  return Number.isFinite(x) ? x : 0;
}
export function sample(x: number): number {
  return clamp(finite(x), -FLOAT_MAX, FLOAT_MAX);
}
export function pole(hz: number, sr: number): number {
  return -Math.expm1(-TAU * hz / sr);
}

const identity = (v: number): number => v;
class Control extends Smoother {
  readonly samples = new Float64Array(MAX_BLOCK);
  destination: number;
  dirty = false;

  // The last block of a ramp may contain several different values. Fill once more after settling.
  prepare(count: number): void {
    if (!this.dirty) return;
    if (this.isSettled()) {
      this.samples.fill(this.value);
      this.dirty = false;
      return;
    }
    for (let i = 0; i < count; i++) this.samples[i] = this.next();
  }

  constructor(sr: number, ms: number, readonly spec: ParamSpec, readonly convert: (v: number) => number) {
    super(sr, ms, convert(spec.def));
    this.destination = this.value;
    this.samples.fill(this.value);
  }
}

export class Unit {
  protected running = false;
  private readonly bindings = new Map<string, Control>();

  private readonly controls: Control[] = [];

  constructor(protected readonly sr: number) {}

  protected control(spec: ParamSpec, convert = identity, ms = 12): Control {
    const binding = new Control(this.sr, ms, spec, convert);
    this.bindings.set(spec.id, binding);
    this.controls.push(binding);
    return binding;
  }

  protected prepare(count: number): void {
    for (let i = 0; i < this.controls.length; i++) this.controls[i]!.prepare(count);
  }

  setParam(id: string, value: number): void {
    const binding = this.bindings.get(id);
    if (!binding) return;
    binding.destination = binding.convert(clampParam(binding.spec, value));
    binding.dirty = true;
    if (this.running) binding.set(binding.destination);
    else binding.snap(binding.destination);
  }

  reset(): void {
    this.running = false;
    for (const binding of this.controls) {
      binding.snap(binding.destination);
      binding.samples.fill(binding.destination);
      binding.dirty = false;
    }
  }
}

export abstract class Send extends Unit {
  protected readonly wetL = new Float64Array(MAX_BLOCK);
  protected readonly wetR = new Float64Array(MAX_BLOCK);
  protected readonly activity = new Float64Array(MAX_BLOCK);
  protected readonly inputL = new Float64Array(MAX_BLOCK);
  protected readonly inputR = new Float64Array(MAX_BLOCK);
  private quiet = 0;

  constructor(sr: number, private readonly quietFrames: number) { super(sr); }

  /** Render into the reusable return buffers and record internal activity before the fader. */
  protected abstract render(count: number): void;

  process(l: Float32Array, r: Float32Array, outL: Float32Array, outR: Float32Array, from: number, to: number): void {
    while (from < to) {
      if (!this.running) {
        while (from < to && !finite(l[from]!) && !finite(r[from]!)) {
          if (!Number.isFinite(outL[from]!)) outL[from] = 0;
          if (!Number.isFinite(outR[from]!)) outR[from] = 0;
          from++;
        }
        if (from === to) return;
        this.running = true;
        this.quiet = 0;
      }
      // Stop exactly where sleep first becomes possible, including inside a caller's block.
      const count = Math.min(to - from, this.activity.length, this.quietFrames - this.quiet);
      this.prepare(count);
      for (let i = 0; i < count; i++) {
        this.inputL[i] = finite(l[from + i]!);
        this.inputR[i] = finite(r[from + i]!);
      }
      this.render(count);
      for (let i = 0; i < count; i++) {
        outL[from] = sample(finite(outL[from]!) + this.wetL[i]!);
        outR[from] = sample(finite(outR[from]!) + this.wetR[i]!);
        if (this.inputL[i] || this.inputR[i] || this.activity[i]! >= 1e-6) this.quiet = 0;
        else this.quiet++;
        from++;
      }
      if (this.quiet >= this.quietFrames) this.running = false;
    }
  }

  override reset(): void {
    super.reset();
    this.quiet = 0;
  }
}
