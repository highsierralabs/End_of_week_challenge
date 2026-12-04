// Test kit for the engine: small songs, instruments that log every call with the absolute sample
// it happened on, and a rack that records what reached its send buffers.
//
// Before changing: a logging instrument learns the time of a call by counting the frames it has
// rendered so far. That works because the engine renders every frame of every instrument exactly
// once, in order; a test that breaks this assumption breaks every timing test.

import {
  type ArpSettings,
  type Clip,
  type DspRegistry,
  type FromEngine,
  type FxRack,
  type FxRackDef,
  type Instrument,
  type InstrumentDef,
  type InstrumentKind,
  type Note,
  type ParamSpec,
  type Section,
  type Song,
  type Track,
  type TrackMix,
} from '../../../src/contracts';
import { type Engine } from '../../../src/dsp/engine';

export interface LogEvent {
  at: number;
  kind: 'on' | 'off' | 'allOff' | 'param' | 'tempo' | 'reset';
  pitch: number;
  value: number;
  id?: string;
}

/** 'impulse' writes 1 on the sample of each note-on; 'dc' writes 1 on every sample; 'silent' writes 0. */
export type TestSound = 'impulse' | 'dc' | 'silent';

export class LogInstrument implements Instrument {
  readonly events: LogEvent[] = [];
  readonly kind: InstrumentKind;
  sound: TestSound;
  private pos = 0;
  private pending = false;
  constructor(kind: InstrumentKind, sound: TestSound) {
    this.kind = kind;
    this.sound = sound;
  }
  ons(): LogEvent[] {
    return this.events.filter((e) => e.kind === 'on');
  }
  setParam(id: string, value: number): void {
    this.events.push({ at: this.pos, kind: 'param', pitch: -1, value, id });
  }
  setTempo(bpm: number): void {
    this.events.push({ at: this.pos, kind: 'tempo', pitch: -1, value: bpm });
  }
  noteOn(pitch: number, velocity: number): void {
    this.events.push({ at: this.pos, kind: 'on', pitch, value: velocity });
    this.pending = true;
  }
  noteOff(pitch: number): void {
    this.events.push({ at: this.pos, kind: 'off', pitch, value: 0 });
  }
  allNotesOff(): void {
    this.events.push({ at: this.pos, kind: 'allOff', pitch: -1, value: 0 });
  }
  reset(): void {
    this.events.push({ at: this.pos, kind: 'reset', pitch: -1, value: 0 });
  }
  process(outL: Float32Array, outR: Float32Array, from: number, to: number): void {
    const v = this.sound === 'dc' ? 1 : 0;
    for (let i = from; i < to; i++) {
      outL[i] = v;
      outR[i] = v;
    }
    if (this.pending && from < to && this.sound === 'impulse') {
      outL[from] = 1;
      outR[from] = 1;
    }
    if (from < to) this.pending = false;
    this.pos += to - from;
  }
}

export const TEST_PARAMS: readonly ParamSpec[] = [
  { id: 'tone', label: 'Tone', group: 'Test', min: 0, max: 1, def: 0.5, curve: 'lin' },
  { id: 'shape', label: 'Shape', group: 'Test', min: 0, max: 3, def: 0, curve: 'int' },
];

export class RecordingRack implements FxRack {
  readonly params: readonly ParamSpec[] = [{ id: 'reverb.size', label: 'Size', group: 'Reverb', min: 0, max: 1, def: 0.5, curve: 'lin' }];
  readonly set: [string, number][] = [];
  /** Sum of the samples that reached each send, left and right. */
  readonly sends = { chorusL: 0, chorusR: 0, delayL: 0, delayR: 0, reverbL: 0, reverbR: 0 };
  setParam(id: string, value: number): void {
    this.set.push([id, value]);
  }
  setTempo(): void {}
  processSends(chL: Float32Array, chR: Float32Array, dlL: Float32Array, dlR: Float32Array, rvL: Float32Array, rvR: Float32Array, _oL: Float32Array, _oR: Float32Array, from: number, to: number): void {
    for (let i = from; i < to; i++) {
      this.sends.chorusL += chL[i]!;
      this.sends.chorusR += chR[i]!;
      this.sends.delayL += dlL[i]!;
      this.sends.delayR += dlR[i]!;
      this.sends.reverbL += rvL[i]!;
      this.sends.reverbR += rvR[i]!;
    }
  }
  processMaster(): void {}
  gainReduction(): number {
    return 0;
  }
  reset(): void {}
}

export interface TestKit {
  registry: DspRegistry;
  /** Every instrument created, in creation order. */
  instruments: LogInstrument[];
  racks: RecordingRack[];
}

/** A registry of logging instruments. `sounds` picks the output per kind. */
export function testKit(sounds: Partial<Record<InstrumentKind, TestSound>> = {}): TestKit {
  const instruments: LogInstrument[] = [];
  const racks: RecordingRack[] = [];
  const def = (kind: InstrumentKind): InstrumentDef => ({
    kind,
    label: kind,
    params: TEST_PARAMS,
    create: () => {
      const inst = new LogInstrument(kind, sounds[kind] ?? 'impulse');
      instruments.push(inst);
      return inst;
    },
  });
  const fx: FxRackDef = {
    params: new RecordingRack().params,
    create: () => {
      const r = new RecordingRack();
      racks.push(r);
      return r;
    },
  };
  return { registry: { instruments: { drums: def('drums'), sub: def('sub'), fm: def('fm') }, fx }, instruments, racks };
}

export const ARP_OFF: ArpSettings = { on: false, mode: 'up', rate: 6, octaves: 1, gate: 0.5 };

export function mix(over: Partial<TrackMix> = {}): TrackMix {
  return { gain: 0, pan: 0, mute: false, solo: false, lowCut: 20, chorus: 0, delay: 0, reverb: 0, duck: 0, ...over };
}

export function clip(id: string, bars: number, notes: Note[]): Clip {
  return { id, name: id, bars, notes };
}

export function note(t: number, d: number, p: number, v = 127): Note {
  return { t, d, p, v };
}

export function track(id: string, kind: InstrumentKind, clips: Clip[], over: Partial<Track> = {}): Track {
  return { id, name: id, role: kind === 'drums' ? 'drums' : 'lead', kind, preset: '', params: {}, mix: mix(), arp: ARP_OFF, clips, ...over };
}

export function section(id: string, bars: number, clips: Record<string, string>): Section {
  return { id, name: id, bars, clips, chords: [] };
}

export function song(tracks: Track[], sections: Section[], over: Partial<Song> = {}): Song {
  return {
    v: 1,
    id: 'test',
    title: 'Test',
    bpm: 120,
    swing: 0,
    key: { root: 9, scale: 'minor' },
    keyLock: false,
    seed: 1,
    tracks,
    sections,
    fx: {},
    viz: { scene: 'grid', palette: 0 },
    ...over,
  };
}

/** Run the engine for `frames` samples in `block`-sized calls; returns the output and every message. */
export function run(engine: Engine, frames: number, block = 128): { left: Float32Array; right: Float32Array; messages: FromEngine[] } {
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const messages: FromEngine[] = [];
  for (let pos = 0; pos < frames; pos += block) {
    const end = Math.min(frames, pos + block);
    engine.process(left.subarray(pos, end), right.subarray(pos, end));
    messages.push(...engine.drain());
  }
  return { left, right, messages };
}

export type Frame = Extract<FromEngine, { type: 'frame' }>;

export function frames(messages: FromEngine[]): Frame[] {
  return messages.filter((m): m is Frame => m.type === 'frame');
}

/** Sample indices where |x| exceeds a threshold. */
export function hits(x: Float32Array, threshold = 0.1): number[] {
  const out: number[] = [];
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]!) > threshold) out.push(i);
  return out;
}

/**
 * A busy eight-track song: drums with a kick on every beat, a 16th bass line, chords, a fast
 * three-octave arpeggio, a lead, a ducked pad with reverb, keys and an fx track with delay.
 */
export function busySong(): Song {
  const drums: Note[] = [];
  for (let b = 0; b < 8; b++) drums.push(note(b * 24, 1, 0, 120));
  for (const b of [1, 3, 5, 7]) drums.push(note(b * 24, 1, 1, 100));
  for (let s = 0; s < 32; s += 2) drums.push(note(s * 6, 1, s % 8 === 6 ? 5 : 4, 80));
  const bass: Note[] = [];
  for (let s = 0; s < 32; s++) bass.push(note(s * 6, 4, [33, 45, 36, 43][Math.floor(s / 8)]! + (s % 3 === 2 ? 12 : 0), 90));
  const chordRoots = [57, 53, 60, 55];
  const chords: Note[] = [];
  chordRoots.forEach((r, i) => [0, 3, 7, 10].forEach((o) => chords.push(note(i * 48, 44, r + o, 80))));
  const lead: Note[] = [69, 72, 76, 74, 72, 69, 67, 64].map((p, i) => note(i * 24, 18, p, 100));
  const keys: Note[] = [];
  for (let e = 0; e < 16; e++) [0, 4, 7].forEach((o) => keys.push(note(e * 12, 6, 60 + o + (e % 4 === 3 ? 2 : 0), 70)));
  const fxNotes: Note[] = [note(0, 6, 84), note(42, 6, 88), note(90, 6, 91), note(150, 12, 96)];
  const tracks: Track[] = [
    track('t-drums', 'drums', [clip('c', 2, drums)], { mix: mix({ gain: -3 }) }),
    track('t-bass', 'sub', [clip('c', 2, bass)], { mix: mix({ gain: -6, duck: 0.6 }) }),
    track('t-chords', 'sub', [clip('c', 2, chords)], { mix: mix({ gain: -9, chorus: 0.4, duck: 1 }) }),
    track('t-arp', 'sub', [clip('c', 2, chords)], { mix: mix({ gain: -12, delay: 0.3, lowCut: 200 }), arp: { on: true, mode: 'upDown', rate: 3, octaves: 3, gate: 0.6 } }),
    track('t-lead', 'fm', [clip('c', 2, lead)], { mix: mix({ gain: -8, delay: 0.25, reverb: 0.2, pan: 0.2 }) }),
    track('t-pad', 'fm', [clip('c', 2, chords)], { mix: mix({ gain: -14, reverb: 0.6, duck: 1, pan: -0.3 }) }),
    track('t-keys', 'sub', [clip('c', 2, keys)], { mix: mix({ gain: -12, chorus: 0.2, pan: 0.4 }) }),
    track('t-fx', 'fm', [clip('c', 2, fxNotes)], { mix: mix({ gain: -15, delay: 0.7, reverb: 0.5, lowCut: 400 }) }),
  ];
  const all: Record<string, string> = {};
  for (const t of tracks) all[t.id] = 'c';
  return song(tracks, [section('intro', 4, all), section('verse', 4, all), section('chorus', 4, all), section('outro', 2, all)], { bpm: 118, swing: 0.2, seed: 7 });
}
