// The registry creates one rack per engine. Send returns add to the existing dry mix before
// the linked compressor, tape colour, master trim and final sample-peak limiter.
import { type FxRack, type FxRackDef } from '../../contracts/dsp';
import { Chorus } from './chorus';
import { TapeDelay } from './delay';
import { GlueCompressor, Limiter, TapeSaturator } from './master';
import { FX_PARAMS } from './params';
import { PlateReverb } from './reverb';

export { Chorus, TapeDelay, PlateReverb, GlueCompressor, TapeSaturator, Limiter, FX_PARAMS };

class Rack implements FxRack {
  readonly params = FX_PARAMS;
  private readonly chorus: Chorus;
  private readonly delay: TapeDelay;
  private readonly plate: PlateReverb;
  private readonly compressor: GlueCompressor;
  private readonly tape: TapeSaturator;
  private readonly limiter: Limiter;

  constructor(sr: number, seed: number) {
    this.chorus = new Chorus(sr, seed);
    this.delay = new TapeDelay(sr, seed);
    this.plate = new PlateReverb(sr, seed);
    this.compressor = new GlueCompressor(sr);
    this.tape = new TapeSaturator(sr);
    this.limiter = new Limiter(sr);
  }

  setParam(id: string, value: number): void {
    this.chorus.setParam(id, value);
    this.delay.setParam(id, value);
    this.plate.setParam(id, value);
    this.compressor.setParam(id, value);
    this.tape.setParam(id, value);
    this.limiter.setParam(id, value);
  }

  setTempo(bpm: number): void { this.delay.setTempo(bpm); }

  processSends(chorusL: Float32Array, chorusR: Float32Array, delayL: Float32Array, delayR: Float32Array,
    reverbL: Float32Array, reverbR: Float32Array, outL: Float32Array, outR: Float32Array,
    from: number, to: number): void {
    this.chorus.process(chorusL, chorusR, outL, outR, from, to);
    this.delay.process(delayL, delayR, outL, outR, from, to);
    this.plate.process(reverbL, reverbR, outL, outR, from, to);
  }

  processMaster(l: Float32Array, r: Float32Array, from: number, to: number): void {
    this.compressor.process(l, r, from, to);
    this.tape.process(l, r, from, to);
    this.limiter.process(l, r, from, to);
  }

  gainReduction(): number { return this.compressor.gainReduction() + this.limiter.gainReduction(); }

  reset(): void {
    this.chorus.reset();
    this.delay.reset();
    this.plate.reset();
    this.compressor.reset();
    this.tape.reset();
    this.limiter.reset();
  }
}

export const FX_DEF: FxRackDef = { params: FX_PARAMS, create: (sr, seed) => new Rack(sr, seed) };
