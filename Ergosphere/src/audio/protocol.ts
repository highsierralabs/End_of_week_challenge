// The messages between the sound's host on the main thread and its engine in the AudioWorklet
// (plan T28). Types and constants only, so both sides and the Node tests import it.
//
// The one thing to know before changing anything: messages cross a MessagePort by structured
// clone, so they are plain data and Float64Arrays. Times are simulation times in sim units
// (G = c = 1, solar masses: one unit is SIM_TIME_S seconds), the strain is the real
// dimensionless strain, and `rate` is how many sim units of time pass per second of audio.

/** The name the worklet registers its processor under. */
export const PROCESSOR_NAME = 'ergosphere-sound';

/**
 * Strain samples on an even grid of simulation time, `plus[i]` and `cross[i]` at `t0 + i dt`.
 * - `none`: the next samples of the grid already being played (`t0` follows the last sample).
 * - `soft`: the same signal on a new grid (the history was re-sampled): play on without a break.
 * - `hard`: a different signal (a new scene, a jump in time, another observer): fade and start
 *   again at the newest samples.
 */
export interface GridMsg {
  readonly type: 'grid';
  readonly reset: 'none' | 'soft' | 'hard';
  readonly t0: number;
  readonly dt: number;
  readonly plus: Float64Array;
  readonly cross: Float64Array;
  /**
   * Rev 5: when the history carries the harmonics, `plus`/`cross` hold the mass quadrupole's strain
   * (the (2,2) wave) only, and these the mass octupole's ((3,3)) and the current quadrupole's
   * ((2,1)), on the same grid. The four are absent together; the sum of all is the full strain.
   */
  readonly plus3?: Float64Array;
  readonly cross3?: Float64Array;
  readonly plus21?: Float64Array;
  readonly cross21?: Float64Array;
}

/** How fast the simulation runs now (0 when paused), and whether the loudness reference is held (through a merger). */
export interface ClockMsg {
  readonly type: 'clock';
  readonly rate: number;
  readonly hold: boolean;
}

/** Targets of the ambient bed, each 0 to 1 except the drone's pitch in hertz. Smoothed in the worklet. */
export interface AmbientMsg {
  readonly type: 'ambient';
  readonly drone: number;
  readonly droneHz: number;
  readonly bright: number;
  readonly roar: number;
  readonly creak: number;
  readonly wind: number;
}

/** Which layers sound, and an overall level 0 to 1 (the host's own gain does volume and mute). */
export interface MixMsg {
  readonly type: 'mix';
  readonly chirp: boolean;
  readonly ambient: boolean;
  readonly level: number;
}

export type ToSound = GridMsg | ClockMsg | AmbientMsg | MixMsg | { readonly type: 'clear' };

export const CHIRP_STATES = ['idle', 'waiting', 'playing', 'paused'] as const;
export type ChirpState = (typeof CHIRP_STATES)[number];

/** What the engine reports about ten times a second. */
export interface SoundStatus {
  readonly type: 'status';
  /** The pitch shift applied: the chirp is played 2^shift times higher than the simulation's own speed gives. */
  readonly shift: number;
  /** Frequency of the strongest wave as the simulation's speed alone would make it heard (true frequency times the warp), hertz; 0 when unknown. */
  readonly heardHz: number;
  /** The frequency coming out of the speakers: heardHz times 2^shift. */
  readonly outHz: number;
  /** Root-mean-square level of the chirp's output over the last report, 0 to 1. */
  readonly level: number;
  /** Amplitude of the strain being played now (dimensionless). */
  readonly strain: number;
  /**
   * Rev 3: what the chirp multiplies the strain by to make it heard, before the volume control:
   * output amplitude (1 is full scale) per unit of strain. 0 before the loudness is set.
   */
  readonly gain: number;
  readonly state: ChirpState;
  /**
   * Rev 5: the strength of the (3,3) voice, a fifth above the main chirp, against the main wave's
   * (amplitude ratio at the read position; 0 when there is none). An unequal pair's overtone.
   */
  readonly overtone?: number;
  /** Rev 5: likewise for the (2,1) voice, an octave below the main chirp. */
  readonly lowVoice?: number;
}

/** The worklet reports a fault once and goes silent. */
export interface SoundFault {
  readonly type: 'fault';
  readonly detail: string;
}

export type FromSound = SoundStatus | SoundFault;
