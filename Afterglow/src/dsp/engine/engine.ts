// The engine: the whole studio as messages in and samples out (EngineCore, architecture section 4).
// It holds the compiled song, one Strip per track, the transport, the pump and the effects rack,
// and renders in fixed blocks of MAX_BLOCK frames that it splits at every note event and section
// boundary, so each note starts on its exact sample.
//
// Before changing: two invariants carry the correctness bar.
// 1. Time is an integer count of samples since an origin (a section start, a play, or a tempo
//    change), and an event at swung tick e falls on sample ceil((e - originTick) * samplesPerTick
//    - EPS). Never accumulate ticks per block: rounding would then depend on the block size.
// 2. The engine always renders whole internal blocks and stages them, whatever buffer size
//    `process` is called with, so the output is bit-identical for 128-frame and 4096-frame calls.
// `process` and everything it calls must not allocate: buffers are made when a song arrives.

import {
  BPM_MAX,
  BPM_MIN,
  type DspRegistry,
  ENGINE_FX_PARAMS,
  type EngineCore,
  type FromEngine,
  type FxRack,
  type InstrumentDef,
  LANE_KICK,
  MAX_BLOCK,
  MAX_TRACKS,
  MIX_PARAMS,
  type ParamSpec,
  type Song,
  TICKS_PER_BEAT,
  type ToEngine,
  type TrackMix,
  clampParam,
  paramValue,
  swingTick,
} from '../../contracts';
import { type CompiledSection, type CompiledTrack, compileSection, sameEvents, songSwing } from './compile';
import { type FrameData, FrameQueue } from './frames';
import { hash3, hashString } from './hash';
import { Pump } from './pump';
import { MixBus, Strip } from './strip';

/** Guard against an event landing one sample late because of floating-point rounding. */
const EPS = 1e-7;
/** A frame is posted at least this often while anything plays or sounds. */
export const FRAME_SAMPLES = 1024;
/** -90 dB: below this a stopped engine counts as silent and stops posting frames. */
const SILENCE = Math.pow(10, -90 / 20);
const MAX_KICKS = 256;

const MIX_FIELDS: readonly { spec: ParamSpec; field: keyof TrackMix }[] = MIX_PARAMS.map((spec) => ({
  spec,
  field: spec.id.slice(4) as keyof TrackMix,
}));
const MIX_SPEC = new Map<string, ParamSpec>(MIX_PARAMS.map((s) => [s.id, s]));
const ENGINE_FX = new Map<string, ParamSpec>(ENGINE_FX_PARAMS.map((s) => [s.id, s]));
const RELEASE_SPEC = ENGINE_FX.get('duck.release')!;
const DEPTH_SPEC = ENGINE_FX.get('duck.depth')!;

/** Straight tick from a swung one: the inverse of swingTick. */
export function unswingTick(y: number, swing: number): number {
  if (swing <= 0) return y;
  const pair = 12;
  const base = Math.floor(y / pair) * pair;
  const x = y - base;
  const mid = 6 * (1 + swing);
  return base + (x < mid ? (x * 6) / mid : 6 + ((x - mid) * 6) / (pair - mid));
}

function finiteOr(v: number, fallback: number): number {
  return Number.isFinite(v) ? v : fallback;
}

export class Engine implements EngineCore {
  readonly sampleRate: number;
  private readonly registry: DspRegistry;
  private readonly rack: FxRack;
  private readonly rackSpecs = new Map<string, ParamSpec>();
  private readonly rackApplied = new Map<string, number>();

  private song: Song | null = null;
  private sections: CompiledSection[] = [];
  private sectionStart: number[] = [];
  private strips: Strip[] = [];
  private fading: Strip[] = [];
  private anySolo = false;

  // Transport.
  private playing = false;
  private once = false;
  private loopSection: number | null = null;
  private loopsLeft = 0;
  private section = 0;
  private originTick = 0;
  private sinceOrigin = 0;
  private bpm = 120;
  private spt: number;
  private swing = 0;

  // Engine effects.
  private duckRelease = RELEASE_SPEC.def;
  private duckDepth = DEPTH_SPEC.def;
  private readonly pump: Pump;
  private readonly kicks = new Int32Array(MAX_KICKS);
  private kickCount = 0;
  private liveKick = false;

  // Block buffers: the bus every strip mixes into; the master doubles as the staging buffer.
  private readonly bus: MixBus;
  private stagePos = MAX_BLOCK;

  // Frames.
  private readonly queue = new FrameQueue();
  private readonly frame: FrameData = {
    playing: false,
    section: 0,
    tick: 0,
    songTick: 0,
    trackCount: 0,
    peaks: new Float32Array(MAX_TRACKS),
    masterL: 0,
    masterR: 0,
    reduction: 0,
    duck: 1,
  };
  private sinceFrame = 0;
  private frameDue = false;
  private masterPeakL = 0;
  private masterPeakR = 0;

  constructor(sampleRate: number, registry: DspRegistry) {
    this.sampleRate = sampleRate;
    this.registry = registry;
    this.rack = registry.fx.create(sampleRate, hash3(0, 0x5ac4, 0));
    for (const spec of registry.fx.params) this.rackSpecs.set(spec.id, spec);
    for (const spec of this.rack.params) this.rackSpecs.set(spec.id, spec);
    this.spt = this.samplesPerTick(this.bpm);
    this.bus = new MixBus(sampleRate);
    this.pump = new Pump(sampleRate);
    this.rack.setTempo(this.bpm);
    for (const spec of this.rackSpecs.values()) this.setRackParam(spec.id, spec.def);
  }

  // ---------------------------------------------------------------- messages

  handle(msg: ToEngine): void {
    switch (msg.type) {
      case 'song':
        this.setSong(msg.song);
        break;
      case 'param':
        this.setParam(msg.target, msg.id, msg.value);
        break;
      case 'play':
        this.play(msg.section ?? 0, msg.tick ?? 0, msg.once === true, 0);
        break;
      case 'stop':
        this.stopTransport();
        break;
      case 'loop':
        this.loopSection = this.validSection(msg.section);
        break;
      case 'noteOn': {
        const index = this.stripIndex(msg.trackId);
        const strip = this.strips[index];
        if (!strip) break;
        const pitch = Math.round(finiteOr(msg.pitch, -1));
        if (pitch < 0 || pitch > 127) break;
        const velocity = Math.min(1, Math.max(0, finiteOr(msg.velocity, 0)));
        strip.inst.noteOn(pitch, velocity);
        if (strip.def.kind === 'drums' && pitch === LANE_KICK) this.liveKick = true;
        this.queue.addNote(index, pitch, velocity);
        break;
      }
      case 'noteOff': {
        const strip = this.strips[this.stripIndex(msg.trackId)];
        const pitch = Math.round(finiteOr(msg.pitch, -1));
        if (strip && pitch >= 0 && pitch <= 127) strip.inst.noteOff(pitch);
        break;
      }
      case 'panic':
        this.panic();
        break;
    }
  }

  /** Play one section `loops` times and then end, as `once` does for the song (offline render). */
  playLoops(section: number, loops: number): void {
    this.play(section, 0, true, Math.max(1, Math.floor(loops)));
    this.loopSection = this.validSection(section);
  }

  /** Samples one section lasts at the current tempo, as the transport counts them. */
  sectionSamples(index: number): number {
    const sec = this.sections[index];
    if (!sec || sec.lengthTicks <= 0) return 0;
    return Math.ceil(sec.lengthTicks * this.spt - EPS);
  }

  drain(): FromEngine[] {
    return this.queue.drain();
  }

  // ---------------------------------------------------------------- audio

  process(outL: Float32Array, outR: Float32Array): void {
    const n = Math.min(outL.length, outR.length);
    const mL = this.bus.masterL;
    const mR = this.bus.masterR;
    let w = 0;
    while (w < n) {
      if (this.stagePos >= MAX_BLOCK) {
        this.renderBlock();
        this.stagePos = 0;
      }
      const take = Math.min(n - w, MAX_BLOCK - this.stagePos);
      const s = this.stagePos;
      for (let i = 0; i < take; i++) {
        outL[w + i] = mL[s + i]!;
        outR[w + i] = mR[s + i]!;
      }
      w += take;
      this.stagePos += take;
    }
  }

  private renderBlock(): void {
    const N = MAX_BLOCK;
    const bus = this.bus;
    bus.clear();
    this.kickCount = 0;
    if (this.liveKick) {
      this.kicks[this.kickCount++] = 0;
      this.liveKick = false;
    }
    const strips = this.strips;
    for (let i = 0; i < strips.length; i++) strips[i]!.rendered = 0;
    for (let i = 0; i < this.fading.length; i++) this.fading[i]!.rendered = 0;

    // Sequence: split the block at every section boundary, and each track at its events.
    let cur = 0;
    let guard = 0;
    while (cur < N && this.playing) {
      const sec = this.sections[this.section];
      if (!sec || ++guard > 4 * (this.sections.length + 2)) {
        this.stopTransport();
        break;
      }
      const bnd = Math.ceil((sec.lengthTicks - this.originTick) * this.spt - EPS) | 0;
      const off = cur + Math.max(0, bnd - this.sinceOrigin);
      const boundary = off < N;
      const end = boundary ? off : N;
      const limit = this.sinceOrigin + (end - cur);
      for (let t = 0; t < strips.length; t++) {
        const ct = sec.tracks[t];
        if (ct) this.runTrack(t, strips[t]!, ct, cur, limit);
      }
      if (boundary) {
        // Everything left in the section (the note-offs at its end) happens on the boundary sample.
        for (let t = 0; t < strips.length; t++) {
          const ct = sec.tracks[t];
          const strip = strips[t]!;
          if (!ct) continue;
          strip.renderTo(end);
          while (strip.cursor < ct.count) this.fire(t, strip, ct, strip.cursor++, end);
        }
        this.sinceOrigin += end - cur;
        this.advance();
      } else {
        this.sinceOrigin += end - cur;
      }
      cur = end;
    }

    for (let i = 0; i < strips.length; i++) strips[i]!.renderTo(N);
    for (let i = 0; i < this.fading.length; i++) {
      const f = this.fading[i]!;
      if (!f.dead) f.renderTo(N);
    }

    // Pump, strips, sends, rack.
    this.pump.riseSamples = (this.duckRelease * 60 * this.sampleRate) / this.bpm;
    this.pump.fill(bus.pump, N, this.kicks, this.kickCount);
    bus.depth = this.duckDepth;
    for (let i = 0; i < strips.length; i++) {
      const s = strips[i]!;
      s.mix(bus, !s.mute && (!this.anySolo || s.solo));
    }
    for (let i = 0; i < this.fading.length; i++) {
      const f = this.fading[i]!;
      if (f.dead) continue;
      f.mix(bus, false);
      if (f.silent()) f.dead = true;
    }
    this.rack.processSends(bus.chL, bus.chR, bus.dlL, bus.dlR, bus.rvL, bus.rvR, bus.masterL, bus.masterR, 0, N);
    this.rack.processMaster(bus.masterL, bus.masterR, 0, N);

    // Never let a NaN reach the speakers, and meter the master.
    let pl = this.masterPeakL;
    let pr = this.masterPeakR;
    const mL = bus.masterL;
    const mR = bus.masterR;
    for (let i = 0; i < N; i++) {
      let l = mL[i]!;
      let r = mR[i]!;
      if (!Number.isFinite(l)) mL[i] = l = 0;
      if (!Number.isFinite(r)) mR[i] = r = 0;
      if (l < 0) l = -l;
      if (r < 0) r = -r;
      if (l > pl) pl = l;
      if (r > pr) pr = r;
    }
    this.masterPeakL = pl;
    this.masterPeakR = pr;

    this.sinceFrame += N;
    if (this.frameDue || this.sinceFrame >= FRAME_SAMPLES) {
      let loud = pl > SILENCE || pr > SILENCE;
      for (let i = 0; i < strips.length; i++) if (strips[i]!.peak > SILENCE) loud = true;
      if (this.frameDue || this.playing || loud) this.postFrame();
      else this.resetMeters();
    }
  }

  /** Fire the track's events that fall before `limit` (samples since the origin), rendering between them. */
  private runTrack(t: number, strip: Strip, ct: CompiledTrack, cur: number, limit: number): void {
    const origin = this.originTick;
    const spt = this.spt;
    const since = this.sinceOrigin;
    while (strip.cursor < ct.count) {
      const idx = strip.cursor;
      const s = Math.ceil((ct.tick[idx]! - origin) * spt - EPS) | 0;
      if (s >= limit) break;
      let frame = cur + (s - since);
      if (frame < cur) frame = cur;
      strip.renderTo(frame);
      this.fire(t, strip, ct, idx, frame);
      strip.cursor = idx + 1;
    }
  }

  private fire(t: number, strip: Strip, ct: CompiledTrack, idx: number, frame: number): void {
    const p = ct.pitch[idx]!;
    const inst = strip.inst;
    if (ct.on[idx] === 1) {
      const v = ct.velocity[idx]!;
      if (ct.drums) {
        inst.noteOn(p, v);
        if (p === LANE_KICK) this.addKick(frame);
      } else {
        if (strip.held[p]) inst.noteOff(p);
        inst.noteOn(p, v);
        strip.held[p] = 1;
      }
      this.queue.addNoteFrom(t, p, ct.velocity, idx);
    } else if (!ct.drums && strip.held[p]) {
      inst.noteOff(p);
      strip.held[p] = 0;
    }
  }

  private addKick(frame: number): void {
    if (this.kickCount >= MAX_KICKS) return;
    let i = this.kickCount++;
    while (i > 0 && this.kicks[i - 1]! > frame) {
      this.kicks[i] = this.kicks[i - 1]!;
      i--;
    }
    this.kicks[i] = frame;
  }

  // ---------------------------------------------------------------- transport

  private samplesPerTick(bpm: number): number {
    return (this.sampleRate * 60) / (bpm * TICKS_PER_BEAT);
  }

  private currentTick(): number {
    return this.originTick + this.sinceOrigin / this.spt;
  }

  private validSection(section: number | null | undefined): number | null {
    if (section === null || section === undefined || !Number.isFinite(section)) return null;
    const s = Math.floor(section);
    return s >= 0 && s < this.sections.length ? s : null;
  }

  private play(section: number, tick: number, once: boolean, loops: number): void {
    if (!this.song || this.sections.length === 0) return;
    for (let i = 0; i < this.strips.length; i++) this.strips[i]!.releaseHeld();
    const s = Math.min(this.sections.length - 1, Math.max(0, Math.floor(finiteOr(section, 0))));
    const length = this.sections[s]!.lengthTicks;
    const t = Math.min(length, Math.max(0, finiteOr(tick, 0)));
    this.section = s;
    this.originTick = swingTick(t, this.swing);
    this.sinceOrigin = 0;
    this.once = once;
    this.loopsLeft = loops;
    this.playing = true;
    this.seekAll();
    this.frameDue = true;
  }

  private stopTransport(): void {
    const wasPlaying = this.playing;
    this.playing = false;
    this.loopsLeft = 0;
    for (let i = 0; i < this.strips.length; i++) {
      const s = this.strips[i]!;
      s.held.fill(0);
      s.inst.allNotesOff();
    }
    if (wasPlaying) this.frameDue = true;
  }

  /** At a section boundary: move to the next section, loop, wrap or end. */
  private advance(): void {
    const count = this.sections.length;
    if (this.loopsLeft > 0) {
      this.loopsLeft--;
      if (this.loopsLeft === 0) {
        this.endSong();
        return;
      }
    }
    let next = this.loopSection ?? this.section + 1;
    for (let tries = 0; tries <= count; tries++) {
      if (next >= count) {
        if (this.once && this.loopSection === null) {
          this.endSong();
          return;
        }
        next = 0;
      }
      if (this.sections[next]!.lengthTicks > 0) {
        this.section = next;
        this.originTick = 0;
        this.sinceOrigin = 0;
        for (let i = 0; i < this.strips.length; i++) this.strips[i]!.cursor = 0;
        return;
      }
      next++;
    }
    this.stopTransport();
  }

  private endSong(): void {
    const sec = this.sections[this.section];
    this.originTick = sec ? sec.lengthTicks : 0;
    this.sinceOrigin = 0;
    this.stopTransport();
    this.queue.pushEnded();
  }

  /** Put every track's cursor on its first event not yet due. */
  private seekAll(): void {
    for (let i = 0; i < this.strips.length; i++) this.seek(this.strips[i]!, this.sections[this.section]?.tracks[i]);
  }

  private seek(strip: Strip, ct: CompiledTrack | undefined): void {
    strip.cursor = 0;
    if (!ct) return;
    while (strip.cursor < ct.count && Math.ceil((ct.tick[strip.cursor]! - this.originTick) * this.spt - EPS) < this.sinceOrigin) strip.cursor++;
  }

  private panic(): void {
    this.playing = false;
    this.loopsLeft = 0;
    for (const s of this.strips) {
      s.inst.reset();
      s.held.fill(0);
      s.clearState();
    }
    this.fading = [];
    this.rack.reset();
    this.pump.reset();
    this.liveKick = false;
    this.frameDue = true;
  }

  // ---------------------------------------------------------------- song and parameters

  private setSong(song: Song): void {
    const prevSections = this.sections;
    const prevSection = this.section;
    const prevStrips = this.strips;
    this.song = song;

    // Tempo: re-origin the transport so the change takes effect from the next block.
    const bpm = Math.min(BPM_MAX, Math.max(BPM_MIN, finiteOr(song.bpm, 120)));
    const tempoChanged = bpm !== this.bpm;
    if (tempoChanged) {
      if (this.playing) {
        this.originTick = this.currentTick();
        this.sinceOrigin = 0;
      }
      this.bpm = bpm;
      this.spt = this.samplesPerTick(bpm);
    }
    this.swing = songSwing(song);

    this.sections = song.sections.map((_, i) => compileSection(song, i));
    this.sectionStart = [];
    let start = 0;
    for (const sec of this.sections) {
      this.sectionStart.push(start);
      start += sec.lengthTicks;
    }

    // Strips: kept by track id, recreated when the instrument kind changed.
    const seed = Math.floor(finiteOr(song.seed, 0));
    const next: Strip[] = [];
    const created = new Set<Strip>();
    const tracks = song.tracks.slice(0, MAX_TRACKS);
    for (const track of tracks) {
      const def: InstrumentDef = this.registry.instruments[track.kind] ?? this.registry.instruments.sub;
      let strip = prevStrips.find((s) => s.id === track.id && !next.includes(s));
      if (strip && strip.def !== def) {
        this.retire(strip);
        strip = undefined;
      }
      if (!strip) {
        strip = new Strip(track.id, def, def.create(this.sampleRate, hash3(seed, hashString(track.id), 0)));
        strip.inst.setTempo(bpm);
        created.add(strip);
      }
      def.params.forEach((spec, i) => {
        const v = paramValue(spec, track.params);
        if (v !== strip!.applied[i]) {
          strip!.inst.setParam(spec.id, v);
          strip!.applied[i] = v;
        }
      });
      for (const { spec, field } of MIX_FIELDS) {
        const raw = (track.mix as unknown as Record<string, number | boolean | undefined> | undefined)?.[field];
        const value = typeof raw === 'boolean' ? (raw ? 1 : 0) : typeof raw === 'number' ? raw : spec.def;
        strip.setMix(field, clampParam(spec, value));
      }
      next.push(strip);
    }
    for (const s of prevStrips) if (!next.includes(s) && !s.fading) this.retire(s);
    this.fading = this.fading.filter((s) => !s.dead);
    this.strips = next;
    if (tempoChanged) {
      for (const s of next) s.inst.setTempo(bpm);
      this.rack.setTempo(bpm);
    }

    // Effects: the engine's own, then the rack's.
    this.duckRelease = paramValue(RELEASE_SPEC, song.fx);
    this.duckDepth = paramValue(DEPTH_SPEC, song.fx);
    for (const spec of this.rackSpecs.values()) this.setRackParam(spec.id, paramValue(spec, song.fx));

    this.anySolo = next.some((s) => s.solo);
    for (const s of created) s.settle(!s.mute && (!this.anySolo || s.solo), this.duckDepth);
    this.loopSection = this.validSection(this.loopSection);

    // Transport: carry on from the playhead; tracks whose events changed release and re-seek.
    if (this.playing) {
      if (this.sections.length === 0) {
        this.stopTransport();
      } else {
        if (this.section >= this.sections.length) {
          // The section under the playhead is gone: end it now and move on from there.
          this.section = this.sections.length - 1;
          this.originTick = this.sections[this.section]!.lengthTicks;
          this.sinceOrigin = 0;
        }
        const sec = this.sections[this.section]!;
        const prev = prevSections[prevSection];
        next.forEach((strip, i) => {
          const ct = sec.tracks[i];
          const old = prev?.tracks.find((t) => t.trackId === strip.id);
          if (created.has(strip) || this.section !== prevSection || !sameEvents(old, ct)) {
            strip.releaseHeld();
            this.seek(strip, ct);
          }
        });
      }
    }
  }

  private retire(strip: Strip): void {
    strip.fading = true;
    strip.releaseHeld();
    strip.inst.allNotesOff();
    this.fading.push(strip);
  }

  private setRackParam(id: string, value: number): void {
    if (this.rackApplied.get(id) === value) return;
    this.rack.setParam(id, value);
    this.rackApplied.set(id, value);
  }

  private stripIndex(trackId: string): number {
    for (let i = 0; i < this.strips.length; i++) if (this.strips[i]!.id === trackId) return i;
    return -1;
  }

  private setParam(target: string, id: string, value: number): void {
    if (target === 'fx') {
      const own = ENGINE_FX.get(id);
      if (own) {
        const v = clampParam(own, value);
        if (own === RELEASE_SPEC) this.duckRelease = v;
        else this.duckDepth = v;
        return;
      }
      const spec = this.rackSpecs.get(id);
      if (spec) this.setRackParam(id, clampParam(spec, value));
      else if (Number.isFinite(value)) this.rack.setParam(id, value);
      return;
    }
    const strip = this.strips[this.stripIndex(target)];
    if (!strip) return;
    const mix = MIX_SPEC.get(id);
    if (mix) {
      strip.setMix(id.slice(4) as keyof TrackMix, clampParam(mix, value));
      this.anySolo = this.strips.some((s) => s.solo);
      return;
    }
    const index = strip.paramIndex.get(id);
    if (index === undefined) return;
    const v = clampParam(strip.def.params[index]!, value);
    strip.inst.setParam(id, v);
    strip.applied[index] = v;
  }

  // ---------------------------------------------------------------- frames

  private postFrame(): void {
    const f = this.frame;
    const sec = this.sections[this.section];
    const length = sec ? sec.lengthTicks : 0;
    let tick = unswingTick(this.currentTick(), this.swing);
    if (tick > length) tick = length;
    if (tick < 0) tick = 0;
    f.playing = this.playing;
    f.section = this.section;
    f.tick = tick;
    f.songTick = (this.sectionStart[this.section] ?? 0) + tick;
    f.trackCount = this.strips.length;
    for (let i = 0; i < this.strips.length; i++) f.peaks[i] = this.strips[i]!.peak;
    f.masterL = this.masterPeakL;
    f.masterR = this.masterPeakR;
    f.reduction = this.rack.gainReduction();
    f.duck = this.pump.env;
    this.queue.pushFrame(f);
    this.resetMeters();
  }

  private resetMeters(): void {
    for (let i = 0; i < this.strips.length; i++) this.strips[i]!.peak = 0;
    this.masterPeakL = 0;
    this.masterPeakR = 0;
    this.sinceFrame = 0;
    this.frameDue = false;
  }
}

/** A new engine at a sample rate, making sound with the instruments and rack of a registry. */
export function createEngine(sampleRate: number, registry: DspRegistry): EngineCore {
  return new Engine(sampleRate, registry);
}
