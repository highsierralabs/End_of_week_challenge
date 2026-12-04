// A believable synthetic song as VizFrames, so the visualizer can be built, tested and toured
// without the audio engine: four-on-the-floor kick, a backbeat, hats, a bass line on the chord
// root, a chord change every bar, an arpeggio, a lead phrase and a pad, over a sixteen-bar loop
// of four sections. Spectrum and waveform are shaped to match what plays.
//
// Before changing: a frame is a pure function of (time, play/stop history) and the seed, and the
// returned VizFrame object, its arrays and its note objects are reused between calls (as the real
// host's vizFrame() is), so read what you need before asking for the next frame.

import { type TrackRole, type VizFrame } from '../contracts';

export interface FakeFramesOptions {
  /** Tempo, default 112. */
  bpm?: number;
  /** Picks the chord progression and the lead phrase. Default 1. */
  seed?: number;
  /** Start playing at time 0 (default true). */
  playing?: boolean;
  /** The song's palette index carried in every frame. Default 0. */
  palette?: number;
}

export interface FakeFrames {
  (timeSeconds: number): VizFrame;
  /** Start (or continue) the song at page time `t`; the beat resumes where it stopped. */
  play(t: number): void;
  /** Stop at page time `t`: the beat holds, impulses, levels and spectrum ring out. */
  stop(t: number): void;
  /** Jump the song position to `songSeconds` (keeps playing or stopped). */
  seek(t: number, songSeconds: number): void;
  readonly playing: boolean;
}

const ROLES: readonly TrackRole[] = ['drums', 'bass', 'chords', 'arp', 'lead', 'pad'];
const LOOP_BARS = 16;
const SECTION_BARS = 4;
const STEPS = 16;
const MAX_NOTES = 32;
const LOG_SPAN = Math.log(16000 / 30);

/** Progressions as chord roots (pitch classes), one per bar, and whether each chord is minor. */
const PROGRESSIONS: readonly (readonly [number, boolean][])[] = [
  [[9, true], [5, false], [0, false], [7, false]],
  [[2, true], [10, false], [5, false], [0, false]],
  [[4, true], [0, false], [7, false], [2, false]],
  [[0, true], [8, false], [3, false], [10, false]],
];
/** Minor pentatonic degrees in semitones over the key root. */
const PENTA = [0, 3, 5, 7, 10, 12, 15, 17];

function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Spectrum band (0..63, fractional) of a frequency in Hz. */
function bandOf(hz: number): number {
  return (63 * Math.log(Math.max(30, hz) / 30)) / LOG_SPAN;
}

function hzOf(pitch: number): number {
  return 440 * Math.pow(2, (pitch - 69) / 12);
}

export function createFakeFrames(opts: FakeFramesOptions = {}): FakeFrames {
  const bpm = Math.min(200, Math.max(60, opts.bpm ?? 112));
  const rand = mulberry((opts.seed ?? 1) * 9973 + 17);
  const prog = PROGRESSIONS[Math.floor(rand() * PROGRESSIONS.length)]!;
  const keyRoot = prog[0]![0];
  // Two bars of lead: -1 is a rest, otherwise an index into PENTA. Built once from the seed.
  const lead = new Int8Array(32);
  for (let i = 0; i < 32; i++) {
    const strong = i % 4 === 0;
    const r = rand();
    lead[i] = i % 16 >= 14 ? -1 : strong || r < 0.42 ? Math.floor(rand() * PENTA.length) : -1;
  }
  for (let i = 16; i < 24; i++) lead[i] = lead[i - 16]!; // the motif repeats, then answers

  const spb = 60 / bpm;
  const stepDur = spb / 4;

  const spectrum = new Float32Array(64);
  const wave = new Float32Array(512);
  const levels = new Array<number>(ROLES.length).fill(0);
  const pool: { role: TrackRole; pitch: number; velocity: number; age: number }[] = [];
  for (let i = 0; i < MAX_NOTES; i++) pool.push({ role: 'lead', pitch: 60, velocity: 0, age: 0 });
  const notes: VizFrame['notes'] = [];
  const frame: VizFrame = {
    time: 0, playing: true, bpm, beat: 0, beatPhase: 0, barPhase: 0, section: 0, sectionCount: LOOP_BARS / SECTION_BARS,
    progress: 0, kick: 0, snare: 0, hat: 0, levels, roles: ROLES.slice(), notes, spectrum, wave, level: 0, low: 0,
    chordRoot: keyRoot, keyRoot, palette: opts.palette ?? 0,
  };

  // Transport: song seconds = held + (t - since) while playing.
  let playing = opts.playing ?? true;
  let held = 0;
  let since = 0;
  let stopT = 0;

  const sectionOf = (step: number): number => Math.floor((Math.floor(step / STEPS) % LOOP_BARS) / SECTION_BARS);
  const barInSection = (step: number): number => Math.floor(step / STEPS) % SECTION_BARS;
  const chordOf = (step: number): readonly [number, boolean] => prog[Math.floor(step / STEPS) % prog.length]!;

  const isKick = (s: number): boolean => s % 4 === 0 && !(sectionOf(s) === 3 && barInSection(s) < 2);
  const isSnare = (s: number): boolean => (s % STEPS === 4 || s % STEPS === 12) && !(sectionOf(s) === 0 && barInSection(s) === 0);
  const isHat = (s: number): boolean => {
    const sec = sectionOf(s);
    if (sec === 0) return s % 4 === 2;
    if (sec === 2) return true;
    return s % 2 === 0 && s % 4 !== 0;
  };
  const bassPitch = (s: number): number => {
    const sec = sectionOf(s);
    if (sec === 0 && s % STEPS !== 0) return -1;
    if (sec !== 0 && s % 2 !== 0) return -1;
    if (sec === 3 && barInSection(s) < 2 && s % 8 !== 0) return -1;
    const root = chordOf(s)[0];
    return 33 + ((root - 9 + 12) % 12) + (s % 8 === 6 ? 12 : 0);
  };
  const chordTone = (s: number, k: number): number => {
    const [root, minor] = chordOf(s);
    const iv = k === 0 ? 0 : k === 1 ? (minor ? 3 : 4) : k === 2 ? 7 : 12;
    return 57 + ((root - 9 + 12) % 12) + iv;
  };
  const arpPitch = (s: number): number => {
    const sec = sectionOf(s);
    if (sec !== 1 && sec !== 2) return -1;
    return chordTone(s, s % 4) + 12;
  };
  const leadPitch = (s: number): number => {
    const sec = sectionOf(s);
    if (sec !== 2 && sec !== 3) return -1;
    const d = lead[s % 32]!;
    return d < 0 ? -1 : 69 + ((keyRoot - 9 + 12) % 12) + PENTA[d]!;
  };

  /** Seconds since the last step at or before `step` that satisfies `pred`, searching back `range` steps. */
  const ageOf = (S: number, step: number, range: number, pred: (s: number) => boolean): number => {
    for (let k = 0; k <= range; k++) {
      const s = step - k;
      if (s < 0) break;
      if (pred(s)) return S - s * stepDur;
    }
    return 99;
  };

  let leadAgeTmp = 99;
  let leadPitchTmp = 72;
  let bassPitchTmp = 45;
  let bassAgeTmp = 99;
  let arpPitchTmp = 72;
  let arpAgeTmp = 99;

  function pushNote(role: TrackRole, pitch: number, velocity: number, age: number): void {
    if (notes.length >= MAX_NOTES || pitch < 0) return;
    const n = pool[notes.length]!;
    n.role = role;
    n.pitch = pitch;
    n.velocity = velocity;
    n.age = age;
    notes.push(n);
  }

  function fillAt(S: number): void {
    const beatF = S / spb;
    const step = Math.floor(S / stepDur + 1e-9);
    const bar = Math.floor(beatF / 4);
    const sec = sectionOf(step);
    frame.beat = beatF;
    frame.beatPhase = beatF - Math.floor(beatF);
    frame.barPhase = beatF / 4 - bar;
    frame.section = sec;
    frame.progress = ((bar % LOOP_BARS) + frame.barPhase) / LOOP_BARS;
    const [root] = chordOf(step);
    frame.chordRoot = root;
    const dyn = sec === 0 ? 0.7 : sec === 3 ? 0.85 : 1;

    const kAge = ageOf(S, step, 16, isKick);
    const sAge = ageOf(S, step, 16, isSnare);
    const hAge = ageOf(S, step, 8, isHat);
    frame.kick = Math.exp(-kAge * 12);
    frame.snare = Math.exp(-sAge * 15) * 0.95;
    frame.hat = Math.exp(-hAge * 26) * (sec === 2 ? 0.8 : 0.65);

    bassAgeTmp = 99;
    for (let k = 0; k <= 16 && step - k >= 0; k++) {
      const p = bassPitch(step - k);
      if (p >= 0) { bassAgeTmp = S - (step - k) * stepDur; bassPitchTmp = p; break; }
    }
    arpAgeTmp = 99;
    for (let k = 0; k <= 4 && step - k >= 0; k++) {
      const p = arpPitch(step - k);
      if (p >= 0) { arpAgeTmp = S - (step - k) * stepDur; arpPitchTmp = p; break; }
    }
    leadAgeTmp = 99;
    for (let k = 0; k <= 8 && step - k >= 0; k++) {
      const p = leadPitch(step - k);
      if (p >= 0) { leadAgeTmp = S - (step - k) * stepDur; leadPitchTmp = p; break; }
    }
    const barAge = S - bar * 4 * spb;

    const drumsL = Math.max(frame.kick * 0.92, frame.snare * 0.78, frame.hat * 0.4);
    const bassL = (sec === 0 ? 0.5 : 0.82) * (0.35 + 0.65 * Math.exp(-bassAgeTmp * 5)) * (bassAgeTmp < 2 ? 1 : 0);
    const chordsL = (0.32 + 0.45 * Math.exp(-barAge * 1.6)) * dyn;
    const arpL = arpAgeTmp < 1 ? 0.25 + 0.55 * Math.exp(-arpAgeTmp * 9) : 0;
    const leadL = leadAgeTmp < 1.2 ? 0.85 * Math.exp(-leadAgeTmp * 2.2) : 0;
    const padL = 0.28 + 0.12 * Math.sin((beatF / 8) * Math.PI * 2) * dyn;
    levels[0] = Math.min(1, drumsL * dyn);
    levels[1] = Math.min(1, bassL);
    levels[2] = Math.min(1, chordsL);
    levels[3] = Math.min(1, arpL);
    levels[4] = Math.min(1, leadL);
    levels[5] = Math.min(1, Math.max(0, padL));

    // Spectrum: each part puts energy where it sounds.
    const bassBand = bandOf(hzOf(bassPitchTmp));
    const leadBand = bandOf(hzOf(leadPitchTmp));
    const arpBand = bandOf(hzOf(arpPitchTmp));
    const chordBand = bandOf(hzOf(chordTone(step, 0)));
    for (let k = 0; k < 64; k++) {
      let e = 0.04 + 0.03 * hash(k * 3.1 + Math.floor(S * 20)) + 0.05 * Math.exp(-k / 18);
      e += frame.kick * 0.95 * Math.exp(-((k - 6) * (k - 6)) / 14);
      e += levels[1]! * 0.8 * (Math.exp(-((k - bassBand) ** 2) / 5) + 0.45 * Math.exp(-((k - bassBand - 6.5) ** 2) / 5));
      e += levels[2]! * 0.55 * Math.exp(-((k - chordBand - 2) ** 2) / 40);
      e += levels[5]! * 0.4 * Math.exp(-((k - chordBand - 8) ** 2) / 90);
      e += levels[3]! * 0.55 * Math.exp(-((k - arpBand) ** 2) / 3);
      e += levels[4]! * 0.75 * (Math.exp(-((k - leadBand) ** 2) / 2.5) + 0.4 * Math.exp(-((k - leadBand - 6.5) ** 2) / 3));
      e += frame.snare * 0.6 * Math.exp(-((k - 40) ** 2) / 120);
      e += frame.hat * 0.7 * Math.exp(-((k - 56) ** 2) / 30);
      spectrum[k] = Math.min(1, 1 - Math.exp(-e * 1.4));
    }

    // Waveform: 512 samples at 48 kHz, voices summed and softly clipped.
    const w = (2 * Math.PI) / 48000;
    const fb = hzOf(bassPitchTmp);
    const fl = hzOf(leadPitchTmp);
    const fc = hzOf(chordTone(step, 0));
    const fk = 50 + 90 * Math.exp(-kAge * 25);
    const pb = (S * fb) % 1;
    const pl = (S * fl) % 1;
    const pc = (S * fc) % 1;
    const pk = (kAge * 60) % 1;
    const noiseSeed = Math.floor(S * 60) * 0.618;
    for (let i = 0; i < 512; i++) {
      let v = levels[1]! * 0.55 * Math.sin(w * fb * i + pb * 6.2832);
      v += frame.kick * 0.7 * Math.sin(w * fk * i + pk * 6.2832);
      const lp = (w * fl * i) / (2 * Math.PI) + pl;
      v += levels[4]! * 0.3 * (2 * (lp - Math.floor(lp)) - 1);
      v += levels[2]! * 0.18 * (Math.sin(w * fc * i + pc * 6.2832) + Math.sin(w * fc * 1.498 * i) * 0.8 + Math.sin(w * fc * 1.189 * i) * 0.7);
      v += levels[3]! * 0.12 * Math.sin(w * hzOf(arpPitchTmp) * i);
      v += (frame.hat * 0.25 + frame.snare * 0.3) * (hash(i * 1.37 + noiseSeed) * 2 - 1);
      wave[i] = Math.tanh(v * 1.2);
    }

    frame.level = Math.min(1, 0.18 + 0.35 * frame.kick + 0.2 * levels[1]! + 0.15 * levels[2]! + 0.15 * levels[4]! + 0.1 * frame.snare);
    frame.low = Math.min(1, Math.max(frame.kick * 0.85, levels[1]! * 0.75));

    // Recent melodic notes, newest first.
    notes.length = 0;
    for (let k = 0; k <= 64 && step - k >= 0 && notes.length < MAX_NOTES; k++) {
      const s = step - k;
      const age = S - s * stepDur;
      pushNote('lead', leadPitch(s), 0.9, age);
      pushNote('arp', arpPitch(s), 0.6 + 0.2 * (s % 4 === 0 ? 1 : 0), age);
      pushNote('bass', bassPitch(s), 0.85, age);
      if (s % STEPS === 0) {
        pushNote('chords', chordTone(s, 0), 0.7, age);
        pushNote('chords', chordTone(s, 1), 0.7, age);
        pushNote('chords', chordTone(s, 2), 0.7, age);
        if (s % (STEPS * 2) === 0) pushNote('pad', chordTone(s, 0) + 12, 0.5, age);
      }
    }
  }

  const fn = ((t: number): VizFrame => {
    frame.time = Math.max(0, t);
    if (playing) {
      fillAt(Math.max(0, held + (t - since)));
      frame.playing = true;
      return frame;
    }
    // Stopped: the position holds and everything rings out from where it was.
    fillAt(held);
    frame.playing = false;
    const dt = Math.max(0, t - stopT);
    const e12 = Math.exp(-dt * 12);
    frame.kick *= e12;
    frame.snare *= Math.exp(-dt * 15);
    frame.hat *= Math.exp(-dt * 26);
    const lv = Math.exp(-dt * 2.5);
    for (let i = 0; i < levels.length; i++) levels[i] = levels[i]! * lv;
    const sv = Math.exp(-dt * 2);
    for (let k = 0; k < 64; k++) spectrum[k] = Math.min(1, spectrum[k]! * sv + 0.025 * (1 + Math.sin(t * 0.7 + k * 0.4)) * Math.exp(-k / 30));
    const wv = Math.exp(-dt * 4);
    for (let i = 0; i < 512; i++) wave[i] = wave[i]! * wv + 0.015 * Math.sin(i * 0.05 + t * 2) * Math.sin(i * 0.013 - t * 0.7);
    frame.level *= lv;
    frame.low *= lv;
    for (let i = 0; i < notes.length; i++) notes[i]!.age += dt;
    return frame;
  }) as FakeFrames;

  fn.play = (t: number) => {
    if (playing) return;
    playing = true;
    since = t;
  };
  fn.stop = (t: number) => {
    if (!playing) return;
    held = Math.max(0, held + (t - since));
    playing = false;
    stopT = t;
  };
  fn.seek = (t: number, songSeconds: number) => {
    held = Math.max(0, songSeconds);
    since = t;
    stopT = t;
  };
  Object.defineProperty(fn, 'playing', { get: () => playing });
  return fn;
}
