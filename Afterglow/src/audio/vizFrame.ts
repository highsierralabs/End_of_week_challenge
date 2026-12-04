// The VizFrame the visualizer reads (contracts/engine.ts): built from the engine's frames, the
// song, the position and the master analyser. Everything here is pure so Node tests can drive it;
// the host (host.ts) only reads the AnalyserNode into arrays and calls these functions.
//
// Before changing: `state.frame` is one object reused for the life of the host, with its arrays
// (spectrum, wave, levels, roles, notes) reused too, and scenes hold on to it. Fill it in place;
// never replace it or its arrays, except levels and roles, whose length follows the track count.

import { LANE_CLAP, LANE_HAT_CLOSED, LANE_HAT_OPEN, LANE_KICK, LANE_SNARE, type FromEngine, type Position, type Song, type TrackRole, type VizFrame } from '../contracts';
import { type Timing, songTiming } from './position';

export type EngineFrame = Extract<FromEngine, { type: 'frame' }>;
type VizNote = VizFrame['notes'][number];

export const SPECTRUM_BANDS = 64;
export const WAVE_SAMPLES = 512;
export const MAX_NOTES = 32;
const BAND_LOW_HZ = 30;
const BAND_HIGH_HZ = 16000;
/** Notes older than this leave the list even when fewer than 32 have been played. */
const NOTE_MAX_AGE = 8;
/** Impulse time constants (seconds): each falls below 1% (and snaps to 0) in 5 of them. */
const TAU_KICK = 0.3 / 5;
const TAU_SNARE = 0.22 / 5;
const TAU_HAT = 0.15 / 5;
const IMPULSE_FLOOR = 0.01;
/** Level smoothing: fast up, slow down. */
const TAU_UP = 0.02;
const TAU_DOWN = 0.2;
/** With no engine frame for this long the engine has gone quiet; the level targets fall to 0. */
const FRAME_TIMEOUT = 0.25;
/** Spectrum display: dB range mapped to 0..1, with a tilt of +3 dB per octave around 1 kHz. */
const SPEC_FLOOR_DB = -80;
const SPEC_RANGE_DB = 60;
const SPEC_TILT_DB_PER_OCT = 3;
const LOW_BAND_HZ = 150;

export interface VizState {
  /** The reused frame the host returns. */
  readonly frame: VizFrame;
  /** The engine's latest position. */
  pos: Position;
  levelTargets: number[];
  sinceFrame: number;
  /** True once analyser data has been applied; until then `level` follows the engine's master peaks. */
  analysed: boolean;
  masterTarget: number;
  song: Song | null;
  timing: Timing;
  /** Note objects reused as they fall off the end of the list. */
  spare: VizNote[];
  /** Band layout for the analyser's size and rate, computed on first use. */
  bands: { sampleRate: number; bins: number; lo: Int32Array; hi: Int32Array; centre: Float32Array; tilt: Float32Array } | null;
  bandDb: Float32Array;
}

/** A new state. `time` starts at `startTime` seconds (the host passes seconds since page load). */
export function createVizState(startTime = 0): VizState {
  const frame: VizFrame = {
    time: startTime,
    playing: false,
    bpm: 120,
    beat: 0,
    beatPhase: 0,
    barPhase: 0,
    section: 0,
    sectionCount: 0,
    progress: 0,
    kick: 0,
    snare: 0,
    hat: 0,
    levels: [],
    roles: [],
    notes: [],
    spectrum: new Float32Array(SPECTRUM_BANDS),
    wave: new Float32Array(WAVE_SAMPLES),
    level: 0,
    low: 0,
    chordRoot: 0,
    keyRoot: 0,
    palette: 0,
  };
  return {
    frame,
    pos: { playing: false, section: 0, tick: 0, songTick: 0 },
    levelTargets: [],
    sinceFrame: Infinity,
    analysed: false,
    masterTarget: 0,
    song: null,
    timing: songTiming(null),
    spare: [],
    bands: null,
    bandDb: new Float32Array(SPECTRUM_BANDS),
  };
}

/** Peak amplitude to a 0..1 meter value on a 48 dB scale. */
export function meterLevel(peak: number): number {
  if (!(peak > 0)) return 0;
  const db = 20 * Math.log10(peak);
  return Math.min(1, Math.max(0, (db + 48) / 48));
}

function ease(current: number, target: number, dt: number): number {
  if (dt <= 0) return current;
  const tau = target > current ? TAU_UP : TAU_DOWN;
  return target + (current - target) * Math.exp(-dt / tau);
}

function decay(v: number, dt: number, tau: number): number {
  if (dt <= 0) return v;
  const next = v * Math.exp(-dt / tau);
  return next < IMPULSE_FLOOR ? 0 : next;
}

function clamp01(v: number): number {
  return v > 1 ? 1 : v > 0 ? v : 0;
}

/** Pitch class of the chord under `tick` (straight ticks into the section), or -1. */
export function chordRootAt(song: Song, section: number, tick: number): number {
  const sec = song.sections[section];
  if (!sec) return -1;
  const step = tick / 6;
  for (const c of sec.chords) {
    if (step >= c.at && step < c.at + c.len) return (((Math.round(c.root) % 12) + 12) % 12);
  }
  return -1;
}

/**
 * Advance the visualizer state by `dtSeconds`, then take in one engine frame (or none), and fill
 * the frame's musical fields. `now` is the position to show (the host passes its interpolated
 * `positionNow()` so beat and phases move smoothly); without it the engine frame's position is used.
 * Call it with the first new engine frame and the elapsed time, then with each further frame and 0.
 */
export function advanceViz(state: VizState, engineFrame: EngineFrame | null, song: Song | null, dtSeconds: number, now?: Position): VizFrame {
  const f = state.frame;
  const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0;
  if (song !== state.song) {
    state.song = song;
    state.timing = songTiming(song);
  }
  const tracks = song?.tracks ?? [];

  // Track count: levels and roles follow the song.
  if (f.levels.length !== tracks.length) {
    f.levels.length = tracks.length;
    state.levelTargets.length = tracks.length;
    for (let i = 0; i < tracks.length; i++) {
      f.levels[i] = f.levels[i] ?? 0;
      state.levelTargets[i] = state.levelTargets[i] ?? 0;
    }
  }
  if (f.roles.length !== tracks.length) f.roles.length = tracks.length;
  for (let i = 0; i < tracks.length; i++) f.roles[i] = tracks[i]!.role;

  // Time passes: impulses decay, levels ease, notes age.
  f.time += dt;
  state.sinceFrame += dt;
  f.kick = decay(f.kick, dt, TAU_KICK);
  f.snare = decay(f.snare, dt, TAU_SNARE);
  f.hat = decay(f.hat, dt, TAU_HAT);
  if (state.sinceFrame > FRAME_TIMEOUT) {
    for (let i = 0; i < state.levelTargets.length; i++) state.levelTargets[i] = 0;
    state.masterTarget = 0;
  }
  for (let i = 0; i < f.levels.length; i++) f.levels[i] = clamp01(ease(f.levels[i]!, state.levelTargets[i]!, dt));
  if (!state.analysed) f.level = clamp01(ease(f.level, state.masterTarget, dt));
  const notes = f.notes;
  for (let i = 0; i < notes.length; i++) notes[i]!.age += dt;
  while (notes.length > 0 && notes[notes.length - 1]!.age > NOTE_MAX_AGE) state.spare.push(notes.pop()!);

  // The engine frame: position, meters, hits and notes.
  if (engineFrame) {
    state.sinceFrame = 0;
    const p = engineFrame.pos;
    state.pos.playing = p.playing;
    state.pos.section = p.section;
    state.pos.tick = p.tick;
    state.pos.songTick = p.songTick;
    for (let i = 0; i < state.levelTargets.length; i++) state.levelTargets[i] = meterLevel(engineFrame.peaks[i] ?? 0);
    state.masterTarget = meterLevel(Math.max(engineFrame.master[0], engineFrame.master[1]));
    for (const [track, pitch, velocity] of engineFrame.noteOns) {
      const t = tracks[track];
      if (!t) continue;
      if (t.kind === 'drums') {
        if (pitch === LANE_KICK) f.kick = 1;
        else if (pitch === LANE_SNARE || pitch === LANE_CLAP) f.snare = 1;
        else if (pitch === LANE_HAT_CLOSED || pitch === LANE_HAT_OPEN) f.hat = 1;
      } else {
        addNote(state, t.role, pitch, velocity);
      }
    }
  }

  // Musical position.
  const pos = now ?? state.pos;
  const timing = state.timing;
  f.playing = pos.playing;
  f.bpm = timing.bpm;
  const songTick = Math.max(0, pos.songTick);
  f.beat = songTick / 24;
  f.beatPhase = f.beat - Math.floor(f.beat);
  const bars = songTick / 96;
  f.barPhase = bars - Math.floor(bars);
  f.sectionCount = timing.lengths.length;
  f.section = Math.min(Math.max(0, pos.section), Math.max(0, f.sectionCount - 1));
  f.progress = timing.total > 0 ? clamp01(songTick / timing.total) : 0;
  f.keyRoot = song ? (((Math.round(song.key.root) % 12) + 12) % 12) : 0;
  const chord = song ? chordRootAt(song, pos.section, pos.tick) : -1;
  f.chordRoot = chord >= 0 ? chord : f.keyRoot;
  f.palette = song ? Math.max(0, Math.floor(song.viz.palette)) : 0;
  return f;
}

function addNote(state: VizState, role: TrackRole, pitch: number, velocity: number): void {
  const notes = state.frame.notes;
  let n: VizNote;
  if (notes.length >= MAX_NOTES) n = notes.pop()!;
  else n = state.spare.pop() ?? { role, pitch, velocity, age: 0 };
  n.role = role;
  n.pitch = pitch;
  n.velocity = clamp01(velocity);
  n.age = 0;
  notes.unshift(n);
}

function layoutBands(sampleRate: number, bins: number): NonNullable<VizState['bands']> {
  const binHz = sampleRate / (2 * bins);
  const lo = new Int32Array(SPECTRUM_BANDS);
  const hi = new Int32Array(SPECTRUM_BANDS);
  const centre = new Float32Array(SPECTRUM_BANDS);
  const tilt = new Float32Array(SPECTRUM_BANDS);
  const ratio = BAND_HIGH_HZ / BAND_LOW_HZ;
  for (let k = 0; k < SPECTRUM_BANDS; k++) {
    const f0 = BAND_LOW_HZ * Math.pow(ratio, k / SPECTRUM_BANDS);
    const f1 = BAND_LOW_HZ * Math.pow(ratio, (k + 1) / SPECTRUM_BANDS);
    const fc = Math.sqrt(f0 * f1);
    lo[k] = Math.ceil(f0 / binHz);
    hi[k] = Math.min(bins, Math.ceil(f1 / binHz));
    centre[k] = Math.min(bins - 1, fc / binHz);
    tilt[k] = SPEC_TILT_DB_PER_OCT * Math.log2(fc / 1000);
  }
  return { sampleRate, bins, lo, hi, centre, tilt };
}

/**
 * Take in one read of the master analyser: `freqDb` from getFloatFrequencyData (fftSize / 2 bins,
 * dB) and `time` from getFloatTimeDomainData. Fills spectrum, wave, level and low, smoothed by `dt`.
 */
export function applyAnalyser(state: VizState, freqDb: Float32Array, time: Float32Array, sampleRate: number, dtSeconds: number): void {
  const f = state.frame;
  const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? dtSeconds : 0;
  const bins = freqDb.length;
  if (bins < 2) return;
  if (!state.bands || state.bands.sampleRate !== sampleRate || state.bands.bins !== bins) state.bands = layoutBands(sampleRate, bins);
  const b = state.bands;
  const k0 = dt > 0 ? Math.exp(-dt / 0.03) : 1;
  const k1 = dt > 0 ? Math.exp(-dt / 0.15) : 1;

  let lowSum = 0;
  let lowCount = 0;
  const binHz = sampleRate / (2 * bins);
  for (let k = 0; k < SPECTRUM_BANDS; k++) {
    let db: number;
    if (b.hi[k]! - b.lo[k]! >= 2) {
      // A wide band: mean power over its bins.
      let p = 0;
      for (let i = b.lo[k]!; i < b.hi[k]!; i++) {
        const d = freqDb[i]!;
        if (Number.isFinite(d)) p += Math.pow(10, d / 10);
      }
      p /= b.hi[k]! - b.lo[k]!;
      db = p > 0 ? 10 * Math.log10(p) : -200;
    } else {
      // A narrow band (the lows): interpolate between the two bins around its centre.
      const c = b.centre[k]!;
      const i = Math.floor(c);
      const a = freqDb[i]!;
      const z = freqDb[Math.min(bins - 1, i + 1)]!;
      const fa = Number.isFinite(a) ? a : -200;
      const fz = Number.isFinite(z) ? z : -200;
      db = fa + (fz - fa) * (c - i);
    }
    state.bandDb[k] = db;
    const target = clamp01((db + b.tilt[k]! - SPEC_FLOOR_DB) / SPEC_RANGE_DB);
    const cur = f.spectrum[k]!;
    f.spectrum[k] = clamp01(target + (cur - target) * (target > cur ? k0 : k1));
    if (b.centre[k]! * binHz < LOW_BAND_HZ) {
      lowSum += clamp01((db - SPEC_FLOOR_DB) / SPEC_RANGE_DB);
      lowCount++;
    }
  }
  const lowTarget = lowCount > 0 ? lowSum / lowCount : 0;
  f.low = clamp01(lowTarget + (f.low - lowTarget) * (lowTarget > f.low ? k0 : k1));

  // Waveform: start at a rising zero crossing so a steady tone stands still on screen.
  const n = time.length;
  const span = Math.min(WAVE_SAMPLES, n);
  let start = Math.max(0, n - span);
  for (let i = 1; i < n - span; i++) {
    if (time[i - 1]! < 0 && time[i]! >= 0) {
      start = i;
      break;
    }
  }
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const s = time[i]!;
    if (Number.isFinite(s)) sum += s * s;
  }
  for (let i = 0; i < WAVE_SAMPLES; i++) {
    const s = i < span ? time[start + i]! : 0;
    f.wave[i] = Number.isFinite(s) ? Math.max(-1, Math.min(1, s)) : 0;
  }
  const rms = n > 0 ? Math.sqrt(sum / n) : 0;
  // RMS of a full-scale sine is 0.707; scale so a loud mix reads near 1.
  const target = meterLevel(rms * Math.SQRT2);
  state.analysed = true;
  f.level = clamp01(target + (f.level - target) * (target > f.level ? Math.exp(-dt / TAU_UP) : Math.exp(-dt / TAU_DOWN)));
}
