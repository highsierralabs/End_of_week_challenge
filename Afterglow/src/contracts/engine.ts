// Contract: the engine and the audio host. The engine (src/dsp/engine) is the whole studio as a
// pure function of messages in and samples out: sequencer, instruments, mixer, effects. It runs
// inside an AudioWorklet for playback and inside a Worker for export, so an export is the same
// engine playing the same song from a fresh start (not the same samples as a live playing:
// modulation runs free while stopped). The host (src/audio) is its main-thread owner. Frozen
// (see music.ts).

import { type Song, type TrackRole } from './song';

/** Messages to the engine. Plain data, safe to structured-clone. */
export type ToEngine =
  /**
   * Replace the song. Playback does not stop: instruments are kept by track id, parameters that
   * changed are set, and notes are scheduled from the new data from the next block on.
   */
  | { type: 'song'; song: Song }
  /**
   * Set one parameter without sending the song. `target` is a track id (ids from the instrument's
   * table, or "mix.*") or the literal "fx" (ids from the rack's table and ENGINE_FX_PARAMS).
   * The host sends this while a control is being dragged, then the whole song when it is let go.
   */
  | { type: 'param'; target: string; id: string; value: number }
  /** Start playing from the top of a section (default 0), `tick` ticks in (default 0). With `once` the transport stops at the end of the song and an 'ended' message follows. */
  | { type: 'play'; section?: number; tick?: number; once?: boolean }
  /** Stop: release all notes, let tails ring, keep the position. */
  | { type: 'stop' }
  /** Loop one section (its index), or null to play the song through. The song loops at its end unless it was started with `once`. */
  | { type: 'loop'; section: number | null }
  /** A note played by hand on a track, heard at once whether or not the transport runs. */
  | { type: 'noteOn'; trackId: string; pitch: number; velocity: number }
  | { type: 'noteOff'; trackId: string; pitch: number }
  /** Silence everything now. */
  | { type: 'panic' };

/** Where the transport is. `tick` is straight musical time (before swing) inside the section. */
export interface Position {
  playing: boolean;
  section: number;
  tick: number;
  /** Ticks from the top of the song. */
  songTick: number;
}

/** A note the engine started since the last frame: [track index, pitch or drum lane, velocity 0..1]. */
export type NoteOnEvent = readonly [track: number, pitch: number, velocity: number];

/** Messages from the engine. */
export type FromEngine =
  /** Sent about every 1024 samples while anything is sounding or the transport runs. */
  | {
      type: 'frame';
      pos: Position;
      /** Peak level per track since the last frame, 0..1 and above, in track order. */
      peaks: number[];
      /** Peak of the master output, left and right. */
      master: [number, number];
      /** Master-chain gain reduction in dB, 0 or negative. */
      reduction: number;
      /** Pump envelope now: 1 = no ducking, 0 = fully ducked. */
      duck: number;
      noteOns: NoteOnEvent[];
    }
  /** The song reached its end and the transport stopped (only when it was started with once). */
  | { type: 'ended' };

/** The pure engine. One instance per AudioWorklet or export run. */
export interface EngineCore {
  handle(msg: ToEngine): void;
  /** Fill both buffers (same length, any length). Deterministic for a given message history. */
  process(outL: Float32Array, outR: Float32Array): void;
  /** Messages produced since the last call. */
  drain(): FromEngine[];
}

export interface RenderOptions {
  sampleRate: number;
  /** Seconds of tail rendered after the last bar so delays and reverbs ring out. Default 4. */
  tail?: number;
  /** Render only this section, looped this many times, instead of the whole song. */
  section?: number;
  loops?: number;
  onProgress?: (fraction: number) => void;
}

export interface RenderResult {
  sampleRate: number;
  left: Float32Array;
  right: Float32Array;
}

/**
 * One frame of everything the visualizer may react to. The host builds it from the engine's
 * frames and an analyser; scenes read it and nothing else.
 */
export interface VizFrame {
  /** Seconds since the page loaded; advances whether or not the song plays. */
  time: number;
  playing: boolean;
  bpm: number;
  /** Beats since the top of the song, fractional; holds its value when stopped. */
  beat: number;
  /** 0..1 within the current beat and bar. */
  beatPhase: number;
  barPhase: number;
  section: number;
  sectionCount: number;
  /** 0..1 through the song. */
  progress: number;
  /** Decaying impulses, 1 at the hit and falling to 0 in about 150 ms (hat) to 300 ms (kick). */
  kick: number;
  snare: number;
  hat: number;
  /** Smoothed level per track, 0..1, and each track's role, in track order. */
  levels: number[];
  roles: TrackRole[];
  /** Recent melodic note-ons, newest first, at most 32; `age` in seconds. */
  notes: { role: TrackRole; pitch: number; velocity: number; age: number }[];
  /** 64 log-spaced bands from 30 Hz to 16 kHz, 0..1, smoothed. */
  spectrum: Float32Array;
  /** 512 samples of the master output, -1..1. */
  wave: Float32Array;
  /** Smoothed master level 0..1, and bass-band energy 0..1. */
  level: number;
  low: number;
  /** Pitch class of the chord under the playhead, or of the key when there is none. */
  chordRoot: number;
  keyRoot: number;
  /** The song's palette index. */
  palette: number;
}

/** The audio host as the studio sees it (implemented by src/audio). */
export interface AudioHostApi {
  readonly state: 'idle' | 'starting' | 'running' | 'failed';
  readonly sampleRate: number;
  /** Create the AudioContext and the worklet. Must be called from a user gesture. Safe to call again. */
  start(): Promise<void>;
  setSong(song: Song): void;
  setParam(target: string, id: string, value: number): void;
  /** Start from the top of a section. With `once` the transport stops at the end of the song and onEnded fires. */
  play(section?: number, tick?: number, once?: boolean): void;
  stop(): void;
  setLoop(section: number | null): void;
  noteOn(trackId: string, pitch: number, velocity: number): void;
  noteOff(trackId: string, pitch: number): void;
  panic(): void;
  /** Called for every engine frame (about 45 times a second). Returns the unsubscribe function. */
  onFrame(cb: (frame: Extract<FromEngine, { type: 'frame' }>) => void): () => void;
  /** Called when a song started with `once` reaches its end. Returns the unsubscribe function. */
  onEnded(cb: () => void): () => void;
  /** The latest transport position, usable before the first frame. */
  position(): Position;
  /** The position now, carried forward from the last frame by the audio clock, for a playhead drawn at 60 fps. */
  positionNow(): Position;
  /** Fill and return the visualizer frame for now. The same object is reused between calls. */
  vizFrame(): VizFrame;
  /** The master output as a MediaStream, for the video recorder. */
  outputStream(): MediaStream;
  /** Render the song off line in a worker and return a 16-bit stereo WAV. */
  renderWav(song: Song, opts?: { section?: number; loops?: number; onProgress?: (fraction: number) => void; signal?: AbortSignal }): Promise<Blob>;
}
