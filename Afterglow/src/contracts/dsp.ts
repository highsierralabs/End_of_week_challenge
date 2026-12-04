// Contract: what the engine asks of an instrument and of the effects rack. Everything under
// src/dsp is pure TypeScript: no DOM, no Web Audio, no clocks, no Math.random. The same code runs
// in the AudioWorklet, in the export worker and in Node under vitest. Frozen (see music.ts).

import { type ParamSpec } from './params';
import { type InstrumentKind } from './song';

/** The engine never asks for more than this many frames in one process call. */
export const MAX_BLOCK = 128;

/**
 * Drum lanes. A drum track's note pitch is an index into this list, and the drum machine's
 * parameters are "<lane>.<name>", for example "kick.decay".
 */
export const DRUM_LANES = ['kick', 'snare', 'clap', 'rim', 'hatClosed', 'hatOpen', 'tomLow', 'tomMid', 'tomHigh', 'cowbell', 'crash', 'ride'] as const;
export type DrumLane = (typeof DRUM_LANES)[number];
export const DRUM_LANE_LABELS: Record<DrumLane, string> = {
  kick: 'Kick',
  snare: 'Snare',
  clap: 'Clap',
  rim: 'Rim',
  hatClosed: 'Closed hat',
  hatOpen: 'Open hat',
  tomLow: 'Low tom',
  tomMid: 'Mid tom',
  tomHigh: 'High tom',
  cowbell: 'Cowbell',
  crash: 'Crash',
  ride: 'Ride',
};
export const LANE_KICK = 0;
export const LANE_SNARE = 1;
export const LANE_CLAP = 2;
export const LANE_HAT_CLOSED = 4;
export const LANE_HAT_OPEN = 5;

/**
 * One instrument instance: all the voices of one track.
 * The engine calls noteOn/noteOff/setParam between process calls, at the exact sample, by
 * splitting its block at event times.
 */
export interface Instrument {
  /** Set a parameter by ParamSpec id. Unknown ids are ignored. Audible changes are smoothed inside. */
  setParam(id: string, value: number): void;
  /** Tempo, for anything synced to it. */
  setTempo(bpm: number): void;
  /** Start a note. `velocity` is 0..1. On a drum machine `pitch` is the lane index. */
  noteOn(pitch: number, velocity: number): void;
  /** Release the note with this pitch. Drum machines ignore it, except to choke what a lane defines. */
  noteOff(pitch: number): void;
  /** Release every sounding note (the transport stopped). Tails ring out. */
  allNotesOff(): void;
  /** Silence at once and clear all state, as if newly made. */
  reset(): void;
  /**
   * Write frames [from, to) of both buffers, overwriting what is there. to - from <= MAX_BLOCK.
   * Output is nominally within -1..1 for one full-velocity note with default parameters;
   * headroom for chords is the mixer's business, not the instrument's.
   * Must not allocate, and must never write NaN or Infinity.
   */
  process(outL: Float32Array, outR: Float32Array, from: number, to: number): void;
}

/** What an instrument module exports, and what the registry (src/dsp/registry.ts) lists. */
export interface InstrumentDef {
  readonly kind: InstrumentKind;
  readonly label: string;
  readonly params: readonly ParamSpec[];
  /** `seed` makes every random thing inside (noise, drift, random phase) repeatable. */
  create(sampleRate: number, seed: number): Instrument;
}

/**
 * The effects rack: three send effects (chorus, tape delay, reverb) and the master chain
 * (glue compressor, tape saturation, limiter). The engine mixes the dry tracks into the master
 * buffers and each track's sends into the three send buffers, then calls processSends and
 * processMaster once per block.
 */
export interface FxRack {
  /** Ids are "chorus.*", "delay.*", "reverb.*", "comp.*", "tape.*", "master.*". */
  readonly params: readonly ParamSpec[];
  setParam(id: string, value: number): void;
  /** Tempo, for the synced delay time. */
  setTempo(bpm: number): void;
  /**
   * Run the three send effects over frames [from, to) of their stereo inputs and ADD the wet
   * signals into outL/outR. The inputs may be used as scratch afterwards.
   */
  processSends(
    chorusL: Float32Array,
    chorusR: Float32Array,
    delayL: Float32Array,
    delayR: Float32Array,
    reverbL: Float32Array,
    reverbR: Float32Array,
    outL: Float32Array,
    outR: Float32Array,
    from: number,
    to: number,
  ): void;
  /** Run the master chain in place over frames [from, to). The output never exceeds -1..1. */
  processMaster(l: Float32Array, r: Float32Array, from: number, to: number): void;
  /** Current gain reduction of the master chain in dB (0 or negative), for the meter. */
  gainReduction(): number;
  reset(): void;
}

export interface FxRackDef {
  readonly params: readonly ParamSpec[];
  create(sampleRate: number, seed: number): FxRack;
}

/** Everything the engine needs to make sound, handed to it at construction. */
export interface DspRegistry {
  readonly instruments: Readonly<Record<InstrumentKind, InstrumentDef>>;
  readonly fx: FxRackDef;
}
