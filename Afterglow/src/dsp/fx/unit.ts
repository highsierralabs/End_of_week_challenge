// Common control ramps and the additive send interface. Sleep timing counts samples across calls,
// so splitting a block at a note or automation event cannot cut a tail short.
import { clampParam, type ParamSpec } from '../../contracts/params';
import { clamp, Smoother, TAU } from '../core';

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
  destination: number;
  constructor(sr: number, ms: number, readonly spec: ParamSpec, readonly convert: (v: number) => number) {
    super(sr, ms, convert(spec.def));
    this.destination = this.value;
  }
}

export class Unit {
  protected running = false;
  private readonly bindings = new Map<string, Control>();

  constructor(protected readonly sr: number) {}

  protected control(spec: ParamSpec, convert = identity, ms = 12): Smoother {
    const binding = new Control(this.sr, ms, spec, convert);
    this.bindings.set(spec.id, binding);
    return binding;
  }

  setParam(id: string, value: number): void {
    const binding = this.bindings.get(id);
    if (!binding) return;
    binding.destination = binding.convert(clampParam(binding.spec, value));
    if (this.running) binding.set(binding.destination);
    else binding.snap(binding.destination);
  }

  reset(): void {
    this.running = false;
    for (const binding of this.bindings.values()) binding.snap(binding.destination);
  }
}

export abstract class Send extends Unit {
  protected wetL = 0;
  protected wetR = 0;
  private quiet = 0;

  constructor(sr: number, private readonly quietFrames: number) { super(sr); }

  /** Return the largest relevant internal level, measured before the return fader. */
  protected abstract tick(l: number, r: number): number;

  process(l: Float32Array, r: Float32Array, outL: Float32Array, outR: Float32Array, from: number, to: number): void {
    for (let i = from; i < to; i++) {
      const x = finite(l[i]!);
      const y = finite(r[i]!);
      if (!this.running && x === 0 && y === 0) {
        if (!Number.isFinite(outL[i]!)) outL[i] = 0;
        if (!Number.isFinite(outR[i]!)) outR[i] = 0;
        continue;
      }
      this.running = true;
      const activity = this.tick(x, y);
      outL[i] = sample(finite(outL[i]!) + this.wetL);
      outR[i] = sample(finite(outR[i]!) + this.wetR);
      if (x !== 0 || y !== 0 || activity >= 1e-6) this.quiet = 0;
      else if (++this.quiet >= this.quietFrames) this.running = false;
    }
  }

  override reset(): void {
    super.reset();
    this.quiet = this.wetL = this.wetR = 0;
  }
}
