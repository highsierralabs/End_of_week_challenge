// The send LFOs move slowly enough to interpolate between sine values 32 samples apart.
// Keep the interpolation clock across calls so event splits never restart the sweep.
import { MAX_BLOCK } from '../../contracts/dsp';
import { TAU } from '../core/math';

const cycle = TAU;
const interval = 32;

export class Sweep {
  readonly samples = new Float64Array(MAX_BLOCK);
  private readonly rates: Float64Array;
  private phase = 0;
  private value = 0;
  private step = 0;
  private remaining = 0;

  constructor(private readonly sr: number, rate: number | Float64Array, private readonly ratio = 1) {
    this.rates = typeof rate === 'number' ? new Float64Array(MAX_BLOCK).fill(rate) : rate;
  }

  reset(phase: number): void {
    this.phase = phase;
    this.remaining = 0;
  }

  fill(count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.remaining === 0) {
        this.value = Math.sin(cycle * this.phase);
        this.phase += interval * this.rates[i]! * this.ratio / this.sr;
        this.phase -= Math.floor(this.phase);
        this.step = (Math.sin(cycle * this.phase) - this.value) / interval;
        this.remaining = interval;
      }
      this.samples[i] = this.value;
      this.value += this.step;
      this.remaining--;
    }
  }
}
