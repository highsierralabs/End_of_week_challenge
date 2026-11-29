// The fixed part of the node graph: a mixing desk each for foley, interface sounds and score,
// a reverb each for foley and score, their on/off gains, and the master chain (compressor,
// soft clip, volume). Voices plug into the strips of a desk.
//
//   foley strips -> foley bus -+-----------------+-> foley gate -+
//                              +-> room reverb --+               |
//   ui strips ---> ui bus (dry) -----------------+               +-> sum -> compressor
//   score strips -> score bus -+-> dry mix -+-> duck -> score gate +     -> soft clip
//   pad chords -> pad filter --+-> pad level+                            -> volume -> gate
//                  (both also send to the hall reverb, which joins at duck)   -> destination
//
// No input anywhere in this graph is fed by more than two connections that can sound at once.
// A browser sums an input's connections in no fixed order, and a + b gives the same bits as
// b + a where three terms would not, so this is what makes an offline render repeatable to
// the last bit. A desk is therefore a binary tree: one panner per strip, summed in pairs.

import { crackleNoise, GLASS_PARTIALS, HALL, harmonicWave, impulseResponse, PAD_PARTIALS, pinkNoise, ROOM, softClipCurve, whiteNoise, type Samples } from './dsp';
import { STRIPS, type DeskName } from './logic';
import { type Rng } from './rng';

/** Level of each bus into the master chain, and of the reverb sends. */
const LEVELS = {
  foley: 0.5,
  ui: 0.5,
  room: 0.3,
  score: 0.5,
  hall: 0.5,
  pad: 0.5,
  padHall: 0.8,
} as const;

/** The soft clip is exactly linear below the knee, and lets nothing past the ceiling. */
export const CLIP_KNEE = 0.6;
export const CLIP_CEILING = 0.95;

export interface Mixer {
  readonly ctx: BaseAudioContext;
  /** The strips of each desk: one voice at a time connects to each, and sets its pan. */
  readonly desks: Readonly<Record<DeskName, readonly StereoPannerNode[]>>;
  /** Two inputs for pad chords, used in turn so that a cross-fade is two chords on two inputs. */
  readonly padIn: readonly [AudioNode, AudioNode];
  readonly padFilter: BiquadFilterNode;
  /** Pulled down while the paper is on the bath. */
  readonly duck: GainNode;
  readonly foleyGate: GainNode;
  readonly scoreGate: GainNode;
  readonly volume: GainNode;
  /** Closed while the engine is suspended. */
  readonly gate: GainNode;
  /** Two seconds each of white noise, pink noise (loops without a seam) and paper crackle. */
  readonly white: AudioBuffer;
  readonly pink: AudioBuffer;
  readonly crackle: AudioBuffer;
  readonly padWave: PeriodicWave;
  readonly glassWave: PeriodicWave;
  /** Wrap sample arrays (one per channel, equal lengths) in an AudioBuffer. */
  buffer(channels: readonly Samples[]): AudioBuffer;
  /** How many nodes the fixed graph holds. */
  readonly size: number;
  dispose(): void;
}

export function buildMixer(ctx: BaseAudioContext, rng: Rng): Mixer {
  const fixed: AudioNode[] = [];
  const keep = <T extends AudioNode>(node: T): T => {
    fixed.push(node);
    return node;
  };
  const gain = (value: number): GainNode => {
    const g = keep(ctx.createGain());
    g.gain.value = value;
    return g;
  };
  /** A gain fed by exactly the nodes given: never more than two. */
  const join = (value: number, a: AudioNode, b?: AudioNode): GainNode => {
    const g = gain(value);
    a.connect(g);
    b?.connect(g);
    return g;
  };
  const buffer = (channels: readonly Samples[]): AudioBuffer => {
    const b = ctx.createBuffer(channels.length, channels[0]!.length, ctx.sampleRate);
    channels.forEach((data, i) => b.copyToChannel(data, i));
    return b;
  };
  const reverb = (ir: readonly Samples[]): ConvolverNode => {
    const c = keep(ctx.createConvolver());
    c.normalize = false;
    c.buffer = buffer(ir);
    return c;
  };
  /** `count` strips summed two at a time into one bus at the given level. */
  const desk = (count: number, level: number): { strips: StereoPannerNode[]; bus: GainNode } => {
    const strips = Array.from({ length: count }, () => keep(ctx.createStereoPanner()));
    let row: AudioNode[] = strips;
    while (row.length > 2) {
      const next: AudioNode[] = [];
      for (let i = 0; i < row.length; i += 2) next.push(i + 1 < row.length ? join(1, row[i]!, row[i + 1]) : row[i]!);
      row = next;
    }
    return { strips, bus: join(level, row[0]!, row[1]) };
  };

  // Foley: a dry bus and a short room; interface sounds join after the room, dry.
  const foley = desk(STRIPS.foley, LEVELS.foley);
  const room = reverb(impulseResponse(ROOM, ctx.sampleRate, rng));
  join(LEVELS.room, foley.bus).connect(room);
  const ui = desk(STRIPS.ui, LEVELS.ui);
  const foleyGate = join(1, join(1, foley.bus, room), ui.bus);

  // Score: a dry bus, the pad through its own filter, and a longer, darker hall.
  const score = desk(STRIPS.score, LEVELS.score);
  const padA = gain(1);
  const padB = gain(1);
  const padFilter = keep(ctx.createBiquadFilter());
  padFilter.type = 'lowpass';
  padFilter.frequency.value = 520;
  padFilter.Q.value = 0.5;
  padA.connect(padFilter);
  padB.connect(padFilter);
  const pad = join(LEVELS.pad, padFilter);
  const hall = reverb(impulseResponse(HALL, ctx.sampleRate, rng));
  join(LEVELS.hall, score.bus).connect(hall);
  join(LEVELS.padHall, pad).connect(hall);
  const duck = join(1, join(1, score.bus, pad), hall);
  const scoreGate = join(1, duck);

  // Master chain. The compressor is the gentle limiter; the wave shaper after it is linear at
  // every level the engine normally reaches and exists so that nothing can ever clip.
  const comp = keep(ctx.createDynamicsCompressor());
  comp.threshold.value = -16;
  comp.knee.value = 12;
  comp.ratio.value = 6;
  comp.attack.value = 0.004;
  comp.release.value = 0.22;
  join(1, foleyGate, scoreGate).connect(comp);
  const clip = keep(ctx.createWaveShaper());
  clip.curve = softClipCurve(4097, CLIP_KNEE, CLIP_CEILING);
  comp.connect(clip);
  const volume = join(1, clip);
  const gate = join(1, volume);
  gate.connect(ctx.destination);

  const white = buffer([whiteNoise(2 * ctx.sampleRate, rng)]);
  const pink = buffer([pinkNoise(2 * ctx.sampleRate, rng)]);
  const crackle = buffer([crackleNoise(2 * ctx.sampleRate, ctx.sampleRate, rng)]);
  const padSpectrum = harmonicWave(PAD_PARTIALS);
  const glassSpectrum = harmonicWave(GLASS_PARTIALS);

  return {
    ctx,
    desks: { foley: foley.strips, ui: ui.strips, score: score.strips },
    padIn: [padA, padB],
    padFilter,
    duck,
    foleyGate,
    scoreGate,
    volume,
    gate,
    white,
    pink,
    crackle,
    padWave: ctx.createPeriodicWave(padSpectrum.real, padSpectrum.imag),
    glassWave: ctx.createPeriodicWave(glassSpectrum.real, glassSpectrum.imag),
    buffer,
    size: fixed.length,
    dispose: () => {
      for (const node of fixed) {
        try {
          node.disconnect();
        } catch {
          // Already disconnected.
        }
      }
      fixed.length = 0;
    },
  };
}

/** Move a gain from one value to another in a straight line, so that zero means exactly zero. */
export function fade(param: AudioParam, from: number, to: number, now: number, seconds: number): void {
  param.cancelScheduledValues(now);
  param.setValueAtTime(from, now);
  param.linearRampToValueAtTime(to, now + seconds);
}

/**
 * Head for a value, then fall back to zero by itself unless told again: how a level follows a
 * moving tool, so that a tool that stops (and so stops reporting) goes quiet.
 */
export function holdThenFall(param: AudioParam, value: number, now: number, rise: number, wait: number, fall: number): void {
  param.cancelScheduledValues(now);
  param.setTargetAtTime(value, now, rise);
  param.setTargetAtTime(0, now + wait, fall);
}
