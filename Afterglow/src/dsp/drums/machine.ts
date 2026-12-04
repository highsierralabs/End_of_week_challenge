// The drum machine: twelve lanes (one voice each), the gated room and the kit's output stage,
// behind the Instrument contract. A note's pitch is the lane index in DRUM_LANES.
// Before changing anything here, know the timing rule: every hit sounds exactly PRE_ROLL samples
// (1 ms, and never less than the band-limited oscillators' latency) after its noteOn, on every
// lane. During that pre-roll a still-ringing voice fades to zero, so a retrigger never clicks,
// and the metal voices start their oscillators so the squares are already sounding when the
// envelope opens. Lanes therefore stay aligned with each other to the sample.
// Nothing that runs per sample or per block here may call a function that takes or returns a
// number, and the event paths (noteOn, setParam) use indexed loops and plain comparisons, not
// for...of or Math.min/max: V8 keeps rarely run code in its baseline tier, where those allocate
// (plan T04, Revision 2).

import { DRUM_LANES, type Instrument, MAX_BLOCK, type ParamSpec, clampParam } from '../../contracts';
import { OSC_LATENCY, Rng, panLeft, panRight } from '../core';
import { Kick } from './kick';
import { Cowbell, Crash, Hat, Ride } from './metal';
import { DRUM_PARAMS, LEVEL_MIN_DB } from './params';
import { GatedRoom } from './room';
import { Clap, Rim, Snare } from './snare';
import { Tom } from './tom';
import { type DrumVoice, ACCENT_VELOCITY, Scratch, levelGain } from './voice';

const LANES = DRUM_LANES.length;
const L_SNARE = 1;
const L_CLAP = 2;
const L_HAT_CLOSED = 4;
const L_HAT_OPEN = 5;
const L_TOM_LOW = 6;
const L_TOM_HIGH = 8;

/** Where a parameter goes. */
const TARGET_VOICE = 0;
const TARGET_LEVEL = 1;
const TARGET_PAN = 2;
const TARGET_ROOM = 3;
const TARGET_KIT = 4;

/** Which room send feeds from each lane: 0 none, 1 snare, 2 clap, 3 toms. */
function sendOf(lane: number): number {
  if (lane === L_SNARE) return 1;
  if (lane === L_CLAP) return 2;
  if (lane >= L_TOM_LOW && lane <= L_TOM_HIGH) return 3;
  return 0;
}

class Lane {
  readonly voice: DrumVoice;
  /** Samples until the pending hit starts; 0 when none is pending. */
  pending = 0;
  /**
   * The pre-roll is over and the hit starts at the next sample rendered. Kept as a flag rather
   * than started on the spot, because a pre-roll can end on the last frame of a block and the
   * hit (and the room gate it opens) then belongs at frame 0 of the next one.
   */
  due = false;
  pendingVelocity = 0;
  level = 1;
  panL = 1;
  panR = 1;
  gainL = 1;
  gainR = 1;
  /** Gain applied while a closed hat chokes this lane (1 when not choking). */
  choke = 1;
  choking = false;
  /** Samples until a choke ends the voice. */
  chokeLeft = 0;
  send = 0;

  constructor(voice: DrumVoice) {
    this.voice = voice;
  }

  get running(): boolean {
    return this.pending > 0 || this.due || this.voice.active;
  }
}

/**
 * Pan law for drums: centre is unity in both channels, hard left is unity left and silent right,
 * and in between the louder side holds at unity while the other falls along a sine. A centred
 * drum is therefore exactly as loud as its level says. One side at a time, so no pair is built.
 */
function panGainLeft(pan: number): number {
  const g = Math.SQRT2 * panLeft(pan);
  return g < 1 ? g : 1;
}

function panGainRight(pan: number): number {
  const g = Math.SQRT2 * panRight(pan);
  return g < 1 ? g : 1;
}

export class DrumMachine implements Instrument {
  private readonly preRoll: number;
  private readonly lanes: Lane[] = [];
  private readonly room: GatedRoom;
  private readonly specs: readonly ParamSpec[];
  private readonly index = new Map<string, number>();
  private readonly targetKind: Uint8Array;
  private readonly targetLane: Int8Array;
  private readonly targetName: string[];

  private readonly mono = new Float64Array(MAX_BLOCK);
  private readonly sumL = new Float64Array(MAX_BLOCK);
  private readonly sumR = new Float64Array(MAX_BLOCK);
  private readonly sendBuf = new Float64Array(MAX_BLOCK);

  /** Room sends per send group (index 1 snare, 2 clap, 3 toms). */
  private readonly sends = new Float64Array(4);
  private roomOn = true;
  private kitGain = 1;
  private kitGainNow = 1;
  private kitDrive = 0;
  private readonly smoothCoef: number;
  private readonly chokeCoef: number;
  private readonly chokeSamples: number;
  private gateFirst = -1;
  private gateLast = -1;

  constructor(sampleRate: number, seed: number) {
    const sr = sampleRate > 0 && Number.isFinite(sampleRate) ? sampleRate : 48000;
    this.preRoll = Math.max(OSC_LATENCY, Math.round(0.001 * sr));
    const rng = new Rng(seed);
    const scratch = new Scratch();
    const voices: DrumVoice[] = [
      new Kick(sr, rng.fork(0), scratch),
      new Snare(sr, rng.fork(1), scratch),
      new Clap(sr, rng.fork(2), scratch),
      new Rim(sr, rng.fork(3), scratch),
      new Hat(sr, rng.fork(4), scratch, false),
      new Hat(sr, rng.fork(5), scratch, true),
      new Tom(sr, rng.fork(6), scratch, 82, 0.7),
      new Tom(sr, rng.fork(7), scratch, 120, 0.6),
      new Tom(sr, rng.fork(8), scratch, 170, 0.5),
      new Cowbell(sr, rng.fork(9), scratch),
      new Crash(sr, rng.fork(10), scratch),
      new Ride(sr, rng.fork(11), scratch),
    ];
    for (const v of voices) this.lanes.push(new Lane(v));
    this.room = new GatedRoom(sr);
    // Level and pan glide with a 2 ms time constant; a choke falls 60 dB in 12 ms.
    this.smoothCoef = Math.exp(-1 / (0.002 * sr));
    this.chokeCoef = Math.exp(-Math.log(1000) / (0.012 * sr));
    // The choke ends the voice once its gain is under -100 dB.
    this.chokeSamples = Math.ceil(Math.log(1e-5) / Math.log(this.chokeCoef));

    this.specs = DRUM_PARAMS;
    const n = this.specs.length;
    this.targetKind = new Uint8Array(n);
    this.targetLane = new Int8Array(n);
    this.targetName = [];
    for (let k = 0; k < n; k++) {
      const s = this.specs[k]!;
      this.index.set(s.id, k);
      const dot = s.id.indexOf('.');
      const head = s.id.slice(0, dot);
      const name = s.id.slice(dot + 1);
      this.targetName.push(name);
      const lane = (DRUM_LANES as readonly string[]).indexOf(head);
      this.targetLane[k] = lane;
      if (head === 'room') this.targetKind[k] = TARGET_ROOM;
      else if (head === 'kit') this.targetKind[k] = TARGET_KIT;
      else if (name === 'level') this.targetKind[k] = TARGET_LEVEL;
      else if (name === 'pan') this.targetKind[k] = TARGET_PAN;
      else this.targetKind[k] = TARGET_VOICE;
    }
    for (const s of this.specs) this.setParam(s.id, s.def);
    this.settle();
  }

  /** Jump every glide to its target (at construction and reset, so nothing fades in). */
  private settle(): void {
    for (let k = 0; k < LANES; k++) {
      const l = this.lanes[k]!;
      l.gainL = l.level * l.panL;
      l.gainR = l.level * l.panR;
    }
    this.kitGainNow = this.kitGain;
  }

  setParam(id: string, value: number): void {
    const k = this.index.get(id);
    if (k === undefined) return;
    const spec = this.specs[k]!;
    const v = clampParam(spec, value);
    const name = this.targetName[k]!;
    const laneIndex = this.targetLane[k]!;
    switch (this.targetKind[k]) {
      case TARGET_VOICE:
        this.lanes[laneIndex]!.voice.set(name, v);
        break;
      case TARGET_LEVEL: {
        this.lanes[laneIndex]!.level = levelGain(v, LEVEL_MIN_DB);
        break;
      }
      case TARGET_PAN: {
        const lane = this.lanes[laneIndex]!;
        lane.panL = panGainLeft(v);
        lane.panR = panGainRight(v);
        break;
      }
      case TARGET_ROOM:
        this.setRoom(name, v);
        break;
      case TARGET_KIT:
        if (name === 'gain') {
          this.kitGain = Math.pow(10, v / 20);
          // Glide only while something sounds; a silent kit takes its new gain at once.
          if (this.idle) this.kitGainNow = this.kitGain;
        }
        else if (name === 'drive') this.kitDrive = v;
        break;
      default:
        break;
    }
  }

  private setRoom(name: string, v: number): void {
    switch (name) {
      case 'size':
        this.room.setSize(v);
        break;
      case 'gate': {
        const spec = this.specs[this.index.get('room.gate')!]!;
        this.room.setGate(v, v >= spec.max - 1e-6);
        break;
      }
      case 'level': {
        const g = levelGain(v, LEVEL_MIN_DB);
        this.roomOn = g > 0;
        this.room.setLevel(g);
        break;
      }
      case 'snare':
        this.sends[1] = v;
        break;
      case 'clap':
        this.sends[2] = v;
        break;
      case 'toms':
        this.sends[3] = v;
        break;
      default:
        break;
    }
  }

  setTempo(_bpm: number): void {}

  noteOn(pitch: number, velocity: number): void {
    if (!Number.isFinite(pitch) || !Number.isFinite(velocity) || velocity <= 0) return;
    const lane = Math.round(pitch);
    if (lane < 0 || lane >= LANES) return;
    const v = velocity < 1 ? velocity : 1;
    const l = this.lanes[lane]!;
    if (!l.running) {
      // A silent lane takes its current level and pan at once rather than gliding into them.
      l.gainL = l.level * l.panL;
      l.gainR = l.level * l.panR;
    }
    if (l.pending > 0 || l.due) {
      // Two hits within the pre-roll are one hit, as loud as the louder.
      if (v > l.pendingVelocity) l.pendingVelocity = v;
    } else {
      l.pending = this.preRoll;
      l.pendingVelocity = v;
    }
    l.voice.arm();
    if (lane === L_HAT_CLOSED) {
      // The closed hat chokes the open one.
      const open = this.lanes[L_HAT_OPEN]!;
      open.pending = 0;
      open.due = false;
      if (open.voice.active && !open.choking) {
        open.choking = true;
        open.choke = 1;
        open.chokeLeft = this.chokeSamples;
      }
    } else if (lane === L_HAT_OPEN) {
      // A new open hat is not choked by an earlier closed one.
      l.choking = false;
      l.choke = 1;
    }
  }

  noteOff(_pitch: number): void {}

  allNotesOff(): void {}

  reset(): void {
    for (let k = 0; k < LANES; k++) {
      const l = this.lanes[k]!;
      l.voice.stop();
      l.pending = 0;
      l.due = false;
      l.choke = 1;
      l.choking = false;
    }
    this.room.reset();
    this.settle();
  }

  /** True when no lane is sounding or pending and the room is silent. */
  get idle(): boolean {
    for (let k = 0; k < LANES; k++) if (this.lanes[k]!.running) return false;
    return this.room.idle;
  }

  process(outL: Float32Array, outR: Float32Array, from: number, to: number): void {
    let start = from;
    while (start < to) {
      const end = to < start + MAX_BLOCK ? to : start + MAX_BLOCK;
      this.block(outL, outR, start, end - start);
      start = end;
    }
  }

  private block(outL: Float32Array, outR: Float32Array, offset: number, n: number): void {
    const sumL = this.sumL;
    const sumR = this.sumR;
    const send = this.sendBuf;
    sumL.fill(0, 0, n);
    sumR.fill(0, 0, n);
    send.fill(0, 0, n);
    this.gateFirst = -1;
    this.gateLast = -1;
    for (let k = 0; k < LANES; k++) {
      const lane = this.lanes[k]!;
      if (!lane.running) {
        // Keep the glides settled while silent, so a hit never fades in from an old setting.
        lane.gainL = lane.level * lane.panL;
        lane.gainR = lane.level * lane.panR;
        continue;
      }
      this.renderLane(lane, k, n);
    }
    if (this.roomOn || !this.room.idle) this.room.process(send, sumL, sumR, n, this.gateFirst, this.gateLast);

    // The kit's output stage: gain, optional drive, and a soft knee above full scale that can
    // never exceed 1.5, so no hit and no fuzzed parameter can send the track into the red.
    const drive = this.kitDrive;
    const coef = this.smoothCoef;
    const target = this.kitGain;
    let g = this.kitGainNow;
    for (let i = 0; i < n; i++) {
      g = target + (g - target) * coef;
      sumL[i] = sumL[i]! * g;
      sumR[i] = sumR[i]! * g;
    }
    this.kitGainNow = g;
    outputStage(sumL, outL, offset, n, drive);
    outputStage(sumR, outR, offset, n, drive);
  }

  private renderLane(lane: Lane, k: number, n: number): void {
    const mono = this.mono;
    const voice = lane.voice;
    const pre = this.preRoll;
    let i = 0;
    while (i < n) {
      if (lane.due) {
        lane.due = false;
        const v = lane.pendingVelocity;
        // Loudness from velocity: a gentle power curve, with accented hits a further 1.4 dB up,
        // so velocity 0.5 sits about 9 dB under a full accented hit. Written out here rather than
        // called: a call returning a number from this hot path boxed it on every hit.
        const vc = v > 0 ? (v < 1 ? v : 1) : 0;
        const curve = Math.pow(vc, 1.25);
        voice.start(vc >= ACCENT_VELOCITY ? curve : curve * 0.85, v, v >= ACCENT_VELOCITY);
        lane.choke = 1;
        lane.choking = false;
        const s = sendOf(k);
        if (s > 0 && this.sends[s]! > 0 && this.roomOn) {
          if (this.gateFirst < 0) this.gateFirst = i;
          this.gateLast = i;
        }
      }
      if (lane.pending > 0) {
        const m = lane.pending < n - i ? lane.pending : n - i;
        if (voice.active) {
          voice.render(mono, i, i + m);
          // Fade whatever is still ringing to zero by the end of the pre-roll.
          let p = lane.pending;
          for (let j = i; j < i + m; j++) {
            p--;
            mono[j] = mono[j]! * (p / pre);
          }
        } else mono.fill(0, i, i + m);
        lane.pending -= m;
        i += m;
        if (lane.pending === 0) lane.due = true;
      } else if (lane.choking) {
        // Render only up to the end of the choke, so the voice's noise and oscillators advance
        // by the same number of samples whatever the block size.
        const end = n < i + lane.chokeLeft ? n : i + lane.chokeLeft;
        if (voice.active) voice.render(mono, i, end);
        else mono.fill(0, i, end);
        const cc = this.chokeCoef;
        let c = lane.choke;
        for (let j = i; j < end; j++) {
          c *= cc;
          mono[j] = mono[j]! * c;
        }
        lane.choke = c;
        lane.chokeLeft -= end - i;
        if (lane.chokeLeft <= 0) {
          voice.stop();
          lane.choking = false;
          lane.choke = 1;
          mono.fill(0, end, n);
        }
        i = n;
      } else {
        if (voice.active) voice.render(mono, i, n);
        else mono.fill(0, i, n);
        i = n;
      }
    }

    const s = sendOf(k);
    const sendAmt = s > 0 && this.roomOn ? this.sends[s]! : 0;
    const coef = this.smoothCoef;
    const tl = lane.level * lane.panL;
    const tr = lane.level * lane.panR;
    const centre = lane.level;
    let gl = lane.gainL;
    let gr = lane.gainR;
    const sumL = this.sumL;
    const sumR = this.sumR;
    const send = this.sendBuf;
    for (let j = 0; j < n; j++) {
      gl = tl + (gl - tl) * coef;
      gr = tr + (gr - tr) * coef;
      const x = mono[j]!;
      sumL[j] = sumL[j]! + x * gl;
      sumR[j] = sumR[j]! + x * gr;
    }
    if (sendAmt > 0) {
      // The send is post level, pre pan: a quieter snare puts less into the room.
      const a = sendAmt * centre;
      for (let j = 0; j < n; j++) send[j] = send[j]! + mono[j]! * a;
    }
    lane.gainL = gl;
    lane.gainR = gr;
  }
}

/**
 * The output stage over a block: drive (a crossfade to 0.8 tanh(2x)), non-finite values to 0,
 * then a knee that is the identity up to 1 and approaches 1.5 above it. fastTanh is written out
 * twice, because a call per sample would box its argument and result.
 */
function outputStage(sum: Float64Array, out: Float32Array, offset: number, n: number, drive: number): void {
  for (let i = 0; i < n; i++) {
    let y = sum[i]!;
    if (drive > 0) {
      const u = 2 * y;
      const u2 = u * u;
      const t = u >= 3 ? 1 : u <= -3 ? -1 : (u * (27 + u2)) / (27 + 9 * u2);
      y += drive * (0.8 * t - y);
    }
    if (!(y > -8 && y < 8)) y = y > 0 ? 8 : y < 0 ? -8 : 0;
    const a = y < 0 ? -y : y;
    if (a <= 1) {
      out[offset + i] = y;
      continue;
    }
    const v = (a - 1) * 2;
    const v2 = v * v;
    const s = 1 + 0.5 * (v >= 3 ? 1 : (v * (27 + v2)) / (27 + 9 * v2));
    out[offset + i] = y < 0 ? -s : s;
  }
}
